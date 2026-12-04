#!/usr/bin/env python3
"""Return only allowlisted diagnostics for a fresh HTTP request."""
import hashlib
import re
import subprocess
import sys

channel, method, url = sys.argv[1:]
args = ["curl", "--disable", "--noproxy", "*", "--silent", "--http1.1",
        "--connect-timeout", "3", "--max-time", "6", "--max-filesize", "65536",
        "--request", method, "--include", "--write-out", "\n%{http_code}", url]
if channel == "origin":
    args += ["--resolve", "tecnoclean.shop:443:127.0.0.1"]

try:
    result = subprocess.run(args, capture_output=True, check=False)
except OSError:
    print("000 0 0 0 none - 127")
    sys.exit(0)

raw, _, status = result.stdout.rpartition(b"\n")
if result.returncode not in {0, 63} or not re.fullmatch(rb"[1-5][0-9]{2}", status):
    print(f"000 0 0 0 none - {result.returncode or 1}")
    sys.exit(0)

headers, _, body = raw.partition(b"\r\n\r\n")
while re.match(rb"HTTP/\S+ 1[0-9]{2}(?: |\r?\n)", headers + b"\r\n") and body.startswith(b"HTTP/"):
    headers, _, body = body.partition(b"\r\n\r\n")
values = {}
for line in headers.splitlines()[1:]:
    key, sep, value = line.partition(b":")
    if sep:
        values.setdefault(key.lower(), []).append(value.strip().lower())
basic = any(re.search(rb"(?:^|,\s*)basic(?:\s|$)", value) for value in values.get(b"www-authenticate", []))
cloudflare = b"cf-ray" in values or any(b"cloudflare" in value for value in values.get(b"server", []))
edge_error = b"cf-error-origin" in values or b"cf-error-type" in values
cache = next(iter(values.get(b"cf-cache-status", [])), b"").decode("ascii", errors="ignore")
if cache not in {"hit", "stale", "expired", "miss", "bypass", "dynamic", "updating", "revalidated"}:
    cache = "none"
print(status.decode(), int(basic), int(cloudflare), int(edge_error), cache,
      hashlib.sha256(body).hexdigest() if result.returncode == 0 else "-", result.returncode)
