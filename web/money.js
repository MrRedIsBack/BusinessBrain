"use strict";
// Net worth, spending and earning history, and everything that repeats.

const ACCOUNT_KINDS = [["bank", "Bank"], ["savings", "Savings"], ["investment", "Investments"], ["cash", "Cash"], ["debt", "Debt"]];
const RECURRING_KINDS = [["subscription", "Subscription"], ["bill", "Bill"], ["income", "Regular income"]];
const EVERY = [["month", "Every month"], ["year", "Every year"], ["week", "Every week"]];
const SPACING = [["month", "Every month"], ["3month", "Every 3 months"], ["4week", "Every 4 weeks"], ["week", "Every week"]];
const HIDE = { key: "hidden", label: "Hidden: counts in net worth, but not in money in and out", type: "check" };
const cash = { month: null, range: 12 };
const categories = () => [...D.transactions, ...D.recurring, ...D.planned].map(t => t.category);
const perMonth = r => r.every === "year" ? r.amount / 12 : r.every === "week" ? r.amount * 52 / 12 : r.amount;

// The newest balance of an account on or before a date.
function balanceAt(accountId, date = "9999") {
  return D.balances.filter(b => b.account_id === accountId && b.date <= date).sort((a, b) => a.date.localeCompare(b.date)).pop();
}
// Payments made after the last balance update are added on top, so net worth stays right in
// between. Saving balances confirms every account, which is why the oldest of them counts.
const signed = t => t.type === "income" ? t.amount : -t.amount;
const checkedOn = () => D.accounts.map(a => balanceAt(a.id, today())).filter(Boolean).map(b => b.date).sort()[0] || null;
const paidSince = (date = today()) => { const from = checkedOn(); return from ? sum(D.transactions.filter(t => t.date > from && t.date <= date).map(signed)) : 0; };
const balancesAt = (date, kinds) => sum(D.accounts.filter(a => !kinds || kinds.includes(a.kind)).map(a => (balanceAt(a.id, date) || { amount: 0 }).amount));
const worthAt = date => sum([balancesAt(date), paidSince(date)]);
function monthsBack(n) {
  const now = today().slice(0, 7), months = [];
  for (let i = n - 1; i >= 0; i--) months.push(addMonths(now + "-01", -i).slice(0, 7));
  return months;
}
const counted = t => !t.hidden || D.settings.show_hidden;
const monthTotal = (month, type) => sum(D.transactions.filter(t => counted(t) && t.type === type && t.date.startsWith(month)).map(t => t.amount));

// ---- recurring ----
const following = r => r.every === "week" ? addDays(r.next, 7) : addMonths(r.next, r.every === "year" ? 12 : 1, r.day);
// Paying adds the transaction on its due date and moves on to the next one.
const payOps = r => [put("transactions", { id: newId(), name: r.name, type: r.kind === "income" ? "income" : "expense", amount: r.amount, date: r.next, category: r.category, hidden: r.hidden }), put("recurring", { id: r.id, next: following(r) })];
const pay = r => attempt(() => change(payOps(r), `${r.name} added to ${r.kind === "income" ? "income" : "spending"}`));
const billRow = r => h("div", { class: "side-item" }, h("div", null, h("div", null, r.name), h("div", { class: `small ${r.next < today() ? "late" : "muted"}` }, `${money(r.amount)}, ${inText(r.next)}`)),
  h("button", { class: "btn small", onclick: pay(r) }, r.kind === "income" ? "Received" : "Paid"));

function editRecurring(r) {
  const isNew = !r;
  formDialog({
    title: isNew ? "Add something that repeats" : `Edit ${r.name}`,
    fields: [{ key: "name", label: "Name", full: true, required: true }, { key: "kind", label: "What is it?", type: "choice", options: RECURRING_KINDS },
      { key: "amount", label: "Amount", type: "money", min: 0, required: true }, { key: "every", label: "How often?", type: "select", options: EVERY },
      { key: "next", label: "Next date", type: "date", required: true }, { key: "category", label: "Category", suggest: categories() },
      HIDE, { key: "active", label: "Active (untick when you cancel it)", type: "check" }],
    values: r || { next: today(), active: true },
    save: v => change([put("recurring", { id: isNew ? newId() : r.id, ...v, day: v.next === (r || {}).next ? r.day : asDate(v.next).getDate() })], isNew ? `${v.name} added` : "Saved"),
    extra: isNew ? [] : [["Delete", () => change([remove("recurring", r.id)], `${r.name} deleted`), true]],
  });
}

function recurringTable() {
  const list = [...D.recurring].sort((a, b) => b.active - a.active || a.next.localeCompare(b.next)), live = list.filter(r => r.active);
  const total = kinds => live.filter(r => kinds.includes(r.kind)).reduce((t, r) => t + perMonth(r), 0), due = live.filter(r => r.next <= today());
  const out = total(["subscription", "bill"]);
  return h("section", { class: "stack" }, h("div", { class: "row between wrap" }, h("h2", null, "Subscriptions and bills"), h("div", { class: "row" },
    due.length > 1 && h("button", { class: "btn", onclick: attempt(() => change(due.flatMap(payOps), `${due.length} added`)) }, `Log all ${due.length} due`), h("button", { class: "btn", onclick: () => editRecurring() }, "Add"))),
  !list.length ? h("div", { class: "card empty" }, "Add your phone plan, streaming and anything else that stays the same each month.") : h("div", { class: "table-wrap" }, h("table", null,
    h("thead", null, h("tr", null, h("th", null, "Name"), h("th", null, "Kind"), h("th", null, "Category"), h("th", null, "Next"), h("th", { class: "num" }, "Amount"), h("th", { class: "num" }, "Per month"), h("th", null, ""))),
    h("tbody", null, list.map(r => h("tr", { style: r.active ? "" : "opacity:.55" }, h("td", null, h("button", { class: "text-btn strong", onclick: () => editRecurring(r) }, r.name), r.hidden && hiddenTag()), h("td", null, labelOf(RECURRING_KINDS, r.kind)), h("td", { class: "muted" }, r.category),
      h("td", { class: r.active && r.next < today() ? "late" : "" }, r.active ? when(r.next) : "Stopped"), h("td", { class: "num" }, money(r.amount), h("span", { class: "muted" }, ` / ${r.every}`)), h("td", { class: "num" }, money(perMonth(r))),
      h("td", { class: "num" }, r.active && h("button", { class: "btn small", onclick: pay(r), title: `Adds ${money(r.amount)} on ${shortDate(r.next)} and moves to the next date` }, r.kind === "income" ? "Received" : "Paid"))))),
    h("tfoot", null, h("tr", null, h("td", { colspan: 5 }, `Going out every month (${money(out * 12)} a year)`), h("td", { class: "num" }, money(out)), h("td"))))));
}

// ---- payments still to come ----
const byPlan = (a, b) => (a.due || "9999").localeCompare(b.due || "9999");
// Something paid early counts from today; something ticked off late counts from its date.
const payPlanned = p => attempt(() => change([put("transactions", { id: newId(), name: p.name, type: p.type, amount: p.amount, date: p.due && p.due < today() ? p.due : today(), category: p.category, hidden: p.hidden }), remove("planned", p.id)], `${p.name} added to ${p.type === "income" ? "income" : "expenses"}`));
const payButton = p => h("button", { class: "btn small", onclick: payPlanned(p) }, p.type === "income" ? "Received" : "Paid");
const plannedRow = p => h("div", { class: "side-item" }, h("div", null, h("div", null, p.name), h("div", { class: `small ${p.due && p.due < today() ? "late" : "muted"}` }, `${money(p.amount)}, ${p.due ? inText(p.due) : "no date"}`)), payButton(p));
function nextDates(first, every, count) {
  const day = first && asDate(first).getDate();
  return Array.from({ length: count }, (_, i) => !first ? null : every.endsWith("week") ? addDays(first, i * (every === "week" ? 7 : 28)) : addMonths(first, i * (every === "month" ? 1 : 3), day));
}
function addPlanned(preset = {}) {
  formDialog({
    title: "Add payments to come", intro: "For example, the 6 months of rent you have left.",
    fields: [{ key: "name", label: "Name", full: true, required: true, hint: "e.g. Rent", suggest: D.planned.map(p => p.name) }, { key: "type", label: "Direction", type: "choice", options: [["expense", "I pay it"], ["income", "I receive it"]] },
      { key: "amount", label: "Amount each time", type: "money", min: 0, required: true }, { key: "count", label: "How many are left?", type: "number", min: 1, required: true },
      { key: "due", label: "Next date (empty if unknown)", type: "date" }, { key: "every", label: "How often?", type: "select", options: SPACING }, { key: "category", label: "Category", suggest: categories(), full: true }, HIDE],
    values: { count: 1, due: today(), ...preset },
    save: ({ count, every, due, ...v }) => {
      if (!(v.amount > 0)) throw new Error("Enter an amount above zero.");
      if (!Number.isInteger(count) || count < 1 || count > 120) throw new Error("Choose between 1 and 120 payments.");
      return change(nextDates(due, every, count).map(date => put("planned", { id: newId(), ...v, due: date })), `${plural(count, "payment")} added`);
    },
  });
}
function editPlanned(p) {
  formDialog({
    title: `Edit ${p.name}`, fields: [{ key: "name", label: "Name", full: true, required: true }, { key: "type", label: "Direction", type: "choice", options: [["expense", "I pay it"], ["income", "I receive it"]] },
      { key: "amount", label: "Amount", type: "money", min: 0, required: true }, { key: "due", label: "Date", type: "date" }, { key: "category", label: "Category", suggest: categories(), full: true }, HIDE], values: p,
    save: v => change([put("planned", { id: p.id, ...v })], "Saved"), extra: [["Delete", () => change([remove("planned", p.id)], "Payment deleted"), true]],
  });
}
// Every date of one thing, such as each month of rent.
function plannedDates(list) {
  const first = list[0];
  const el = dialog(first.name, h("div", null, h("div", { style: "margin:14px 0" }, list.map(p => h("div", { class: "side-item" }, h("span", null, p.due ? shortDate(p.due) : "No date"), h("span", { class: "num" }, money(p.amount)),
    h("button", { class: "btn small", onclick: () => { el.close(); editPlanned(p); } }, "Edit")))),
  h("div", { class: "row between" }, h("button", { class: "btn danger", onclick: attempt(async () => { await change(list.map(p => remove("planned", p.id)), `${first.name} deleted`); el.close(); }) }, "Delete all"),
    h("button", { class: "btn", onclick: () => { el.close(); addPlanned({ name: first.name, type: first.type, amount: first.amount, category: first.category, hidden: first.hidden, due: list[list.length - 1].due ? addMonths(list[list.length - 1].due, 1) : null }); } }, "Add more"))));
}
function plannedSection() {
  const groups = new Map();
  for (const p of [...D.planned].sort(byPlan)) { const key = p.type + p.name.toLowerCase(); groups.set(key, [...(groups.get(key) || []), p]); }
  const total = type => sum(D.planned.filter(p => p.type === type).map(p => p.amount)), out = total("expense"), coming = total("income");
  const ready = sum([balancesAt(today(), ["bank", "savings", "cash"]), paidSince()]);
  return h("section", { class: "stack" }, h("div", { class: "row between" }, h("h2", null, "Still to come"), h("button", { class: "btn", onclick: () => addPlanned() }, "Add")),
    !groups.size ? h("div", { class: "card empty" }, "Write down the rent you have left to pay, or money you are expecting, and see what you will have after it.")
      : [h("div", { class: "card stats" }, stat("Left to pay", money(out)), stat("Still coming in", money(coming)), D.accounts.length ? stat("Left after all of this", money(sum([ready, coming, -out]))) : null,
        D.accounts.length ? h("p", { class: "small muted" }, `Starts from the ${money(ready)} in your bank, savings and cash now. Subscriptions and everyday spending are not taken off.`) : null),
      h("div", { class: "table-wrap" }, h("table", null, h("thead", null, h("tr", null, h("th", null, "Name"), h("th", null, "Next"), h("th", { class: "num" }, "Payments left"), h("th", { class: "num" }, "Next amount"), h("th", { class: "num" }, "Total left"), h("th", null, ""))),
        h("tbody", null, [...groups.values()].map(list => h("tr", null, h("td", null, h("button", { class: "text-btn strong", title: "See every date", onclick: () => plannedDates(list) }, list[0].name), list[0].hidden && hiddenTag()),
          h("td", { class: list[0].due && list[0].due < today() ? "late" : "" }, list[0].due ? when(list[0].due) : "No date"), h("td", { class: "num" }, list.length), h("td", { class: "num" }, money(list[0].amount)),
          h("td", { class: "num strong" }, `${list[0].type === "income" ? "+" : ""}${money(sum(list.map(p => p.amount)))}`), h("td", { class: "num" }, payButton(list[0])))))))]);
}

// ---- accounts ----
function editAccount(a) {
  const isNew = !a;
  formDialog({
    title: isNew ? "Add account" : `Edit ${a.name}`, fields: [{ key: "name", label: "Name", full: true, required: true, hint: "e.g. Savings account" }, { key: "kind", label: "Kind", type: "choice", options: ACCOUNT_KINDS },
      ...(isNew ? [{ key: "amount", label: "Balance now (minus if you owe it)", type: "money", required: true }] : [])], values: a || {},
    save: ({ amount, ...v }) => { const id = isNew ? newId() : a.id; return change([put("accounts", { id, ...v }), ...(isNew ? [put("balances", { id: newId(), account_id: id, date: today(), amount })] : [])], isNew ? `${v.name} added` : "Saved"); },
    extra: isNew ? [] : [["Delete with its history", () => change([remove("accounts", a.id)], `${a.name} deleted`), true]],
  });
}
// One form for all balances. Only the ones you change are recorded.
function updateBalances() {
  const date = h("input", { type: "date", value: today(), max: today(), onchange: () => date.value && fill() }), rows = h("div", { class: "fields" }), error = h("p", { class: "error", role: "alert" });
  let inputs = [];
  const fill = () => {
    inputs = D.accounts.map(a => { const before = balanceAt(a.id, date.value), input = h("input", { type: "number", step: "0.01", value: before ? before.amount : "" }); return { a, before, input }; });
    rows.replaceChildren(...inputs.map(({ a, input }) => h("label", { class: "field" }, h("span", null, a.name), input)));
  };
  fill();
  const el = dialog("Update balances", h("form", { onsubmit: async e => {
    e.preventDefault();
    try {
      if (!date.value) throw new Error("Choose a date.");
      const ops = inputs.filter(({ before, input }) => input.value !== "" && !(before && before.date === date.value && Number(input.value) === before.amount)).map(({ a, before, input }) =>
        put("balances", { id: before && before.date === date.value ? before.id : newId(), account_id: a.id, date: date.value, amount: Number(input.value) }));
      if (ops.length) await change(ops, "Balances saved");
      el.close();
    } catch (problem) { error.textContent = problem.message; }
  } }, h("p", { class: "muted", style: "margin:6px 0 14px" }, "Change what moved and check the rest: saving says that all of these are right on that date, so payments up to then are not counted twice. Pick an older date to fill in the past."),
  h("label", { class: "field", style: "max-width:200px" }, h("span", null, "Balances on"), date), rows, error, h("div", { class: "row", style: "justify-content:flex-end" }, h("button", { class: "btn main" }, "Save balances"))));
  if (inputs[0]) inputs[0].input.select();
}

function worthCard() {
  const from = checkedOn(), since = paidSince(), start = addMonths(today(), -cash.range), dates = [...new Set([...D.balances.map(b => b.date), ...(from ? D.transactions.filter(t => t.date > from).map(t => t.date) : [])])].filter(d => d <= today()).sort();
  const inside = cash.range ? dates.filter(d => d > start) : dates, earlier = cash.range && dates.some(d => d <= start);
  const points = [...(earlier ? [start] : []), ...inside].map(date => ({ date, value: worthAt(date) })), now = worthAt(today());
  if (points.length && points[points.length - 1].date !== today()) points.push({ date: today(), value: now });
  const delta = points.length > 1 ? sum([now, -points[0].value]) : null;
  return h("section", { class: "card worth" }, h("div", { class: "stack", style: "align-content:space-between" }, h("div", null, h("h3", null, "Net worth"), h("div", { class: "hero" }, money(now)),
    delta !== null && h("p", { class: "small muted", style: "margin-top:6px" }, `${delta >= 0 ? "▲ Up" : "▼ Down"} ${money(Math.abs(delta))} since ${shortDate(points[0].date)}`),
    from && h("p", { class: "small muted", style: "margin-top:6px" }, since ? `Your balances on ${shortDate(from)}, and ${money(Math.abs(since))} ${since > 0 ? "more in" : "more out"} since then.` : `Your balances on ${shortDate(from)}. Payments after that day are added by themselves.`)), h("div", null, h("button", { class: "btn", onclick: updateBalances }, "Update balances"))),
  h("div", null, points.length > 1 ? [lineChart(points, "Net worth"), asTable(["Date", "Net worth"], points.slice().reverse().map(p => [shortDate(p.date), money(p.value)]))] : h("div", { class: "empty" }, "Your history line starts with the next balance update. You can also add older balances by picking an older date.")));
}
function accountsCard() {
  return h("section", { class: "card" }, h("div", { class: "row between" }, h("h2", null, "Accounts"), h("button", { onclick: () => editAccount() }, "Add")),
    h("table", { style: "margin-top:6px" }, h("tbody", null, D.accounts.map(a => ({ a, b: balanceAt(a.id, today()) })).sort((x, y) => (y.b ? y.b.amount : 0) - (x.b ? x.b.amount : 0)).map(({ a, b }) => h("tr", null, h("td", { style: "padding:5px 0" }, h("button", { class: "text-btn", title: labelOf(ACCOUNT_KINDS, a.kind), onclick: () => editAccount(a) }, a.name)),
      h("td", { class: "num", style: "padding:5px 0", title: b ? `Updated ${shortDate(b.date)}` : "" }, b ? money(b.amount) : "–"))),
      paidSince() ? h("tr", null, h("td", { class: "muted", style: "padding:5px 0" }, `Payments since ${shortDate(checkedOn())}`), h("td", { class: "num muted", style: "padding:5px 0" }, money(paidSince()))) : null)));
}

// ---- transactions ----
function editTransaction(t) {
  formDialog({
    title: "Edit transaction", fields: [{ key: "name", label: "Name", full: true, required: true }, { key: "type", label: "Direction", type: "choice", options: [["expense", "Expense"], ["income", "Income"]] },
      { key: "amount", label: "Amount", type: "money", min: 0, required: true }, { key: "date", label: "Date", type: "date", required: true }, { key: "category", label: "Category", suggest: categories(), full: true }, { key: "note", label: "Note", full: true }, HIDE], values: t,
    save: v => change([put("transactions", { id: t.id, ...v })], "Saved"), extra: [["Delete", () => change([remove("transactions", t.id)], `${t.name} deleted`), true]],
  });
}
const draft = { date: null };
function quickMoney(type) {
  const name = h("input", { placeholder: type === "income" ? "Where from?" : "What was it?", "aria-label": "Name" }), listId = "l" + newId();
  const category = h("input", { placeholder: "Category", "aria-label": "Category", list: listId, autocomplete: "off" });
  const amount = h("input", { type: "number", step: "0.01", min: 0, placeholder: "0.00", "aria-label": "Amount" });
  const date = h("input", { type: "date", value: draft.date || today(), "aria-label": "Date", onchange: () => { draft.date = date.value; } });
  const hidden = h("input", { type: "checkbox" });
  // Picking a name you used before fills in its category and whether it is hidden.
  name.addEventListener("change", () => { const old = D.transactions.filter(t => t.type === type && t.name.toLowerCase() === name.value.trim().toLowerCase()).pop(); if (old) { category.value = category.value || old.category; hidden.checked = old.hidden; } });
  return h("form", { class: `quick money ${type}`, onsubmit: e => { e.preventDefault(); attempt(async () => {
    if (!name.value.trim()) { name.focus(); throw new Error("Give it a name."); }
    if (!(Number(amount.value) > 0)) { amount.focus(); throw new Error("Enter an amount above zero."); }
    if (date.value) cash.month = date.value.slice(0, 7);
    await change([put("transactions", { id: newId(), name: name.value, type, amount: Number(amount.value), date: date.value, category: category.value.trim(), hidden: hidden.checked })], hidden.checked && !D.settings.show_hidden ? "Added as hidden" : "Added");
    $(`.quick.money.${type} input`).focus();
  })(); } }, name, h("div", null, category, h("datalist", { id: listId }, [...new Set(categories().filter(Boolean))].sort().map(c => h("option", { value: c })))), amount, date,
  h("label", { class: "toggle small", title: "Counts in net worth, but not in money in and out" }, hidden, "Hidden"), h("button", { class: "btn main" }, "Add"));
}
const hiddenTag = () => h("span", { class: "tag", style: "margin-left:7px", title: "Counts in net worth, but not in money in and out" }, "Hidden");
const stat = (label, value) => h("div", { class: "stat" }, h("span", { class: "small muted" }, label), h("b", null, value));
const showHidden = on => attempt(() => change([{ op: "settings", values: { show_hidden: on } }]))();

// The expenses or the income of one month. A long list scrolls inside its own box.
function transactionList(type) {
  const all = D.transactions.map((t, i) => [t, i]).filter(([t]) => t.type === type && t.date.startsWith(cash.month)).sort((a, b) => b[0].date.localeCompare(a[0].date) || b[1] - a[1]).map(x => x[0]);
  const list = all.filter(counted), away = all.filter(t => !counted(t));
  return h("section", { class: "stack" }, h("div", { class: "row between" }, h("h2", null, type === "income" ? "Income" : "Expenses"), h("span", { class: "strong num" }, money(sum(list.map(t => t.amount))))), quickMoney(type),
    list.length ? h("div", { class: "table-wrap scroll", "data-keep": `${type} ${cash.month}` }, h("table", null, h("tbody", null, list.map(t => h("tr", { class: "click", onclick: () => editTransaction(t) }, h("td", { class: "small muted", style: "width:90px" }, shortDate(t.date)),
      h("td", null, h("button", { class: "text-btn", onclick: e => { e.stopPropagation(); editTransaction(t); } }, t.name), t.hidden && hiddenTag(), t.note && h("div", { class: "small muted" }, t.note)), h("td", { style: "width:220px" }, t.category && h("span", { class: "tag" }, t.category)), h("td", { class: "num", style: "width:120px" }, money(t.amount)))))))
      : h("p", { class: "small muted" }, `${type === "income" ? "No income" : "No expenses"} in ${monthName(cash.month)}.`),
    away.length ? h("button", { class: "text-btn small muted", style: "justify-self:start", onclick: () => showHidden(true) }, `${plural(away.length, "hidden payment")} not shown (${money(sum(away.map(t => t.amount)))}). Show`) : null);
}

function moneyPage() {
  cash.month = cash.month || today().slice(0, 7);
  const firstMonth = D.transactions.map(t => t.date.slice(0, 7)).sort()[0] || today().slice(0, 7);
  const now = today().slice(0, 7), all = (Number(now.slice(0, 4)) - Number(firstMonth.slice(0, 4))) * 12 + Number(now.slice(5)) - Number(firstMonth.slice(5)) + 1;
  const months = monthsBack(cash.range || Math.max(6, all)).map(month => ({ month, income: monthTotal(month, "income"), expense: monthTotal(month, "expense") }));
  const pick = month => { cash.month = month; render(); };
  const spent = monthTotal(cash.month, "expense"), earned = monthTotal(cash.month, "income"), groups = new Map();
  for (const t of D.transactions) if (t.type === "expense" && t.amount && counted(t) && t.date.startsWith(cash.month)) groups.set(t.category || "No category", (groups.get(t.category || "No category") || 0) + t.amount);
  let rows = [...groups].map(([name, value]) => ({ name, value: sum([value]) })).sort((a, b) => b.value - a.value);
  if (rows.length > 9) rows = [...rows.slice(0, 8), { name: `${rows.length - 8} others`, value: sum(rows.slice(8).map(r => r.value)) }];
  const nothing = !D.accounts.length && !D.transactions.length && !D.recurring.length;

  return h("div", { class: "page" },
    h("div", { class: "head" }, h("h1", null, "Money"), nothing ? h("button", { class: "btn", onclick: importNotion }, "Bring in from Notion") : segmented([[6, "6 months"], [12, "1 year"], [24, "2 years"], [0, "All"]], cash.range, v => { cash.range = v; render(); }, "History")),
    D.accounts.length ? [h("div", { class: "two", style: "grid-template-columns:minmax(0,2.3fr) minmax(0,1fr)" }, worthCard(), accountsCard())]
      : h("div", { class: "card empty" }, "Add your accounts to see your net worth.", h("button", { class: "btn main", onclick: () => editAccount() }, "Add account")),
    h("section", { class: "stack" }, h("div", { class: "row between wrap" }, h("h2", null, "Spending and earning"), h("div", { class: "row" }, h("label", { class: "toggle small", style: "margin-right:14px", title: "Hidden payments always count in net worth" }, h("input", { type: "checkbox", checked: D.settings.show_hidden, onchange: e => showHidden(e.target.checked) }), "Show hidden payments"), h("button", { class: "icon", "aria-label": "Previous month", onclick: () => pick(addMonths(cash.month + "-01", -1).slice(0, 7)) }, "‹"),
      h("span", { class: "strong", style: "min-width:120px;text-align:center" }, monthName(cash.month)), h("button", { class: "icon", "aria-label": "Next month", onclick: () => pick(addMonths(cash.month + "-01", 1).slice(0, 7)) }, "›"))),
    h("div", { class: "two" }, h("div", { class: "card" }, h("div", { class: "row between", style: "margin-bottom:12px" }, h("h3", null, "Month by month"), h("div", { class: "row small muted", style: "gap:14px" }, h("span", { class: "row", style: "gap:6px" }, h("span", { class: "key", style: "background:var(--blue)" }), "In"), h("span", { class: "row", style: "gap:6px" }, h("span", { class: "key", style: "background:var(--orange)" }), "Out"))),
      monthChart(months, cash.month, pick), asTable(["Month", "In", "Out", "Kept"], months.slice().reverse().map(m => [monthName(m.month), money(m.income), money(m.expense), money(sum([m.income, -m.expense]))]))),
    h("div", { class: "card stack" }, h("div", { class: "row between" }, stat("Money in", money(earned)), stat("Money out", money(spent)), stat(earned >= spent ? "Kept" : "Overspent", money(Math.abs(sum([earned, -spent]))))),
      h("h3", null, "Where it went"), rows.length ? categoryBars(rows) : h("p", { class: "muted small" }, `No spending in ${monthName(cash.month)}.`)))),
    transactionList("expense"), transactionList("income"),
    plannedSection(), recurringTable());
}

// ---- Notion ----
async function importNotion() {
  const reply = await call("notion_open").catch(e => { toast(e.message); return {}; });
  if (!reply.tables) return;
  const options = t => t.guess === "people" ? [["people", "People"], ["skip", "Leave out"]] : [["expense", "Spending"], ["income", "Income"], ["balances", "Account balances"], ["skip", "Leave out"]].filter(([v]) => t.has_dates || v === "balances" || v === "skip");
  const picks = reply.tables.map(t => { const el = h("select", { "aria-label": `Import ${t.title} as` }, options(t).map(([v, text]) => h("option", { value: v }, text))); el.value = t.guess; return el; });
  const error = h("p", { class: "error", role: "alert" });
  const el = dialog("Bring in from Notion", h("form", { onsubmit: async e => {
    e.preventDefault();
    try { D = (await call("notion_import", picks.map(p => p.value))).data; render(); el.close(); go(reply.tables[0].guess === "people" ? "people" : "money"); toast("Imported", true); } catch (problem) { error.textContent = problem.message; }
  } }, h("p", { class: "muted", style: "margin:6px 0 14px" }, "Check what each table is. Importing the same file again will not create duplicates."),
  h("div", { class: "table-wrap" }, h("table", null, h("thead", null, h("tr", null, h("th", null, "Table"), h("th", { class: "num" }, "Rows"), h("th", { class: "num" }, "Total"), h("th", null, "Import as"))), h("tbody", null, reply.tables.map((t, i) => h("tr", null,
    h("td", null, t.title, t.skipped ? h("div", { class: "small late" }, `${plural(t.skipped, "row")} without a name, amount or date left out`) : null), h("td", { class: "num" }, t.count), h("td", { class: "num" }, t.total === null ? "" : money(t.total)), h("td", { style: "width:180px" }, picks[i])))))),
  error, h("div", { class: "row", style: "justify-content:flex-end;margin-top:16px" }, h("button", { class: "btn main" }, "Import"))), { wide: true });
}
