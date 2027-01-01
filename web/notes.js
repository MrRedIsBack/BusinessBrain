"use strict";
// Notes: a list on the left, a page to write on at the right. Everything saves itself.

const notes = { open: null, draft: null, text: "", mode: "read", timer: null, dirty: null, saving: null };
const note = id => notes.draft && notes.draft.id === id ? notes.draft : D.notes.find(n => n.id === id);
const noteTitle = n => n.title.trim() || (n.body.trim().split("\n")[0] || "Untitled").replace(/^[#>\-*\s[\]]+/, "").slice(0, 60) || "Untitled";
const notesAbout = id => D.notes.filter(n => n.linked.includes(id)).sort((a, b) => b.updated.localeCompare(a.updated));

// A new note is only kept once something is written in it.
function newNote(linked = []) {
  notes.draft = { id: newId(), title: "", body: "", tags: [], linked, pinned: false, updated: new Date().toISOString() };
  notes.open = notes.draft.id; notes.mode = "write"; notes.text = "";
  go("notes");
  const title = $("#note-title"); if (title) title.focus();
}
function openNote(id) { notes.open = id; notes.text = ""; notes.mode = "read"; go("notes"); }

// Typing changes the note on screen at once and is written to disk a moment later.
function noteChanged(n, values) {
  Object.assign(n, values, { updated: new Date().toISOString() });
  if (notes.draft === n) { D.notes.push(n); notes.draft = null; }
  notes.dirty = n;
  $("#toast").classList.remove("show");   // "Undo" would now undo the typing instead
  const status = $("#note-status"); if (status) status.textContent = "Saving…";
  clearTimeout(notes.timer);
  notes.timer = setTimeout(() => flushNotes().catch(error => toast(error.message)), 350);
}
async function flushNotes() {
  clearTimeout(notes.timer);
  if (notes.saving) await notes.saving.catch(() => {});
  const n = notes.dirty;
  if (!n) return;
  notes.dirty = null;
  notes.saving = call("batch", [put("notes", { ...n })]);
  try { await notes.saving; } catch (error) { notes.dirty = notes.dirty || n; throw new Error(`The note is not saved: ${error.message}`); } finally { notes.saving = null; }
  const status = $("#note-status"); if (status && !notes.dirty) status.textContent = "Saved";
}
window.addEventListener("blur", () => flushNotes().catch(error => toast(error.message)));

// ---- showing a note: a small part of Markdown, built without any HTML strings ----
function inline(text) {
  const out = [], pattern = /\*\*(.+?)\*\*|`([^`]+)`|\*([^*\s][^*]*)\*|(https?:\/\/[^\s<>]+[^\s<>.,;:!?)])/g;
  let at = 0;
  for (const m of text.matchAll(pattern)) {
    out.push(text.slice(at, m.index)); at = m.index + m[0].length;
    if (m[1]) out.push(h("strong", null, inline(m[1]))); else if (m[2]) out.push(h("code", null, m[2]));
    else if (m[3]) out.push(h("em", null, m[3])); else out.push(webLink(m[4]));
  }
  return [...out, text.slice(at)];
}
function readNote(n) {
  const out = h("div", { class: "reading" }), lines = n.body.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m;
    if (/^```/.test(line)) {
      const code = []; while (++i < lines.length && !/^```/.test(lines[i])) code.push(lines[i]);
      out.append(h("pre", null, code.join("\n")));
    } else if ((m = line.match(/^(#{1,3})\s+(.*)/))) out.append(h(`h${m[1].length + 1}`, null, inline(m[2])));
    else if ((m = line.match(/^(\s*)[-*]\s+\[([ xX])\]\s+(.*)/))) {
      const index = i, done = m[2] !== " ";
      out.append(h("label", { class: `item ${done ? "done" : ""}`, style: `margin-left:${m[1].length * 10}px` }, h("input", { type: "checkbox", checked: done, onchange: () => {
        const all = n.body.split("\n"); all[index] = all[index].replace(/\[[ xX]\]/, done ? "[ ]" : "[x]");
        noteChanged(n, { body: all.join("\n") }); render();
      } }), h("span", null, inline(m[3]))));
    } else if ((m = line.match(/^(\s*)([-*]|\d+\.)\s+(.*)/))) out.append(h("div", { class: "item", style: `margin-left:${m[1].length * 10}px` }, h("span", { class: "muted" }, /\d/.test(m[2]) ? m[2] : "•"), h("span", null, inline(m[3]))));
    else if ((m = line.match(/^>\s?(.*)/))) out.append(h("blockquote", null, inline(m[1])));
    else if (/^---+\s*$/.test(line)) out.append(h("hr"));
    else out.append(h("p", null, line.trim() ? inline(line) : h("br")));
  }
  return out;
}

// ---- writing ----
// insertText keeps Ctrl+Z working, unlike setting the value directly.
const typeIn = (area, text) => { area.focus(); document.execCommand("insertText", false, text); };
function startLines(area, prefix) {
  const from = area.value.lastIndexOf("\n", area.selectionStart - 1) + 1, to = area.selectionEnd;
  area.setSelectionRange(from, to);
  typeIn(area, area.value.slice(from, to).split("\n").map(l => l.startsWith(prefix) ? l.slice(prefix.length) : prefix + l).join("\n"));
}
function makeBold(area) {
  const text = area.value.slice(area.selectionStart, area.selectionEnd), start = area.selectionStart;
  typeIn(area, `**${text}**`);
  if (!text) area.setSelectionRange(start + 2, start + 2);
}
function writingKeys(e) {
  const area = e.target;
  if (e.ctrlKey && e.key.toLowerCase() === "b") { e.preventDefault(); return makeBold(area); }
  if (e.key !== "Enter" || e.shiftKey || e.ctrlKey || e.isComposing || area.selectionStart !== area.selectionEnd) return;
  // Enter continues a list; Enter on an empty item ends it.
  const from = area.value.lastIndexOf("\n", area.selectionStart - 1) + 1, line = area.value.slice(from, area.selectionStart);
  const m = line.match(/^(\s*)([-*]|\d+\.)(\s+)(\[[ xX]\]\s+)?(.*)$/);
  if (!m) return;
  e.preventDefault();
  if (!m[5]) { area.setSelectionRange(from, area.selectionStart); return typeIn(area, "\n"); }
  typeIn(area, `\n${m[1]}${/\d/.test(m[2]) ? parseInt(m[2], 10) + 1 + "." : m[2]}${m[3]}${m[4] ? "[ ] " : ""}`);
}

function noteEditor(n, repaintList) {
  const edit = values => { noteChanged(n, values); repaintList(); };
  const title = h("input", { id: "note-title", placeholder: "Title", "aria-label": "Title", value: n.title, oninput: () => edit({ title: title.value }) });
  const area = h("textarea", { id: "note-body", placeholder: "Write here. Start a line with - for a list or # for a heading.", "aria-label": "Note", value: n.body, oninput: () => edit({ body: area.value }), onkeydown: writingKeys });
  title.addEventListener("keydown", e => { if (e.key === "Enter" && notes.mode === "write") { e.preventDefault(); area.focus(); } });
  const tool = (text, label, run) => h("button", { type: "button", title: label, "aria-label": label, onmousedown: e => e.preventDefault(), onclick: () => run(area) }, text);
  const linked = h("div", { class: "row wrap", style: "gap:6px 10px" });
  const paintLinked = () => linked.replaceChildren(...n.linked.map(node).filter(Boolean).map(x => h("span", { class: "row", style: "gap:0" }, who(x),
    h("button", { class: "icon", style: "width:22px;height:22px", "aria-label": `Unlink ${x.name}`, onclick: () => { edit({ linked: n.linked.filter(i => i !== x.id) }); paintLinked(); } }, "×"))),
    h("button", { class: "small muted", onclick: () => formDialog({ title: "Link this note", fields: [{ key: "who", label: "Who or what is it about?", type: "node", full: true }], saveText: "Link", save: v => {
      if (!v.who) throw new Error("Choose a person or company.");
      edit({ linked: [...new Set([...n.linked, v.who])] }); paintLinked();
    } }) }, "+ Link a person or company"));
  paintLinked();
  const tagBox = h("input", { class: "small", placeholder: "Tags, separated by commas", "aria-label": "Tags", value: n.tags.join(", "), oninput: () => edit({ tags: [...new Set(tagBox.value.split(",").map(t => t.trim()).filter(Boolean))] }) });
  const setMode = mode => { notes.mode = mode; render(); if (mode === "write") $("#note-body").focus(); };
  return h("div", { class: "editor" },
    h("div", { class: "row between wrap" }, h("div", { class: "row" }, segmented([["write", "Write"], ["read", "Read"]], notes.mode, setMode, "View"),
      notes.mode === "write" && h("div", { class: "row", style: "gap:0" }, tool("H", "Heading", a => startLines(a, "## ")), tool(h("b", null, "B"), "Bold (Ctrl B)", makeBold), tool("•", "List", a => startLines(a, "- ")), tool("☑", "Checklist", a => startLines(a, "- [ ] ")))),
    h("div", { class: "row", style: "gap:2px" }, h("span", { id: "note-status", class: "small muted", style: "margin-right:8px", role: "status" }, notes.dirty ? "Saving…" : notes.draft === n ? "" : "Saved"),
      h("button", { "aria-pressed": String(n.pinned), onclick: () => { noteChanged(n, { pinned: !n.pinned }); render(); } }, n.pinned ? "Unpin" : "Pin"),
      h("button", { class: "btn danger", onclick: attempt(async () => {
        if (notes.draft === n) { notes.draft = null; notes.open = null; return render(); }
        await change([remove("notes", n.id)], `“${noteTitle(n)}” deleted`);
      }) }, "Delete"))),
    title, h("div", { class: "row wrap" }, linked, h("div", { style: "width:230px" }, tagBox)),
    notes.mode === "write" ? area : n.body.trim() ? readNote(n) : h("p", { class: "muted", style: "margin-top:10px" }, "Nothing written yet."));
}

function notesPage() {
  const list = h("div", { class: "note-list" });
  function sorted() {
    const q = notes.text.trim();
    return D.notes.filter(n => !q || matches(q, n.title, n.body, n.tags.join(" "), n.linked.map(id => (node(id) || { name: "" }).name).join(" ")))
      .sort((a, b) => b.pinned - a.pinned || b.updated.localeCompare(a.updated));
  }
  if (!note(notes.open)) notes.open = (sorted()[0] || {}).id || null;
  const day = n => n.updated ? when(iso(new Date(n.updated))) : "";
  const paint = () => {
    const all = sorted();
    list.replaceChildren(...all.map(n => h("button", { class: "note-item", "aria-current": n.id === notes.open ? "true" : null, onclick: () => { notes.open = n.id; notes.mode = "read"; render(); } },
      h("span", { class: "strong" }, noteTitle(n)), h("span", { class: "small muted" }, [n.pinned && "Pinned", day(n), ...n.tags].filter(Boolean).join(" · ")))),
      ...(all.length ? [] : [h("p", { class: "small muted", style: "padding:10px" }, notes.text ? "No note matches." : "Your notes will be listed here.")]));
  };
  paint();
  const current = note(notes.open);
  return h("div", { class: "page notes-page" },
    h("div", { class: "head" }, h("h1", null, "Notes"), h("button", { class: "btn main", onclick: () => newNote() }, "New note")),
    h("div", { class: "notes" }, h("div", { class: "stack", style: "gap:8px;grid-template-rows:auto 1fr;min-height:0" }, h("input", { placeholder: "Search notes", "aria-label": "Search notes", value: notes.text, oninput: e => { notes.text = e.target.value; paint(); } }), list),
      current ? noteEditor(current, paint) : h("div", { class: "editor empty" }, "Write down ideas, meeting notes, or anything you want to find again.", h("button", { class: "btn main", onclick: () => newNote() }, "Write the first one"))));
}
