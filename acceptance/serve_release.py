#!/usr/bin/env python3
"""为 proof-releases/<edition>/public 提供静态服务，对未知路由回退 index.html（SPA）。"""
import http.server
import sys
from functools import partial
from pathlib import Path

ROOT = Path(sys.argv[1]).resolve()
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 5180


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        candidate = ROOT / path.lstrip("/")
        if path != "/" and not candidate.exists() and "." not in Path(path).name:
            self.path = "/index.html"
        return super().do_GET()

    def log_message(self, fmt, *args):
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))


server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
print(f"serving {ROOT} on http://127.0.0.1:{PORT}", flush=True)
server.serve_forever()
