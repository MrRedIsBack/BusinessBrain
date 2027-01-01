"use strict";
// Shared helpers: building elements, dates, money, and talking to Python.

let D = null;              // all the data, exactly as in brain.json
const view = { page: "today", open: null };   // what is on screen

// h("div", {class: "x", onclick: fn}, "text", child) makes an element. Text is always
// added as text, never as HTML, so names and notes can contain anything.
function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (key === "value" || key === "checked") el[key] = value;
    else el.setAttribute(key, value === true ? "" : value);
  }
  el.append(...children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false));
  return el;
}
const $ = selector => document.querySelector(selector);
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), b => b.toString(16).padStart(2, "0")).join("");
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const byName = (a, b) => a.name.localeCompare(b.name);

// ---- dates are always "2027-01-31" strings, in local time ----
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const asDate = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d, 12); };
const today = () => iso(new Date());
const addDays = (s, n) => { const d = asDate(s); d.setDate(d.getDate() + n); return iso(d); };
function addMonths(s, n, day) {
  const d = asDate(s), want = day || d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(want, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return iso(d);
}
const daysBetween = (a, b) => Math.round((asDate(b) - asDate(a)) / 864e5);
function shortDate(s) {
  const d = asDate(s), sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}
function when(s) {
  if (!s) return "Whenever";
  const n = daysBetween(today(), s);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  if (n < 0 && n > -30) return `${-n} days ago`;
  if (n > 0 && n < 7) return asDate(s).toLocaleDateString("en-GB", { weekday: "long" });
  return shortDate(s);
}
// "today" mid-sentence, but "8 Jan" and "Monday" keep their capitals.
const inText = s => when(s).replace(/^(Today|Tomorrow|Yesterday|Whenever)$/, w => w.toLowerCase());
const monthName = (m, style = "long") => asDate(m + "-01").toLocaleDateString("en-GB", { month: style, year: "numeric" });

// ---- money ----
function money(n, whole) {
  const options = { style: "currency", currency: D.settings.currency, ...(whole ? { maximumFractionDigits: 0, minimumFractionDigits: 0 } : {}) };
  return new Intl.NumberFormat("en-GB", options).format(Object.is(n, -0) ? 0 : n);
}
const sum = list => Math.round(list.reduce((t, n) => t + n, 0) * 100) / 100;

// ---- talking to Python ----
const bridge = new Promise(resolve => {
  if (window.pywebview && window.pywebview.api && window.pywebview.api.get) resolve();
  else window.addEventListener("pywebviewready", () => resolve());
});
async function call(name, ...args) {
  await bridge;
  const reply = await window.pywebview.api[name](...args);
  if (!reply.ok) throw new Error(reply.error);
  return reply;
}
const put = (table, record) => ({ op: "save", table, record });
const remove = (table, id) => ({ op: "delete", table, id });

// Save changes, redraw, and offer to undo.
async function change(ops, message) {
  await flushNotes();   // a half-typed note must not be overwritten
  D = (await call("batch", ops)).data;
  render();
  if (message) toast(message, true);
}
// For buttons outside dialogs: show a problem instead of losing it.
const attempt = fn => async event => {
  try { await fn(event); } catch (error) { toast(error.message); }
};

let toastTimer;
function toast(message, undo) {
  const box = $("#toast");
  box.replaceChildren(message, undo ? h("button", { onclick: attempt(async () => {
    await flushNotes(); D = (await call("undo")).data; render(); toast("Undone");
  }) }, "Undo") : "");
  box.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove("show"), undo ? 8000 : 5000);
}

// ---- looking things up ----
const person = id => D.people.find(p => p.id === id);
const company = id => D.companies.find(c => c.id === id);
const node = id => person(id) || company(id);
const markKind = n => company(n.id) ? "company" : n.status;
const openActions = () => D.actions.filter(a => !a.done);
const byDue = (a, b) => (a.due || "9999").localeCompare(b.due || "9999") || a.title.localeCompare(b.title);
const nextAction = id => openActions().filter(a => a.about === id).sort(byDue)[0];
const lastContact = id => D.log.filter(e => e.about === id && e.kind !== "note").map(e => e.date).sort().pop();

const mark = n => h("span", { class: `mark ${markKind(n)}`, title: { contact: "Contact", want: "Want to know", company: "Company" }[markKind(n)] });
const who = (n, strong) => h("button", { class: `text-btn who ${strong ? "strong" : ""}`, onclick: e => { e.stopPropagation(); openNode(n.id); } }, mark(n), n.name);
const tags = list => h("span", { class: "row wrap", style: "gap:4px" }, list.map(t => h("span", { class: "tag" }, t)));
const segmented = (options, current, pick, label) => h("div", { class: "seg", role: "group", "aria-label": label },
  options.map(([value, text]) => h("button", { type: "button", "aria-pressed": String(value === current), onclick: () => pick(value) }, text)));
