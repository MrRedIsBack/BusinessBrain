"use strict";
// Pages, navigation, search, settings and start-up.

const info = { version: "", folder: "", dark: false };
const isDark = () => D.settings.theme === "system" ? info.dark || matchMedia("(prefers-color-scheme: dark)").matches : D.settings.theme === "dark";
const PAGES = [["today", "Today", todayPage], ["goals", "Goals", goalsPage], ["notes", "Notes", notesPage], ["people", "People", peoplePage], ["companies", "Companies", companiesPage], ["graph", "Graph", graphPage], ["money", "Money", moneyPage], ["skills", "Skills", skillsPage], ["settings", "Settings", settingsPage]];

function render() {
  const main = $("#main"), scroll = main.scrollTop, kept = new Map([...main.querySelectorAll("[data-keep]")].map(el => [el.dataset.keep, el.scrollTop]));
  document.documentElement.dataset.theme = isDark() ? "dark" : "light";
  hideTip();
  view.drawnOn = today();
  const urgent = urgentCount();
  $("#nav").replaceChildren(h("div", { class: "brand" }, "BusinessBrain"), h("button", { class: "search", onclick: openSearch }, h("span", null, "Search"), h("span", null, "Ctrl K")),
    ...PAGES.map(([id, name]) => h("button", { "aria-current": view.page === id ? "page" : null, onclick: () => go(id) }, name, id === "today" && urgent ? h("span", { class: "count", "aria-label": `${urgent} due` }, urgent) : null)));
  main.replaceChildren(PAGES.find(([id]) => id === view.page)[2]());
  for (const el of main.querySelectorAll("[data-keep]")) el.scrollTop = kept.get(el.dataset.keep) || 0;
  main.scrollTop = scroll;
  renderDrawer();
}
function go(page) { if (page !== "notes") notes.draft = null; view.page = page; view.open = null; render(); $("#main").scrollTop = 0; }

function openSearch() {
  if (document.querySelector("dialog")) return;
  const results = h("div", { id: "search-results" });
  let at = 0, hits = [];
  const input = h("input", { placeholder: "Find a person, note, goal, skill, action or transaction", "aria-label": "Search", oninput: () => { at = 0; paint(); }, onkeydown: e => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); at = Math.max(0, Math.min(hits.length - 1, at + (e.key === "ArrowDown" ? 1 : -1))); paint(); }
    if (e.key === "Enter") { e.preventDefault(); if (hits[at]) { el.close(); hits[at].run(); } }
  } });
  function paint() {
    const q = input.value.trim(), found = [];
    for (const n of [...D.people, ...D.companies]) if (matches(q, n.name, n.role || "", n.industry || "", n.source || "", n.tags.join(" "), n.notes)) found.push({ label: [mark(n), n.name], side: n.role || n.industry || "", run: () => openNode(n.id) });
    for (const n of D.notes) if (q && matches(q, n.title, n.body, n.tags.join(" "))) found.push({ label: [noteTitle(n)], side: "Note", run: () => openNote(n.id) });
    for (const g of D.goals) if (q && matches(q, g.title, g.area, g.why)) found.push({ label: [g.title], side: "Goal", run: () => { go("goals"); editGoal(g); } });
    for (const k of D.skills) if (q && matches(q, k.name, k.category, k.proof, k.notes)) found.push({ label: [k.name], side: "Skill", run: () => { go("skills"); editSkill(k); } });
    if (q) {
      for (const a of openActions()) if (matches(q, a.title)) found.push({ label: [a.title], side: when(a.due), run: () => editAction(a) });
      for (const t of [...D.transactions].reverse()) if (found.length < 40 && matches(q, t.name, t.category, t.note)) found.push({ label: [t.name], side: `${money(t.amount)}, ${shortDate(t.date)}`, run: () => editTransaction(t) });
      found.push({ label: [`Add “${q}” as a new person`], side: "", run: () => editPerson(null, { name: q }) });
    }
    hits = found.length > 9 ? [...found.slice(0, 8), ...(q ? found.slice(-1) : [])] : found;
    results.replaceChildren(...hits.map((x, i) => h("button", { type: "button", class: "row between", "aria-selected": String(i === at), onclick: () => { el.close(); x.run(); } }, h("span", { class: "who" }, x.label), h("span", { class: "small muted" }, x.side))));
  }
  const el = dialog("Search", h("div", { style: "margin-top:12px" }, input, results));
  paint(); input.focus();
}

function settingsPage() {
  const set = values => attempt(() => change([{ op: "settings", values }]))();
  const row = (title, text, ...buttons) => h("div", { class: "card row between wrap", style: "gap:14px" }, h("div", { class: "grow", style: "min-width:280px" }, h("h2", null, title), h("p", { class: "muted small" }, text)), h("div", { class: "row" }, buttons));
  return h("div", { class: "page", style: "max-width:800px" }, h("h1", null, "Settings"),
    row("Light or dark", "Follow Windows, or choose one.", segmented([["system", "Windows"], ["light", "Light"], ["dark", "Dark"]], D.settings.theme, v => set({ theme: v }), "Theme")),
    row("Download a backup", "Saves everything (goals, notes, people, companies, actions, money, skills) into one JSON file.", h("button", { class: "btn main", onclick: attempt(async () => { await flushNotes(); const r = await call("export"); if (!r.cancelled) toast(`Saved to ${r.path}`); }) }, "Download JSON")),
    row("Load a backup", "Replaces everything here with a JSON backup. What you have now is saved first.", h("button", { class: "btn", onclick: () => ask("Load a backup?", "This replaces everything in the app. A copy of what you have now is kept in the backups folder.", "Choose file", async () => {
      await flushNotes(); const r = await call("restore"); if (!r.cancelled) { D = r.data; view.open = null; render(); toast("Backup loaded", true); }
    }) }, "Load JSON")),
    row("Bring in from Notion", "Reads a Notion export (.zip or .csv): contacts, monthly spending and income, and account balances.", h("button", { class: "btn", onclick: importNotion }, "Choose export")),
    row("Windows search", "The app adds itself to the Start menu each time it opens, so searching for BusinessBrain finds it. If you move the .exe, open it once from its new place."),
    row("Automatic backups", `A copy is kept for each day you use the app, for the last 30 days. Everything stays on this computer, in ${info.folder}`, h("button", { class: "btn", onclick: attempt(() => call("open_folder")) }, "Open folder")),
    row("Currency", "Only changes the symbol, not the amounts.", h("select", { "aria-label": "Currency", onchange: e => set({ currency: e.target.value }) }, [...new Set(["GBP", "EUR", "USD", D.settings.currency])].map(c => h("option", { value: c, selected: c === D.settings.currency }, c)))),
    h("p", { class: "small muted" }, `BusinessBrain ${info.version}. Shortcuts: Ctrl K to search, N for a new person, A for a new action, W to write a note, Ctrl 1 to 9 for pages.`));
}

document.addEventListener("keydown", e => {
  if (!D) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); return openSearch(); }
  if (document.querySelector("dialog")) return;
  if (e.ctrlKey && e.key >= "1" && e.key <= "9") { e.preventDefault(); return go(PAGES[Number(e.key) - 1][0]); }
  if (e.target.closest("input, textarea, select") || e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.key === "Escape" && view.open) closeDrawer();
  if (e.key === "n") { e.preventDefault(); editPerson(); }
  if (e.key === "w") { e.preventDefault(); newNote(view.open ? [view.open] : []); }
  if (e.key === "a") { e.preventDefault(); editAction(null, view.open); }
});
// Left open overnight? Show the new day. Edited in another window? Pick it up.
window.addEventListener("focus", async () => {
  if (!D || document.querySelector("dialog") || document.activeElement.closest("input, textarea, select")) return;
  await flushNotes();
  const reply = await call("get"), fresh = reply.data, dark = info.dark;
  info.dark = reply.windows_dark;
  if (view.drawnOn !== today() || dark !== info.dark || JSON.stringify(fresh) !== JSON.stringify(D)) { D = fresh; render(); }
});
setInterval(() => { if (D && view.drawnOn !== today() && !document.querySelector("dialog") && !document.activeElement.closest("textarea, input")) render(); }, 60000);
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => D && render());
window.addEventListener("resize", () => { if (view.page === "graph") graphDraw(); });

// Run by the automatic Windows build: draw every page, then save a person.
window.selfTest = async () => {
  try {
    for (const [id] of PAGES) { go(id); await new Promise(r => setTimeout(r, 150)); if (!$("#main h1")) throw new Error(`${id} is empty`); }
    await change([put("people", { id: newId(), name: "Self Test" })]);
    newNote(); noteChanged(note(notes.open), { body: "Self test" }); await flushNotes();
    window.selfTestResult = "ok";
  } catch (error) { window.selfTestResult = String(error); }
};

(async () => {
  try {
    const start = await call("get");
    D = start.data; info.version = start.version; info.folder = start.folder; info.dark = start.windows_dark;
    render();
    if (start.notice) dialog("Your data was recovered", h("p", { class: "pre", style: "margin-top:12px" }, start.notice));
    window.appReady = true;
  } catch (error) { $("#main").replaceChildren(h("h1", null, "BusinessBrain could not start"), h("p", null, error.message)); }
})();
