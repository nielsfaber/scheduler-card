/*
 * Adds a green check / red X to scheduler-card rows whose schedule has conditions.
 * Green = the conditions are met right now, red = they are not.
 * Conditions are read from the schedule itself, using the same rules as
 * custom_components/scheduler/actions.py (validate_condition).
 * Schedules without conditions get no mark.
 *
 * Also shows an "Active" label when the schedule is switched on, is inside one of
 * its time slots right now, and no condition is blocking it.
 *
 * Card options (checkboxes in the card's visual editor, both default to true):
 *   show_conditions_indicator: true | false
 *   show_active_indicator: true | false
 */
const rows = new Set(); // WeakRefs to scheduler-item-row elements

function conditionMet(cond, states) {
  const st = states[cond.entity_id];
  if (!st || ["unavailable", "unknown"].includes(st.state)) return false;
  let actual = st.state;
  let required = cond.value;
  if (["below", "above"].includes(cond.match_type)) required = Number(required);
  if (typeof required === "number") {
    actual = parseFloat(actual);
    if (Number.isNaN(actual) || Number.isNaN(required)) return false;
  } else {
    actual = String(actual).toLowerCase();
    required = String(required).toLowerCase();
  }
  switch (cond.match_type) {
    case "is": return actual === required;
    case "not": return actual !== required;
    case "below": return actual < required;
    case "above": return actual > required;
    default: return false;
  }
}

// true / false, or null when the schedule has no conditions
export function scheduleConditionsMet(schedule, states) {
  const slots = schedule?.entries?.[0]?.slots || [];
  const slot = slots[schedule?.next_entries?.[0] || 0];
  const items = slot?.conditions?.items || [];
  if (!items.length) return null;
  const test = (c) => conditionMet(c, states);
  return String(slot.conditions.type).toLowerCase() === "and" ? items.every(test) : items.some(test);
}

// met: result of scheduleConditionsMet (null = no conditions, so nothing can block)
export function scheduleActive(schedule, states, met) {
  const st = states[schedule?.entity_id];
  if (!st || !["on", "triggered"].includes(st.state)) return false;
  const slot = st.attributes.current_slot;
  return slot !== null && slot !== undefined && met !== false;
}

function refreshActive(root, active) {
  let label = root.querySelector(".active-label");
  if (!active) {
    label?.remove();
    return;
  }
  if (label) return;
  label = document.createElement("span");
  label.className = "active-label";
  label.textContent = "Active";
  label.title = "In a time slot now, with no conditions blocking it";
  label.style.cssText =
    "order:1;flex:0 0 auto;margin:0 4px;padding:2px 8px;border-radius:10px;" +
    "font-size:12px;line-height:16px;color:#fff;background:#2e7d32";
  root.appendChild(label);
}

function refresh(row) {
  const root = row.shadowRoot;
  const hass = document.querySelector("home-assistant")?.hass || row.hass;
  if (!root || !hass || !row.schedule) return;
  const met = scheduleConditionsMet(row.schedule, hass.states);
  const showActive = row.config?.show_active_indicator !== false;
  const showConditions = row.config?.show_conditions_indicator !== false;
  refreshActive(root, showActive && scheduleActive(row.schedule, hass.states, met));
  // order: Active label, check/X, on/off switch
  const toggle = root.querySelector(".state");
  if (toggle) toggle.style.order = "3";
  let badge = root.querySelector(".condition-badge");
  if (met === null || !showConditions) {
    badge?.remove();
    return;
  }
  if (!badge) {
    badge = document.createElement("ha-icon");
    badge.className = "condition-badge";
    root.appendChild(badge);
  }
  const icon = met ? "mdi:check-bold" : "mdi:close-thick";
  if (badge.icon !== icon) {
    badge.icon = icon;
    badge.title = met ? "Conditions met" : "Conditions not met";
    badge.style.cssText =
      `order:2;flex:0 0 32px;cursor:default;color:${met ? "#43a047" : "#e53935"}`;
  }
}

customElements.whenDefined("scheduler-item-row").then(() => {
  const proto = customElements.get("scheduler-item-row").prototype;
  const original = proto.updated;
  proto.updated = function (changed) {
    original?.call(this, changed);
    if (!this._conditionBadge) {
      this._conditionBadge = true;
      rows.add(new WeakRef(this));
    }
    refresh(this);
  };
  // The card only redraws when a schedule changes, so follow the condition entities here.
  setInterval(() => {
    for (const ref of rows) {
      const row = ref.deref();
      if (!row) rows.delete(ref);
      else if (row.isConnected) refresh(row);
    }
  }, 1000);
});

const EDITOR_OPTIONS = [
  ["show_conditions_indicator", "Conditions met (check / X)"],
  ["show_active_indicator", "Active label"],
];

function refreshEditor(editor) {
  const container = editor.shadowRoot?.querySelector(".card-config");
  if (!container) return;
  let section = container.querySelector(".indicator-options");
  if (!section) {
    section = document.createElement("div");
    section.className = "indicator-options";
    const heading = document.createElement("span");
    heading.textContent = "Status indicators";
    const columns = document.createElement("div");
    columns.className = "two-columns";
    for (const [key, label] of EDITOR_OPTIONS) {
      const column = document.createElement("div");
      column.className = "column";
      const field = document.createElement("label");
      field.style.cssText =
        "display:flex;flex-direction:row;align-items:center;gap:10px;padding:8px 8px 8px 0;cursor:pointer";
      const box = document.createElement("input");
      box.type = "checkbox";
      box.style.cssText = "width:18px;height:18px;margin:0;flex:none;accent-color:var(--primary-color)";
      box.dataset.option = key;
      box.addEventListener("change", (ev) => editor._updateConfig({ [key]: ev.target.checked }));
      const text = document.createElement("span");
      text.textContent = label;
      field.append(box, text);
      column.appendChild(field);
      columns.appendChild(column);
    }
    section.append(heading, columns);
    section.style.margin = "0 0 15px 0";
    // directly under the card's own on/off options, near the top
    const switches = container.querySelector(".two-columns");
    if (switches) switches.after(section);
    else container.appendChild(section);
  }
  for (const box of section.querySelectorAll("input")) {
    box.checked = editor._config?.[box.dataset.option] !== false;
  }
}

customElements.whenDefined("scheduler-card-editor").then(() => {
  const proto = customElements.get("scheduler-card-editor").prototype;
  const original = proto.updated;
  proto.updated = function (changed) {
    original?.call(this, changed);
    refreshEditor(this);
  };
});
