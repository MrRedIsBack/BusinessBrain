import json
from datetime import date

import pytest

from brain.demo import build
from brain.store import BrainError, Store, check_brain


def save(table, **record):
    return {"op": "save", "table": table, "record": record}


@pytest.fixture
def store(tmp_path):
    s = Store(tmp_path / "data")
    s.batch([
        save("companies", id="c1", name="Acme"),
        save("people", id="p1", name="Ana", company_id="c1", status="contact"),
        save("people", id="p2", name="Bo"),
        save("links", id="l1", a="p1", b="p2", label="friends"),
        save("actions", id="a1", title="Say hi", about="p2"),
        save("log", id="g1", about="p2", date="2027-01-01", text="Saw in chat"),
    ])
    return s


def test_data_survives_restart(store):
    assert Store(store.folder).data == store.data
    assert store.data["people"][0]["created"] == date.today().isoformat()


def test_partial_edit_keeps_other_fields(store):
    store.batch([save("people", id="p1", role="CEO")])
    assert store.data["people"][0]["name"] == "Ana"
    assert store.data["people"][0]["company_id"] == "c1"


def test_delete_cleans_up_and_undo_restores(store):
    before = json.loads(json.dumps(store.data))
    store.batch([{"op": "delete", "table": "people", "id": "p2"}])
    assert not store.data["links"] and not store.data["actions"] and not store.data["log"]
    store.batch([{"op": "delete", "table": "companies", "id": "c1"}])
    assert store.data["people"][0]["company_id"] is None
    store.undo()
    assert store.data["companies"]
    with pytest.raises(BrainError):
        store.undo()
    assert before["people"][0] == store.data["people"][0]


def test_failed_batch_changes_nothing(store):
    before = store.file.read_text("utf-8")
    with pytest.raises(BrainError):
        store.batch([save("people", id="p3", name="Cy"), save("people", id="p4", name="  ")])
    with pytest.raises(BrainError):
        store.batch([save("actions", id="a2", title="x", due="tomorrow")])
    assert store.file.read_text("utf-8") == before
    assert len(store.data["people"]) == 2


def test_export_import_round_trip(store, tmp_path):
    store.batch([save("people", id="p5", name="Žydrūnas 🚀", notes="a\nb")])
    store.export_to(tmp_path / "out.json")
    other = Store(tmp_path / "other")
    other.batch([save("people", id="x", name="Old")])
    other.import_from(tmp_path / "out.json")
    assert other.data == store.data
    safety = list(other.backups.glob("before-restore-*.json"))
    assert json.loads(safety[0].read_text("utf-8"))["people"][0]["name"] == "Old"


@pytest.mark.parametrize("text", [
    "nope", "[]", "{}", '{"app":"BusinessBrain"}', '{"app":"BusinessBrain","format":99}',
    '{"app":"BusinessBrain","format":1,"people":{}}',
    '{"app":"BusinessBrain","format":1,"people":[{"id":"a","name":5}]}',
    '{"app":"BusinessBrain","format":1,"people":[{"id":"a","name":"A"},{"id":"a","name":"B"}]}',
])
def test_bad_import_is_refused(store, tmp_path, text):
    bad = tmp_path / "bad.json"
    bad.write_text(text)
    before = json.dumps(store.data)
    with pytest.raises(BrainError):
        store.import_from(bad)
    assert json.dumps(store.data) == before


def test_damaged_file_is_kept_and_backup_used(store):
    store.batch([save("people", id="p9", name="Later")])  # first overwrite makes today's backup
    store.file.write_text('{"half":')
    again = Store(store.folder)
    assert "restored from the backup" in again.notice
    assert list(store.folder.glob("brain.damaged-*.json"))
    assert [p["id"] for p in again.data["people"]] == ["p1", "p2"]


def test_two_windows_do_not_overwrite_each_other(store):
    second = Store(store.folder)
    second.batch([save("people", id="p7", name="From window two")])
    store.batch([save("people", id="p8", name="From window one")])
    assert {"p7", "p8"} <= {p["id"] for p in store.data["people"]}


def test_unknown_fields_and_demo_data_are_valid():
    demo = build()
    demo["people"][0]["favourite_tea"] = "green"
    assert check_brain(demo)["people"][0]["favourite_tea"] == "green"
    assert check_brain(build()) == build()


def test_notes_are_saved_backed_up_and_unlinked(store, tmp_path):
    store.batch([save("notes", id="n1", title="", body="Idea\n- [ ] try", linked=["p1", "p2", "gone"], tags=["x"])])
    assert store.data["notes"][0]["linked"] == ["p1", "p2"]
    store.batch([{"op": "delete", "table": "people", "id": "p2"}])
    assert store.data["notes"][0]["linked"] == ["p1"]
    store.export_to(tmp_path / "out.json")
    other = Store(tmp_path / "other")
    other.import_from(tmp_path / "out.json")
    assert other.data["notes"] == store.data["notes"]


def test_file_from_the_first_version_opens_unchanged(store):
    old = json.loads(store.file.read_text("utf-8"))
    del old["notes"]
    store.file.write_text(json.dumps(old), "utf-8")
    again = Store(store.folder)
    assert not again.notice and again.data["notes"] == []
    assert all(again.data[table] == old[table] for table in old)
