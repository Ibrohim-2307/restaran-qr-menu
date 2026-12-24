#!/usr/bin/env python3
"""SAFFRON QR Menu & Waiter Panel — Thread-safe zero-dependency HTTP + JSON API server."""

from __future__ import annotations

import json
import mimetypes
import os
import re
import sys
import threading
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urlparse

HOST = "0.0.0.0"
PORT = int(os.environ.get("PORT", "8095"))

ROOT_DIR = Path(__file__).resolve().parent
DATA_DIR = ROOT_DIR / "data"
ORDERS_FILE = DATA_DIR / "orders.json"
CALLS_FILE = DATA_DIR / "calls.json"
PUBLIC_URL_FILE = DATA_DIR / "public_url.txt"
MENU_STATE_FILE = DATA_DIR / "menu_state.json"

VALID_ORDER_STATUSES = {"new", "preparing", "ready", "served", "cancelled"}
VALID_CALL_STATUSES = {"active", "done"}

NO_CACHE_EXTS = {".html", ".htm", ".js", ".mjs", ".css", ".json"}

CUSTOM_MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".ico": "image/x-icon",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".txt": "text/plain; charset=utf-8",
}

_orders_lock = threading.Lock()
_calls_lock = threading.Lock()
_menu_state_lock = threading.Lock()


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def ensure_data_files() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    for path in (ORDERS_FILE, CALLS_FILE):
        if not path.exists():
            _atomic_write_json(path, [])


def _read_json_list(path: Path) -> list[dict[str, Any]]:
    if not path.exists():
        return []
    try:
        raw = path.read_text(encoding="utf-8").strip()
        if not raw:
            return []
        data = json.loads(raw)
        return data if isinstance(data, list) else []
    except (OSError, json.JSONDecodeError):
        return []


def _atomic_write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_name(f"{path.name}.{os.getpid()}.{threading.get_ident()}.tmp")
    payload = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    try:
        with open(tmp_path, "w", encoding="utf-8", newline="\n") as f:
            f.write(payload)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_path, path)
    finally:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass


def _next_id(records: list[dict[str, Any]], prefix: str, start: int = 1001) -> str:
    max_num = start - 1
    pattern = re.compile(rf"^{re.escape(prefix)}-(\d+)$")
    for rec in records:
        rec_id = str(rec.get("id", ""))
        m = pattern.match(rec_id)
        if m:
            num = int(m.group(1))
            if num > max_num:
                max_num = num
    return f"{prefix}-{max_num + 1}"


def _read_json_dict(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    try:
        raw = path.read_text(encoding="utf-8").strip()
        if not raw:
            return {}
        data = json.loads(raw)
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def _read_public_url() -> str:
    if not PUBLIC_URL_FILE.exists():
        return ""
    try:
        return PUBLIC_URL_FILE.read_text(encoding="utf-8").strip().rstrip("/")
    except OSError:
        return ""


class SaffronRequestHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:
        ts = datetime.now().strftime("%H:%M:%S")
        sys.stdout.write(f"[{ts}] {self.address_string()} {format % args}\n")
        sys.stdout.flush()

    def _send_cors_headers(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Accept, Authorization")
        self.send_header("Access-Control-Max-Age", "86400")

    def _send_json(self, status: int, payload: Any) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        try:
            self.send_response(status)
            self._send_cors_headers()
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def _send_empty(self, status: int) -> None:
        try:
            self.send_response(status)
            self._send_cors_headers()
            self.send_header("Content-Length", "0")
            self.end_headers()
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def _read_json_body(self) -> tuple[dict[str, Any] | None, str | None]:
        length_header = self.headers.get("Content-Length", "0")
        try:
            length = int(length_header)
        except ValueError:
            return None, "Invalid Content-Length header"
        if length < 0 or length > 5 * 1024 * 1024:
            return None, "Request body too large"
        if length == 0:
            return {}, None
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            return None, f"Invalid JSON: {exc}"
        if not isinstance(data, dict):
            return None, "JSON body must be an object"
        return data, None

    # ---- HTTP Verb Dispatch ----

    def do_OPTIONS(self) -> None:
        self._send_empty(HTTPStatus.NO_CONTENT)

    def do_HEAD(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/"):
            self._send_empty(HTTPStatus.OK)
            return
        self._serve_static(parsed.path, head_only=True)

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"
        query = parse_qs(parsed.query)

        if path == "/api/orders":
            self._handle_get_orders()
            return
        if path.startswith("/api/orders/"):
            order_id = unquote(path[len("/api/orders/"):])
            self._handle_get_order_by_id(order_id)
            return
        if path == "/api/calls":
            include_all = query.get("all", ["0"])[0] in ("1", "true", "yes")
            self._handle_get_calls(include_all=include_all)
            return
        if path == "/api/public-url":
            self._send_json(HTTPStatus.OK, {"url": _read_public_url()})
            return
        if path == "/api/menu-state":
            self._handle_get_menu_state()
            return
        if path.startswith("/api/"):
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "API endpoint not found"})
            return

        self._serve_static(parsed.path, head_only=False)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")

        if path == "/api/orders":
            self._handle_create_order()
            return
        if path == "/api/calls":
            self._handle_create_call()
            return
        self._send_json(HTTPStatus.NOT_FOUND, {"error": "API endpoint not found"})

    def do_PATCH(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")

        if path.startswith("/api/orders/"):
            order_id = unquote(path[len("/api/orders/"):])
            self._handle_patch_order(order_id)
            return
        if path.startswith("/api/calls/"):
            call_id = unquote(path[len("/api/calls/"):])
            self._handle_patch_call(call_id)
            return
        if path.startswith("/api/menu-state/"):
            dish_id = unquote(path[len("/api/menu-state/"):])
            self._handle_patch_menu_state(dish_id)
            return
        self._send_json(HTTPStatus.NOT_FOUND, {"error": "API endpoint not found"})

    def do_DELETE(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")
        query = parse_qs(parsed.query)

        if path == "/api/orders":
            clear_all = query.get("all", ["0"])[0] in ("1", "true", "yes")
            self._handle_clear_orders(clear_all=clear_all)
            return
        if path.startswith("/api/orders/"):
            order_id = unquote(path[len("/api/orders/"):])
            self._handle_delete_order(order_id)
            return
        if path.startswith("/api/calls/"):
            call_id = unquote(path[len("/api/calls/"):])
            self._handle_delete_call(call_id)
            return
        self._send_json(HTTPStatus.NOT_FOUND, {"error": "API endpoint not found"})

    # ---- Orders API ----

    def _handle_get_orders(self) -> None:
        with _orders_lock:
            orders = _read_json_list(ORDERS_FILE)
        orders.sort(key=lambda o: str(o.get("createdAt", "")), reverse=True)
        self._send_json(HTTPStatus.OK, {"orders": orders})

    def _handle_get_order_by_id(self, order_id: str) -> None:
        with _orders_lock:
            orders = _read_json_list(ORDERS_FILE)
        for order in orders:
            if str(order.get("id")) == order_id:
                self._send_json(HTTPStatus.OK, order)
                return
        self._send_json(HTTPStatus.NOT_FOUND, {"error": f"Order '{order_id}' not found"})

    def _handle_create_order(self) -> None:
        body, err = self._read_json_body()
        if err or body is None:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": err or "Invalid request"})
            return

        items = body.get("items")
        if not isinstance(items, list) or len(items) == 0:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "'items' must be a non-empty list"})
            return

        raw_dislikes = body.get("dislikes", [])
        dislikes = [str(d).strip() for d in raw_dislikes if str(d).strip()] if isinstance(raw_dislikes, list) else []

        table = str(body.get("table", "01")).strip() or "01"
        note = str(body.get("note", "") or "").strip()

        def _num(val: Any) -> float | int:
            try:
                f = float(val)
                return int(f) if f.is_integer() else round(f, 2)
            except (TypeError, ValueError):
                return 0

        subtotal = _num(body.get("subtotal", 0))
        service_fee = _num(body.get("serviceFee", 0))
        grand_total = _num(body.get("grandTotal", subtotal + service_fee))

        with _orders_lock:
            orders = _read_json_list(ORDERS_FILE)
            order = {
                "id": _next_id(orders, "ORD", start=1001),
                "table": table,
                "items": items,
                "subtotal": subtotal,
                "serviceFee": service_fee,
                "grandTotal": grand_total,
                "note": note,
                "dislikes": dislikes,
                "status": "new",
                "createdAt": utc_now_iso(),
            }
            orders.append(order)
            _atomic_write_json(ORDERS_FILE, orders)

        self._send_json(HTTPStatus.CREATED, order)

    def _handle_patch_order(self, order_id: str) -> None:
        body, err = self._read_json_body()
        if err or body is None:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": err or "Invalid request"})
            return

        status = str(body.get("status", "")).strip().lower()
        if status not in VALID_ORDER_STATUSES:
            self._send_json(
                HTTPStatus.BAD_REQUEST,
                {"error": f"Invalid status '{status}'. Must be one of: {sorted(VALID_ORDER_STATUSES)}"},
            )
            return

        with _orders_lock:
            orders = _read_json_list(ORDERS_FILE)
            target = None
            for order in orders:
                if str(order.get("id")) == order_id:
                    order["status"] = status
                    order["updatedAt"] = utc_now_iso()
                    target = order
                    break
            if target is None:
                self._send_json(HTTPStatus.NOT_FOUND, {"error": f"Order '{order_id}' not found"})
                return
            _atomic_write_json(ORDERS_FILE, orders)

        self._send_json(HTTPStatus.OK, target)

    def _handle_delete_order(self, order_id: str) -> None:
        with _orders_lock:
            orders = _read_json_list(ORDERS_FILE)
            new_orders = [o for o in orders if str(o.get("id")) != order_id]
            if len(new_orders) == len(orders):
                self._send_json(HTTPStatus.NOT_FOUND, {"error": f"Order '{order_id}' not found"})
                return
            _atomic_write_json(ORDERS_FILE, new_orders)

        self._send_json(HTTPStatus.OK, {"deleted": order_id, "remaining": len(new_orders)})

    def _handle_clear_orders(self, clear_all: bool) -> None:
        with _orders_lock:
            orders = _read_json_list(ORDERS_FILE)
            if clear_all:
                remaining: list[dict[str, Any]] = []
            else:
                remaining = [o for o in orders if o.get("status") not in ("served", "cancelled")]
            deleted_count = len(orders) - len(remaining)
            _atomic_write_json(ORDERS_FILE, remaining)

        self._send_json(HTTPStatus.OK, {"deletedCount": deleted_count, "remaining": len(remaining)})

    # ---- Waiter Service Calls API ----

    def _handle_get_calls(self, include_all: bool = False) -> None:
        with _calls_lock:
            calls = _read_json_list(CALLS_FILE)
        if not include_all:
            calls = [c for c in calls if c.get("status", "active") == "active"]
        calls.sort(key=lambda c: str(c.get("createdAt", "")), reverse=True)
        self._send_json(HTTPStatus.OK, {"calls": calls})

    def _handle_create_call(self) -> None:
        body, err = self._read_json_body()
        if err or body is None:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": err or "Invalid request"})
            return

        table = str(body.get("table", "01")).strip() or "01"
        call_type = str(body.get("type", "waiter") or "waiter").strip()
        message = str(body.get("message", "") or "").strip()

        with _calls_lock:
            calls = _read_json_list(CALLS_FILE)
            call = {
                "id": _next_id(calls, "CALL", start=1001),
                "table": table,
                "type": call_type,
                "message": message,
                "status": "active",
                "createdAt": utc_now_iso(),
            }
            calls.append(call)
            _atomic_write_json(CALLS_FILE, calls)

        self._send_json(HTTPStatus.CREATED, call)

    def _handle_patch_call(self, call_id: str) -> None:
        body, err = self._read_json_body()
        if err or body is None:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": err or "Invalid request"})
            return

        status = str(body.get("status", "done")).strip().lower() or "done"
        if status not in VALID_CALL_STATUSES:
            self._send_json(
                HTTPStatus.BAD_REQUEST,
                {"error": f"Invalid status '{status}'. Must be one of: {sorted(VALID_CALL_STATUSES)}"},
            )
            return

        with _calls_lock:
            calls = _read_json_list(CALLS_FILE)
            target = None
            for call in calls:
                if str(call.get("id")) == call_id:
                    call["status"] = status
                    call["updatedAt"] = utc_now_iso()
                    target = call
                    break
            if target is None:
                self._send_json(HTTPStatus.NOT_FOUND, {"error": f"Call '{call_id}' not found"})
                return
            _atomic_write_json(CALLS_FILE, calls)

        self._send_json(HTTPStatus.OK, target)

    def _handle_delete_call(self, call_id: str) -> None:
        with _calls_lock:
            calls = _read_json_list(CALLS_FILE)
            new_calls = [c for c in calls if str(c.get("id")) != call_id]
            if len(new_calls) == len(calls):
                self._send_json(HTTPStatus.NOT_FOUND, {"error": f"Call '{call_id}' not found"})
                return
            _atomic_write_json(CALLS_FILE, new_calls)

        self._send_json(HTTPStatus.OK, {"deleted": call_id, "remaining": len(new_calls)})

    # ---- Menu Stop-List & Price Overrides API ----

    def _handle_get_menu_state(self) -> None:
        with _menu_state_lock:
            state = _read_json_dict(MENU_STATE_FILE)
        self._send_json(HTTPStatus.OK, {"overrides": state})

    def _handle_patch_menu_state(self, dish_id: str) -> None:
        body, err = self._read_json_body()
        if err or body is None:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": err or "Invalid request"})
            return

        dish_id = dish_id.strip()
        if not dish_id:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid dish_id"})
            return

        with _menu_state_lock:
            state = _read_json_dict(MENU_STATE_FILE)
            entry = state.get(dish_id, {})
            if not isinstance(entry, dict):
                entry = {}

            if "available" in body:
                entry["available"] = bool(body["available"])
            if "price" in body:
                if body["price"] is None or body["price"] == "":
                    entry.pop("price", None)
                else:
                    try:
                        p = int(round(float(body["price"])))
                        if p < 0:
                            raise ValueError("negative")
                        entry["price"] = p
                    except (TypeError, ValueError):
                        self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid price"})
                        return

            entry["updatedAt"] = utc_now_iso()
            state[dish_id] = entry
            _atomic_write_json(MENU_STATE_FILE, state)

        self._send_json(HTTPStatus.OK, {"dishId": dish_id, "state": entry, "overrides": state})

    # ---- Static File Serving ----

    def _serve_static(self, raw_path: str, head_only: bool = False) -> None:
        rel = unquote(raw_path).lstrip("/")
        if not rel or rel.endswith("/"):
            rel = rel + "index.html"

        try:
            file_path = (ROOT_DIR / rel).resolve()
            file_path.relative_to(ROOT_DIR)
        except (ValueError, OSError):
            self._send_json(HTTPStatus.FORBIDDEN, {"error": "Forbidden"})
            return

        if file_path.is_dir():
            file_path = file_path / "index.html"

        if not file_path.is_file():
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "File not found"})
            return

        ext = file_path.suffix.lower()
        content_type = CUSTOM_MIME_TYPES.get(ext)
        if not content_type:
            guessed, _ = mimetypes.guess_type(str(file_path))
            content_type = guessed or "application/octet-stream"

        try:
            data = file_path.read_bytes()
        except OSError:
            self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": "Unable to read file"})
            return

        try:
            self.send_response(HTTPStatus.OK)
            self._send_cors_headers()
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(data)))
            if ext in NO_CACHE_EXTS:
                self.send_header("Cache-Control", "no-cache")
            else:
                self.send_header("Cache-Control", "public, max-age=3600")
            self.end_headers()
            if not head_only:
                self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass


class ReusableThreadingHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


def main() -> None:
    ensure_data_files()
    server = ReusableThreadingHTTPServer((HOST, PORT), SaffronRequestHandler)
    print(f"SAFFRON server running on http://{HOST}:{PORT} (root: {ROOT_DIR})", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down SAFFRON server...", flush=True)
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
