"use strict";
// Goals. The steps of a goal are ordinary actions, so they also show up on Today.

const stepsOf = id => D.actions.filter(a => a.part_of === id);
const amountOf = (n, unit) => /^[£$€]$/.test(unit) ? `${unit}${n.toLocaleString("en-GB")}` : `${n.toLocaleString("en-GB")}${unit ? ` ${unit}` : ""}`;
function progressOf(g) {
  if (g.target) return { part: (g.current || 0) / g.target, text: `${amountOf(g.current || 0, /^[£$€]$/.test(g.unit) ? g.unit : "")} of ${amountOf(g.target, g.unit)}` };
  const steps = stepsOf(g.id), done = steps.filter(a => a.done).length;
  return steps.length ? { part: done / steps.length, text: `${done} of ${plural(steps.length, "step")} done` } : null;
}

function editGoal(g) {
  const isNew = !g;
  formDialog({
    title: isNew ? "Add goal" : "Edit goal",
    fields: [{ key: "title", label: "What do you want to achieve?", full: true, required: true }, { key: "area", label: "Area", suggest: ["Career", "Money", "Health", "Learning", "Relationships", ...D.goals.map(x => x.area)] },
      { key: "due", label: "By when? (optional)", type: "date" }, { key: "why", label: "Why does it matter?", type: "long", rows: 2 },
      { key: "target", label: "Number to reach (optional)", type: "money", min: 0, hint: "e.g. 5000" }, { key: "unit", label: "Of what?", hint: "e.g. £, books, interviews" }, { key: "current", label: "Where are you now?", type: "money", min: 0, hint: "0" }],
    values: g || {},
    save: v => change([put("goals", { id: isNew ? newId() : g.id, ...v })], isNew ? "Goal added" : "Saved"),
    extra: isNew ? [] : [["Delete", () => change([remove("goals", g.id)], "Goal deleted. Its steps are still on Today"), true]],
  });
}
function goalCard(g) {
  const progress = progressOf(g), open = stepsOf(g.id).filter(a => !a.done).sort(byDue);
  const title = h("input", { placeholder: "Next step", "aria-label": `Next step for ${g.title}` }), due = h("input", { type: "date", "aria-label": "When (empty means whenever)" });
  return h("section", { class: "card stack", "data-goal": g.id },
    h("div", { class: "row between", style: "align-items:flex-start" }, h("button", { class: "text-btn strong", style: "font-size:16px", onclick: () => editGoal(g) }, g.title), h("button", { class: "btn small", onclick: attempt(() => change([put("goals", { id: g.id, done: today() })], "Achieved!")) }, "Achieved")),
    g.area || g.due ? h("div", { class: "row small" }, g.area && h("span", { class: "tag" }, g.area), g.due && h("span", { class: g.due < today() ? "late" : "muted" }, `By ${inText(g.due)}`)) : null,
    g.why && h("p", { class: "muted pre" }, g.why),
    progress && h("div", { class: "stack", style: "gap:5px" }, h("div", { class: "bar", role: "img", "aria-label": progress.text }, h("i", { style: `width:${Math.min(100, 100 * progress.part)}%` })),
      h("div", { class: "row between small muted" }, progress.text, g.target ? h("button", { class: "small", onclick: () => formDialog({ title: g.title, fields: [{ key: "current", label: `Where are you now?${g.unit ? ` (${g.unit})` : ""}`, type: "money", min: 0, full: true }], values: g, save: v => change([put("goals", { id: g.id, ...v })], "Updated") }) }, "Update") : null)),
    open.length ? h("div", null, open.map(a => actionRow(a, { hideWho: true }))) : null,
    h("form", { class: "step", onsubmit: e => { e.preventDefault(); if (!title.value.trim()) return title.focus(); attempt(async () => {
      await change([put("actions", { id: newId(), title: title.value, part_of: g.id, due: due.value || null })], "Step added");
      $(`[data-goal="${g.id}"] .step input`).focus();
    })(); } }, title, due, h("button", { class: "btn" }, "Add")));
}
function goalsPage() {
  const open = D.goals.filter(g => !g.done).sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999") || a.title.localeCompare(b.title)), done = D.goals.filter(g => g.done).sort((a, b) => b.done.localeCompare(a.done));
  return h("div", { class: "page" }, h("div", { class: "head" }, h("h1", null, "Goals"), h("button", { class: "btn main", onclick: () => editGoal() }, "Add goal")),
    open.length ? h("div", { class: "goals" }, open.map(goalCard)) : h("div", { class: "card empty" }, "What should you have achieved by the end of the year? Add it here, then give it a first step. Steps show up on Today."),
    done.length ? h("details", null, h("summary", null, `${plural(done.length, "goal")} achieved`), done.map(g => h("div", { class: "action" },
      h("button", { class: "tick done", "aria-label": `Put back: ${g.title}`, title: "Put back", onclick: attempt(() => change([put("goals", { id: g.id, done: null })], "Put back")) }), h("span", { class: "what" }, g.title), h("span", { class: "due" }, shortDate(g.done))))) : null);
}
