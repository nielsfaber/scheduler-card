# Scheduler Card Indicators

An add-on script for [scheduler-card](https://github.com/nielsfaber/scheduler-card)
in Home Assistant. It does not modify the card's own files.

## Features

- **Conditions indicator**: a green check when a schedule's conditions are met, a red X
  when they are not. Schedules without conditions get no mark.
- **Active label**: shown when a schedule is switched on, is inside one of its time slots,
  and no condition is blocking it.
- **Editor checkboxes**: turn each indicator on or off per card, under "Status indicators"
  in the card's visual editor.

## Requirements

- scheduler-card (written against v4.0.20)
- scheduler-component (written against v3.3.9)

## Installation

1. Copy `scheduler-condition-badge.js` to `/config/www/`.
2. Go to Settings &gt; Dashboards &gt; three-dot menu &gt; Resources and add
   `/local/scheduler-condition-badge.js?v=1` as a JavaScript module.
3. Fully reload the browser or app.

After updating the file, increase the `?v=` number so browsers load the new version.

## Options

| Option | Default | Description |
|---|---|---|
| `show_conditions_indicator` | `true` | Show the green check / red X |
| `show_active_indicator` | `true` | Show the Active label |

```yaml
type: custom:scheduler-card
include:
  - climate
show_conditions_indicator: true
show_active_indicator: false
```

## Notes

- The indicators show whether conditions are met now. Unless a schedule tracks condition
  changes, the scheduler only checks them when a time slot starts, so "Active" does not
  guarantee that the slot's action ran.
- The script hooks into scheduler-card internals, so a future card update could stop the
  indicators from showing.
