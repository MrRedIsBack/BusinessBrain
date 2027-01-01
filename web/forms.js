"use strict";
// Pop-up forms. A field is {key, label, type, ...}; the form hands back plain values.

function dialog(title, body, { wide, onclose } = {}) {
  const el = h("dialog", { class: wide ? "wide" : "", "aria-label": title }, h("div", { class: "row between" },
    h("h2", { style: "font-size:18px" }, title), h("button", { class: "icon", type: "button", "aria-label": "Close", onclick: () => el.close() }, "×")), body);
  el.addEventListener("close", () => { el.remove(); if (onclose) onclose(); });
  document.body.append(el);
  el.showModal();
  return el;
}

const WHEN = [["Today", 0], ["Tomorrow", 1], ["3 days", 3], ["1 week", 7], ["2 weeks", 14], ["1 month", 30]];

// A date box with shortcut buttons. An empty date means "whenever".
function datePicker(value, allowEmpty = true) {
  const input = h("input", { type: "date", value: value || "", onchange: paint });
  const choices = [...WHEN.map(([text, n]) => [text, addDays(today(), n)]), ...(allowEmpty ? [["Whenever", ""]] : [])];
  const chips = h("div", { class: "chips" }, choices.map(([text, date]) =>
    h("button", { type: "button", "data-date": date, onclick: () => { input.value = date; paint(); } }, text)));
  function paint() { for (const b of chips.children) b.setAttribute("aria-pressed", String(b.dataset.date === input.value)); }
  paint();
  return { el: h("div", { class: "stack", style: "gap:6px" }, input, chips), get: () => input.value || null };
}

// A text box that suggests people and companies. get() gives the id, or complains.
function nodePicker(value, { only, label = "Person or company" } = {}) {
  const nodes = [...(only === "company" ? [] : D.people), ...D.companies].sort(byName);
  const names = new Map();
  for (const n of nodes) {
    let text = n.name;
    if (names.has(text)) text += ` (${(company(n.company_id) || {}).name || n.role || "another"})`;
    for (let i = 2; names.has(text); i++) text = `${n.name} (${i})`;
    names.set(text, n.id);
  }
  const listId = "l" + newId();
  const start = [...names].find(([, id]) => id === value);
  const input = h("input", { list: listId, value: start ? start[0] : "", placeholder: label, "aria-label": label, autocomplete: "off" });
  return {
    el: h("div", null, input, h("datalist", { id: listId }, [...names.keys()].map(n => h("option", { value: n })))), input,
    get() {
      const text = input.value.trim();
      if (!text) return null;
      const hit = [...names].find(([n]) => n.toLowerCase() === text.toLowerCase());
      if (!hit) throw new Error(`There is no “${text}” yet. Add them first, or pick someone from the list.`);
      return hit[1];
    },
  };
}

function makeField(f, value) {
  const suggestions = f.suggest && h("datalist", { id: "l" + newId() }, [...new Set(f.suggest.filter(Boolean))].sort().map(s => h("option", { value: s })));
  let el, get;
  if (f.type === "when") ({ el, get } = datePicker(value, f.empty !== false));
  else if (f.type === "node") ({ el, get } = nodePicker(value, f));
  else if (f.type === "choice") {
    let current = value ?? f.options[0][0];
    el = h("div");
    const paint = () => el.replaceChildren(segmented(f.options, current, v => { current = v; paint(); }, f.label));
    paint(); get = () => current;
  } else if (f.type === "check") {
    const box = h("input", { type: "checkbox", checked: Boolean(value) });
    return { el: h("label", { class: "row field-check full", style: "grid-column:1/-1" }, box, f.label), get: () => box.checked };
  } else if (f.type === "select") {
    el = h("select", null, f.options.map(([v, t]) => h("option", { value: v }, t)));
    el.value = value ?? f.options[0][0]; get = () => el.value;
  } else if (f.type === "long") {
    el = h("textarea", { placeholder: f.hint || "", rows: f.rows || 3, value: value || "" }); get = () => el.value.trim();
  } else {
    const text = f.type === "tags" ? (value || []).join(", ") : value ?? "";
    el = h("input", { type: { money: "number", number: "number", date: "date" }[f.type] || "text", step: f.type === "money" ? "0.01" : null,
      min: f.min ?? null, value: text, placeholder: f.hint || "", list: suggestions ? suggestions.id : null, autocomplete: "off", required: f.required });
    get = () => {
      const v = el.value.trim();
      if (f.type === "tags") return v.split(",").map(t => t.trim()).filter(Boolean);
      if (f.type === "money" || f.type === "number") return v === "" ? null : Number(v);
      if (f.type === "date") return v || null;
      return v;
    };
  }
  const wrapTag = ["choice", "when"].includes(f.type) ? "div" : "label";
  return { el: h(wrapTag, { class: `field ${f.full || ["long", "when", "choice"].includes(f.type) ? "full" : ""}` }, h("span", null, f.label), el, suggestions), get };
}

// save(values) may throw: the message is shown and the form stays open.
function formDialog({ title, intro, fields, values = {}, save, saveText = "Save", extra = [] }) {
  const made = fields.map(f => [f.key, makeField(f, values[f.key])]);
  const error = h("p", { class: "error", role: "alert" });
  let busy = false;
  const submit = async event => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    try { await save(Object.fromEntries(made.map(([key, field]) => [key, field.get()]))); el.close(); }
    catch (problem) { error.textContent = problem.message; }
    finally { busy = false; }
  };
  const form = h("form", { onsubmit: submit }, intro && h("p", { class: "muted", style: "margin-top:6px" }, intro),
    h("div", { class: "fields" }, made.map(([, field]) => field.el)), error,
    h("div", { class: "row between", style: "margin-top:12px" }, h("div", { class: "row" }, extra.map(([text, run, danger]) =>
      h("button", { type: "button", class: `btn ${danger ? "danger" : ""}`, onclick: async () => {
        try { await run(); el.close(); } catch (problem) { error.textContent = problem.message; }
      } }, text))), h("button", { class: "btn main" }, saveText)));
  const el = dialog(title, form);
  const first = form.querySelector(".fields input, .fields textarea");
  if (first) first.focus();
  return el;
}
const ask = (title, text, button, run) => formDialog({ title, intro: text, fields: [], saveText: button, save: run });
