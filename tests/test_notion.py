import io
import zipfile

import pytest

from brain.notion import parse_amount, parse_date, read_export, to_changes
from brain.store import BrainError, Store

ID = "0123456789abcdef0123456789abcdef"


def export(tmp_path):
    inner = io.BytesIO()
    with zipfile.ZipFile(inner, "w") as z:
        z.writestr(f"Finances/Networth {ID}.csv", "\ufeffLocation,Amount\nBig Bank,\"£1,000.50\"\nOverdraft,-£200.00\n")
        z.writestr(f"Finances/March 2026 Expenses {ID}.csv", "Name,Category,Amount,Date\nTea,Food,£2.00,\"March 3, 2026\"\n")
        z.writestr(f"Finances/March 2026 Expenses {ID}_all.csv",
                   "Name,Category,Amount,Date\nTea,Food,£2.00,\"March 3, 2026\"\nTea,Food,£2.00,\"March 3, 2026\"\n"
                   "Refund,Shop,-£5.00,\nNo amount,,,\n")
        z.writestr(f"Finances/March 2026 Income {ID}.csv", "Name,Date,Amount\nGig,\"March 9, 2026\",£90.00\n")
        z.writestr(f"Tasks {ID}.csv", "Name,Done\nx,Yes\n")
    path = tmp_path / "export.zip"
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("Export-Part-1.zip", inner.getvalue())
    return path


def test_import_twice_gives_the_same_result(tmp_path):
    tables = read_export(export(tmp_path))
    assert {t["title"]: t["guess"] for t in tables} == {
        "Networth": "balances", "March 2026 Expenses": "expense", "March 2026 Income": "income"}
    store = Store(tmp_path / "d")
    for _ in range(2):
        store.batch(to_changes(tables, [t["guess"] for t in tables], store.data))
        assert [b["amount"] for b in store.data["balances"]] == [1000.5, -200]
        rows = sorted((t["name"], t["type"], t["amount"], t["date"]) for t in store.data["transactions"])
        assert rows == [("Gig", "income", 90, "2026-03-09"), ("Refund", "income", 5, "2026-03-01"),
                        ("Tea", "expense", 2, "2026-03-03"), ("Tea", "expense", 2, "2026-03-03")]
    assert sum(t["skipped"] for t in tables) == 1


def test_parsing():
    assert parse_amount("-£1,400.00") == -1400
    assert parse_amount("free") is None
    assert parse_date("January 1, 2027") == "2027-01-01"
    assert parse_date("03/02/2026") == "2026-02-03"
    assert parse_date("Jan 5, 2026 10:30 AM") == "2026-01-05"
    assert parse_date("2026-01-05 → 2026-01-09") == "2026-01-05"


def test_wrong_file(tmp_path):
    (tmp_path / "a.zip").write_text("no")
    with pytest.raises(BrainError):
        read_export(tmp_path / "a.zip")
    (tmp_path / "b.csv").write_text("x,y\n1,2\n")
    with pytest.raises(BrainError):
        read_export(tmp_path / "b.csv")


def test_month_totals_keep_extra_columns(tmp_path):
    (tmp_path / "May 2026 Income.csv").write_text('Income,Earned,Goal\nJob,"£1,493.43",£700.00\n', "utf-8")
    [table] = read_export(tmp_path / "May 2026 Income.csv")
    assert table["guess"] == "income"
    assert table["rows"] == [{"name": "Job", "amount": 1493.43, "date": "2026-05-01", "category": "Job",
                              "note": "Total for the month, Goal: £700.00"}]


def test_contacts(tmp_path):
    (tmp_path / "Contacts.csv").write_text(
        "Name,Role,Email,Number,LinkedIn,Industry,Notes,Follow Up,Birthday\n"
        "Ann Example,Engineer at Acme,a@example.com,+1,https://example.com,\"AI, Tech\",Nice,Say hi,May\n"
        "Bob Example,Founder - acme,,,,,,,\n", "utf-8")
    store = Store(tmp_path / "d")
    for _ in range(2):
        store.batch(to_changes(read_export(tmp_path / "Contacts.csv"), ["people"], store.data))
    ann, bob = store.data["people"]
    assert (ann["role"], ann["tags"], ann["notes"]) == ("Engineer", ["AI", "Tech"], "Nice\nBirthday: May")
    assert ann["company_id"] == bob["company_id"] and len(store.data["companies"]) == 1
    assert [(a["title"], a["about"], a["due"]) for a in store.data["actions"]] == [("Say hi", ann["id"], None)]
