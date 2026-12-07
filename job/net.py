"""HTTPS GET for the university sources (and POST of a form, for İETT's timetable)."""

import ssl
import urllib.parse
import urllib.request
from pathlib import Path

# In 2024 the university server sent no intermediate certificate and the old
# scraper turned verification off. certs/ carries the intermediate that issued
# *.bogazici.edu.tr (GeoTrust TLS RSA CA G1, valid until 2027-11-02), so
# verification stays on whether or not the server sends it. The spike of
# 2026-12-07 verified from GitHub's runners without it. When the university
# changes CA, add the new intermediate here.
CERTS = Path(__file__).with_name("certs")


def tls_context():
    ctx = ssl.create_default_context()
    for pem in sorted(CERTS.glob("*.pem")):
        ctx.load_verify_locations(cafile=str(pem))
    return ctx


def get(url, form=None, headers=None):
    """The body at url; with form (a dict), a POST of it url-encoded, as a web page's script sends one.
    headers are added to the request and never logged (films.py sends a TMDB token in one)."""
    if not url.startswith("https://"):
        raise ValueError(f"refusing non-https URL {url}")
    data = urllib.parse.urlencode(form).encode() if form is not None else None
    headers = {"User-Agent": "boun.app data job", **(headers or {})}
    req = urllib.request.Request(url, data=data, headers=headers)  # noqa: S310 (https only)
    with urllib.request.urlopen(req, timeout=30, context=tls_context()) as resp:  # noqa: S310
        return resp.read()
