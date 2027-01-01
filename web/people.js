"use strict";
// People, companies, and the details panel for both.

const COMPANY_STATUS = [["watching", "Watching"], ["target", "Want to work with"], ["active", "Working with"], ["past", "Past"]];
const PERSON_STATUS = [["want", "Want to know"], ["contact", "Contact"]];
const filters = { status: "all", tag: "", text: "", companyText: "" };
const labelOf = (options, value) => options.find(([v]) => v === value)[1];

// Find a company by name, or add it in the same save.
function companyByName(name, ops) {
  name = (name || "").trim();
  if (!name) return null;
  const found = D.companies.find(c => c.name.toLowerCase() === name.toLowerCase());
  if (found) return found.id;
  const id = newId();
  ops.push(put("companies", { id, name }));
  return id;
}

function editPerson(existing, preset = {}) {
  const isNew = !existing;
  formDialog({
    title: isNew ? "Add person" : `Edit ${existing.name}`,
    fields: [{ key: "name", label: "Name", full: true, required: true },
      { key: "status", label: "Do you know them?", type: "choice", options: PERSON_STATUS },
      { key: "company", label: "Company", suggest: D.companies.map(c => c.name), hint: "New names are added for you" },
      { key: "role", label: "Role" },
      { key: "source", label: "Where did you come across them?", suggest: D.people.map(p => p.source), hint: "e.g. Founders group chat", full: true },
      ...(isNew ? [{ key: "next", label: "First next step (optional)", hint: "e.g. Reply to their post", full: true }, { key: "due", label: "When?", type: "when" }] : []),
      { key: "email", label: "Email" }, { key: "phone", label: "Phone" },
      { key: "link", label: "LinkedIn or other link" }, { key: "tags", label: "Industry and tags", type: "tags", hint: "Separate with commas" },
      { key: "every_days", label: "Keep in touch every … days", type: "number", min: 1, hint: "e.g. 30" },
      { key: "notes", label: "Notes", type: "long" }],
    values: existing ? { ...existing, company: (company(existing.company_id) || {}).name } : { status: "want", ...preset },
    save: async v => {
      const ops = [], id = isNew ? newId() : existing.id;
      const { company: companyName, next, due, ...fields } = v;
      fields.company_id = companyByName(companyName, ops);
      ops.push(put("people", { id, ...fields }));
      if (next) ops.push(put("actions", { id: newId(), title: next, about: id, due }));
      await change(ops, isNew ? `${v.name} added` : "Saved");
      if (isNew) openNode(id);
    },
    extra: isNew ? [] : [["Delete", () => deleteNode("people", existing), true]],
  });
}

// For group chats: paste a list of names and add everyone at once.
function addSeveral() {
  formDialog({
    title: "Add several people", intro: "One person per line. You can add a role or company after a comma.", saveText: "Add everyone",
    fields: [{ key: "lines", label: "People", type: "long", rows: 8, hint: "Jane Doe, Founder\nJohn Smith" },
      { key: "status", label: "Do you know them?", type: "choice", options: PERSON_STATUS },
      { key: "source", label: "Where are they from?", suggest: D.people.map(p => p.source), hint: "e.g. Founders group chat", full: true }],
    save: v => {
      const known = new Set(D.people.map(p => p.name.toLowerCase())), ops = [];
      let skipped = 0;
      for (const line of v.lines.split("\n")) {
        const [name, ...rest] = line.split(",").map(s => s.trim());
        if (!name) continue;
        if (known.has(name.toLowerCase())) { skipped++; continue; }
        known.add(name.toLowerCase());
        ops.push(put("people", { id: newId(), name, role: rest.join(", "), status: v.status, source: v.source }));
      }
      if (!ops.length) throw new Error(skipped ? "Everyone on that list is already here." : "Write at least one name.");
      return change(ops, `${plural(ops.length, "person", "people")} added${skipped ? `, ${skipped} already here` : ""}`);
    },
  });
}

function editCompany(existing) {
  const isNew = !existing;
  formDialog({
    title: isNew ? "Add company" : `Edit ${existing.name}`,
    fields: [{ key: "name", label: "Name", full: true, required: true }, { key: "status", label: "Where do you stand?", type: "choice", options: COMPANY_STATUS },
      { key: "industry", label: "Industry", suggest: D.companies.map(c => c.industry) }, { key: "website", label: "Website" },
      { key: "tags", label: "Tags", type: "tags", hint: "Separate with commas", full: true }, { key: "notes", label: "Notes", type: "long" }],
    values: existing || {},
    save: async v => {
      if (D.companies.some(c => c.id !== (existing || {}).id && c.name.toLowerCase() === v.name.toLowerCase())) throw new Error(`${v.name} is already in your companies.`);
      const id = isNew ? newId() : existing.id;
      await change([put("companies", { id, ...v })], isNew ? `${v.name} added` : "Saved");
      if (isNew) openNode(id);
    },
    extra: isNew ? [] : [["Delete", () => deleteNode("companies", existing), true]],
  });
}
async function deleteNode(table, n) {
  if (view.open === n.id) view.open = null;
  await change([remove(table, n.id)], `${n.name} deleted`);
}

function nextCell(id) {
  const a = nextAction(id);
  return a ? [h("div", null, a.title), h("div", { class: `small ${a.due && a.due < today() ? "late" : "muted"}` }, when(a.due))] : h("span", { class: "muted small" }, "Nothing planned");
}
const matches = (text, ...parts) => text.toLowerCase().split(/\s+/).every(w => parts.join(" ").toLowerCase().includes(w));

function peoplePage() {
  const body = h("div");
  const allTags = [...new Set(D.people.flatMap(p => p.tags))].sort();
  if (!allTags.includes(filters.tag)) filters.tag = "";
  const count = s => D.people.filter(p => s === "all" || p.status === s).length;
  function paint() {
    const list = D.people.filter(p => (filters.status === "all" || p.status === filters.status) && (!filters.tag || p.tags.includes(filters.tag))
      && matches(filters.text, p.name, p.role, p.source, p.notes, p.email, p.tags.join(" "), (company(p.company_id) || {}).name || "")).sort(byName);
    body.replaceChildren(!list.length ? h("div", { class: "card empty" }, D.people.length ? "Nobody matches." : "Nobody here yet. Add one person, or paste a list of names from a group chat.",
      !D.people.length && h("button", { class: "btn main", onclick: () => editPerson() }, "Add person"))
      : h("div", { class: "table-wrap" }, h("table", null, h("thead", null, h("tr", null, ["Name", "Role", "Tags", "From", "Last contact", "Next step"].map(t => h("th", null, t)))),
        h("tbody", null, list.map(p => h("tr", { class: "click", onclick: () => openNode(p.id) }, h("td", null, who(p, true)),
          h("td", null, p.role, company(p.company_id) && h("div", { class: "small muted" }, company(p.company_id).name)), h("td", null, tags(p.tags)),
          h("td", { class: "small muted" }, p.source), h("td", { class: "small" }, lastContact(p.id) ? when(lastContact(p.id)) : h("span", { class: "muted" }, "Not logged")), h("td", null, nextCell(p.id))))))));
  }
  paint();
  return h("div", { class: "page" }, h("div", { class: "head" }, h("h1", null, "People"), h("div", { class: "row" },
    h("button", { class: "btn", onclick: addSeveral }, "Add several"), h("button", { class: "btn main", onclick: () => editPerson() }, "Add person"))),
  h("div", { class: "row wrap" }, segmented([["all", `Everyone ${count("all")}`], ["contact", `Contacts ${count("contact")}`], ["want", `Want to know ${count("want")}`]], filters.status, v => { filters.status = v; render(); }, "Show"),
    h("input", { class: "grow", style: "min-width:160px", placeholder: "Filter people", "aria-label": "Filter people", value: filters.text, oninput: e => { filters.text = e.target.value; paint(); } }),
    allTags.length ? h("select", { style: "width:150px", "aria-label": "Tag", value: filters.tag, onchange: e => { filters.tag = e.target.value; paint(); } }, h("option", { value: "" }, "All tags"), allTags.map(t => h("option", { value: t, selected: t === filters.tag }, t))) : null), body);
}

function companiesPage() {
  const body = h("div");
  function paint() {
    const list = D.companies.filter(c => matches(filters.companyText, c.name, c.industry, c.notes, c.tags.join(" "))).sort(byName);
    body.replaceChildren(!list.length ? h("div", { class: "card empty" }, D.companies.length ? "No company matches." : "No companies yet. They also appear by themselves when you add a person with a company.")
      : h("div", { class: "table-wrap" }, h("table", null, h("thead", null, h("tr", null, ["Company", "Status", "Industry", "People you know of", "Next step"].map(t => h("th", null, t)))),
        h("tbody", null, list.map(c => h("tr", { class: "click", onclick: () => openNode(c.id) }, h("td", null, who(c, true)), h("td", null, labelOf(COMPANY_STATUS, c.status)), h("td", { class: "muted" }, c.industry),
          h("td", null, h("span", { class: "row wrap", style: "gap:2px 14px" }, D.people.filter(p => p.company_id === c.id).sort(byName).map(p => who(p)))), h("td", null, nextCell(c.id))))))));
  }
  paint();
  return h("div", { class: "page" }, h("div", { class: "head" }, h("h1", null, "Companies"), h("button", { class: "btn main", onclick: () => editCompany() }, "Add company")),
    h("input", { placeholder: "Filter companies", "aria-label": "Filter companies", value: filters.companyText, oninput: e => { filters.companyText = e.target.value; paint(); } }), body);
}

// ---- connections ----

// Everything one step away: links you drew, plus who works where.
function neighbours(id) {
  const out = D.links.filter(l => l.a === id || l.b === id).map(l => ({ id: l.a === id ? l.b : l.a, label: l.label || "knows", link: l }));
  const p = person(id);
  if (p && p.company_id) out.push({ id: p.company_id, label: "works at" });
  if (!p) out.push(...D.people.filter(x => x.company_id === id).map(x => ({ id: x.id, label: "works at" })));
  return out;
}
// Shortest chains from someone you already know to this person or company.
function waysIn(id) {
  const queue = [[id]], seen = new Set([id]), found = [];
  while (queue.length && found.length < 3) {
    const path = queue.shift(), tip = path[path.length - 1];
    if (path.length > 1 && (person(tip) || {}).status === "contact") { found.push(path.slice().reverse()); continue; }
    if (path.length < 4) for (const n of neighbours(tip)) if (!seen.has(n.id)) { seen.add(n.id); queue.push([...path, n.id]); }
  }
  return found;
}
function editLink(link, a, b) {
  const isNew = !link;
  formDialog({
    title: isNew ? "Connect" : "Edit connection",
    fields: [{ key: "a", label: "From", type: "node" }, { key: "b", label: "To", type: "node" },
      { key: "label", label: "How are they connected?", full: true, hint: "e.g. introduced me to, invested in", suggest: ["knows", "friends", "worked together", "introduced by", "reports to", "invested in", "advises", ...D.links.map(l => l.label)] }],
    values: link || { a, b },
    save: v => {
      if (!v.a || !v.b) throw new Error("Choose both ends of the connection.");
      if (v.a === v.b) throw new Error("Choose two different ends.");
      return change([put("links", { id: isNew ? newId() : link.id, ...v })], isNew ? "Connected" : "Saved");
    },
    extra: isNew ? [] : [["Remove connection", () => change([remove("links", link.id)], "Connection removed"), true]],
  });
}

// ---- the details panel ----
function openNode(id) { view.open = id; renderDrawer(); $("#drawer").scrollTop = 0; $("#drawer .icon").focus({ preventScroll: true }); if (view.page === "graph") graphFocus(id); }
function closeDrawer() { view.open = null; renderDrawer(); if (view.page === "graph") graphFocus(null); }

function webLink(text) {
  const url = /^[a-z]+:/i.test(text) ? text : `https://${text}`;
  return h("button", { class: "text-btn", style: "text-decoration:underline", onclick: attempt(() => call("open_link", url)) }, text.replace(/^https?:\/\/(www\.)?/, ""));
}
function logForm(n) {
  const text = h("textarea", { rows: 2, placeholder: "What happened, or what did you learn?", "aria-label": "New entry" });
  const kind = h("select", { "aria-label": "Kind", style: "width:130px" }, CONTACT_KINDS.map(([v, t]) => h("option", { value: v }, t)));
  kind.value = person(n.id) ? "message" : "note";
  const date = h("input", { type: "date", value: today(), max: today(), "aria-label": "Date", style: "width:145px" });
  return h("form", { class: "stack", style: "gap:6px", onsubmit: e => { e.preventDefault(); attempt(() => {
    if (!text.value.trim() && kind.value === "note") throw new Error("Write something first.");
    return change([put("log", { id: newId(), about: n.id, date: date.value, kind: kind.value, text: text.value.trim() })], "Logged");
  })(); } }, text, h("div", { class: "row" }, kind, date, h("button", { class: "btn" }, "Log it")));
}

function renderDrawer() {
  const box = $("#drawer"), n = view.open && node(view.open);
  box.hidden = !n;
  document.body.classList.toggle("with-drawer", Boolean(n));
  if (!n) { view.open = null; return box.replaceChildren(); }
  const isPerson = Boolean(person(n.id)), works = isPerson && company(n.company_id);
  const actions = openActions().filter(a => a.about === n.id).sort(byDue);
  const near = neighbours(n.id), colleagues = isPerson ? [] : near.filter(x => !x.link), links = near.filter(x => x.link);
  const ways = (isPerson ? n.status === "want" : n.status === "target" || n.status === "watching") ? waysIn(n.id) : [];
  const entries = D.log.filter(e => e.about === n.id).map((e, i) => [e, i]).sort((a, b) => b[0].date.localeCompare(a[0].date) || b[1] - a[1]).map(x => x[0]);
  const line = (label, content) => content && h("div", { class: "row", style: "align-items:baseline" }, h("span", { class: "small muted", style: "width:92px;flex:none" }, label), h("div", { class: "grow" }, content));
  const table = isPerson ? "people" : "companies";

  box.replaceChildren(h("div", null,
    h("div", { class: "row between" }, h("span", { class: "row small muted" }, mark(n), isPerson ? labelOf(PERSON_STATUS, n.status) : "Company"),
      h("div", { class: "row" }, h("button", { onclick: () => isPerson ? editPerson(n) : editCompany(n) }, "Edit"), h("button", { class: "icon", "aria-label": "Close details", onclick: closeDrawer }, "×"))),
    h("h1", { style: "margin:4px 0" }, n.name),
    isPerson ? h("p", { class: "muted row wrap", style: "gap:5px" }, works ? [n.role ? `${n.role} at` : "Works at", who(works)] : n.role) : h("p", { class: "muted" }, n.industry),
    h("div", { style: "margin:12px 0" }, segmented(isPerson ? PERSON_STATUS : COMPANY_STATUS, n.status, s => attempt(() => change([put(table, { id: n.id, status: s })], "Moved"))(), "Status")),
    h("div", { class: "stack", style: "gap:4px" },
      isPerson && line("From", n.source), line("Email", n.email && webLink(`mailto:${n.email}`)), line("Phone", n.phone && webLink(`tel:${n.phone.replace(/[^\d+]/g, "")}`)),
      line("Link", n.link && webLink(n.link)), line("Website", n.website && webLink(n.website)), line("Tags", n.tags.length ? tags(n.tags) : null),
      line("Keep in touch", n.every_days && `Every ${plural(n.every_days, "day")}`), isPerson && line("Last contact", lastContact(n.id) ? when(lastContact(n.id)) : "Not logged")),
    n.notes && h("p", { class: "pre", style: "margin-top:12px" }, n.notes),
    h("section", null, h("div", { class: "row between" }, h("h2", null, "Next steps"), h("button", { onclick: () => editAction(null, n.id) }, "Add")),
      actions.length ? h("div", null, actions.map(a => actionRow(a, { hideWho: true }))) : h("p", { class: "small muted" }, "Nothing planned.")),
    ways.length ? h("section", null, h("h2", null, "Ways in"), h("p", { class: "small muted" }, "People you know who could lead you there."),
      ways.map(path => h("div", { class: "row wrap", style: "gap:4px" }, path.map((id, i) => [i ? h("span", { class: "muted" }, "›") : null, id === n.id ? h("span", { class: "who" }, mark(n), n.name) : who(node(id))])))) : null,
    !isPerson && h("section", null, h("div", { class: "row between" }, h("h2", null, "People here"), h("button", { onclick: () => editPerson(null, { company: n.name }) }, "Add")),
      colleagues.length ? colleagues.map(x => h("div", { class: "row between" }, who(node(x.id)), h("span", { class: "small muted" }, person(x.id).role))) : h("p", { class: "small muted" }, "Nobody yet.")),
    h("section", null, h("div", { class: "row between" }, h("h2", null, "Connections"), h("button", { onclick: () => editLink(null, n.id) }, "Connect")),
      links.length ? links.map(x => h("div", { class: "row between" }, who(node(x.id)), h("button", { class: "small muted", onclick: () => editLink(x.link), title: "Edit connection" }, x.label))) : h("p", { class: "small muted" }, "No connections yet.")),
    h("section", null, h("div", { class: "row between" }, h("h2", null, "Notes"), h("button", { onclick: () => newNote([n.id]) }, "Write")),
      notesAbout(n.id).length ? notesAbout(n.id).map(x => h("div", null, h("button", { class: "text-btn", onclick: () => openNote(x.id) }, noteTitle(x)))) : h("p", { class: "small muted" }, `No notes about ${n.name} yet.`)),
    h("section", null, h("h2", null, "History"), logForm(n), entries.map(e => h("div", { class: "entry" },
      h("div", { class: "grow" }, h("div", { class: "small muted" }, `${labelOf([...CONTACT_KINDS.slice(0, 4), ["note", "Note"], [e.kind, e.kind]], e.kind)}, ${inText(e.date)}`), h("div", { class: "pre" }, e.text)),
      h("button", { class: "icon", "aria-label": "Delete entry", onclick: attempt(() => change([remove("log", e.id)], "Entry deleted")) }, "×"))))));
}
