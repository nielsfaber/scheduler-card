import { supportedActions } from './supported_actions';
import { domainIcon } from './domain_icon';
import { HomeAssistant } from '../../lib/types';
import { computeEntity } from '../../lib/entity';
import { Action } from '../../types';
import { hassLocalize } from '../../localize/hassLocalize';
import { parseCustomActions, parseExcludedActions } from './parse_custom_actions';
import { formatActionDisplay } from '../format/format_action_display';
import { serviceIcons } from '../format/service_icons';
import { parseCustomVariable } from '../selectors/selector_config';
import { defaultSelectorValue } from '../selectors/default_selector_value';
import { isDefined } from '../../lib/is_defined';
import { entityConfig } from './compute_action_domains';
import { entityIncludedByConfig } from './entity_included_by_config';
import { capitalizeFirstLetter } from '../../lib/capitalize_first_letter';
import { computeEntityDisplay } from '../format/compute_entity_display';

export interface actionItem {
  key: string;
  name: string;
  description: string;
  icon: string;
  action: Action;
}

const containsSubstringCaseInsensitive = (str, sub) =>
  str.toLowerCase().includes(sub.toLowerCase());

export const computeActionsForDomain = (hass: HomeAssistant, domain: string, config: entityConfig) => {
  const isSupportedAction = (action: string) => {
    if (!Object.keys(supportedActions).includes(domain)) return false;
    let res = Object.keys(supportedActions[domain]).includes(action);
    if (!res && Object.keys(supportedActions[domain]).includes('{entity_id}')) {
      if (domain == 'script' && ['turn_on', 'turn_off', 'reload', 'toggle', 'test'].includes(action)) return false;
      res = entityIncludedByConfig(`${domain}.${action}`, config);
    }
    return res;
  };

  const services = Object.keys(hass.services).includes(domain)
    ? Object.keys(hass.services[domain]).filter(isSupportedAction)
    : [];

  const domainName = (domain: string) =>
    hassLocalize(`component.${domain}.title`, hass, false) || domain.replace(/_/g, ' ');

  const serviceName = (service: string) => {
    let action: Action = {
      service: `${domain}.${service}`,
      service_data: {},
    };
    let serviceName = capitalizeFirstLetter(formatActionDisplay(action, hass, config.customize));

    if (domain == 'script') {
      // computeEntityDisplay already returns the customize name when one is set,
      // and resolves it when it is a structured name rather than a string.
      if (
        Object.keys(config.customize || {}).includes(`${domain}.${service}`) &&
        isDefined(config.customize![`${domain}.${service}`].name)
      )
        return computeEntityDisplay(`${domain}.${service}`, hass, config.customize);
      else
        return `${capitalizeFirstLetter(computeEntityDisplay(`${domain}.${service}`, hass, config.customize))}: ${serviceName}`;
    }
    return `${domainName(domain)}: ${serviceName}`;
  };

  const serviceDescription = (service: string) => {
    let description = hassLocalize(`component.${domain}.services.${service}.description`, hass, false);
    if (!description) description = hass.services[domain][service].description;
    if (!description && domain == 'script')
      description = hassLocalize(`component.${domain}.services.turn_on.description`, hass, false);
    return description;
  };

  const serviceIcon = (service: string) => {
    if (
      domain == 'script' &&
      Object.keys(config.customize || {}).includes(`${domain}.${service}`) &&
      isDefined(config.customize![`${domain}.${service}`].icon)
    ) {
      return config.customize![`${domain}.${service}`].icon!;
    }
    return Object.keys(serviceIcons).includes(domain) && Object.keys(serviceIcons[domain].services).includes(service)
      ? serviceIcons[domain].services[service]
      : domainIcon(domain);
  };

  let actionList = services.map((e): actionItem => ({
    key: e,
    name: serviceName(e),
    description: serviceDescription(e),
    icon: serviceIcon(e),
    action: <Action>{
      service: e.includes('.') ? e : `${domain}.${e}`,
      service_data: {},
      target: hass.services[domain][e].target ? {} : undefined,
    },
  }));

  //get excluded actions for entity
  let excludedActions = parseExcludedActions(config.customize || {}, domain);
  if (excludedActions.length) {
    actionList = actionList.filter(
      (e) =>
        !excludedActions.some((a) => {
          return (
            containsSubstringCaseInsensitive(computeEntity(e.action.service), a) ||
            containsSubstringCaseInsensitive(formatActionDisplay(e.action, hass, config.customize), a)
          );
        })
    );
  }

  let customActions = parseCustomActions(config.customize || {}, domain);
  customActions.forEach((action) => {
    let key = action.service;
    while (actionList.find((e) => e.key == key)) key += '_2';

    if (action.variables) {
      Object.entries(action.variables).forEach(([field, config]) => {
        let selector = parseCustomVariable(config);
        let defaultValue = defaultSelectorValue(selector);
        const isPlaceholder = action.service_data[field] === `{${field}}`;
        if ((!isDefined(action.service_data[field]) || isPlaceholder) && isDefined(defaultValue))
          action = { ...action, service_data: { ...action.service_data, [field]: defaultValue } };
        else if (!isDefined(action.service_data[field]) || isPlaceholder)
          action = { ...action, service_data: { ...action.service_data, [field]: null } };
      });
    }

    actionList.push({
      key: key,
      // A named script action is shown by its own name, like a customized script
      // name above; the "Script:" domain prefix adds nothing there.
      name:
        domain == 'script' && action.name
          ? sanitizeTagsAndWildcards(action.name)
          : `${domainName(domain)}: ${sanitizeTagsAndWildcards(action.name || serviceName(computeEntity(action.service)))}`,
      description: sanitizeTagsAndWildcards(action.name || ''),
      icon: action.icon || domainIcon(domain),
      action: <Action>{
        service: action.service.includes('.') ? action.service : `${domain}.${action.service}`,
        service_data: action.service_data || {},
        target: action.target ? action.target : undefined,
        name: action.name,
        icon: action.icon,
      },
    });
  });

  return actionList;
};

const sanitizeTagsAndWildcards = (input: string) => {
  if (/<.+?>/g.exec(input) !== null) {
    let htmlContent = new DOMParser().parseFromString(input, 'text/html');
    input = htmlContent.body.textContent || '';
  }
  let res: RegExpExecArray | null;
  while ((res = /\[([^\]]+)\]/.exec(input))) input = input.replace(res[0], '');
  while ((res = /\{([^\}]+)\}/.exec(input))) input = input.replace(res[0], '');
  return input;
};
