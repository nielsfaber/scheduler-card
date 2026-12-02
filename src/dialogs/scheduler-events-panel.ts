import { mdiDelete } from '@mdi/js';
import { CSSResultGroup, LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators';
import {
  Action,
  CardConfig,
  ConditionConfig,
  EditorMode,
  Schedule,
  ScheduleEntry,
  TConditionLogicType,
  Time,
} from '../types';
import { actionConfig } from '../data/actions/action_config';
import { computeDomain } from '../lib/entity';
import { HomeAssistant } from '../lib/types';
import { localize } from '../localize/localize';
import { formatActionDisplay } from '../data/format/format_action_display';
import { computeActionIcon } from '../data/format/compute_action_icon';
import { fireEvent } from '../lib/fire_event';
import { useAmPm } from '../lib/use_am_pm';
import { hassLocalize } from '../localize/hassLocalize';
import { computeEntityDisplay } from '../data/format/compute_entity_display';
import { capitalizeFirstLetter } from '../lib/capitalize_first_letter';
import { formatFieldDisplay } from '../data/format/format_field_display';
import { selectorConfig } from '../data/selectors/selector_config';
import { isSupportedSelector } from '../data/selectors/is_supported_selector';
import {
  eventsToScheme,
  schemeToEvents,
  Event as ScheduleEvent,
  compareTime,
} from '../data/schedule/events_conversion';
import { DEFAULT_TIME_STEP } from '../const';
import { timeToString } from '../data/time/time_to_string';
import { entityIncludedByConfig } from '../data/actions/entity_included_by_config';
import { DialogSelectActionParams } from './dialog-select-action';

import '../components/scheduler-time-picker';
import '../components/scheduler-entity-picker';
import '../components/scheduler-settings-row';
import '../components/scheduler-collapsible-section';
import '../components/scheduler-combo-selector';

@customElement('scheduler-events-panel')
export class SchedulerEventsPanel extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;
  @property({ attribute: false }) public config!: CardConfig;
  @property({ attribute: false }) schedule!: Schedule;

  /** Entities selected for every action in this events schedule. */
  @state() private _selectedEntities: string[] = [];

  /** The events derived from the current schedule's timeslots */
  @state() private _events: ScheduleEvent[] = [];

  shouldUpdate(changedProps: Map<string, unknown>) {
    if (changedProps.has('schedule')) {
      this._syncEventsFromSchedule();
    }
    return true;
  }

  /** Convert the internal scheme to events for display. */
  private _syncEventsFromSchedule() {
    if (!this.schedule || !this.schedule.entries || this.schedule.entries.length === 0) {
      this._events = [];
      return;
    }
    const slots = this.schedule.entries[0]?.slots || [];
    if (slots.length === 0) {
      this._events = [];
      return;
    }
    this._events = schemeToEvents(slots);
  }

  /** Convert current events back to scheme and update schedule. */
  private _applyEvents(events: ScheduleEvent[]) {
    if (!this.schedule || !this.schedule.entries || this.schedule.entries.length === 0) return;

    const conditions = this.schedule.entries[0]?.slots[0]?.conditions || {
      type: TConditionLogicType.Or,
      items: [],
      track_changes: false,
    };

    const slots = eventsToScheme(events, conditions);

    // Assign conditions to all generated slots
    slots.forEach((slot) => {
      slot.conditions = conditions;
    });

    const entry: ScheduleEntry = {
      ...this.schedule.entries[0],
      slots,
    };

    this.schedule = {
      ...this.schedule,
      entries: [entry, ...this.schedule.entries.slice(1)],
    };
    this._events = schemeToEvents(slots);
    this.dispatchEvent(new CustomEvent('schedule-changed', { detail: { schedule: this.schedule } }));
  }

  /** Find all entity_ids used in the schedule across all events. */
  private _getSelectedEntities(): string[] {
    for (const ev of this._events) {
      const ids = ev.action.target?.entity_id;
      if (ids) {
        return Array.isArray(ids) ? ids : [ids];
      }
    }
    const configured = this._selectedEntities.length
      ? this._selectedEntities
      : this.config.default_entity
        ? [this.config.default_entity]
        : this.config.include?.length === 1
          ? [this.config.include[0]]
          : [];
    return configured.filter(
      (entityId) => this.hass.states[entityId] && entityIncludedByConfig(entityId, this.config)
    );
  }

  private _getPrimaryEntity(): string | undefined {
    return this._getSelectedEntities()[0];
  }

  render() {
    const selectedEntities = this._getSelectedEntities();
    const primaryEntity = selectedEntities[0];
    const includeMultipleEntities = (this.config.include?.length || 0) > 1;
    const isLocked =
      !!this.config.lock_entity &&
      selectedEntities.length === 1 &&
      primaryEntity === this.config.default_entity &&
      !includeMultipleEntities;

    return html`
      <div class="events-editor">
        <div class="events-header">
          <div class="entity-info">
            ${
              isLocked
                ? html`
                    <div class="entity-display">
                      <state-badge
                        .hass=${this.hass}
                        .stateObj=${this.hass.states[primaryEntity]}
                        slot="start"
                      ></state-badge>
                      <span>${computeEntityDisplay(primaryEntity, this.hass, this.config.customize)}</span>
                      ${
                        isLocked
                          ? html`<span class="locked-badge"
                              >${localize('ui.panel.editor.locked_entity', this.hass)}</span
                            >`
                          : nothing
                      }
                    </div>
                  `
                : html`
                    <scheduler-entity-picker
                      .hass=${this.hass}
                      .config=${this.config}
                      .value=${selectedEntities}
                      ?multiple=${true}
                      @value-changed=${this._selectEntities}
                    >
                    </scheduler-entity-picker>
                  `
            }
          </div>
        </div>

        <div class="events-list">
          ${
            this._events.length === 0
              ? html` <div class="no-events">${localize('ui.panel.editor.add_action', this.hass)}</div> `
              : this._events.map((ev, idx) => this._renderEventRow(ev, idx))
          }
        </div>

        <div class="add-event">
          <ha-button appearance="plain" @click=${(e: Event) => this._showActionDialog(e)} ?disabled=${!primaryEntity}>
            <ha-icon slot="start" icon="mdi:plus"></ha-icon>
            ${localize('ui.panel.editor.add_action', this.hass)}
          </ha-button>
          <ha-button appearance="plain" @click=${this._showTimeline}>
            ${localize('ui.panel.editor.toggle_scheme_mode', this.hass)}
          </ha-button>
        </div>
      </div>
    `;
  }

  private _showTimeline() {
    this.dispatchEvent(new CustomEvent('setViewMode', { detail: EditorMode.Scheme }));
  }

  private _renderEventRow(eventItem: ScheduleEvent, idx: number) {
    const action = eventItem.action;
    const config = actionConfig(action, this.config.customize, this.hass);

    const fields = Object.keys(config?.fields || {}).filter((e) =>
      isSupportedSelector(action, e, this.hass!, this.config.customize)
    );

    return html`
      <div class="event-row">
        <div class="event-header-row">
          <div class="event-time">
            <scheduler-time-picker
              .hass=${this.hass}
              .time=${eventItem.time}
              @value-changed=${(e: CustomEvent) => this._updateEventTime(idx, e.detail.value)}
              ?useAmPm=${useAmPm(this.hass.locale)}
              .stepSize=${this.config.time_step || DEFAULT_TIME_STEP}
              large
            >
            </scheduler-time-picker>
          </div>

          <div class="event-actions">
            <ha-icon-button
              .path=${mdiDelete}
              @click=${() => this._removeEvent(idx)}
              .label=${hassLocalize('ui.common.delete', this.hass)}
            >
            </ha-icon-button>
          </div>
        </div>

        <div class="event-action-row">
          <ha-button appearance="plain" @click=${(e: Event) => this._showActionDialog(e, idx)}>
            <ha-icon slot="start" icon="${computeActionIcon(action, this.config.customize)}"></ha-icon>
            ${capitalizeFirstLetter(formatActionDisplay(action, this.hass, this.config.customize, false, true))}
          </ha-button>
        </div>

        ${
          fields.length > 0
            ? html`
                <scheduler-collapsible-section @open-close=${this._toggleActionParameters}>
                  <div slot="header">
                    <ha-icon slot="icon" icon="mdi:tune"></ha-icon>
                    <span>${localize('ui.panel.editor.action_parameters', this.hass)}</span>
                  </div>
                  <div slot="content">
                    ${fields.map(
                      (field) => html`
                        <scheduler-settings-row>
                          <span slot="heading">
                            ${formatFieldDisplay(action, field, this.hass, this.config.customize)}
                          </span>
                          <scheduler-combo-selector
                            .hass=${this.hass}
                            .config=${selectorConfig(
                              action.service,
                              action.target?.entity_id,
                              field,
                              this.hass!,
                              this.config.customize
                            )}
                            .value=${
                              Object.keys(action.service_data).includes(field) ? action.service_data[field] : undefined
                            }
                            @value-changed=${(e: CustomEvent) => this._updateEventField(idx, field, e.detail.value)}
                          >
                          </scheduler-combo-selector>
                        </scheduler-settings-row>
                      `
                    )}
                  </div>
                </scheduler-collapsible-section>
              `
            : nothing
        }
      </div>
    `;
  }

  private _toggleActionParameters(event: CustomEvent): void {
    const section = event.currentTarget;
    if (section instanceof HTMLElement) section.toggleAttribute('expanded');
  }

  private _selectEntities(ev: CustomEvent) {
    const entityIds = (ev.detail.value as string[] | undefined) || [];
    this._selectedEntities = entityIds;

    const updatedEvents = this._events.map((ev) => ({
      ...ev,
      action: {
        ...ev.action,
        target: entityIds.length
          ? { entity_id: entityIds.length === 1 ? entityIds[0] : entityIds }
          : undefined,
      },
    }));
    this._applyEvents(updatedEvents);
  }

  private _updateEventTime(idx: number, newTime: Time) {
    const timeStr = timeToString({ ...newTime });
    const updatedEvents = [...this._events];
    updatedEvents[idx] = { ...updatedEvents[idx], time: timeStr };

    // Sort events chronologically
    updatedEvents.sort((a, b) => compareTime(a.time, b.time));

    this._applyEvents(updatedEvents);
  }

  private _updateEventField(idx: number, field: string, value: any) {
    const updatedEvents = [...this._events];
    const action = { ...updatedEvents[idx].action };
    if (value !== undefined) {
      action.service_data = { ...action.service_data, [field]: value };
    } else {
      const { [field]: _removed, ...rest } = action.service_data;
      action.service_data = rest;
    }
    updatedEvents[idx] = { ...updatedEvents[idx], action };
    this._applyEvents(updatedEvents);
  }

  private _addEvent(action: Action) {
    const usedTimes = new Set(this._events.map(({ time }) => time));
    const step = this.config.time_step || DEFAULT_TIME_STEP;
    for (let minutes = 0; minutes < 24 * 60; minutes += step) {
      const hour = Math.floor(minutes / 60);
      const minute = minutes % 60;
      const time = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`;
      if (usedTimes.has(time)) continue;
      this._applyEvents([...this._events, { time, action }]);
      return;
    }
  }

  private _removeEvent(idx: number) {
    const updatedEvents = this._events.filter((_, i) => i !== idx);
    this._applyEvents(updatedEvents);
  }

  private _showActionDialog(clickEv: Event, idx?: number) {
    const selectedEntities = this._getSelectedEntities();
    const primaryEntity = selectedEntities[0];
    if (!primaryEntity) return;
    const domains = [...new Set(selectedEntities.map((entity) => computeDomain(entity)))];
    const params: DialogSelectActionParams = {
      cancel: () => {},
      confirm: (newAction: Action) => {
        const target = newAction.target
          ? { entity_id: selectedEntities.length === 1 ? selectedEntities[0] : selectedEntities }
          : undefined;
        const action = { ...newAction, target };
        if (idx === undefined) {
          this._addEvent(action);
        } else {
          const events = [...this._events];
          events[idx] = { ...events[idx], action };
          this._applyEvents(events);
        }
      },
      domainFilter: domains,
      entityFilter: selectedEntities,
      cardConfig: this.config,
    };

    fireEvent(clickEv.currentTarget as HTMLElement, 'show-dialog', {
      dialogTag: 'dialog-select-action',
      dialogImport: () => import('./dialog-select-action'),
      dialogParams: params,
    });
  }

  static get styles(): CSSResultGroup {
    return css`
      :host {
        display: block;
      }
      .events-editor {
        padding: 8px 0;
      }
      .events-header {
        margin-bottom: 12px;
      }
      .entity-display {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 0;
      }
      .entity-display state-badge {
        --state-badge-size: 28px;
      }
      .locked-badge {
        opacity: 0.6;
        font-size: 14px;
      }
      .events-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .event-row {
        border: 1px solid var(--divider-color);
        border-radius: 8px;
        padding: 8px 12px;
        background: var(--card-background-color);
      }
      .event-header-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .event-time {
        flex: 1;
      }
      .event-actions {
        display: flex;
        align-items: center;
        gap: 4px;
      }
      .event-action-row {
        margin-top: 4px;
      }
      .no-events {
        padding: 16px;
        text-align: center;
        color: var(--secondary-text-color);
      }
      .add-event {
        margin-top: 12px;
        display: flex;
        justify-content: center;
      }
      scheduler-time-picker {
        width: 100%;
      }
    `;
  }
}
