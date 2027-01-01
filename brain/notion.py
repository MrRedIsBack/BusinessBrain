"""Read contacts and finance tables out of a Notion export (a .zip or a single .csv).

Notion exports each table as a CSV. These shapes are recognised:
  * transactions: Name, Amount, Date and maybe Category
  * month totals: Expense, Spent  or  Income, Earned
  * balances:     Location (or Account), Amount and no Date
  * contacts:     Name with any of Role, Email, Number, LinkedIn, Industry, Notes, Follow Up
"""
import csv
import hashlib
import io
import re
import zipfile
from datetime import date, datetime
from pathlib import Path

from .store import BrainError

MAX_BYTES = 200_000_000  # refuse absurd archives
MONTHS = ("january february march april may june july august september october november december").split()


def make_id(*parts):
    """The same row always gets the same id, so importing twice never duplicates it."""
    return "n_" + hashlib.sha256("\x1f".join(map(str, parts)).encode()).hexdigest()[:20]


def parse_amount(text):
    text = str(text).strip().replace("\u2212", "-")
    negative = "-" in text or text.startswith("(")
    digits = re.sub(r"[^\d.]", "", text)
    try:
        return round(-float(digits) if negative else float(digits), 2)
    except ValueError:
        return None


def parse_date(text):
    text = str(text).split("\u2192")[0].strip()
    text = re.sub(r"\s*\(.*\)$", "", text)
    text = re.sub(r"[T ,]+\d{1,2}:\d\d.*$", "", text)
    for pattern in ("%Y-%m-%d", "%Y/%m/%d", "%B %d, %Y", "%b %d, %Y", "%d %B %Y", "%d %b %Y", "%d/%m/%Y"):
        try:
            return datetime.strptime(text, pattern).date().isoformat()
        except ValueError:
            continue
    return None


def month_in(title):
    """'May 2026 Expenses' -> '2026-05-01', used for rows with no date of their own."""
    match = re.search(r"([a-z]+)\s+(\d{4})", title.lower())
    if match and match[1] in MONTHS:
        return date(int(match[2]), MONTHS.index(match[1]) + 1, 1).isoformat()
    return None


def csv_files(path):
    """Yield (title, text) for every CSV, looking inside nested zips as Notion makes them."""
    path = Path(path)
    budget = [MAX_BYTES]
    found = {}

    def add(name, raw):
        stem = re.sub(r"\.csv$", "", name, flags=re.I)
        full = stem.endswith("_all")  # Notion also writes a filtered copy; "_all" has every row
        key = stem[:-4] if full else stem
        if full or key not in found:
            found[key] = raw.decode("utf-8-sig", errors="replace")

    def walk(archive, depth):
        for info in archive.infolist():
            lower = info.filename.lower()
            if not lower.endswith((".csv", ".zip")) or "__macosx" in lower:
                continue
            budget[0] -= info.file_size
            if budget[0] < 0:
                raise BrainError("That export is too large to read.")
            raw = archive.read(info)
            if lower.endswith(".csv"):
                add(info.filename, raw)
            elif depth < 2:
                with zipfile.ZipFile(io.BytesIO(raw)) as inner:
                    walk(inner, depth + 1)

    try:
        if path.suffix.lower() == ".zip":
            with zipfile.ZipFile(path) as archive:
                walk(archive, 0)
        else:
            add(path.name, path.read_bytes())
    except (OSError, zipfile.BadZipFile, RuntimeError, NotImplementedError) as error:
        raise BrainError("That file could not be opened as a Notion export.") from error
    for key, text in found.items():
        title = re.sub(r"\s+[0-9a-f]{32}$", "", key.replace("\\", "/").split("/")[-1])
        yield title, text


def read_export(path):
    """Describe every useful table found. Nothing is saved yet."""
    tables = []
    for title, text in csv_files(path):
        reader = csv.DictReader(io.StringIO(text))
        rows = [{(k or "").strip().lower(): (k, (v or "").strip()) for k, v in row.items() if isinstance(v, str)}
                for row in reader]
        rows = [r for r in rows if any(value for _, value in r.values())]
        columns = {(name or "").strip().lower() for name in reader.fieldnames or []}
        if not rows:
            continue
        table = money_table(title, columns, rows) or people_table(columns, rows)
        if table:
            tables.append({"title": title, "total": None, "has_dates": False, "skipped": 0, **table})
    if not tables:
        raise BrainError("No contacts or finance tables were found. In Notion, export the page as "
                         "'Markdown & CSV' with subpages included.")
    order = {"people": 0, "balances": 1}
    return sorted(tables, key=lambda t: (order.get(t["guess"], 2), t["rows"][0].get("date") or "" if t["rows"] else ""))


def first_of(columns, *names):
    return next((n for n in names if n in columns), None)


def leftovers(row, used):
    """Columns the app has no place for go into the note, so nothing is lost."""
    return ", ".join(f"{name.strip()}: {value}" for key, (name, value) in row.items() if value and key not in used)


def money_table(title, columns, rows):
    amount = first_of(columns, "amount", "spent", "earned", "price", "cost", "value", "balance", "total")
    name = first_of(columns, "name", "location", "account", "expense", "income", "item", "description", "title")
    if not amount or not name:
        return None
    when, category = first_of(columns, "date", "day", "when"), first_of(columns, "category", "type", "tag", "tags")
    balances = bool(first_of(columns, "location", "account", "balance")) and not when
    summary = name in ("expense", "income")  # one row per category with the month's total
    fallback, out, skipped = month_in(title), [], 0
    for row in rows:
        def get(column):
            return row.get(column, ("", ""))[1] if column else ""
        value, day = parse_amount(get(amount)), parse_date(get(when)) or fallback
        if value is None or (not balances and not day):
            skipped += 1
            continue
        label = get(category) or (get(name) if summary else "")
        note = leftovers(row, {amount, name, when, category})
        if summary:
            note = ", ".join(filter(None, ["Total for the month", note]))
        out.append({"name": get(name).replace("\\", "/") or "Untitled", "amount": value, "date": day,
                    "category": label.replace("\\", "/"), "note": note})
    income = name == "income" or amount == "earned" or re.search(r"income|earning|salary", title, re.I)
    return {"guess": "balances" if balances else "income" if income else "expense", "rows": out, "skipped": skipped,
            "total": round(sum(r["amount"] for r in out), 2), "has_dates": all(r["date"] for r in out)}


def split_role(text):
    """'Engineer at Acme' and 'Engineer - Acme' -> ('Engineer', 'Acme')"""
    for divider in (" at ", " @ ", " - ", " \u2013 "):
        role, found, company = text.partition(divider)
        if found and role.strip() and company.strip():
            return role.strip(), company.strip()
    return text, ""


def people_table(columns, rows):
    if "name" not in columns or not columns & {"email", "linkedin", "phone", "number", "role", "company"}:
        return None
    phone, tags = first_of(columns, "phone", "number", "phone number"), first_of(columns, "industry", "tags", "tag")
    link = first_of(columns, "linkedin", "link", "url", "website")
    follow = first_of(columns, "follow up", "follow-up", "next step", "next action")
    out, skipped = [], 0
    for row in rows:
        def get(column):
            return row.get(column, ("", ""))[1] if column else ""
        if not get("name"):
            skipped += 1
            continue
        role, company = (get("role"), get("company")) if get("company") else split_role(get("role"))
        rest = leftovers(row, {"name", "email", "role", "company", "notes", phone, tags, link, follow})
        out.append({"name": get("name"), "role": role, "company": company, "email": get("email"), "phone": get(phone),
                    "link": get(link), "tags": [t.strip() for t in get(tags).split(",") if t.strip()],
                    "notes": "\n".join(filter(None, [get("notes"), rest])), "follow": get(follow)})
    return {"guess": "people", "rows": out, "skipped": skipped}


def to_changes(tables, choices, data, today=None):
    """Turn the chosen tables into changes for Store.batch.

    choices: "expense", "income", "balances", "people" or "skip" for each table.
    """
    today = today or date.today().isoformat()
    accounts = {a["name"].lower(): a["id"] for a in data["accounts"]}
    companies = {c["name"].lower(): c["id"] for c in data["companies"]}
    people = {p["name"].lower() for p in data["people"]}
    balance_ids = {(b["account_id"], b["date"]): b["id"] for b in data["balances"]}
    seen, ops = {}, []

    def save(table, **record):
        ops.append({"op": "save", "table": table, "record": record})

    def add_balance(row):
        key = row["name"].lower()
        if key not in accounts:
            accounts[key] = make_id("account", key)
            save("accounts", id=accounts[key], name=row["name"], kind=guess_kind(row))
        account, day = accounts[key], row["date"] or today
        save("balances", id=balance_ids.get((account, day)) or make_id("balance", account, day),
             account_id=account, date=day, amount=row["amount"])

    def add_person(row):
        key = row["name"].lower()
        if key in people:  # already here, and maybe edited since: leave them alone
            return
        people.add(key)
        company = row["company"].lower()
        if company and company not in companies:
            companies[company] = make_id("company", company)
            save("companies", id=companies[company], name=row["company"])
        fields = {k: row[k] for k in ("name", "role", "email", "phone", "link", "tags", "notes")}
        save("people", id=make_id("person", key), status="contact", company_id=companies.get(company), **fields)
        if row["follow"]:
            save("actions", id=make_id("follow", key), title=row["follow"], about=make_id("person", key))

    def add_transaction(row, choice, title):
        if not row["date"]:
            raise BrainError(f"'{title}' has no dates, so it can only be imported as balances.")
        # A negative expense is a refund (money in), and the other way round.
        kind = choice if row["amount"] >= 0 else {"expense": "income", "income": "expense"}[choice]
        key = (kind, row["name"], row["date"], abs(row["amount"]))
        seen[key] = seen.get(key, 0) + 1  # two identical coffees on one day are two rows
        save("transactions", id=make_id("transaction", *key, seen[key]), type=kind, name=row["name"],
             amount=abs(row["amount"]), date=row["date"], category=row["category"], note=row["note"])

    for table, choice in zip(tables, choices):
        if choice == "skip":
            continue
        if (choice == "people") != (table["guess"] == "people"):
            raise BrainError(f"'{table['title']}' can't be imported that way.")
        for row in table["rows"]:
            if choice == "balances":
                add_balance(row)
            elif choice == "people":
                add_person(row)
            else:
                add_transaction(row, choice, table["title"])
    return ops


def guess_kind(row):
    name = row["name"].lower()
    for kind, words in (("investment", "stock stocks shares invest investment fund crypto pension"), ("savings", "sav isa"),
                        ("debt", "credit loan debt"), ("cash", "cash")):
        if any(word in name.split() or (word == "sav" and "sav" in name) for word in words.split()):
            return kind
    return "debt" if row["amount"] < 0 else "bank"
