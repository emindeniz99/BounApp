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


# The largest answer today is under 1 MB. One that never ends would fill the
# runner until it is killed, and with it what the other sources had written.
MAX_BYTES = 50_000_000


class HttpsOnly(urllib.request.HTTPRedirectHandler):
    """urllib follows a redirect to plain http, where anyone on the way could change the answer."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not newurl.startswith("https://"):
            raise ValueError(f"{req.full_url} redirects to the non-https URL {newurl}")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def get(url, form=None, headers=None):
    """The body at url; with form (a dict), a POST of it url-encoded, as a web page's script sends one.
    headers are added to the request and never logged (films.py sends a TMDB token in one)."""
    if not url.startswith("https://"):
        raise ValueError(f"refusing non-https URL {url}")
    data = urllib.parse.urlencode(form).encode() if form is not None else None
    headers = {"User-Agent": "boun.app data job", **(headers or {})}
    req = urllib.request.Request(url, data=data, headers=headers)  # noqa: S310 (https only)
    opener = urllib.request.build_opener(urllib.request.HTTPSHandler(context=tls_context()), HttpsOnly())
    with opener.open(req, timeout=30) as resp:
        body = resp.read(MAX_BYTES + 1)
    if len(body) > MAX_BYTES:
        raise ValueError(f"{url} answered with more than {MAX_BYTES} bytes")
    return body
