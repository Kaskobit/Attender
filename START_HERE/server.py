"""
Attender local server — serves STRUCTURE and persists all data into SAVE DATA/.
Also proxies geocode + NWS weather (avoids browser CORS failures).
"""
from __future__ import annotations

import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent.parent
STRUCTURE = ROOT / "STRUCTURE"
SAVE_DIR = ROOT / "SAVE DATA"
SAVE_FILE = SAVE_DIR / "attender-save.json"
CHECKIN_LOG = SAVE_DIR / "checkin-history.jsonl"
PORT = int(os.environ.get("ATTENDER_PORT", "8000"))
UA = "AttenderSIS/1.0 (local; weather+geocode proxy)"


def ensure_save_dir() -> None:
    SAVE_DIR.mkdir(parents=True, exist_ok=True)
    if not SAVE_FILE.exists():
        SAVE_FILE.write_text("{}\n", encoding="utf-8")
    if not CHECKIN_LOG.exists():
        CHECKIN_LOG.write_text("", encoding="utf-8")


def read_save() -> dict:
    ensure_save_dir()
    try:
        raw = SAVE_FILE.read_text(encoding="utf-8").strip()
        if not raw:
            return {}
        data = json.loads(raw)
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def write_save(data: dict) -> None:
    ensure_save_dir()
    data = dict(data)
    data["_savedAt"] = datetime.now(timezone.utc).isoformat()
    tmp = SAVE_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    tmp.replace(SAVE_FILE)

    attendance = data.get("attendance") or {}
    if isinstance(attendance, dict):
        existing = set()
        if CHECKIN_LOG.exists():
            for line in CHECKIN_LOG.read_text(encoding="utf-8").splitlines():
                try:
                    row = json.loads(line)
                    key = (row.get("date"), row.get("checkedInAt"), row.get("status"))
                    existing.add(key)
                except Exception:
                    pass
        profile = data.get("profile") or {}
        with CHECKIN_LOG.open("a", encoding="utf-8") as fh:
            for date_key, rec in sorted(attendance.items()):
                if not isinstance(rec, dict):
                    continue
                status = rec.get("status")
                if status not in ("present", "late", "absent"):
                    continue
                checked = rec.get("checkedInAt") or ""
                key = (date_key, checked, status)
                if key in existing:
                    continue
                fh.write(
                    json.dumps(
                        {
                            "date": date_key,
                            "status": status,
                            "checkedInAt": checked,
                            "note": rec.get("note") or "",
                            "name": profile.get("name") or "",
                            "memberNumber": profile.get("studentNumber") or "",
                            "loggedAt": datetime.now(timezone.utc).isoformat(),
                        },
                        ensure_ascii=False,
                    )
                    + "\n"
                )


def http_json(url: str, headers: dict | None = None, timeout: int = 20):
    req = urllib.request.Request(url, headers=headers or {"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
        return json.loads(raw) if raw else {}


def extract_zip(text: str) -> str | None:
    m = re.search(r"\b(\d{5})(?:-\d{4})?\b", text or "")
    return m.group(1) if m else None


def geocode_zippopotam(zip_code: str) -> dict | None:
    try:
        data = http_json(f"https://api.zippopotam.us/us/{urllib.parse.quote(zip_code)}")
        places = data.get("places") or []
        if not places:
            return None
        p = places[0]
        return {
            "lat": float(p["latitude"]),
            "lon": float(p["longitude"]),
            "matched": f"{p.get('place name', '')}, {p.get('state abbreviation', data.get('state', ''))} {zip_code}".strip(),
            "source": "zip",
        }
    except Exception:
        return None


def geocode_nominatim(address: str) -> dict | None:
    try:
        qs = urllib.parse.urlencode({"q": address, "format": "json", "limit": 1})
        data = http_json(
            f"https://nominatim.openstreetmap.org/search?{qs}",
            headers={"User-Agent": UA, "Accept": "application/json"},
        )
        if not isinstance(data, list) or not data:
            return None
        hit = data[0]
        return {
            "lat": float(hit["lat"]),
            "lon": float(hit["lon"]),
            "matched": hit.get("display_name") or address,
            "source": "nominatim",
        }
    except Exception:
        return None


def geocode_census(address: str) -> dict | None:
    try:
        qs = urllib.parse.urlencode(
            {"address": address, "benchmark": "Public_AR_Current", "format": "json"}
        )
        data = http_json(f"https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?{qs}")
        matches = (((data or {}).get("result") or {}).get("addressMatches")) or []
        if not matches:
            return None
        m = matches[0]
        coords = m.get("coordinates") or {}
        return {
            "lat": float(coords["y"]),
            "lon": float(coords["x"]),
            "matched": m.get("matchedAddress") or address,
            "source": "census",
        }
    except Exception:
        return None


def geocode_address(address: str) -> dict:
    address = (address or "").strip()
    if not address:
        raise ValueError("Address is required.")

    # Prefer ZIP when present (reliable for weather area)
    zip_code = extract_zip(address)
    if zip_code:
        hit = geocode_zippopotam(zip_code)
        if hit:
            return hit

    for fn in (geocode_nominatim, geocode_census):
        hit = fn(address)
        if hit:
            return hit

    raise ValueError("Could not find that address. Check city, state, and ZIP.")


def fetch_nws_alerts(lat: float, lon: float) -> list:
    url = (
        "https://api.weather.gov/alerts/active?point="
        + urllib.parse.quote(f"{lat},{lon}")
    )
    data = http_json(
        url,
        headers={
            "User-Agent": UA,
            "Accept": "application/geo+json",
        },
    )
    feats = data.get("features")
    return feats if isinstance(feats, list) else []


def _nws_headers() -> dict:
    return {"User-Agent": UA, "Accept": "application/geo+json, application/ld+json, application/json"}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(STRUCTURE), **kwargs)

    def _send_json(self, code: int, payload) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self) -> dict:
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b"{}"
        try:
            data = json.loads(raw.decode("utf-8"))
            return data if isinstance(data, dict) else {}
        except Exception:
            return {}

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)

        if path == "/api/data":
            self._send_json(200, {"ok": True, "data": read_save()})
            return
        if path == "/api/health":
            self._send_json(200, {"ok": True, "saveDir": str(SAVE_DIR)})
            return
        if path == "/api/geocode":
            address = (qs.get("address") or [""])[0].strip()
            try:
                geo = geocode_address(address)
                self._send_json(200, {"ok": True, **geo})
            except ValueError as e:
                self._send_json(400, {"ok": False, "error": str(e)})
            except Exception as e:
                self._send_json(502, {"ok": False, "error": f"Geocoder failed: {e}"})
            return
        if path == "/api/weather/alerts":
            try:
                lat = float((qs.get("lat") or [""])[0])
                lon = float((qs.get("lon") or [""])[0])
            except Exception:
                self._send_json(400, {"ok": False, "error": "lat and lon are required numbers"})
                return
            try:
                alerts = fetch_nws_alerts(lat, lon)
                self._send_json(200, {"ok": True, "alerts": alerts, "count": len(alerts)})
            except urllib.error.HTTPError as e:
                self._send_json(502, {"ok": False, "error": f"NWS unavailable ({e.code})"})
            except Exception as e:
                self._send_json(502, {"ok": False, "error": f"NWS failed: {e}"})
            return

        return super().do_GET()

    def do_POST(self):
        path = urlparse(self.path).path
        if path == "/api/data":
            payload = self._read_json_body()
            data = payload.get("data", payload)
            if not isinstance(data, dict):
                self._send_json(400, {"ok": False, "error": "Expected JSON object"})
                return
            write_save(data)
            saved = read_save()
            self._send_json(200, {"ok": True, "savedAt": saved.get("_savedAt"), "path": str(SAVE_FILE)})
            return
        self.send_error(404)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def log_message(self, fmt, *args):
        msg = fmt % args
        if "/api/" in msg or "404" in msg or "500" in msg:
            super().log_message(fmt, *args)


def main() -> None:
    ensure_save_dir()
    if not STRUCTURE.is_dir():
        raise SystemExit(f"STRUCTURE folder missing: {STRUCTURE}")
    httpd = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"Attender server on http://localhost:{PORT}/")
    print(f"Saving data to: {SAVE_DIR}")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
