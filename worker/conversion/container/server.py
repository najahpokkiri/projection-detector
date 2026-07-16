import json
import subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class ControlHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def setup(self):
        super().setup()
        self.connection.settimeout(3)

    def log_message(self, _format, *_args):
        # Request bodies, filenames, and raw source data must never enter logs.
        return

    def reply(self, status, payload):
        body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/healthz":
            return self.reply(200, {"status": "ok"})
        return self.reply(404, {"error": "not_found"})

    def do_POST(self):
        if self.path != "/control":
            return self.reply(404, {"error": "not_found"})
        length = self.headers.get("Content-Length")
        if length is None or not length.isdigit() or int(length) > 512:
            self.close_connection = True
            return self.reply(400, {"error": "invalid_control_payload"})
        try:
            payload = json.loads(self.rfile.read(int(length)))
        except (UnicodeDecodeError, json.JSONDecodeError):
            return self.reply(400, {"error": "invalid_control_payload"})
        if not isinstance(payload, dict):
            return self.reply(400, {"error": "invalid_control_payload"})
        correlation_id = payload.get("correlation_id")
        if payload.get("action") != "gdal-version" or not isinstance(correlation_id, str) or not correlation_id.startswith("pf201-"):
            return self.reply(400, {"error": "action_not_allowed"})
        try:
            version = subprocess.run(["gdalinfo", "--version"], check=True, capture_output=True, text=True, timeout=3).stdout.strip()
        except (OSError, subprocess.SubprocessError):
            return self.reply(503, {"error": "gdal_unavailable"})
        return self.reply(200, {"correlation_id": correlation_id, "gdal_version": version})


class ControlServer(ThreadingHTTPServer):
    daemon_threads = True


ControlServer(("0.0.0.0", 8080), ControlHandler).serve_forever()
