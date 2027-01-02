"use strict";
// The daily list: what to do next, and what has no next step yet.

const CONTACT_KINDS = [["message", "Message"], ["call", "Call"], ["met", "Met"], ["email", "Email"], ["note", "Just a note"]];

function editAction(action, about, part) {
  const isNew = !action, parts = [...D.goals.filter(g => !g.done || g.id === (action || {}).part_of).map(g => [g.id, `Goal: ${g.title}`]), ...D.skills.map(s => [s.id, `Skill: ${s.name}`])];
  formDialog({
    title: isNew ? "New next action" : "Edit action",
    fields: [{ key: "title", label: "What needs doing?", full: true, required: true },
      { key: "about", label: "Who is it about? (optional)", type: "node", full: true },
      ...(parts.length ? [{ key: "part_of", label: "A step towards (optional)", type: "select", options: [["", "Nothing in particular"], ...parts], full: true }] : []),
      { key: "due", label: "When?", type: "when" }],
    values: action || { about, part_of: part, due: today() },
    save: ({ part_of = null, ...rest }) => { const v = { ...rest, part_of: part_of || null }; return change([put("actions", { id: isNew ? newId() : action.id, ...v })], isNew ? "Added" : "Saved"); },
    extra: isNew ? [] : [["Delete", () => change([remove("actions", action.id)], "Action deleted"), true]],
  });
}

// Ticking off something about a person asks what happened and what comes next,
// so nobody silently drops off the list.
function completeAction(action) {
  const about = node(action.about);
  const done = put("actions", { id: action.id, done: today() });
  if (!about) return attempt(() => change([done], "Done"))();
  const isPerson = Boolean(person(about.id));
  formDialog({
    title: `Done: ${action.title}`, saveText: "Save",
    fields: [{ key: "kind", label: `How was it with ${about.name}?`, type: "choice", options: CONTACT_KINDS },
      { key: "text", label: "Anything worth remembering?", type: "long", rows: 2 },
      ...(about.status === "want" ? [{ key: "promote", label: "We're in contact now, so move them to my contacts", type: "check" }] : []),
      { key: "next", label: "What's the next step? (leave empty for none)", full: true },
      { key: "due", label: "When?", type: "when" }],
    values: { kind: isPerson ? "message" : "note", due: addDays(today(), 7) },
    extra: [["Only tick it off", () => change([done], "Done")]],
    save: v => {
      const ops = [done];
      if (v.text || v.kind !== "note") ops.push(put("log", { id: newId(), about: about.id, date: today(), kind: v.kind, text: v.text || action.title }));
      if (v.promote) ops.push(put("people", { id: about.id, status: "contact" }));
      if (v.next) ops.push(put("actions", { id: newId(), title: v.next, about: about.id, due: v.due }));
      return change(ops, v.next ? `Done. Next: ${v.next}` : "Done");
    },
  });
}

function actionRow(action, { hideWho } = {}) {
  const about = node(action.about), part = partOf(action.part_of), late = action.due && action.due < today();
  const moveTo = (due, text) => h("button", { onclick: attempt(() => change([put("actions", { id: action.id, due })], "Moved")) }, text);
  return h("div", { class: "action" },
    h("button", { class: "tick", "aria-label": `Mark done: ${action.title}`, onclick: () => completeAction(action) }),
    h("div", { class: "what" }, h("button", { class: "text-btn", onclick: () => editAction(action) }, action.title),
      about && !hideWho && h("div", { class: "small muted row", style: "gap:4px;align-items:baseline" }, who(about), about.company_id && h("span", null, company(about.company_id).name)),
      part && !hideWho && h("button", { class: "text-btn small muted", style: "display:block", onclick: () => go(part.title ? "goals" : "skills") }, part.title ? `Goal: ${part.title}` : `Skill: ${part.name}`)),
    h("div", { class: "tools" }, moveTo(addDays(today(), 1), "Tomorrow"), moveTo(addDays(today(), 7), "+1 week"), action.due && !hideWho && moveTo(null, "Whenever")),
    h("span", { class: `due ${late ? "late" : ""}` }, when(action.due)));
}

const billsDue = days => [...D.recurring.filter(r => r.active).map(r => [r.next, () => billRow(r)]), ...D.planned.filter(p => p.due).map(p => [p.due, () => plannedRow(p)])]
  .filter(([date]) => date <= addDays(today(), days)).sort((a, b) => a[0].localeCompare(b[0])).map(x => x[1]());
const urgentCount = () => openActions().filter(a => a.due && a.due <= today()).length;

function quickTask() {
  const title = h("input", { placeholder: "What needs doing?", "aria-label": "What needs doing?" });
  const about = nodePicker(null, { label: "About who? (optional)" });
  const due = h("input", { type: "date", value: today(), "aria-label": "When (empty means whenever)", title: "Clear the date for “whenever”" });
  return h("form", { class: "quick task", onsubmit: event => {
    event.preventDefault();
    if (!title.value.trim()) return title.focus();
    attempt(async () => {
      await change([put("actions", { id: newId(), title: title.value, about: about.get(), due: due.value || null })], "Added");
      $(".quick.task input").focus();
    })();
  } }, title, about.el, due, h("button", { class: "btn main" }, "Add"));
}

function todayPage() {
  const t = today(), list = openActions().sort(byDue);
  const groups = [
    ["Late", list.filter(a => a.due && a.due < t)], ["Today", list.filter(a => a.due === t)],
    ["Next 7 days", list.filter(a => a.due > t && a.due <= addDays(t, 7))],
    ["Whenever", list.filter(a => !a.due)], ["Later", list.filter(a => a.due > addDays(t, 7))],
  ];
  const late = groups[0][1].length, now = late + groups[1][1].length;
  const bills = billsDue(7), stuck = D.goals.filter(g => !g.done && !stepsOf(g.id).some(a => !a.done));
  const idle = D.people.filter(p => p.status === "want" && !nextAction(p.id)).sort(byName);
  const doneToday = D.actions.filter(a => a.done === t);
  const side = (title, hint, items) => items.length ? h("section", null, h("h2", null, title), h("p", { class: "small muted", style: "margin-bottom:8px" }, hint), items) : null;
  const more = (all, n = 6) => all.length > n ? [h("p", { class: "small muted", style: "padding-top:6px" }, `and ${all.length - n} more`)] : [];

  return h("div", { class: "page" },
    h("div", { class: "head" }, h("div", null, h("h1", null, new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })),
      h("p", { class: "muted", style: "margin-top:4px" }, !now ? (list.length ? "Nothing is due today. Pick something from Whenever?" : "Your list is clear.")
        : late === now ? `${plural(now, "thing is", "things are")} late.` : `${plural(now, "thing")} to do today${late ? `, including ${late} late` : ""}.`)),
      h("div", { class: "row" }, h("button", { class: "btn", onclick: () => newNote() }, "Write note"), h("button", { class: "btn", onclick: () => editPerson() }, "Add person"))),
    quickTask(),
    h("div", { class: "today" },
      h("div", { class: "stack", style: "gap:24px" },
        groups.filter(([name, items]) => items.length || name === "Today").map(([name, items]) => h("section", { class: "group" },
          h("div", { class: "row" }, h("h2", { class: name === "Late" ? "late" : "" }, name), h("span", { class: "small muted" }, items.length || "")),
          items.length ? items.map(a => actionRow(a)) : h("p", { class: "muted", style: "padding:10px 4px" }, "Nothing planned for today."))),
        doneToday.length ? h("details", null, h("summary", null, `${plural(doneToday.length, "thing")} done today`), doneToday.map(a => h("div", { class: "action" },
          h("button", { class: "tick done", "aria-label": `Put back: ${a.title}`, title: "Put back", onclick: attempt(() => change([put("actions", { id: a.id, done: null })], "Put back")) }),
          h("span", { class: "what muted" }, a.title)))) : null),
      h("div", { class: "stack", style: "gap:26px" },
        side("Goals without a step", "Pick one thing to do for each.", [...stuck.slice(0, 6).map(g => h("div", { class: "side-item" },
          h("button", { class: "text-btn", onclick: () => go("goals") }, g.title), h("button", { class: "btn small", onclick: () => editAction(null, null, g.id) }, "Plan"))), ...more(stuck)]),
        side("No next step", "You want to know them, but nothing is planned.", [...idle.slice(0, 6).map(p => h("div", { class: "side-item" },
          h("div", null, who(p), h("div", { class: "small muted" }, p.source || p.role)), h("button", { class: "btn small", onclick: () => editAction(null, p.id) }, "Plan"))), ...more(idle)]),
        side("Payments this week", "Mark them off once they happen.", bills),
        !stuck.length && !idle.length && !bills.length ? h("p", { class: "small muted" }, "Goals with no next step, and payments about to happen, will show up here.") : null)));
}
