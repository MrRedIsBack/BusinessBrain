"use strict";
// Small charts drawn as SVG. Colours come from style.css.

function s(tag, props, ...children) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value); else el.setAttribute(key, value);
  }
  el.append(...children.flat(Infinity).filter(Boolean));
  return el;
}

function showTip(x, y, title, rows) {
  const tip = $("#tip");
  tip.replaceChildren(h("div", { class: "strong" }, title), ...rows.map(([name, value, colour]) =>
    h("div", { class: "row" }, h("span", { class: "row", style: "gap:6px" }, colour && h("span", { class: "key", style: `background:var(${colour})` }), name), h("span", { class: "num" }, value))));
  tip.hidden = false;
  tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, x + 14)) + "px";
  tip.style.top = Math.max(8, y - tip.offsetHeight - 12) + "px";
}
const hideTip = () => { $("#tip").hidden = true; };

// Round numbers for the axis, always including zero when asked.
function scale(low, high, zero) {
  if (zero) { low = Math.min(0, low); high = Math.max(0, high); }
  if (low === high) { low -= 1; high += 1; }
  const raw = (high - low) / 4, power = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].find(m => m * power >= raw) * power;
  const from = Math.floor(low / step) * step, to = Math.ceil(high / step) * step, ticks = [];
  for (let v = from; v <= to + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
  return { from, to, ticks };
}
const axisMoney = (n, top) => top >= 10000 ? new Intl.NumberFormat("en-GB", { style: "currency", currency: D.settings.currency, notation: "compact", maximumFractionDigits: 1 }).format(n) : money(n, true);

// A chart that redraws itself to fit its box.
function chartBox(height, label, draw) {
  const box = h("div", { style: `height:${height}px` });
  let width = 0;
  new ResizeObserver(() => { const w = box.clientWidth; if (w && w !== width) { width = w; box.replaceChildren(s("svg", { class: "chart", viewBox: `0 0 ${w} ${height}`, height, role: "img", "aria-label": label }, draw(w, height))); } }).observe(box);
  return box;
}
function yAxis(axis, w, y, left) {
  const top = Math.max(Math.abs(axis.from), Math.abs(axis.to));
  return axis.ticks.map(t => [s("line", { class: t === 0 ? "base" : "grid", x1: left, x2: w, y1: y(t), y2: y(t) }), s("text", { x: left - 8, y: y(t) + 4, "text-anchor": "end" }, axisMoney(t, top))]);
}

// points: [{date, value}] oldest first
function lineChart(points, label) {
  return chartBox(210, label, (w, height) => {
    const left = 58, right = 14, top = 12, bottom = 26, axis = scale(Math.min(...points.map(p => p.value)), Math.max(...points.map(p => p.value)));
    const span = Math.max(1, daysBetween(points[0].date, points[points.length - 1].date));
    const x = d => left + 6 + (w - left - right - 6) * daysBetween(points[0].date, d) / span, y = v => top + (height - top - bottom) * (axis.to - v) / (axis.to - axis.from);
    const path = points.map((p, i) => `${i ? "L" : "M"}${x(p.date)},${y(p.value)}`).join(""), last = points[points.length - 1];
    const cross = s("line", { class: "base", y1: top, y2: height - bottom, visibility: "hidden" }), dot = s("circle", { r: 5, fill: "var(--blue)", stroke: "var(--surface)", "stroke-width": 2, cx: x(last.date), cy: y(last.value) });
    const labels = Math.min(points.length, Math.max(2, Math.floor((w - left) / 120))), shown = [...new Set(Array.from({ length: labels }, (_, i) => Math.round(i * (points.length - 1) / (labels - 1 || 1))))];
    const move = e => {
      const px = e.clientX - e.currentTarget.ownerSVGElement.getBoundingClientRect().left;
      const p = points.reduce((a, b) => Math.abs(x(b.date) - px) < Math.abs(x(a.date) - px) ? b : a);
      for (const k of ["x1", "x2"]) cross.setAttribute(k, x(p.date));
      cross.setAttribute("visibility", "visible"); dot.setAttribute("cx", x(p.date)); dot.setAttribute("cy", y(p.value));
      showTip(e.clientX, e.clientY, shortDate(p.date), [[label, money(p.value)]]);
    };
    const leave = () => { hideTip(); cross.setAttribute("visibility", "hidden"); dot.setAttribute("cx", x(last.date)); dot.setAttribute("cy", y(last.value)); };
    return [yAxis(axis, w, y, left), cross, s("path", { d: `${path}L${x(last.date)},${height - bottom}L${x(points[0].date)},${height - bottom}Z`, fill: "var(--blue)", opacity: .1 }),
      s("path", { d: path, fill: "none", stroke: "var(--blue)", "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }), dot,
      shown.map((i, n) => s("text", { x: x(points[i].date), y: height - 6, "text-anchor": n === shown.length - 1 && n ? "end" : n ? "middle" : "start" }, shortDate(points[i].date))),
      s("rect", { x: left, y: 0, width: Math.max(0, w - left), height: height - bottom, fill: "transparent", onpointermove: move, onpointerleave: leave })];
  });
}

// months: [{month, income, expense}] oldest first
function monthChart(months, selected, pick) {
  return chartBox(230, "Money in and out for each month", (w, height) => {
    const left = 58, top = 10, bottom = 26, axis = scale(0, Math.max(1, ...months.flatMap(m => [m.income, m.expense])), true);
    const y = v => top + (height - top - bottom) * (axis.to - v) / (axis.to - axis.from), band = (w - left) / months.length, bar = Math.max(2, Math.min(20, (band - 8) / 2 - 1));
    const every = Math.ceil(38 / band);
    const column = (x, v, colour) => { const r = Math.min(4, bar / 2, y(0) - y(v)); return v > 0 && s("path", { fill: `var(${colour})`, d: `M${x},${y(0)}V${y(v) + r}q0,${-r} ${r},${-r}h${bar - 2 * r}q${r},0 ${r},${r}V${y(0)}Z` }); };
    return [yAxis(axis, w, y, left), months.map((m, i) => {
      const mid = left + band * (i + .5);
      return [column(mid - bar - 1, m.income, "--blue"), column(mid + 1, m.expense, "--orange"),
        (months.length - 1 - i) % every === 0 && s("text", { x: mid, y: height - 6, "text-anchor": "middle" }, asDate(m.month + "-01").toLocaleDateString("en-GB", { month: "short", ...(m.month.endsWith("-01") || band > 75 ? { year: "2-digit" } : {}) })),
        s("rect", { class: `hit click ${m.month === selected ? "on" : ""}`, x: left + band * i, y: 0, width: band, height: height - bottom, onclick: () => pick(m.month),
          onpointermove: e => showTip(e.clientX, e.clientY, monthName(m.month), [["In", money(m.income), "--blue"], ["Out", money(m.expense), "--orange"], [m.income >= m.expense ? "Kept" : "Overspent", money(Math.abs(sum([m.income, -m.expense])))]]), onpointerleave: hideTip })];
    })];
  });
}
function categoryBars(rows) {
  const top = Math.max(...rows.map(r => r.value)), total = sum(rows.map(r => r.value));
  return h("div", null, rows.map(r => h("div", { class: "hbar", onpointermove: e => showTip(e.clientX, e.clientY, r.name, [["Spent", money(r.value)], ["Share", `${Math.round(100 * r.value / total)}%`]]), onpointerleave: hideTip },
    h("span", null, r.name), h("i", { style: `width:${100 * r.value / top}%` }), h("span", { class: "num small" }, money(r.value)))));
}
const asTable = (heads, rows) => h("details", null, h("summary", null, "Show the numbers"), h("table", null, h("thead", null, h("tr", null, heads.map((t, i) => h("th", { class: i ? "num" : "" }, t)))),
  h("tbody", null, rows.map(r => h("tr", null, r.map((c, i) => h("td", { class: i ? "num" : "" }, c)))))));
