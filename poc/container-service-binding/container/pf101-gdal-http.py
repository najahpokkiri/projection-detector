#!/usr/bin/env python3
"""PF-101 POC adapter: fixed action vocabulary, no caller-supplied argv."""
import json
import subprocess
import time
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ALLOWED = {"gdal-version", "delay"}

def response(handler, status, body):
    encoded = json.dumps(body, separators=(",", ":")).encode()
    handler.send_response(status)
    handler.send_header("content-type", "application/json")
    handler.send_header("content-length", str(len(encoded)))
    handler.end_headers()
    handler.wfile.write(encoded)

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        return

    def do_POST(self):
        if self.path != "/v1/execute":
            return response(self, HTTPStatus.NOT_FOUND, {"error": "PF101_NOT_FOUND"})
        try:
            length = int(self.headers.get("content-length", "0"))
            if length < 1 or length > 4096:
                raise ValueError
            payload = json.loads(self.rfile.read(length))
            trace_id = payload["trace_id"]
            action = payload["action"]
            if not isinstance(trace_id, str) or not trace_id.startswith("pf101-"):
                return response(self, HTTPStatus.BAD_REQUEST, {"error": "PF101_INVALID_TRACE"})
            if "argv" in payload or "command" in payload:
                return response(self, HTTPStatus.BAD_REQUEST, {"error": "PF101_ARGUMENTS_NOT_ACCEPTED"})
            if action not in ALLOWED:
                return response(self, HTTPStatus.BAD_REQUEST, {"error": "PF101_ACTION_NOT_ALLOWED"})
            delay_ms = payload.get("delay_ms", 0)
            if not isinstance(delay_ms, int) or delay_ms < 0 or delay_ms > 3000:
                return response(self, HTTPStatus.BAD_REQUEST, {"error": "PF101_INVALID_LIMIT"})
            print(json.dumps({"pf101": "container-received", "trace_id": trace_id, "action": action}), flush=True)
            if action == "delay":
                time.sleep(delay_ms / 1000)
                result = {"trace_id": trace_id, "action": action}
            else:
                # Fixed executable and fixed argument vector; no input is interpolated.
                version = subprocess.run(["gdalinfo", "--version"], check=True, capture_output=True, text=True, timeout=5).stdout.strip()
                result = {"trace_id": trace_id, "action": action, "gdal_version": version}
            print(json.dumps({"pf101": "container-completed", "trace_id": trace_id, "action": action}), flush=True)
            return response(self, HTTPStatus.OK, result)
        except (ValueError, KeyError, json.JSONDecodeError):
            return response(self, HTTPStatus.BAD_REQUEST, {"error": "PF101_INVALID_REQUEST"})
        except subprocess.TimeoutExpired:
            return response(self, HTTPStatus.GATEWAY_TIMEOUT, {"error": "PF101_GDAL_TIMEOUT"})
        except subprocess.CalledProcessError:
            return response(self, HTTPStatus.BAD_GATEWAY, {"error": "PF101_GDAL_FAILED"})

ThreadingHTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
