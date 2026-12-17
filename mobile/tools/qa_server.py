#!/usr/bin/env python3
"""QA preview server for the Flutter web build on port 3220.

Serves `build/web` and proxies the API + media to the local Next.js backend so
the Flutter web app can call its API same-origin (CanvasKit needs CORS-clean
image fetches). Only used for screenshots/QA — not part of the app.

    python3 tools/qa_server.py [--port 3220] [--api http://127.0.0.1:3210]
"""
import argparse
import os
import sys
import urllib.error
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

WEB_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "build", "web"))
API_BASE = "http://127.0.0.1:3210"
PROXY_PREFIXES = ("/api/", "/photos", "/music/", "/uploads/")


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=WEB_ROOT, **kwargs)

    def _is_proxy(self, path: str) -> bool:
        return path.startswith(PROXY_PREFIXES)

    def _proxy(self):
        url = API_BASE + self.path
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else None
        headers = {}
        for key in ("Content-Type", "Authorization", "Accept"):
            if self.headers.get(key):
                headers[key] = self.headers[key]
        request = urllib.request.Request(url, data=body, headers=headers, method=self.command)
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                payload = response.read()
                self.send_response(response.status)
                content_type = response.headers.get("Content-Type", "application/octet-stream")
                self.send_header("Content-Type", content_type)
                self.send_header("Content-Length", str(len(payload)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(payload)
        except urllib.error.HTTPError as error:
            payload = error.read()
            self.send_response(error.code)
            self.send_header("Content-Type", error.headers.get("Content-Type", "application/json"))
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
        except Exception as error:  # noqa: BLE001 - surface the failure as JSON
            message = ("{\"ok\":false,\"error\":\"preview proxy could not reach API: %s\"}" % str(error).replace('"', "'")).encode()
            self.send_response(502)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(message)))
            self.end_headers()
            self.wfile.write(message)

    def do_GET(self):  # noqa: N802
        if self._is_proxy(self.path):
            self._proxy()
        else:
            super().do_GET()

    def do_HEAD(self):  # noqa: N802
        if self._is_proxy(self.path):
            self._proxy()
        else:
            super().do_HEAD()

    def do_POST(self):  # noqa: N802
        self._proxy()

    def do_PATCH(self):  # noqa: N802
        self._proxy()

    def do_DELETE(self):  # noqa: N802
        self._proxy()

    def do_OPTIONS(self):  # noqa: N802
        if self._is_proxy(self.path):
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
            self.end_headers()
        else:
            self.send_response(404)
            self.end_headers()

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):  # keep the console quiet but useful
        if any(code in fmt for code in ("404", "500", "502")):
            sys.stderr.write("[qa_server] " + fmt % args + "\n")


def main():
    global API_BASE
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=3220)
    parser.add_argument("--api", default=API_BASE)
    args = parser.parse_args()

    API_BASE = args.api.rstrip("/")

    if not os.path.isdir(WEB_ROOT):
        sys.exit("build/web not found — run `flutter build web --release` first")

    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    print(f"Rent Hub web preview: http://127.0.0.1:{args.port}  (API → {API_BASE})")
    print("QA routes, e.g. /?screen=home&as=tenant")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.shutdown()


if __name__ == "__main__":
    main()
