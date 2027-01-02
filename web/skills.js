"use strict";
// Skills you have, with an example for interviews and CVs, and skills you want to learn.

const LEVELS = [["basic", "Basic"], ["good", "Good"], ["strong", "Strong"]];
const strength = k => LEVELS.findIndex(([v]) => v === k.level);

function editSkill(k, preset = {}) {
  const isNew = !k, now = { status: "have", level: "good", ...k, ...preset };
  formDialog({
    title: isNew ? "Add skill" : `Edit ${k.name}`,
    fields: [{ key: "name", label: "Skill", full: true, required: true, hint: "e.g. Python, public speaking" }, { key: "status", label: "Do you have it?", type: "choice", options: [["have", "I have it"], ["learn", "I want to learn it"]] },
      { key: "level", label: "How good are you? (for skills you have)", type: "choice", options: LEVELS }, { key: "category", label: "Group", suggest: ["Technical", "Communication", "Languages", "Tools", ...D.skills.map(x => x.category)], full: true },
      { key: "proof", label: "When did you use it? An example for interviews and your CV", type: "long", hint: "What was the situation, what did you do, and what came of it?" },
      { key: "notes", label: "Notes, or why you want to learn it", type: "long", rows: 2 }],
    values: now,
    save: v => {
      if (D.skills.some(x => x.id !== (k || {}).id && x.name.toLowerCase() === v.name.toLowerCase())) throw new Error(`${v.name} is already in your skills.`);
      return change([put("skills", { id: isNew ? newId() : k.id, ...v })], isNew ? `${v.name} added` : "Saved");
    },
    extra: isNew ? [] : [["Delete", () => change([remove("skills", k.id)], `${k.name} deleted`), true]],
  });
}

const grouped = list => { const out = new Map(); for (const k of list) { const name = k.category || "Other"; out.set(name, [...(out.get(name) || []), k]); } return [...out].sort((a, b) => (a[0] === "Other") - (b[0] === "Other") || a[0].localeCompare(b[0])); };
const mySkills = () => D.skills.filter(k => k.status === "have").sort((a, b) => strength(b) - strength(a) || byName(a, b));
// Text to paste into a CV, or to read before an interview.
const skillText = examples => grouped(mySkills()).map(([name, list]) => examples ? `${name}\n${list.map(k => `- ${k.name}${k.proof ? `: ${k.proof.replace(/\s*\n\s*/g, " ")}` : ""}`).join("\n")}\n` : `${name}: ${list.map(k => k.name).join(", ")}`).join("\n").trim();
function copySkills() {
  let examples = false;
  const area = h("textarea", { rows: 12, "aria-label": "Skills as text" }), side = h("div");
  const paint = () => { area.value = skillText(examples); side.replaceChildren(segmented([[false, "Short list"], [true, "With examples"]], examples, v => { examples = v; paint(); }, "Kind")); };
  paint();
  dialog("Skills for a CV or interview", h("div", { class: "stack", style: "margin-top:14px" }, side, area, h("button", { class: "btn main", style: "justify-self:end", onclick: () => { area.select(); toast(document.execCommand("copy") ? "Copied" : "Press Ctrl C to copy"); } }, "Copy")), { wide: true });
}

function skillsPage() {
  const have = mySkills(), learn = D.skills.filter(k => k.status === "learn").sort(byName);
  const name = k => h("td", { style: "width:210px" }, h("button", { class: "text-btn strong", onclick: () => editSkill(k) }, k.name));
  const table = (heads, rows) => h("div", { class: "table-wrap" }, h("table", null, h("thead", null, h("tr", null, heads.map(t => h("th", null, t)))), h("tbody", null, rows)));
  return h("div", { class: "page" }, h("div", { class: "head" }, h("h1", null, "Skills"), h("div", { class: "row" }, have.length ? h("button", { class: "btn", onclick: copySkills }, "Copy for CV") : null, h("button", { class: "btn main", onclick: () => editSkill() }, "Add skill"))),
    h("section", { class: "stack" }, h("h2", null, "Skills I have"), have.length ? table(["Skill", "Level", "Example for interviews"], grouped(have).flatMap(([group, list]) => [h("tr", null, h("td", { colspan: 3, class: "small muted", style: "background:var(--plane)" }, group)),
      ...list.map(k => h("tr", null, name(k), h("td", { style: "width:90px" }, labelOf(LEVELS, k.level)), h("td", { class: "pre" }, k.proof || h("button", { class: "text-btn muted", onclick: () => editSkill(k) }, "Add an example"))))])) : h("div", { class: "card empty" }, "Add what you are good at, with an example of when you used it.")),
    h("section", { class: "stack" }, h("div", { class: "row between" }, h("h2", null, "Skills I want to learn"), h("button", { class: "btn", onclick: () => editSkill(null, { status: "learn", level: "basic" }) }, "Add")),
      learn.length ? table(["Skill", "Notes", "Next step", ""], learn.map(k => { const next = stepsOf(k.id).filter(a => !a.done).sort(byDue)[0]; return h("tr", null, name(k), h("td", { class: "muted pre" }, k.notes),
        h("td", null, next ? [h("button", { class: "text-btn", onclick: () => editAction(next) }, next.title), h("div", { class: "small muted" }, when(next.due))] : h("button", { class: "btn small", onclick: () => editAction(null, null, k.id) }, "Plan")),
        h("td", { class: "num" }, h("button", { class: "btn small", onclick: () => editSkill(k, { status: "have" }) }, "I have it now"))); })) : h("p", { class: "small muted" }, "Nothing here yet.")));
}
