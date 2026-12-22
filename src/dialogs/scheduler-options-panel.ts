import { LitElement, html, css, CSSResultGroup, PropertyValues } from 'lit';
import { property, customElement, state } from 'lit/decorators.js';
import {
  CardConfig,
  Condition,
  Schedule,
  ScheduleEntry,
  TConditionLogicType,
  TConditionMatchType,
  TRepeatType,
  Timeslot,
} from '../types';
import { DialogSelectConditionParams } from './dialog-select-condition';
import { mdiCheck, mdiCog, mdiDotsVertical, mdiPencil } from '@mdi/js';
import { computeStatesForEntity } from '../data/compute_states_for_entity';
import { computeEntityIcon } from '../data/format/compute_entity_icon';
import { computeEntityDisplay } from '../data/format/compute_entity_display';
import { formatIsoDate } from '../data/time/format_date';
import { stringToDate } from '../data/time/string_to_date';
import { computeDomain } from '../lib/entity';
import { validateSelectorValue } from '../data/selectors/validate_selector_value';
import { localize } from '../localize/localize';
import { HomeAssistant } from '../lib/types';
import { fireEvent } from '../lib/fire_event';
import { fetchTags } from '../data/store/fetch_tags';
import { SelectSelector } from '../lib/selector';
import { capitalizeFirstLetter } from '../lib/capitalize_first_letter';
import { asArray } from '../lib/as_array';
import { hassLocalize } from '../localize/hassLocalize';
import { formatSelectorDisplay } from '../data/selectors/format_selector_display';
import { isDefined } from '../lib/is_defined';
import { SUN_MATCH_TYPES, isSunMatchType, sunOffsetSelector, sunOffsetToMinutes } from '../data/sun_condition';
import {
  TIME_CONDITION_DOMAIN,
  TIME_MATCH_TYPES,
  isTimeMatchType,
  isValidTimeValue,
  normalizeTimeValue,
  timeSelector,
} from '../data/time_condition';
import {
  DATE_RANGE_CONDITION_DOMAIN,
  DATE_RANGE_MATCH_TYPES,
  DateRangeParts,
  composeDateRangeValue,
  dayOptions,
  daysInMonth,
  formatDateRangeDisplay,
  isDateRangeMatchType,
  isValidDateRangeValue,
  monthOptions,
  normalizeDateRangeValue,
  parseDateRangeValue,
} from '../data/date_range_condition';
import {
  NumericRangeParts,
  composeNumericRangeValue,
  formatNumericRangeDisplay,
  isNumericRangeMatchType,
  isValidNumericRangeValue,
  normalizeNumericRangeValue,
  parseNumericRangeValue,
} from '../data/numeric_range_condition';

import '../components/scheduler-collapsible-section';
import './dialog-select-condition';
import '../components/scheduler-settings-row';
import '../components/scheduler-combo-selector';

@customElement('scheduler-options-panel')
export class SchedulerOptionsPanel extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;
  @property({ attribute: false }) public config!: CardConfig;

  @state() schedule!: Schedule;
  @state() conditionIdx: number = -1;
  @state() selectedDomain?: string;
  @state() selectedEntity?: string;
  @state() selectedMatchType?: TConditionMatchType;
  @state() conditionValue?: string | number;
  // month/day parts of the date-range condition being edited, while it
  // is still incomplete (conditionValue only holds the composed
  // "MM-DD..MM-DD" value once all four parts are chosen)
  @state() dateRangeParts: DateRangeParts = {};
  // min/max parts of the numeric-range condition being edited, while
  // it is still incomplete or inverted (conditionValue only holds
  // the composed "min..max" value once both bounds are chosen and
  // min does not exceed max)
  @state() numericRangeParts: NumericRangeParts = {};
  @state() conditionValid: boolean = true;

  @state()
  startDate = '';

  @state()
  endDate = '';

  @property()
  tags: string[] = [];

  @state() customTagValue: string = '';

  async firstUpdated() {
    (await (window as any).loadCardHelpers()).importMoreInfoControl('input_datetime');

    this.startDate = this.schedule?.start_date || formatIsoDate(new Date());
    this.endDate = this.schedule?.end_date || formatIsoDate(new Date());

    const tagEntries = await fetchTags(this.hass!);
    const storedTags = tagEntries.map((e) => e.name);
    const configTags = [this.config.tags || []].flat();
    this.tags = [
      ...new Set([
        ...storedTags,
        ...configTags.filter((e) => !storedTags.includes(e) && !['none', 'disabled', 'enabled'].includes(e)),
      ]),
    ];
  }

  shouldUpdate(changedProps: PropertyValues): boolean {
    if (changedProps.get('schedule')) {
      this.dispatchEvent(new CustomEvent('change', { detail: { schedule: this.schedule } }));
    }
    return true;
  }

  render() {
    const tagSelector = <SelectSelector>{
      select: {
        options: this.tags,
        multiple: true,
        custom_value: true,
      },
    };

    return html`
      <div class="header first">
        <span>${localize('ui.panel.options.conditions.header', this.hass)}:</span>
        ${
          this.schedule.entries[0].slots[0].conditions.items.length
            ? html`
                <ha-dropdown
                  @wa-select=${this._conditionConfigOptionsClick}
                  @wa-after-hide=${(ev: Event) => {
                    ((ev.target as HTMLElement).firstElementChild as HTMLElement).blur();
                  }}
                  placement="bottom-end"
                >
                  <ha-icon-button slot="trigger" .path=${mdiCog}> </ha-icon-button>
                  <ha-dropdown-item
                    ?disabled=${this.schedule.entries[0].slots[0].conditions.items.length < 2}
                    value="or"
                  >
                    <ha-icon
                      icon="mdi:check"
                      style="${this.schedule.entries[0].slots[0].conditions.type == TConditionLogicType.Or ? '' : 'visibility: hidden'}"
                    ></ha-icon>
                    ${localize('ui.panel.options.conditions.options.logic_or', this.hass)}
                  </ha-dropdown-item>
                  <ha-dropdown-item
                    ?disabled=${this.schedule.entries[0].slots[0].conditions.items.length < 2}
                    value="and"
                  >
                    <ha-icon
                      icon="mdi:check"
                      style="${this.schedule.entries[0].slots[0].conditions.type == TConditionLogicType.And ? '' : 'visibility: hidden'}"
                    ></ha-icon>
                    ${localize('ui.panel.options.conditions.options.logic_and', this.hass)}
                  </ha-dropdown-item>
                  <ha-dropdown-item value="track_changes">
                    <ha-icon
                      icon="mdi:check"
                      style="${this.schedule.entries[0].slots[0].conditions.track_changes ? '' : 'visibility: hidden'}"
                    ></ha-icon>
                    ${localize('ui.panel.options.conditions.options.track_changes', this.hass)}
                  </ha-dropdown-item>
                </ha-dropdown>
              `
            : ''
        }
      </div>
      <scheduler-collapsible-group
        ?disabled=${!this.conditionValid}
        @openclose-changed=${this._updateActiveCondition}
        .openedItem=${this.conditionIdx}
      >
        ${this.renderConditions()}
      </scheduler-collapsible-group>

      <div>
        <ha-button appearance="plain" @click=${this._conditionAddClick}>
          <ha-icon slot="start" icon="mdi:plus"></ha-icon>
          ${localize('ui.panel.options.conditions.add_condition', this.hass)}
        </ha-button>
      </div>

      <span class="header">${localize('ui.panel.options.period.header', this.hass)}:</span>
      <div class="period">
        <div>
          <ha-checkbox ?checked=${typeof this.schedule.start_date === 'string'} @change=${this.toggleEnableDateRange}>
          </ha-checkbox>
        </div>
        <div>
          <span>${localize('ui.panel.options.period.start_date', this.hass)}</span>
        </div>
        <div class="input">
          <ha-date-input
            .locale=${this.hass.locale}
            value=${this.startDate}
            .label=${hassLocalize('ui.components.date-range-picker.start_date', this.hass)}
            @value-changed=${this._setStartDate}
            ?disabled=${!this.schedule.start_date}
          >
          </ha-date-input>
        </div>
        <div>
          <span>${localize('ui.panel.options.period.end_date', this.hass)}</span>
        </div>
        <div class="input">
          <ha-date-input
            .locale=${this.hass.locale}
            value=${this.endDate}
            .label=${hassLocalize('ui.components.date-range-picker.end_date', this.hass)}
            @value-changed=${this._setEndDate}
            ?disabled=${!this.schedule.end_date}
          >
          </ha-date-input>
        </div>
      </div>

      <span class="header">${hassLocalize('ui.common.name', this.hass)}:</span>
      <div class="period">
        <ha-input
          value=${this.schedule.name || ''}
          placeholder=${this.schedule.name ? '' : hassLocalize('ui.common.name', this.hass)}
          @input=${this.updateName}
        ></ha-input>
      </div>

      <span class="header">${localize('ui.panel.options.tags', this.hass)}:</span>
      <div>
        <scheduler-combo-selector
          .hass=${this.hass}
          .config=${tagSelector}
          .value=${this.schedule.tags || []}
          @value-changed=${this.tagsUpdated}
        >
        </scheduler-combo-selector>

        <ha-dropdown
          @wa-after-hide=${(ev: Event) => {
            ev.stopPropagation();
            ((ev.target as HTMLElement).querySelector('ha-button') as HTMLInputElement).blur();
          }}
          @click=${(ev: Event) => {
            ev.preventDefault();
            ev.stopImmediatePropagation();
          }}
          @wa-after-show=${(ev: Event) => {
            ((ev.target as HTMLElement).querySelector('ha-input') as HTMLInputElement).focus();
          }}
          placement="bottom-start"
        >
          <ha-button appearance="plain" slot="trigger">
            <ha-icon slot="start" icon="mdi:plus"></ha-icon>
            ${hassLocalize('ui.panel.config.tag.add_tag', this.hass)}
          </ha-button>

          <div style="display: flex; align-items: center; padding: 0px 2px 0px 8px">
            <ha-input
              .value=${this.customTagValue}
              .label=${hassLocalize('ui.panel.config.tag.add_tag', this.hass)}
              @input=${(ev: Event) => {
                this.customTagValue = (ev.currentTarget as any).value;
              }}
              @keydown=${(ev: KeyboardEvent) => {
                if (ev.key === 'Enter') this._customTagConfirmClick(ev);
              }}
              .placeholder=""
            ></ha-input>
            <ha-button appearance="plain" @click=${this._customTagConfirmClick}>
              ${hassLocalize('ui.common.ok', this.hass)}
            </ha-button>
          </div>
        </ha-dropdown>
      </div>

      <span class="header">${localize('ui.panel.options.repeat_type', this.hass)}:</span>
      <ha-button
        appearance="${this.schedule.repeat_type == TRepeatType.Repeat ? 'filled' : 'plain'}"
        variant="${this.schedule.repeat_type == TRepeatType.Repeat ? 'brand' : 'neutral'}"
        @click=${this.setRepeatType}
        value="${TRepeatType.Repeat}"
      >
        <ha-icon slot="start" icon="mdi:refresh"></ha-icon>
        ${hassLocalize('ui.components.calendar.event.repeat.label', this.hass)}
      </ha-button>
      <ha-button
        appearance="${this.schedule.repeat_type == TRepeatType.Pause ? 'filled' : 'plain'}"
        variant="${this.schedule.repeat_type == TRepeatType.Pause ? 'brand' : 'neutral'}"
        @click=${this.setRepeatType}
        value="${TRepeatType.Pause}"
      >
        <ha-icon slot="start" icon="mdi:stop"></ha-icon>
        ${hassLocalize('ui.dialogs.more_info_control.vacuum.stop', this.hass)}
      </ha-button>
      <ha-button
        appearance="${this.schedule.repeat_type == TRepeatType.Single ? 'filled' : 'plain'}"
        variant="${this.schedule.repeat_type == TRepeatType.Single ? 'brand' : 'neutral'}"
        @click=${this.setRepeatType}
        value="${TRepeatType.Single}"
      >
        <ha-icon slot="start" icon="mdi:trash-can-outline"></ha-icon>
        ${hassLocalize('ui.common.delete', this.hass)}
      </ha-button>
    `;
  }

  renderConditions() {
    let conditions: Partial<Condition>[] = this.schedule.entries[0].slots[0].conditions.items;
    if (this.conditionIdx == conditions.length) conditions = [...conditions, {}];

    return conditions.map((condition, i) => {
      const entityId =
        this.conditionIdx == i ? this.selectedEntity || condition.entity_id || '' : condition.entity_id || '';
      // time/date-range conditions have no entity; their synthetic
      // picker domain stands in for the entity domain
      const conditionDomain = isTimeMatchType(condition.match_type)
        ? TIME_CONDITION_DOMAIN
        : isDateRangeMatchType(condition.match_type)
          ? DATE_RANGE_CONDITION_DOMAIN
          : computeDomain(entityId);
      const domain = this.conditionIdx == i ? this.selectedDomain || conditionDomain : conditionDomain;
      const activeMatchType = this.conditionIdx == i ? this.selectedMatchType : condition.match_type;
      const selector = isTimeMatchType(activeMatchType)
        ? timeSelector()
        : isSunMatchType(activeMatchType)
          ? sunOffsetSelector()
          : computeStatesForEntity(entityId || domain, this.hass, this.config.customize);

      const matchTypes =
        domain == TIME_CONDITION_DOMAIN
          ? TIME_MATCH_TYPES
          : domain == DATE_RANGE_CONDITION_DOMAIN
            ? DATE_RANGE_MATCH_TYPES
            : domain == 'sun'
              ? [TConditionMatchType.Equal, TConditionMatchType.Unequal, ...SUN_MATCH_TYPES]
              : selector && selector.hasOwnProperty('number')
                ? [
                    TConditionMatchType.Above,
                    TConditionMatchType.Below,
                    TConditionMatchType.Between,
                    TConditionMatchType.NotBetween,
                  ]
                : [TConditionMatchType.Equal, TConditionMatchType.Unequal];

      const matchTypeIcons = {
        [TConditionMatchType.Equal]: 'mdi:equal',
        [TConditionMatchType.Unequal]: 'mdi:not-equal-variant',
        [TConditionMatchType.Above]: 'mdi:greater-than',
        [TConditionMatchType.Below]: 'mdi:less-than',
        [TConditionMatchType.Between]: 'mdi:arrow-collapse-horizontal',
        [TConditionMatchType.NotBetween]: 'mdi:arrow-expand-horizontal',
        [TConditionMatchType.BeforeSunrise]: 'mdi:weather-sunset-up',
        [TConditionMatchType.AfterSunrise]: 'mdi:weather-sunset-up',
        [TConditionMatchType.BeforeSunset]: 'mdi:weather-sunset-down',
        [TConditionMatchType.AfterSunset]: 'mdi:weather-sunset-down',
        [TConditionMatchType.BeforeTime]: 'mdi:clock-outline',
        [TConditionMatchType.AfterTime]: 'mdi:clock-outline',
        [TConditionMatchType.InDateRange]: 'mdi:calendar-range',
      };

      const matchTypeValue = {
        [TConditionMatchType.Equal]: 'ui.panel.options.conditions.types.equal_to',
        [TConditionMatchType.Unequal]: 'ui.panel.options.conditions.types.unequal_to',
        [TConditionMatchType.Above]: 'ui.panel.options.conditions.types.above',
        [TConditionMatchType.Below]: 'ui.panel.options.conditions.types.below',
        [TConditionMatchType.Between]: 'ui.panel.options.conditions.types.between',
        [TConditionMatchType.NotBetween]: 'ui.panel.options.conditions.types.not_between',
        [TConditionMatchType.BeforeSunrise]: 'ui.panel.options.conditions.types.before_sunrise',
        [TConditionMatchType.AfterSunrise]: 'ui.panel.options.conditions.types.after_sunrise',
        [TConditionMatchType.BeforeSunset]: 'ui.panel.options.conditions.types.before_sunset',
        [TConditionMatchType.AfterSunset]: 'ui.panel.options.conditions.types.after_sunset',
        [TConditionMatchType.BeforeTime]: 'ui.panel.options.conditions.types.before_time',
        [TConditionMatchType.AfterTime]: 'ui.panel.options.conditions.types.after_time',
        [TConditionMatchType.InDateRange]: 'ui.panel.options.conditions.types.in_date_range',
      };

      if (this.conditionIdx === i && !this.selectedMatchType) this.selectedMatchType = matchTypes[0];

      const displayValue = isDateRangeMatchType(condition.match_type)
        ? formatDateRangeDisplay(condition.value, this.hass.locale?.language)
        : isNumericRangeMatchType(condition.match_type)
          ? formatNumericRangeDisplay(condition.value, (bound) =>
              String(formatSelectorDisplay(bound, selector, this.hass) ?? bound)
            )
          : (formatSelectorDisplay(
              isSunMatchType(condition.match_type) ? sunOffsetToMinutes(condition.value) : condition.value,
              selector,
              this.hass
            ) ?? '');

      return html`
        <scheduler-collapsible-section idx="${i}">
          <div slot="header">
            ${
              (condition.entity_id ||
                isTimeMatchType(condition.match_type) ||
                isDateRangeMatchType(condition.match_type)) &&
              condition.value !== undefined
                ? html`
                    <ha-icon
                      slot="icon"
                      icon="${isTimeMatchType(condition.match_type) ? 'mdi:clock-outline' : isDateRangeMatchType(condition.match_type) ? 'mdi:calendar-range' : computeEntityIcon(condition.entity_id!, this.config.customize, this.hass)}"
                    ></ha-icon>
                    ${capitalizeFirstLetter(localize(matchTypeValue[condition.match_type!], this.hass, ['{entity}', '{value}'], [condition.entity_id ? computeEntityDisplay(condition.entity_id, this.hass, this.config.customize) || '' : '', displayValue]))}
                  `
                : localize('ui.panel.options.conditions.add_condition', this.hass)
            }
          </div>
          <ha-dropdown
            slot="contextMenu"
            @wa-select=${(ev: CustomEvent) => this._conditionItemOptionsClick(ev, i)}
            ?disabled=${!this.conditionValid && this.conditionIdx !== i && this.conditionIdx != -1}
            placement="bottom-end"
          >
            <ha-icon-button
              slot="trigger"
              .path=${mdiDotsVertical}
              ?disabled=${!this.conditionValid && this.conditionIdx !== i && this.conditionIdx != -1}
            >
            </ha-icon-button>
            <ha-dropdown-item value="change_type">
              <ha-icon icon="mdi:pencil"></ha-icon>
              ${hassLocalize('ui.panel.lovelace.editor.card.conditional.change_type', this.hass)}
            </ha-dropdown-item>
            <ha-dropdown-item variant="danger" value="delete">
              <ha-icon icon="mdi:delete"></ha-icon>
              ${hassLocalize('ui.common.delete', this.hass)}
            </ha-dropdown-item>
          </ha-dropdown>

          <div slot="content">
            ${
              domain == TIME_CONDITION_DOMAIN || domain == DATE_RANGE_CONDITION_DOMAIN
                ? ''
                : html`
                    <scheduler-settings-row>
                      <span slot="heading">
                        ${hassLocalize('ui.components.selectors.selector.types.entity', this.hass)}
                      </span>
                      <scheduler-entity-picker
                        .hass=${this.hass}
                        .config=${this.config}
                        .domain=${domain}
                        @value-changed=${this._selectEntity}
                        .value=${this.conditionIdx == i ? asArray(this.selectedEntity) : asArray(condition.entity_id)}
                        ?multiple=${false}
                      >
                      </scheduler-entity-picker>
                    </scheduler-settings-row>
                  `
            }

            <scheduler-settings-row>
              <span slot="heading">
                ${capitalizeFirstLetter(localize(matchTypeValue[this.conditionIdx == i ? this.selectedMatchType! : condition.match_type!], this.hass, ['{entity}', '{value}'], ['', '']))}
                <ha-dropdown
                  @wa-select=${this._selectMatchType}
                  @wa-after-hide=${(ev: Event) => {
                    ((ev.target as HTMLElement).firstElementChild as HTMLElement).blur();
                  }}
                >
                  <ha-icon-button slot="trigger" .path=${mdiPencil}> </ha-icon-button>
                  ${matchTypes.map(
                    (e) => html`
                      <ha-dropdown-item
                        ?noninteractive=${this.conditionIdx == i ? this.selectedMatchType == e : condition.match_type == e}
                        value="${e}"
                      >
                        <ha-icon icon="${matchTypeIcons[e]}"></ha-icon>
                        ${capitalizeFirstLetter(localize(matchTypeValue[e], this.hass, ['{entity}', '{value}'], ['', '']))}
                      </ha-dropdown-item>
                    `
                  )}
                </ha-dropdown>
              </span>
              ${
                domain == DATE_RANGE_CONDITION_DOMAIN
                  ? this._renderDateRangeEditor(
                      this.conditionIdx == i ? this.dateRangeParts : parseDateRangeValue(condition.value) || {}
                    )
                  : isNumericRangeMatchType(activeMatchType)
                    ? this._renderNumericRangeEditor(
                        this.conditionIdx == i ? this.numericRangeParts : parseNumericRangeValue(condition.value) || {},
                        selector
                      )
                    : html`
                        <scheduler-combo-selector
                          .hass=${this.hass}
                          .config=${selector}
                          .value=${this.conditionIdx == i ? this.conditionValue : isSunMatchType(condition.match_type) ? sunOffsetToMinutes(condition.value) : condition.value}
                          @value-changed=${this._conditionValueChanged}
                        >
                        </scheduler-combo-selector>
                      `
              }
            </scheduler-settings-row>
          </div>
        </scheduler-collapsible-section>
      `;
    });
  }

  _renderDateRangeEditor(parts: DateRangeParts) {
    const language = this.hass.locale?.language;
    const monthSelector = { select: { options: monthOptions(language) } };
    const renderRow = (labelKey: string, monthPart: 'startMonth' | 'endMonth', dayPart: 'startDay' | 'endDay') => html`
      <div class="date-range-row">
        <span class="date-range-label">${localize(labelKey, this.hass)}</span>
        <scheduler-combo-selector
          class="date-range-month"
          .hass=${this.hass}
          .config=${monthSelector}
          .value=${parts[monthPart] ? String(parts[monthPart]) : undefined}
          @value-changed=${(ev: CustomEvent) => this._dateRangePartChanged(monthPart, ev)}
        >
        </scheduler-combo-selector>
        <scheduler-combo-selector
          class="date-range-day"
          .hass=${this.hass}
          .config=${{ select: { options: dayOptions(parts[monthPart]) } }}
          .value=${parts[dayPart] ? String(parts[dayPart]) : undefined}
          @value-changed=${(ev: CustomEvent) => this._dateRangePartChanged(dayPart, ev)}
        >
        </scheduler-combo-selector>
      </div>
    `;
    return html`
      <div class="date-range">
        ${renderRow('ui.panel.options.conditions.date_from', 'startMonth', 'startDay')}
        ${renderRow('ui.panel.options.conditions.date_to', 'endMonth', 'endDay')}
      </div>
    `;
  }

  _dateRangePartChanged(part: keyof DateRangeParts, ev: CustomEvent) {
    const value = ev.detail.value ? Number(ev.detail.value) : undefined;
    const parts: DateRangeParts = { ...this.dateRangeParts, [part]: value };
    // keep the day within the chosen month (Feb allows 29)
    if (part == 'startMonth' && parts.startDay)
      parts.startDay = Math.min(parts.startDay, daysInMonth(parts.startMonth));
    if (part == 'endMonth' && parts.endDay) parts.endDay = Math.min(parts.endDay, daysInMonth(parts.endMonth));
    this.dateRangeParts = parts;
    this.conditionValue = composeDateRangeValue(parts);
    this._validateCondition();
  }

  _renderNumericRangeEditor(parts: NumericRangeParts, selector: any) {
    // box inputs for both bounds, even when the entity selector is a
    // slider: a slider would visually default to its minimum, which
    // would look like a pre-filled bound the user never chose. The
    // entity selector min/max/step/unit still apply to each bound.
    const boundSelector =
      selector && selector.hasOwnProperty('number') ? { number: { ...selector.number, mode: 'box' } } : selector;
    const renderRow = (labelKey: string, part: 'min' | 'max') => html`
      <div class="numeric-range-row">
        <span class="numeric-range-label">${localize(labelKey, this.hass)}</span>
        <scheduler-combo-selector
          class="numeric-range-bound"
          .hass=${this.hass}
          .config=${boundSelector}
          .value=${parts[part]}
          @value-changed=${(ev: CustomEvent) => this._numericRangePartChanged(part, ev)}
        >
        </scheduler-combo-selector>
      </div>
    `;
    return html`
      <div class="numeric-range">
        ${renderRow('ui.panel.options.conditions.numeric_min', 'min')}
        ${renderRow('ui.panel.options.conditions.numeric_max', 'max')}
      </div>
    `;
  }

  _numericRangePartChanged(part: keyof NumericRangeParts, ev: CustomEvent) {
    const raw = ev.detail.value;
    const value = raw === undefined || raw === null || raw === '' || isNaN(Number(raw)) ? undefined : Number(raw);
    const parts: NumericRangeParts = { ...this.numericRangeParts, [part]: value };
    this.numericRangeParts = parts;
    // undefined while a bound is missing or min exceeds max: the
    // condition stays invalid instead of swapping the bounds
    this.conditionValue = composeNumericRangeValue(parts);
    this._validateCondition();
  }

  _updateActiveCondition(ev: CustomEvent) {
    const idx = ev.detail.item;
    if (idx < 0) {
      this.conditionIdx = -1;
      return;
    }
    if (idx === this.conditionIdx) return;
    this.conditionIdx = idx;
    const condition = this.schedule.entries[0].slots[0].conditions.items[idx];
    if (condition)
      this.selectedDomain = isTimeMatchType(condition.match_type)
        ? TIME_CONDITION_DOMAIN
        : isDateRangeMatchType(condition.match_type)
          ? DATE_RANGE_CONDITION_DOMAIN
          : computeDomain(condition.entity_id || '');
    this.selectedEntity = condition ? condition.entity_id : undefined;
    this.selectedMatchType = condition ? condition.match_type : undefined;
    this.conditionValue = condition
      ? isSunMatchType(condition.match_type)
        ? sunOffsetToMinutes(condition.value)
        : condition.value
      : undefined;
    this.dateRangeParts =
      condition && isDateRangeMatchType(condition.match_type) ? parseDateRangeValue(condition.value) || {} : {};
    this.numericRangeParts =
      condition && isNumericRangeMatchType(condition.match_type) ? parseNumericRangeValue(condition.value) || {} : {};
  }

  _conditionItemOptionsClick(ev: CustomEvent, idx: number) {
    const option: 'change_type' | 'delete' = ev.detail.item.value;
    switch (option) {
      case 'change_type':
        this._showConditionDialog(ev).then((res) => {
          if (!res) return;
          this.conditionIdx = idx;
          this.selectedDomain = res;
          this.selectedEntity = undefined;
          this.selectedMatchType = undefined;
          this.conditionValue = undefined;
          this.dateRangeParts = {};
          this.numericRangeParts = {};
          this.conditionValid = false;
        });
        break;
      case 'delete':
        const conditions: Condition[] = this.schedule.entries[0].slots[0].conditions.items.filter((_e, i) => i !== idx);
        const updateSlots = (e: Timeslot) => Object.assign(e, { conditions: { ...e.conditions, items: conditions } });
        const updateEntries = (e: ScheduleEntry) => Object.assign(e, { slots: e.slots.map(updateSlots) });
        this.schedule = { ...this.schedule, entries: this.schedule.entries.map(updateEntries) };
        if (idx === this.conditionIdx) this.conditionIdx = -1;
        else if (this.conditionIdx !== undefined && idx < this.conditionIdx) this.conditionIdx = this.conditionIdx - 1;
        this.conditionValid = true;
        break;
    }
  }

  _selectMatchType(ev: CustomEvent) {
    const value: TConditionMatchType = ev.detail.item.value;
    if (isNumericRangeMatchType(value) != isNumericRangeMatchType(this.selectedMatchType)) {
      // Numeric-range conditions take a user-chosen "min..max" range;
      // above/below take a single number. Seed one bound from the
      // single value (above -> min, below -> max) and back, instead
      // of discarding what the user already entered. Between and
      // not_between share the same range, so switching between them
      // keeps it as is.
      if (isNumericRangeMatchType(value)) {
        const single =
          this.conditionValue !== undefined && !isNaN(Number(this.conditionValue))
            ? Number(this.conditionValue)
            : undefined;
        this.numericRangeParts =
          single === undefined
            ? {}
            : this.selectedMatchType == TConditionMatchType.Below
              ? { max: single }
              : { min: single };
        this.conditionValue = composeNumericRangeValue(this.numericRangeParts);
      } else {
        const parts = parseNumericRangeValue(this.conditionValue) || this.numericRangeParts;
        this.conditionValue =
          value == TConditionMatchType.Below ? parts.max : value == TConditionMatchType.Above ? parts.min : undefined;
        this.numericRangeParts = {};
      }
    } else if (isDateRangeMatchType(value) != isDateRangeMatchType(this.selectedMatchType)) {
      // Date-range conditions take a user-chosen recurring month/day range.
      this.dateRangeParts = isDateRangeMatchType(value) ? parseDateRangeValue(this.conditionValue) || {} : {};
      this.conditionValue = isDateRangeMatchType(value)
        ? isValidDateRangeValue(this.conditionValue)
          ? normalizeDateRangeValue(String(this.conditionValue))
          : undefined
        : undefined;
    } else if (isTimeMatchType(value) != isTimeMatchType(this.selectedMatchType)) {
      // Time conditions take a user-chosen time of day ("HH:MM").
      this.conditionValue = isTimeMatchType(value)
        ? isValidTimeValue(this.conditionValue)
          ? this.conditionValue
          : undefined
        : undefined;
    } else if (isSunMatchType(value) != isSunMatchType(this.selectedMatchType)) {
      // Sun conditions take a user-chosen offset in minutes; state conditions take a state.
      this.conditionValue = isSunMatchType(value) ? sunOffsetToMinutes(this.conditionValue) : undefined;
    }
    this.selectedMatchType = value;
    this._validateCondition();
  }

  _conditionValueChanged(ev: CustomEvent) {
    this.conditionValue = ev.detail.value;
    this._validateCondition();
  }

  async _showConditionDialog(ev: Event) {
    return new Promise<string | null>((resolve) => {
      const params: DialogSelectConditionParams = {
        cancel: () => resolve(null),
        confirm: (out: string) => resolve(out),
        domain: undefined,
        cardConfig: this.config,
      };

      fireEvent(ev.target as HTMLElement, 'show-dialog', {
        dialogTag: 'dialog-select-condition',
        dialogImport: () => import('./dialog-select-condition'),
        dialogParams: params,
      });
    });
  }

  _selectEntity(ev: CustomEvent) {
    const entity = ev.detail.value as string[] | undefined;
    this.selectedEntity = entity ? entity.pop() : undefined;
    if (this.selectedEntity) {
      const selector = computeStatesForEntity(this.selectedEntity, this.hass, this.config.customize);
      const matchTypes =
        computeDomain(this.selectedEntity) == 'sun'
          ? [TConditionMatchType.Equal, TConditionMatchType.Unequal, ...SUN_MATCH_TYPES]
          : selector && selector.hasOwnProperty('number')
            ? [
                TConditionMatchType.Above,
                TConditionMatchType.Below,
                TConditionMatchType.Between,
                TConditionMatchType.NotBetween,
              ]
            : [TConditionMatchType.Equal, TConditionMatchType.Unequal];
      if (!this.selectedMatchType || !matchTypes.includes(this.selectedMatchType)) {
        if (isNumericRangeMatchType(this.selectedMatchType)) {
          // the "min..max" value means nothing for the new entity type
          this.conditionValue = undefined;
          this.numericRangeParts = {};
        }
        this.selectedMatchType = matchTypes[0];
      }
    }
    this._validateCondition();
  }

  _validateCondition() {
    this.conditionValid = false;
    if (!isDefined(this.conditionValue) || !this.selectedMatchType || this.conditionIdx === undefined) return;
    let condition: Condition;
    if (isDateRangeMatchType(this.selectedMatchType)) {
      // Date-range conditions have no entity: store only match_type and
      // the user-chosen recurring "MM-DD..MM-DD" range.
      const value = composeDateRangeValue(this.dateRangeParts) || this.conditionValue;
      if (!isValidDateRangeValue(value)) return;
      condition = {
        match_type: this.selectedMatchType,
        value: normalizeDateRangeValue(String(value)),
      };
    } else if (isTimeMatchType(this.selectedMatchType)) {
      // Time conditions have no entity: store only match_type and the
      // user-chosen time of day, no placeholder entity_id.
      if (!isValidTimeValue(this.conditionValue)) return;
      condition = {
        match_type: this.selectedMatchType,
        value: normalizeTimeValue(String(this.conditionValue)),
      };
    } else {
      if (!this.selectedEntity) return;
      const selector = isSunMatchType(this.selectedMatchType)
        ? sunOffsetSelector()
        : computeStatesForEntity(this.selectedEntity, this.hass, this.config.customize);
      if (isNumericRangeMatchType(this.selectedMatchType)) {
        // both bounds are user-chosen; incomplete or inverted
        // (min > max) ranges stay invalid, bounds are never swapped
        const value = composeNumericRangeValue(this.numericRangeParts) || this.conditionValue;
        if (!isValidNumericRangeValue(value)) return;
        const parts = parseNumericRangeValue(value)!;
        if (!validateSelectorValue(parts.min, selector) || !validateSelectorValue(parts.max, selector)) return;
        condition = {
          entity_id: this.selectedEntity,
          match_type: this.selectedMatchType,
          value: normalizeNumericRangeValue(String(value)),
          attribute: 'state',
        };
      } else {
        if (!validateSelectorValue(this.conditionValue, selector)) return;
        condition = {
          entity_id: this.selectedEntity,
          match_type: this.selectedMatchType,
          value: this.conditionValue,
          attribute: 'state',
        };
      }
    }
    this.conditionValid = true;
    const conditions: Condition[] = Object.assign(this.schedule.entries[0].slots[0].conditions.items, {
      [this.conditionIdx]: condition,
    });

    const updateSlots = (e: Timeslot) => Object.assign(e, { conditions: { ...e.conditions, items: conditions } });
    const updateEntries = (e: ScheduleEntry) => Object.assign(e, { slots: e.slots.map(updateSlots) });
    this.schedule = { ...this.schedule, entries: this.schedule.entries.map(updateEntries) };
  }

  _conditionAddClick(ev: Event) {
    this._showConditionDialog(ev).then((res) => {
      if (!res) return;
      this.conditionIdx = this.schedule.entries[0].slots[0].conditions.items.length;
      this.selectedDomain = res;
      this.selectedEntity = undefined;
      this.selectedMatchType = undefined;
      this.conditionValue = undefined;
      this.dateRangeParts = {};
      this.numericRangeParts = {};
      this.conditionValid = false;
    });
  }

  _conditionConfigOptionsClick(ev: CustomEvent) {
    let conditionConfig = { ...this.schedule.entries[0].slots[0].conditions };
    const option: 'and' | 'or' | 'track_changes' = ev.detail.item.value;
    switch (option) {
      case 'or':
        if (conditionConfig.type == TConditionLogicType.Or) return;
        conditionConfig = { ...conditionConfig, type: TConditionLogicType.Or };
        break;
      case 'and':
        if (conditionConfig.type == TConditionLogicType.And) return;
        conditionConfig = { ...conditionConfig, type: TConditionLogicType.And };
        break;
      case 'track_changes':
        const newValue = !this.schedule.entries[0].slots[0].conditions.track_changes;
        conditionConfig = { ...conditionConfig, track_changes: newValue };
        break;
    }
    const updateSlots = (e: Timeslot) => Object.assign(e, { conditions: conditionConfig });
    const updateEntries = (e: ScheduleEntry) => Object.assign(e, { slots: e.slots.map(updateSlots) });
    this.schedule = { ...this.schedule, entries: this.schedule.entries.map(updateEntries) };
  }

  private _setStartDate(ev: CustomEvent) {
    const value = String(ev.detail.value);
    if (!value) return;
    const startDate = stringToDate(value);
    const endDate = stringToDate(this.endDate);
    if (startDate > endDate) {
      this.schedule = { ...this.schedule, end_date: value };
      this.endDate = value;
    }

    this.schedule = { ...this.schedule, start_date: value };
    this.startDate = value;
  }

  private _setEndDate(ev: CustomEvent) {
    const value = String(ev.detail.value);
    if (!value) return;
    const startDate = stringToDate(this.startDate);
    const endDate = stringToDate(value);
    if (startDate > endDate) {
      this.schedule = { ...this.schedule, start_date: value };
      this.startDate = value;
    }

    this.schedule = { ...this.schedule, end_date: value };
    this.endDate = value;
  }

  toggleEnableDateRange(ev: Event) {
    const checked = (ev.target as HTMLInputElement).checked;
    this.schedule = {
      ...this.schedule!,
      start_date: checked ? this.startDate : undefined,
      end_date: checked ? this.endDate : undefined,
      repeat_type: checked
        ? this.schedule!.repeat_type == TRepeatType.Repeat
          ? TRepeatType.Pause
          : this.schedule!.repeat_type
        : this.schedule!.repeat_type == TRepeatType.Pause
          ? TRepeatType.Repeat
          : this.schedule!.repeat_type,
    };
  }

  updateName(ev: InputEvent) {
    const value = (ev.target as HTMLInputElement).value;
    this.schedule = { ...this.schedule, name: value.trim() };
  }

  tagsUpdated(ev: CustomEvent) {
    let value = ev.detail.value as string[];
    value = value.map((e) => e.trim());
    value = value.filter((e) => !['none', 'disabled', 'enabled'].includes(e));
    this.schedule = { ...this.schedule, tags: value };
  }

  _customTagConfirmClick(ev: Event) {
    let target = ev.target as HTMLElement;
    target = target.parentElement as HTMLElement;
    target = target.parentElement as HTMLElement;
    const triggerBtn = target.querySelector('ha-button') as HTMLInputElement;
    triggerBtn.click();
    ev.preventDefault();

    const value = String(this.customTagValue).trim();
    if (value.length) {
      let tags = this.schedule.tags || [];
      tags = [...new Set([...tags, value])];
      tags = tags.filter((e) => !['none', 'disabled', 'enabled'].includes(e));
      this.schedule = { ...this.schedule, tags: tags };
    }
    this.customTagValue = '';
  }

  setRepeatType(ev: Event) {
    const value = (ev.target as HTMLElement).getAttribute('value') as TRepeatType;
    this.schedule = { ...this.schedule, repeat_type: value };
  }

  static get styles(): CSSResultGroup {
    return css`
      ha-icon-button {
        align-self: center;
      }
      ha-dropdown-item[disabled] ha-icon {
        color: var(--disabled-text-color);
      }
      ha-dropdown-item[noninteractive] {
        background-color: rgba(var(--rgb-primary-color), 0.12);
        color: var(--sidebar-selected-text-color);
      }
      ha-dropdown-item[noninteractive] ha-icon {
        color: var(--sidebar-selected-text-color);
      }
      div.period {
        display: flex;
        width: 100%;
        flex-direction: row;
        align-items: center;
        gap: 5px;
      }
      div.period > div {
        display: flex;
      }
      div.period > div.input {
        position: relative;
        overflow: hidden;
        flex: 1;
      }
      ha-date-input,
      ha-input {
        width: 100%;
      }
      .header {
        display: flex;
        margin-top: 5px;
        width: 100%;
        align-items: center;
      }
      .header.first {
        margin-top: 0px;
        padding-bottom: 4px;
        align-items: flex-end;
        justify-content: space-between;
      }
      .header > * {
        display: flex;
      }
      .date-range {
        display: flex;
        flex-direction: column;
        gap: 4px;
        width: 100%;
      }
      .date-range-row {
        display: flex;
        align-items: center;
        gap: 4px;
      }
      .date-range-label {
        min-width: 36px;
      }
      .date-range-month {
        flex: 2;
        min-width: 0;
      }
      .date-range-day {
        flex: 1;
        min-width: 0;
      }
      .numeric-range {
        display: flex;
        flex-direction: column;
        gap: 4px;
        width: 100%;
      }
      .numeric-range-row {
        display: flex;
        align-items: center;
        gap: 4px;
      }
      .numeric-range-label {
        min-width: 52px;
      }
      .numeric-range-bound {
        flex: 1;
        min-width: 0;
      }
      .header ha-dropdown {
        margin-bottom: -10px;
      }
    `;
  }
}
