import { LitElement, html, css, CSSResultGroup } from 'lit';
import { property, customElement, state } from 'lit/decorators.js';
import { mdiChevronLeft, mdiClose } from '@mdi/js';
import { TWeekday } from '../types';
import { HomeAssistant } from '../lib/types';
import { localize } from '../localize/localize';
import { computeDayDisplay } from '../data/format/compute_days_display';
import { computeStartOfWeek } from '../data/days';
import { capitalizeFirstLetter } from '../lib/capitalize_first_letter';
import { hassLocalize } from '../localize/hassLocalize';
import '../components/scheduler-list-item';

export type DialogSelectWeekdayParams = {
  weekdays: TWeekday[];
  cancel: () => void;
  confirm: (res: TWeekday[]) => void;
  // per-timeslot weekdays may be left empty, meaning the timeslot
  // inherits the schedule weekdays; this adds a "same as schedule"
  // option (selecting it confirms an empty list)
  allowInherit?: boolean;
  title?: string;
};

const WeekdayTypeCustom = 'Custom';
const WeekdayTypeInherit = 'Inherit';

@customElement('dialog-select-weekdays')
export class DialogSelectWeekdays extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @state() private _params?: DialogSelectWeekdayParams;

  @state() weekdayTypeCustomSelected: boolean = false;

  @state() selectedWeekdays: TWeekday[] = [];

  public async showDialog(params: DialogSelectWeekdayParams): Promise<void> {
    this._params = params;
    await this.updateComplete;

    this.selectedWeekdays = this._params.weekdays.filter(
      (e) => ![TWeekday.Daily, TWeekday.Weekend, TWeekday.Workday].includes(e)
    );
    this.weekdayTypeCustomSelected =
      this.selectedWeekdays.length > 0 && this._params.weekdays.length == this.selectedWeekdays.length;
  }

  public async closeDialog() {
    if (this._params) this._params.cancel();
    this._params = undefined;
  }

  render() {
    if (!this._params) return html``;
    return html`
      <ha-dialog open @closed=${this.closeDialog} width="small">
        <ha-dialog-header slot="header">
          ${
            this.weekdayTypeCustomSelected
              ? html`
                  <ha-icon-button
                    slot="navigationIcon"
                    .label=${hassLocalize('ui.dialogs.more_info_control.dismiss', this.hass)}
                    .path=${mdiChevronLeft}
                    @click=${this.backClick}
                  ></ha-icon-button>
                `
              : html`
                  <ha-icon-button
                    slot="navigationIcon"
                    data-dialog="close"
                    .label=${hassLocalize('ui.dialogs.more_info_control.dismiss', this.hass)}
                    .path=${mdiClose}
                  ></ha-icon-button>
                `
          };
          <div slot="title">${this._params.title || localize('ui.dialog.weekday_picker.title', this.hass)}</div>
        </ha-dialog-header>
        <div class="wrapper">
          <div class="list" role="list">${this._renderWeekdayOptions()}</div>
        </div>

        <ha-dialog-footer slot="footer">
          <ha-button appearance="plain" slot="secondaryAction" @click=${this.cancelClick} data-dialog="close">
            ${hassLocalize('ui.common.cancel', this.hass)}
          </ha-button>
          <ha-button
            appearance="accent"
            slot="primaryAction"
            @click=${this.confirmClick}
            data-dialog="close"
            ?disabled=${!this._params.weekdays.length && !this._params.allowInherit}
          >
            ${hassLocalize('ui.common.ok', this.hass)}
          </ha-button>
        </ha-dialog-footer>
      </ha-dialog>
    `;
  }

  _renderWeekdayOptions() {
    let listOptions: string[] = [];
    if (!this.weekdayTypeCustomSelected) {
      listOptions = [TWeekday.Daily, TWeekday.Workday, TWeekday.Weekend, WeekdayTypeCustom];
      if (this._params?.allowInherit) listOptions = [WeekdayTypeInherit, ...listOptions];
    } else {
      listOptions = [
        TWeekday.Sunday,
        TWeekday.Monday,
        TWeekday.Tuesday,
        TWeekday.Wednesday,
        TWeekday.Thursday,
        TWeekday.Friday,
        TWeekday.Saturday,
      ];

      const startOfWeek = computeStartOfWeek(this.hass);
      const rotateArray = (arr: any[], k: number) => arr.concat(arr).slice(k, k + arr.length);
      listOptions = rotateArray(listOptions, startOfWeek);
    }

    const isSelectedOption = (item: string) => {
      if (item == WeekdayTypeInherit) return !this._params?.weekdays.length;
      if (item == WeekdayTypeCustom)
        return this._params?.weekdays.some((e) => ![TWeekday.Daily, TWeekday.Weekend, TWeekday.Workday].includes(e));
      return this._params?.weekdays.includes(item as TWeekday);
    };

    return listOptions.map((key) => {
      return html`
        <scheduler-list-item
          graphic="icon"
          @click=${this._toggleSelectOption}
          option="${key}"
          ?hasMeta=${key == WeekdayTypeCustom}
        >
          ${isSelectedOption(key) ? html`<ha-icon slot="graphic" icon="mdi:check"></ha-icon>` : ''}
          ${
            key == WeekdayTypeCustom
              ? html`
                  ${capitalizeFirstLetter(localize('ui.dialog.weekday_picker.choose', this.hass))}
                  ${this.selectedWeekdays.length ? html`<span class="badge">${this.selectedWeekdays.length}</span>` : ''}
                `
              : key == WeekdayTypeInherit
                ? capitalizeFirstLetter(localize('ui.dialog.weekday_picker.inherit', this.hass))
                : capitalizeFirstLetter(computeDayDisplay(key as TWeekday, 'long', this.hass))
          }
          ${key == WeekdayTypeCustom ? html`<ha-icon slot="meta" icon="mdi:chevron-right"></ha-icon>` : ''}
        </scheduler-list-item>
      `;
    });
  }

  _toggleSelectOption(ev: Event) {
    const option = (ev.target as HTMLElement).getAttribute('option') as TWeekday | typeof WeekdayTypeCustom;
    let weekdays = [...this._params!.weekdays];
    if ((option as string) == WeekdayTypeInherit) {
      // empty list: inherit the schedule weekdays
      weekdays = [];
      this.weekdayTypeCustomSelected = false;
    } else if (option == WeekdayTypeCustom) {
      weekdays = this.selectedWeekdays;
      this.weekdayTypeCustomSelected = true;
    } else if ([TWeekday.Daily, TWeekday.Weekend, TWeekday.Workday].includes(option)) {
      if (!weekdays.includes(option)) weekdays = [option];
      else if (weekdays.length > 1) weekdays = weekdays.filter((e) => e != option);
      this.weekdayTypeCustomSelected = false;
    } else if (weekdays.includes(option)) {
      weekdays = weekdays.filter((e) => e != option);
    } else {
      weekdays = [...weekdays, option];
    }
    this._params = Object.assign(this._params!, { weekdays: weekdays });
    (ev.target as HTMLInputElement).blur();
    this.requestUpdate();
  }

  confirmClick() {
    const input = Array.from(new Set(this._params!.weekdays));
    this._params!.confirm(input);
  }

  cancelClick() {
    this._params!.cancel();
  }

  backClick() {
    this.weekdayTypeCustomSelected = false;
    this.selectedWeekdays = this._params!.weekdays.filter(
      (e) => ![TWeekday.Daily, TWeekday.Weekend, TWeekday.Workday].includes(e)
    );
  }

  static get styles(): CSSResultGroup {
    return css`
      div.wrapper {
        color: var(--primary-text-color);
        padding: 0px 12px;
      }
      .list {
        padding: 0px;
      }
      scheduler-list-item[disabled] {
        color: var(--disabled-text-color);
      }
      scheduler-list-item.nested {
        --scheduler-list-side-padding: 36px;
      }
      .badge {
        height: 24px;
        border-radius: 12px;
        background: rgba(var(--rgb-primary-color), 0.3);
        line-height: 1.25rem;
        font-size: 0.875rem;
        font-weight: 400;
        padding: 0px 12px;
        display: inline-flex;
        align-items: center;
        box-sizing: border-box;
        margin: 0px 16px;
      }
    `;
  }
}
