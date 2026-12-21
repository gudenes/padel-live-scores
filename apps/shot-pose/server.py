"""One private request per cropped repetition. No persistent media storage."""

import hmac
import json
import os
import secrets
import signal
import socket
import subprocess as sp
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

CAPACITY = threading.BoundedSemaphore(1)
ASSETS = {
    "result.json": "application/json",
    "track.json": "application/json",
    "overlay.mp4": "video/mp4",
    "poster.webp": "image/webp",
}


def process(folder, shot, hand):
    # The decoder receives only a local file, no credentials. Kill the full
    # decoder/encoder process group if a malformed input stalls.
    with sp.Popen(
        [sys.executable, __file__, "run", str(folder), shot, hand],
        env={
            k: os.environ[k]
            for k in ("PATH", "MODEL", "OMP_NUM_THREADS")
            if k in os.environ
        },
        start_new_session=True,
    ) as child:
        try:
            status = child.wait(timeout=210)
        except sp.TimeoutExpired:
            os.killpg(child.pid, signal.SIGKILL)
            child.wait()
            raise
    if status:
        raise RuntimeError("processing failed")


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, status, data):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.reply(200 if self.path == "/health" else 404, {"version": 1})

    def do_POST(self):
        self.connection.settimeout(35)
        if not hmac.compare_digest(
            self.headers.get("Authorization", ""),
            "Bearer " + os.environ["VISION_SHOT_KEY"],
        ):
            return self.reply(403, {})
        url = urlsplit(self.path)
        args = parse_qs(url.query)
        shot = args.get("shot", [""])[0]
        hand = args.get("hand", [""])[0]
        size = self.headers.get("Content-Length", "")
        if (
            url.path != "/extract"
            or not shot
            or len(shot) > 50
            or hand not in ("left", "right")
            or not size.isdigit()
            or not 1 <= int(size) <= 20 * 1024 * 1024
        ):
            return self.reply(400, {})
        if not CAPACITY.acquire(False):
            return self.reply(503, {})
        started = time.monotonic()
        try:
            with tempfile.TemporaryDirectory() as name:
                folder = Path(name)
                raw = self.rfile.read(int(size))
                if len(raw) != int(size):
                    return self.reply(400, {})
                (folder / "input.mp4").write_bytes(raw)
                del raw
                process(folder, shot, hand)
                if (folder / "error").exists():
                    return self.reply(422, {"error": (folder / "error").read_text()})
                boundary = secrets.token_hex(18)
                parts = []
                for filename, mime in ASSETS.items():
                    path = folder / filename
                    if not 0 < path.stat().st_size < 35 * 1024 * 1024:
                        return self.reply(
                            422, {"error": "Output too large. Trim the clip and retry."}
                        )
                    header = (
                        f'--{boundary}\r\nContent-Disposition: form-data; name="{filename}"; '
                        f'filename="{filename}"\r\nContent-Type: {mime}\r\n\r\n'
                    )
                    parts.append((header.encode(), path))
                end = f"--{boundary}--\r\n".encode()
                self.send_response(200)
                self.send_header(
                    "Content-Type", "multipart/form-data; boundary=" + boundary
                )
                self.send_header(
                    "Content-Length",
                    str(
                        len(end) + sum(len(h) + f.stat().st_size + 2 for h, f in parts)
                    ),
                )
                self.end_headers()
                for header, path in parts:
                    self.wfile.write(header)
                    self.wfile.write(path.read_bytes())
                    self.wfile.write(b"\r\n")
                self.wfile.write(end)
                print(
                    "shot analysis complete",
                    round(time.monotonic() - started, 1),
                    flush=True,
                )
        except (BrokenPipeError, ConnectionResetError):
            return
        except (OSError, RuntimeError, sp.SubprocessError) as exc:
            print("shot analysis failed", type(exc).__name__, flush=True)
            self.reply(500, {})
        finally:
            CAPACITY.release()


class Server(ThreadingHTTPServer):
    address_family = socket.AF_INET6


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "run":
        from extract import Unusable, analyze, session

        root = Path(sys.argv[2])
        try:
            analyze(session(os.environ["MODEL"]), root, sys.argv[3], sys.argv[4])
        except Unusable as exc:
            (root / "error").write_text(str(exc))
    else:
        if len(os.environ.get("VISION_SHOT_KEY", "")) < 32:
            raise RuntimeError("Private service key required")
        with Server((os.getenv("HOST", "::"), 8080), Handler) as server:
            print("pose worker ready", flush=True)
            server.serve_forever()
