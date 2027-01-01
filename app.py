"""Start BusinessBrain.

    python app.py            your own data
    python app.py --demo     made-up people and money, kept apart from your data
"""
import json
import shutil
import sys
import tempfile
import threading
import time
from pathlib import Path

from brain import windows
from brain.api import Api
from brain.demo import build
from brain.store import Store

ROOT = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))


def demo_store():
    folder = Path(tempfile.mkdtemp(prefix="businessbrain-demo-"))
    (folder / "brain.json").write_text(json.dumps(build()), encoding="utf-8")
    return Store(folder)


def main():
    import webview

    self_test = "--self-test" in sys.argv
    demo = self_test or "--demo" in sys.argv
    store = demo_store() if demo else Store()

    def first(picked):
        return picked if isinstance(picked, str) else (picked[0] if picked else None)

    def ask_open(description, extensions):
        pattern = ";".join(f"*.{e}" for e in extensions)
        return first(window.create_file_dialog(webview.FileDialog.OPEN, file_types=(f"{description} ({pattern})",)))

    def ask_save(name):
        return first(window.create_file_dialog(webview.FileDialog.SAVE, save_filename=name,
                                               file_types=("JSON file (*.json)",)))

    window = webview.create_window(
        "BusinessBrain (demo)" if demo else "BusinessBrain", (ROOT / "web" / "index.html").as_uri(),
        js_api=Api(store, ask_open, ask_save), width=1280, height=840, min_size=(900, 600),
        text_select=True, zoomable=True)

    if not demo:
        threading.Thread(target=windows.add_to_start_menu, daemon=True).start()

    result = {}
    webview.start(check, (window, store, result)) if self_test else webview.start()
    if demo:
        shutil.rmtree(store.folder, ignore_errors=True)
    if self_test:
        # A windowed .exe has no console, so the answer also goes to a file.
        Path("self-test.json").write_text(json.dumps(result), encoding="utf-8")
        sys.exit(0 if result.get("ok") else 1)


def check(window, store, result):
    """Used by the automatic build: open every page in the real window and save something."""
    try:
        for _ in range(120):
            if window.evaluate_js("Boolean(window.appReady)"):
                break
            time.sleep(0.5)
        else:
            raise RuntimeError("the app did not start")
        window.evaluate_js("window.selfTest()")
        for _ in range(60):
            answer = window.evaluate_js("window.selfTestResult || null")
            if answer:
                break
            time.sleep(0.5)
        result["page"] = answer
        result["saved"] = any(p["name"] == "Self Test" for p in Store(store.folder).data["people"])
        result["notes"] = any(n["body"] == "Self test" for n in Store(store.folder).data["notes"])
        result["start_menu"] = windows.add_to_start_menu()
        result["ok"] = answer == "ok" and result["saved"] and result["notes"] and result["start_menu"]
    except Exception as error:
        result["ok"], result["error"] = False, repr(error)
    finally:
        window.destroy()


if __name__ == "__main__":
    main()
