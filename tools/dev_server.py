"""Show the demo in a normal browser, for working on the screens and for screenshots.

    python tools/dev_server.py        then open http://127.0.0.1:8765

Only made-up data is used here. The real app does not use this file.
"""
import json
import os
import shutil
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from app import demo_store  # noqa: E402
from brain.api import Api  # noqa: E402

PORT = 8765
store = demo_store()
# File choices come from the environment because a browser can't open the app's own dialogs.
api = Api(store, lambda *_: os.environ.get("OPEN_FILE"), lambda name: store.folder / name)
SHIM = b"""<script>window.pywebview={api:new Proxy({},{get:(_,name)=>(...args)=>fetch('/api/'+String(name),
{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(args)}).then(r=>r.json())})}</script>"""


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args):
        super().__init__(*args, directory=str(ROOT / "web"))

    def reply(self, body, kind):
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path in ("/", "/index.html"):
            html = (ROOT / "web" / "index.html").read_bytes()
            return self.reply(html.replace(b"<body>", b"<body>" + SHIM), "text/html; charset=utf-8")
        super().do_GET()

    def do_POST(self):
        name = self.path.removeprefix("/api/")
        # Other websites can't send JSON here without permission, and "_" names are private.
        if self.headers.get("Content-Type") != "application/json" or name.startswith("_") or not hasattr(Api, name):
            return self.send_error(400)
        args = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.reply(json.dumps(getattr(api, name)(*args)).encode(), "application/json")

    def log_message(self, *_):
        pass


if __name__ == "__main__":
    try:
        ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        shutil.rmtree(store.folder, ignore_errors=True)
