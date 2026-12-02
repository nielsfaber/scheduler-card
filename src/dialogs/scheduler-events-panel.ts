import { mdiDelete, mdiDotsVertical, mdiPlus } from "@mdi/js";
import { CSSResultGroup, LitElement, css, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import {
  Action,
  CardConfig,
  ConditionConfig,
  EditorMode,
  Schedule,
  ScheduleEntry,
  TConditionLogicType,
  Time,
  Timeslot,
} from "../types";
import { actionConfig } from "../data/actions/action_config";
import { computeDomain } from "../lib/entity";
import { computeTimestamp } from "../data/time/compute_timestamp";
import { HomeAssistant } from "../lib/types";
import { localize } from "../localize/localize";
import { formatActionDisplay } from "../data/format/format_action_display";
import { computeActionIcon } from "../data/format/compute_action_icon";
import { fireEvent } from "../lib/fire_event";
import { useAmPm } from "../lib/use_am_pm";
import { hassLocalize } from "../localize/hassLocalize";
import { isDefined } from "../lib/is_defined";
import { computeEntityDisplay } from "../data/format/compute_entity_display";
import { capitalizeFirstLetter } from "../lib/capitalize_first_letter";
import { formatFieldDisplay } from "../data/format/format_field_display";
import { selectorConfig } from "../data/selectors/selector_config";
import { isSupportedSelector } from "../data/selectors/is_supported_selector";
import { defaultSelectorValue } from "../data/selectors/default_selector_value";
import { NumberSelector, Selector } from "../lib/selector";
import { eventsToScheme, schemeToEvents, Event, compareTime } from "../data/schedule/events_conversion";
import { DEFAULT_TIME_STEP } from "../const";
import { HassEntity } from "home-assistant-js-websocket";

import "../components/scheduler-time-picker";
import "../components/scheduler-entity-picker";
import "../components/scheduler-settings-row";
import "../components/scheduler-collapsible-section";
import "../components/scheduler-combo-selector";

export interface EventsPanelEvent {
  /** The time in "HH:MM:SS" */
  time: string;
  /** The action to apply */
  action: Action;
}

@customElement("scheduler-events-panel")
export class SchedulerEventsPanel extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;
  @property({ attribute: false }) public config!: CardConfig;
  @property({ type: Boolean }) large = false;

  @state() schedule!: Schedule;
  @state() selectedEntry: number | null = 0;

  /** The events derived from the current schedule's timeslots */
  @state() _events: Event[] = [];

  /** Whether the schedule was originally opened in events mode */
  @state() _eventsMode: boolean = false;

  /** Entities selected for every action in this events schedule. */
  @state() _selectedEntities: string[] = [];

  shouldUpdate(changedProps: Map<string, unknown>) {
    if (changedProps.has("schedule")) {
      this._syncEventsFromSchedule();
    }
    return true;
  }

  connectedCallback() {
    super.connectedCallback();
    this._syncEventsFromSchedule();
  }

  /** Convert the internal scheme to events for display. */
  private _syncEventsFromSchedule() {
    if (!this.schedule || !this.schedule.entries || this.schedule.entries.length === 0) {
      this._events = [];
      return;
    }
    const slots = this.schedule.entries[this.selectedEntry!]?.slots || [];
    if (slots.length === 0) {
      this._events = [];
      return;
    }
    this._events = schemeToEvents(slots);
  }

  /** Convert current events back to scheme and update schedule. */
  private _applyEvents(events: Event[]) {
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
      ...this.schedule.entries[this.selectedEntry!],
      slots,
    };

    this.schedule = {
      ...this.schedule,
      entries: Object.assign([...this.schedule.entries], { [this.selectedEntry!]: entry }),
    };
    this._events = events;
    this.dispatchEvent(new CustomEvent("change", { detail: { schedule: this.schedule } }));
  }

  /** Find all entity_ids used in the schedule across all events. */
  private _getSelectedEntities(): string[] {
    for (const ev of this._events) {
      const ids = ev.action.target?.entity_id;
      if (ids) {
        return Array.isArray(ids) ? ids : [ids];
      }
    }
    if (this._selectedEntities.length) return this._selectedEntities;
    if (this.config.default_entity) return [this.config.default_entity];
    if (this.config.include?.length === 1) return [this.config.include[0]];
    return [];
  }

  render() {
    const selectedEntities = this._getSelectedEntities();
    const includeMultipleEntities = (this.config.include?.length || 0) > 1;
    const isLocked =
      !!this.config.lock_entity && selectedEntities.length === 1 && !includeMultipleEntities;

    return html`
      <div class="events-editor">
        <div class="events-header">
          <div class="entity-info">
            ${isLocked
              ? html`
                <div class="entity-display">
                  <state-badge
                    .hass=${this.hass}
                    .stateObj=${this.hass.states[selectedEntities[0]]}
                    slot="start"
                  ></state-badge>
                  <span>${computeEntityDisplay(selectedEntities[0], this.hass, this.config.customize)}</span>
                  <span class="locked-badge">${hassLocalize("ui.panel.lovelace.editor.card.conditional.locked", this.hass) || "🔒"}</span>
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
          ${this._events.length === 0
            ? html`
              <div class="no-events">
                ${localize("ui.panel.editor.add_action", this.hass)}
              </div>
            `
            : this._events.map((ev, idx) => this._renderEventRow(ev, idx))
          }
        </div>

        <div class="add-event">
          <ha-button appearance="plain" @click=${this._addEvent}>
            <ha-icon slot="start" icon="mdi:plus"></ha-icon>
            ${localize("ui.panel.editor.add_action", this.hass)}
          </ha-button>
          <ha-button appearance="plain" @click=${this._showTimeline}>
            ${localize("ui.panel.editor.toggle_scheme_mode", this.hass)}
          </ha-button>
        </div>
      </div>
    `;
  }

  private _showTimeline() {
    this.dispatchEvent(new CustomEvent("setViewMode", { detail: EditorMode.Scheme }));
  }

  private _renderEventRow(eventItem: Event, idx: number) {
    const action = eventItem.action;
    const config = actionConfig(action, this.config.customize);
    const domain = config?.target?.domain || computeDomain(action.service);

    const hasEntity = isDefined(config?.target?.entity_id);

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
            >
            </scheduler-time-picker>
          </div>

          <div class="event-actions">
            <ha-icon-button
              .path=${mdiDelete}
              @click=${() => this._removeEvent(idx)}
              .label=${hassLocalize("ui.common.delete", this.hass)}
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

        ${fields.length > 0
          ? html`
            <scheduler-collapsible-section @open-close=${this._toggleActionParameters}>
              <div slot="header">
                <ha-icon slot="icon" icon="mdi:tune"></ha-icon>
                <span>${localize("ui.panel.editor.action_parameters", this.hass)}</span>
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
                        .value=${Object.keys(action.service_data).includes(field)
                          ? action.service_data[field]
                          : undefined}
                        @value-changed=${(e: CustomEvent) =>
                          this._updateEventField(idx, field, e.detail.value)}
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
    if (section instanceof HTMLElement) section.toggleAttribute("expanded");
  }

  private _selectEntities(ev: CustomEvent) {
    const entityIds = (ev.detail.value as string[] | undefined) || [];
    this._selectedEntities = entityIds;

    // Update all events to use this entity
    const updatedEvents = this._events.map((ev) => ({
      ...ev,
      action: {
        ...ev.action,
        target: entityIds.length ? { entity_id: entityIds.length === 1 ? entityIds[0] : entityIds } : undefined,
      },
    }));
    this._events = updatedEvents;
    this._applyEvents(updatedEvents);
  }

  private _updateEventTime(idx: number, newTime: Time) {
    const timeStr = `${String(newTime.hours).padStart(2, "0")}:${String(newTime.minutes).padStart(2, "0")}:00`;
    const updatedEvents = [...this._events];
    updatedEvents[idx] = { ...updatedEvents[idx], time: timeStr };

    // Sort events chronologically
    updatedEvents.sort((a, b) => compareTime(a.time, b.time));

    this._events = updatedEvents;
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
    this._events = updatedEvents;
    this._applyEvents(updatedEvents);
  }

  private _addEvent() {
    // Clone the last event's action or create a default one
    let action: Action;
    if (this._events.length > 0) {
      const lastEvent = this._events[this._events.length - 1];
      const service = lastEvent.action.service.endsWith(".turn_on")
        ? lastEvent.action.service.replace(/\.turn_on$/, ".turn_off")
        : lastEvent.action.service.endsWith(".turn_off")
          ? lastEvent.action.service.replace(/\.turn_off$/, ".turn_on")
          : lastEvent.action.service;
      action = {
        ...lastEvent.action,
        service,
        service_data: { ...lastEvent.action.service_data },
      };
    } else {
      let defaultService = this.config.default_action || "switch.turn_on";
      const selectedEntities = this._getSelectedEntities();
      const primaryEntity = selectedEntities[0];
      if (primaryEntity && !defaultService.includes(".")) {
        defaultService = `${primaryEntity.split(".")[0]}.${defaultService}`;
      }
      action = {
        service: defaultService,
        service_data: {},
      };
      if (selectedEntities.length) {
        action.target = {
          entity_id: selectedEntities.length === 1 ? selectedEntities[0] : selectedEntities,
        };
      }
    }

    // Choose the next available time so a second event is never collapsed by
    // the duplicate-time normalization in eventsToScheme.
    const now = new Date();
    const usedTimes = new Set(this._events.map((event) => event.time));
    const step = this.config.time_step || DEFAULT_TIME_STEP;
    let minutes = ((now.getHours() + 1) % 24) * 60;
    let time = "";
    for (let i = 0; i < Math.ceil((24 * 60) / step); i++) {
      const hours = Math.floor(minutes / 60);
      const minute = minutes % 60;
      time = `${String(hours).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00`;
      if (!usedTimes.has(time)) break;
      minutes = (minutes + step) % (24 * 60);
    }

    const updatedEvents = [...this._events, { time, action }];
    updatedEvents.sort((a, b) => compareTime(a.time, b.time));
    this._events = updatedEvents;
    this._applyEvents(updatedEvents);
  }

  private _removeEvent(idx: number) {
    const updatedEvents = this._events.filter((_, i) => i !== idx);
    this._events = updatedEvents;
    this._applyEvents(updatedEvents);
  }

  private async _showActionDialog(clickEv: any, idx: number) {
    const params = {
      cancel: () => {},
      confirm: (newAction: Action) => this._updateEventAction(idx, newAction),
      domainFilter: undefined,
      entityFilter: undefined,
      cardConfig: this.config,
    };

    fireEvent(clickEv.target as HTMLElement, "show-dialog", {
      dialogTag: "dialog-select-action",
      dialogImport: () => import("./dialog-select-action"),
      dialogParams: params,
    });
  }

  private _updateEventAction(idx: number, newAction: Action) {
    // Preserve entity if already set and not changing
    const currentEntity = this._events[idx]?.action.target?.entity_id;
    const action = {
      ...newAction,
      target: newAction.target?.entity_id
        ? newAction.target
        : currentEntity
          ? { entity_id: currentEntity }
          : undefined,
    };

    const updatedEvents = [...this._events];
    updatedEvents[idx] = { ...updatedEvents[idx], action };
    this._events = updatedEvents;
    this._applyEvents(updatedEvents);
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
