"""Everything BusinessBrain remembers, kept in one readable JSON file.

The file on disk and the file you export have the same format, so a backup is
just a copy and a restore is just reading it back.
"""
import copy
import json
import os
import re
import shutil
import sys
from datetime import date, datetime
from pathlib import Path

FORMAT = 1  # bump when the file layout changes in a way old versions can't read
KEEP_DAILY_BACKUPS = 30

# Default fields for a record in each table. Unknown fields are kept as they are,
# so adding a field later never breaks an old file.
TABLES = {
    "people": {
        "name": "", "status": "want", "company_id": None, "role": "", "source": "",
        "email": "", "phone": "", "link": "", "tags": [], "notes": "",
        "every_days": None, "created": None,
    },
    "companies": {
        "name": "", "status": "watching", "industry": "", "website": "",
        "tags": [], "notes": "", "created": None,
    },
    # Something to do. No "due" means "whenever"; "about" is a person or company id.
    # "part_of" is the goal or skill it is a step towards.
    "actions": {"title": "", "about": None, "part_of": None, "due": None, "done": None, "created": None},
    # Progress is current / target when there is a target, otherwise the steps that are done.
    "goals": {"title": "", "area": "", "why": "", "due": None, "done": None, "target": None, "current": None, "unit": "", "created": None},
    # "proof" is an example to tell in an interview or put on a CV.
    "skills": {"name": "", "status": "have", "level": "good", "category": "", "proof": "", "notes": "", "created": None},
    # Something that happened with a person or company.
    "log": {"about": None, "date": None, "kind": "note", "text": ""},
    # A labelled line in the graph between any two people or companies.
    "links": {"a": None, "b": None, "label": ""},
    # "linked" is a list of the people and companies a note is about.
    "notes": {"title": "", "body": "", "tags": [], "linked": [], "pinned": False, "updated": "", "created": None},
    # Money. Net worth at any date is the sum of each account's latest balance by then.
    "accounts": {"name": "", "kind": "bank", "created": None},
    "balances": {"account_id": None, "date": None, "amount": 0},
    # Hidden payments count towards net worth but not towards money in and out.
    "transactions": {"name": "", "type": "expense", "amount": 0, "date": None, "category": "", "note": "", "hidden": False},
    # Single payments still to come, such as the rent that is left. Paying one turns it into a transaction.
    "planned": {"name": "", "type": "expense", "amount": 0, "due": None, "category": "", "hidden": False, "created": None},
    # Things that stay the same each month. "day" remembers e.g. the 31st across short months.
    "recurring": {
        "name": "", "kind": "subscription", "amount": 0, "every": "month",
        "next": None, "day": None, "category": "", "active": True, "hidden": False, "created": None,
    },
}
CHOICES = {
    ("people", "status"): ("contact", "want"),
    ("companies", "status"): ("watching", "target", "active", "past"),
    ("accounts", "kind"): ("bank", "savings", "investment", "cash", "debt"),
    ("transactions", "type"): ("expense", "income"),
    ("planned", "type"): ("expense", "income"),
    ("skills", "status"): ("have", "learn"),
    ("skills", "level"): ("basic", "good", "strong"),
    ("recurring", "kind"): ("subscription", "bill", "income"),
    ("recurring", "every"): ("week", "month", "year"),
}
REQUIRED = {"people": "name", "companies": "name", "actions": "title",
            "accounts": "name", "transactions": "name", "recurring": "name",
            "planned": "name", "goals": "title", "skills": "name"}
DATES = ("due", "done", "date", "created", "next")
MUST_HAVE_DATE = (("balances", "date"), ("transactions", "date"), ("recurring", "next"), ("log", "date"))
SETTINGS = {"theme": "system", "currency": "GBP", "show_hidden": False}


class BrainError(Exception):
    """A problem worth showing to the user in plain words."""


def default_folder():
    if os.environ.get("BUSINESSBRAIN_DIR"):
        return Path(os.environ["BUSINESSBRAIN_DIR"])
    if sys.platform == "win32":
        return Path(os.environ.get("APPDATA", Path.home())) / "BusinessBrain"
    return Path.home() / ".businessbrain"


def empty():
    return {"app": "BusinessBrain", "format": FORMAT, "settings": dict(SETTINGS),
            **{table: [] for table in TABLES}}


def check_record(table, record):
    """Fill in missing fields and refuse values the app could not show."""
    if not isinstance(record, dict) or not isinstance(record.get("id"), str) or not record["id"]:
        raise BrainError(f"An entry in '{table}' has no id.")
    out = {**copy.deepcopy(TABLES[table]), **record}
    for field, default in TABLES[table].items():
        value = out[field]
        if field in DATES:
            if value in ("", None):
                if (table, field) in MUST_HAVE_DATE:
                    raise BrainError("Please give it a date.")
                out[field] = None
                continue
            try:
                ok = isinstance(value, str) and date.fromisoformat(value).isoformat() == value
            except ValueError:
                ok = False
            if not ok:
                raise BrainError(f"'{value}' is not a date like 2027-01-31.")
        elif field == "tags":
            if not isinstance(value, list):
                raise BrainError("Tags must be a list.")
            out[field] = list(dict.fromkeys(str(t).strip() for t in value if str(t).strip()))
        elif field == "linked":
            if not isinstance(value, list) or not all(isinstance(i, str) for i in value):
                raise BrainError("The links of a note are not valid.")
            out[field] = list(dict.fromkeys(value))
        elif field == "every_days":
            if value in ("", None, 0):
                out[field] = None
            elif isinstance(value, bool) or not isinstance(value, int) or not 1 <= value <= 3650:
                raise BrainError("'Keep in touch' must be a number of days.")
        elif field == "amount":
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not abs(value) < 1e12:
                raise BrainError("The amount must be a number.")
            if value < 0 and table != "balances":
                raise BrainError("Use a positive amount, and choose whether it is money in or out.")
            out[field] = round(value, 2)
        elif field in ("target", "current"):
            if value is not None and (isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 <= value < 1e12):
                raise BrainError("Progress must be a number, zero or more.")
        elif field == "day":
            if value is not None and (isinstance(value, bool) or not isinstance(value, int) or not 1 <= value <= 31):
                raise BrainError("The day of the month must be 1 to 31.")
        elif field in ("active", "pinned", "hidden"):
            if not isinstance(value, bool):
                raise BrainError(f"'{field}' must be true or false.")
        elif default is None:  # a reference to another record
            if value is not None and not isinstance(value, str):
                raise BrainError(f"'{field}' in '{table}' is not valid.")
        elif not isinstance(value, str):
            raise BrainError(f"'{field}' in '{table}' must be text.")
    for (choice_table, field), allowed in CHOICES.items():
        if table == choice_table and out[field] not in allowed:
            raise BrainError(f"'{out[field]}' is not a known {field}.")
    needed = REQUIRED.get(table)
    if needed:
        out[needed] = out[needed].strip()
        if not out[needed]:
            raise BrainError(f"Please give it a {needed}.")
    return out


def check_brain(raw):
    """Turn the contents of a JSON file into a safe, complete brain."""
    if not isinstance(raw, dict) or raw.get("app") != "BusinessBrain":
        raise BrainError("That file is not a BusinessBrain backup.")
    if not isinstance(raw.get("format"), int):
        raise BrainError("That backup does not say which format it uses.")
    if raw["format"] > FORMAT:
        raise BrainError("That backup was made by a newer version of BusinessBrain. Update the app first.")
    data = {**empty(), **raw}
    settings = raw.get("settings")
    data["settings"] = {**SETTINGS, **(settings if isinstance(settings, dict) else {})}
    seen = set()
    for table in TABLES:
        if not isinstance(data[table], list):
            raise BrainError(f"'{table}' in that file is damaged.")
        data[table] = [check_record(table, r) for r in data[table]]
        for record in data[table]:
            if record["id"] in seen:
                raise BrainError(f"The id '{record['id']}' appears twice in that file.")
            seen.add(record["id"])
    return drop_dangling(data)


def drop_dangling(data):
    """Nothing may point at a person or company that does not exist."""
    companies = {c["id"] for c in data["companies"]}
    nodes = companies | {p["id"] for p in data["people"]}
    parts = {x["id"] for x in data["goals"] + data["skills"]}
    for person in data["people"]:
        if person["company_id"] not in companies:
            person["company_id"] = None
    for action in data["actions"]:
        if action["about"] not in nodes:
            action["about"] = None
        if action["part_of"] not in parts:
            action["part_of"] = None
    data["log"] = [e for e in data["log"] if e["about"] in nodes]
    data["links"] = [l for l in data["links"]
                     if l["a"] in nodes and l["b"] in nodes and l["a"] != l["b"]]
    for note in data["notes"]:
        note["linked"] = [i for i in note["linked"] if i in nodes]
    accounts = {a["id"] for a in data["accounts"]}
    data["balances"] = [b for b in data["balances"] if b["account_id"] in accounts]
    return data


class Store:
    def __init__(self, folder=None):
        self.folder = Path(folder or default_folder())
        self.file = self.folder / "brain.json"
        self.backups = self.folder / "backups"
        self.notice = ""  # shown once in the app after a recovery
        self._before = None  # the state the last change can be undone to
        self._stamp = None
        self.data = empty()
        self.folder.mkdir(parents=True, exist_ok=True)
        self._load()

    # ---- reading and writing the file -------------------------------------

    def _load(self):
        if not self.file.exists():
            self._stamp = None
            return
        stamp = self._file_stamp()
        try:
            self.data = self._read(self.file)
        except BrainError as error:
            self._recover(error)
        else:
            self._stamp = stamp

    def _read(self, path):
        try:
            return check_brain(json.loads(Path(path).read_text(encoding="utf-8-sig")))
        except (ValueError, RecursionError) as error:
            raise BrainError("That file is not readable JSON.") from error

    def _recover(self, error):
        """Set a damaged file aside, never delete it, and use the newest good backup."""
        aside = self.folder / f"brain.damaged-{datetime.now():%Y%m%d-%H%M%S-%f}.json"
        os.replace(self.file, aside)
        self.data, used = empty(), None
        for path in sorted(self.backups.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True):
            try:
                self.data, used = self._read(path), path
                break
            except (BrainError, OSError):
                continue
        self._write()
        came_from = f"Your data was restored from the backup {used.name}." if used else \
            "There was no backup to restore, so you are starting empty."
        self.notice = f"Your data file could not be opened ({error}) {came_from} The old file was kept as {aside.name}."

    def _file_stamp(self):
        try:
            info = self.file.stat()
            return info.st_mtime_ns, info.st_size
        except FileNotFoundError:
            return None

    def _refresh(self):
        """Pick up changes made by a second window or by hand."""
        if self._file_stamp() != self._stamp and self.file.exists():
            self._before = None
            self._load()

    def _write(self):
        if self.file.exists():
            self.backups.mkdir(exist_ok=True)
            today = self.backups / f"brain-{date.today().isoformat()}.json"
            if not today.exists():
                shutil.copyfile(self.file, today)
                daily = sorted(p for p in self.backups.glob("brain-*.json")
                               if re.fullmatch(r"brain-\d{4}-\d\d-\d\d\.json", p.name))
                for old in daily[:-KEEP_DAILY_BACKUPS]:
                    old.unlink()
        self._write_to(self.file)
        self._stamp = self._file_stamp()

    def _write_to(self, path):
        # Write a full copy first and swap it in, so a crash can't leave half a file.
        path = Path(path)
        temp = path.with_name(path.name + ".tmp")
        with open(temp, "w", encoding="utf-8") as handle:
            json.dump(self.data, handle, ensure_ascii=False, indent=2)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temp, path)

    def _commit(self, new):
        old, self.data = self.data, new
        try:
            self._write()
        except OSError as error:
            self.data = old
            raise BrainError(f"Could not save: {error}") from error
        self._before = old

    # ---- what the app can do ------------------------------------------------

    def get(self):
        self._refresh()
        return self.data

    def batch(self, ops):
        """Apply several changes together: all of them are saved, or none."""
        self._refresh()
        new = copy.deepcopy(self.data)
        for op in ops:
            if op["op"] == "settings":
                new["settings"].update(op["values"])
                continue
            table = op["table"]
            if table not in TABLES:
                raise BrainError(f"Unknown table '{table}'.")
            if op["op"] == "save":
                self._save_record(new, table, op["record"])
            elif op["op"] == "delete":
                self._delete_record(new, table, op["id"])
            else:
                raise BrainError(f"Unknown change '{op['op']}'.")
        self._commit(drop_dangling(new))
        return self.data

    @staticmethod
    def _save_record(data, table, changes):
        rows = data[table]
        for index, row in enumerate(rows):
            if row["id"] == changes.get("id"):
                rows[index] = check_record(table, {**row, **changes})
                return
        fresh = check_record(table, changes)
        if "created" in TABLES[table] and not fresh["created"]:
            fresh["created"] = date.today().isoformat()
        rows.append(fresh)

    @staticmethod
    def _delete_record(data, table, record_id):
        data[table] = [r for r in data[table] if r["id"] != record_id]
        if table in ("people", "companies"):
            data["actions"] = [a for a in data["actions"] if a["about"] != record_id]

    def undo(self):
        self._refresh()
        if self._before is None:
            raise BrainError("There is nothing to undo.")
        self._commit(self._before)
        self._before = None
        return self.data

    def export_to(self, path):
        self._refresh()
        try:
            self._write_to(path)
        except OSError as error:
            raise BrainError(f"Could not save the backup: {error}") from error

    def import_from(self, path):
        """Replace everything with a backup. The current data is saved first."""
        try:
            new = self._read(path)
        except OSError as error:
            raise BrainError(f"Could not open that file: {error}") from error
        self._refresh()
        self.backups.mkdir(exist_ok=True)
        try:
            self._write_to(self.backups / f"before-restore-{datetime.now():%Y%m%d-%H%M%S-%f}.json")
        except OSError as error:
            raise BrainError(f"Could not save a safety copy first: {error}") from error
        self._commit(new)
        return self.data
