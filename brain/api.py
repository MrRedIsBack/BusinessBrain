"""The functions the screens can call. Every reply is {"ok": true, ...} or {"ok": false, "error": "..."}."""
import functools
import os
import subprocess
import sys
import threading
import webbrowser
from datetime import date
from urllib.parse import urlparse

from . import __version__, notion, windows
from .store import BrainError


def answer(method):
    @functools.wraps(method)
    def wrapped(self, *args):
        try:
            with self._lock:
                return {"ok": True, **(method(self, *args) or {})}
        except BrainError as error:
            return {"ok": False, "error": str(error)}
    return wrapped


class Api:
    # Names start with "_" so the window does not expose them to the page.
    def __init__(self, store, ask_open, ask_save):
        self._store = store
        self._ask_open = ask_open  # (description, extensions) -> path or None
        self._ask_save = ask_save  # (suggested file name) -> path or None
        self._lock = threading.RLock()
        self._notion = None

    @answer
    def get(self):
        data = self._store.get()
        notice, self._store.notice = self._store.notice, ""
        return {"data": data, "notice": notice, "version": __version__, "folder": str(self._store.folder),
                "windows_dark": windows.prefers_dark()}

    @answer
    def batch(self, ops):
        return {"data": self._store.batch(ops)}

    @answer
    def undo(self):
        return {"data": self._store.undo()}

    @answer
    def export(self):
        path = self._ask_save(f"businessbrain-{date.today().isoformat()}.json")
        if not path:
            return {"cancelled": True}
        self._store.export_to(path)
        return {"path": str(path)}

    @answer
    def restore(self):
        path = self._ask_open("BusinessBrain backup", ["json"])
        if not path:
            return {"cancelled": True}
        return {"data": self._store.import_from(path)}

    @answer
    def notion_open(self):
        path = self._ask_open("Notion export", ["zip", "csv"])
        if not path:
            return {"cancelled": True}
        self._notion = notion.read_export(path)
        return {"tables": [{**{k: t[k] for k in ("title", "guess", "skipped", "total", "has_dates")},
                            "count": len(t["rows"])} for t in self._notion]}

    @answer
    def notion_import(self, choices):
        if self._notion is None:
            raise BrainError("Choose the Notion export first.")
        ops = notion.to_changes(self._notion, choices, self._store.get())
        data = self._store.batch(ops)
        self._notion = None
        return {"data": data}

    @answer
    def open_link(self, url):
        if urlparse(url).scheme not in ("http", "https", "mailto", "tel"):
            raise BrainError("Only web, email and phone links can be opened.")
        webbrowser.open(url)

    @answer
    def open_folder(self):
        folder = str(self._store.folder)
        if sys.platform == "win32":
            os.startfile(folder)
        else:
            subprocess.Popen(["open" if sys.platform == "darwin" else "xdg-open", folder])
