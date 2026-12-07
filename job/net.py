"""HTTPS GET for the university sources."""

import ssl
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


def get(url):
    if not url.startswith("https://"):
        raise ValueError(f"refusing non-https URL {url}")
    req = urllib.request.Request(url, headers={"User-Agent": "boun.app data job"})  # noqa: S310 (https only)
    with urllib.request.urlopen(req, timeout=30, context=tls_context()) as resp:  # noqa: S310
        return resp.read()
