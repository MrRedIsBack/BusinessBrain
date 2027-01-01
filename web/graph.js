"use strict";
// The knowledge graph: people, companies, and the lines between them.

const graph = { nodes: new Map(), edges: [], x: 0, y: 0, zoom: 1, show: { contact: true, want: true, company: true, source: false, notes: false },
  hover: null, focus: null, connect: false, from: null, canvas: null, heat: 0, signature: "", frame: 0 };

function graphBuild() {
  const nodes = new Map(), edges = [];
  const add = (id, name, kind) => {
    const old = graph.nodes.get(id), i = nodes.size, r = 26 * Math.sqrt(i + 1);   // new dots start on a spiral
    nodes.set(id, { id, name, kind, degree: 0, x: old ? old.x : r * Math.cos(i * 2.4), y: old ? old.y : r * Math.sin(i * 2.4), vx: 0, vy: 0 });
  };
  for (const p of D.people) if (graph.show[p.status]) add(p.id, p.name, p.status);
  if (graph.show.company) for (const c of D.companies) add(c.id, c.name, "company");
  const join = (a, b, label, soft) => {
    if (!nodes.has(a) || !nodes.has(b)) return;
    edges.push({ a: nodes.get(a), b: nodes.get(b), label, soft }); nodes.get(a).degree++; nodes.get(b).degree++;
  };
  for (const p of D.people) if (p.company_id) join(p.id, p.company_id, p.role || "works at", true);
  for (const l of D.links) join(l.a, l.b, l.label);
  if (graph.show.source) for (const p of D.people) if (p.source && nodes.has(p.id)) {
    const id = "source:" + p.source.toLowerCase();
    if (!nodes.has(id)) add(id, p.source, "source");
    join(p.id, id, "", true);
  }
  if (graph.show.notes) for (const n of D.notes) if (n.linked.some(id => nodes.has(id))) {
    add(n.id, noteTitle(n), "note");
    for (const id of n.linked) join(n.id, id, "", true);
  }
  const signature = JSON.stringify([[...nodes.keys()], edges.map(e => [e.a.id, e.b.id])]);
  const changed = signature !== graph.signature;
  Object.assign(graph, { nodes, edges, signature });
  if (changed) { for (let i = 0; i < 260; i++) graphStep(1 - i / 260); graphFit(); }
}

function graphStep(heat) {
  const list = [...graph.nodes.values()];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    let dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
    if (d2 > 360000) continue;
    if (d2 < 1) { dx = 1; dy = i - j; d2 = 1 + dy * dy; }
    const push = 5200 / d2 / Math.sqrt(d2);
    a.vx += dx * push; a.vy += dy * push; b.vx -= dx * push; b.vy -= dy * push;
  }
  for (const { a, b } of graph.edges) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, pull = (d - 105) * 0.045 / d;
    a.vx += dx * pull; a.vy += dy * pull; b.vx -= dx * pull; b.vy -= dy * pull;
  }
  for (const n of list) {
    n.vx -= n.x * 0.006; n.vy -= n.y * 0.009;
    if (n !== graph.dragging) { n.x += Math.max(-20, Math.min(20, n.vx)) * heat; n.y += Math.max(-20, Math.min(20, n.vy)) * heat; }
    n.vx *= 0.6; n.vy *= 0.6;
  }
}

function graphFit() {
  const c = graph.canvas, list = [...graph.nodes.values()];
  if (!c || !list.length) return;
  graph.width = c.clientWidth;
  const xs = list.map(n => n.x), ys = list.map(n => n.y), w = Math.max(...xs) - Math.min(...xs), t = Math.max(...ys) - Math.min(...ys);
  graph.zoom = Math.min(1.7, (c.clientWidth - 170) / (w || 1), (c.clientHeight - 100) / (t || 1));
  graph.zoom = Math.max(0.15, graph.zoom);
  graph.x = c.clientWidth / 2 - graph.zoom * (Math.max(...xs) + Math.min(...xs)) / 2;
  graph.y = c.clientHeight / 2 - graph.zoom * (Math.max(...ys) + Math.min(...ys)) / 2;
}
const radius = n => Math.min(17, 7 + n.degree * 1.3) * (["source", "note"].includes(n.kind) ? 0.6 : 1);

function graphDraw() {
  const c = graph.canvas;
  if (!c || !c.isConnected) return;
  const ratio = window.devicePixelRatio || 1, w = c.clientWidth, t = c.clientHeight;
  if (c.width !== Math.round(w * ratio) || c.height !== Math.round(t * ratio)) { c.width = Math.round(w * ratio); c.height = Math.round(t * ratio); }
  const g = c.getContext("2d"), css = getComputedStyle(document.documentElement), col = name => css.getPropertyValue(name).trim();
  const ink = col("--ink"), soft = col("--ink-2"), surface = col("--surface"), line = col("--line-strong");
  const fill = { contact: col("--blue"), want: col("--orange"), company: col("--aqua"), source: line, note: soft };
  g.setTransform(ratio, 0, 0, ratio, 0, 0); g.clearRect(0, 0, w, t);
  const at = n => [n.x * graph.zoom + graph.x, n.y * graph.zoom + graph.y];
  const center = graph.hover || graph.from || graph.focus, near = new Set([center]);
  if (center) for (const e of graph.edges) { if (e.a.id === center) near.add(e.b.id); if (e.b.id === center) near.add(e.a.id); }
  const font = '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
  const label = (text, x, y, style, colour) => { g.font = `${style} ${font}`; g.lineWidth = 4; g.lineJoin = "round"; g.strokeStyle = surface; g.strokeText(text, x, y); g.fillStyle = colour; g.fillText(text, x, y); };
  g.textAlign = "center";

  for (const e of graph.edges) {
    const hot = center && (e.a.id === center || e.b.id === center), [x1, y1] = at(e.a), [x2, y2] = at(e.b);
    g.globalAlpha = center && !hot ? 0.25 : 1; g.strokeStyle = hot ? ink : line; g.lineWidth = e.soft ? 1 : 1.8;
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
  }
  for (const n of graph.nodes.values()) {
    const [x, y] = at(n), r = radius(n) * Math.max(0.6, Math.min(1.3, graph.zoom));
    g.globalAlpha = center && !near.has(n.id) ? 0.25 : 1;
    g.beginPath();
    if (n.kind === "company" || n.kind === "note") g.roundRect(x - r, y - r, r * 2, r * 2, 4); else g.arc(x, y, n.kind === "want" ? r - 1.5 : r, 0, 7);
    if (n.kind === "want") { g.fillStyle = surface; g.fill(); g.lineWidth = 3.5; g.strokeStyle = fill.want; g.stroke(); }
    else { g.fillStyle = fill[n.kind]; g.fill(); }
    if (n.id === graph.focus || n.id === graph.from) { g.beginPath(); g.arc(x, y, r + 7, 0, 7); g.lineWidth = 2; g.strokeStyle = ink; g.stroke(); }
    if (graph.zoom > 0.45 || near.has(n.id)) label(n.name, x, y + r + 15, ["source", "note"].includes(n.kind) ? "italic 12px" : "600 12.5px", ["source", "note"].includes(n.kind) ? soft : ink);
  }
  // Say how things are connected, but only around the one you are looking at.
  if (center) for (const e of graph.edges) if (e.label && (e.a.id === center || e.b.id === center)) {
    const [x1, y1] = at(e.a), [x2, y2] = at(e.b); g.globalAlpha = 1; label(e.label, (x1 + x2) / 2, (y1 + y2) / 2 + 4, "12px", soft);
  }
  g.globalAlpha = 1;
}
function graphAnimate() {
  cancelAnimationFrame(graph.frame);
  graph.frame = requestAnimationFrame(() => {
    if (graph.heat > 0.02) { graphStep(graph.heat); graph.heat *= graph.dragging ? 1 : 0.95; graphDraw(); graphAnimate(); } else graphDraw();
  });
}
function graphFocus(id) {
  graph.focus = id;
  if (graph.canvas.clientWidth !== graph.width) graphFit();   // the details panel opened or closed
  graphDraw();
}

function graphPage() {
  const canvas = h("canvas", { "aria-label": "Graph of people and companies. The same information is on the People and Companies pages.", role: "img" });
  graph.canvas = canvas; graph.focus = view.open;
  const hit = e => {
    const x = (e.offsetX - graph.x) / graph.zoom, y = (e.offsetY - graph.y) / graph.zoom;
    let best = null, distance = Infinity;
    for (const n of graph.nodes.values()) { const d = Math.hypot(n.x - x, n.y - y) - radius(n) - 7 / graph.zoom; if (d < 0 && d < distance) { best = n; distance = d; } }
    return best;
  };
  let down = null;
  canvas.addEventListener("pointerdown", e => { canvas.setPointerCapture(e.pointerId); down = { x: e.offsetX, y: e.offsetY, gx: graph.x, gy: graph.y, node: hit(e), moved: false }; });
  canvas.addEventListener("pointermove", e => {
    if (!down) { const n = hit(e), id = n ? n.id : null; canvas.style.cursor = n ? "pointer" : "grab"; if (id !== graph.hover) { graph.hover = id; graphDraw(); } return; }
    if (Math.hypot(e.offsetX - down.x, e.offsetY - down.y) > 4) down.moved = true;
    if (!down.moved) return;
    if (down.node) { graph.dragging = down.node; down.node.x = (e.offsetX - graph.x) / graph.zoom; down.node.y = (e.offsetY - graph.y) / graph.zoom; graph.heat = 0.35; graphAnimate(); }
    else { graph.x = down.gx + e.offsetX - down.x; graph.y = down.gy + e.offsetY - down.y; graphDraw(); }
  });
  canvas.addEventListener("pointerup", () => {
    const click = down && !down.moved && down.node; const empty = down && !down.moved && !down.node;
    down = null; graph.dragging = null;
    if (empty && view.open) return closeDrawer();
    if (!click) return;
    if (click.kind === "source") { filters.text = click.name; filters.status = "all"; return go("people"); }
    if (click.kind === "note") return openNote(click.id);
    if (!graph.connect) return openNode(click.id);
    if (!graph.from) { graph.from = click.id; hint.textContent = `Now click who ${click.name} is connected to.`; return graphDraw(); }
    const from = graph.from; connect(false);
    if (from !== click.id) editLink(null, from, click.id);
  });
  canvas.addEventListener("pointerleave", () => { graph.hover = null; graphDraw(); });
  canvas.addEventListener("pointercancel", () => { down = null; graph.dragging = null; });
  canvas.addEventListener("wheel", e => {
    e.preventDefault();
    const z = Math.max(0.15, Math.min(4, graph.zoom * Math.exp(-e.deltaY * 0.0012)));
    graph.x = e.offsetX - (e.offsetX - graph.x) * z / graph.zoom; graph.y = e.offsetY - (e.offsetY - graph.y) * z / graph.zoom; graph.zoom = z; graphDraw();
  }, { passive: false });

  const hint = h("span", { class: "small muted" }), button = h("button", { class: "btn main", onclick: () => connect(!graph.connect) });
  function connect(on) { graph.connect = on; graph.from = null; button.textContent = on ? "Cancel" : "Connect two"; hint.textContent = on ? "Click the first person or company." : "Click to open, drag to move, scroll to zoom."; graphDraw(); }
  const toggle = (key, text, kind) => h("label", { class: "toggle" }, h("input", { type: "checkbox", checked: graph.show[key], onchange: e => { graph.show[key] = e.target.checked; render(); } }), kind && h("span", { class: `mark ${kind}` }), text);
  const empty = !D.people.length && !D.companies.length;
  const page = h("div", { class: "page graph-page" }, h("div", { class: "head" }, h("h1", null, "Graph"), h("div", { class: "row" }, hint, h("button", { class: "btn", onclick: () => { graphFit(); graphDraw(); } }, "Fit"), button)),
    h("div", { class: "row wrap", style: "gap:18px" }, toggle("contact", "Contacts", "contact"), toggle("want", "Want to know", "want"), toggle("company", "Companies", "company"), toggle("source", "Where you found them"), toggle("notes", "Notes")),
    h("div", { class: "graph-box" }, canvas, empty && h("div", { class: "empty" }, "Add a few people and companies, and the connections between them show up here.")));
  connect(false);
  requestAnimationFrame(() => { graphBuild(); graphDraw(); });
  return page;
}
