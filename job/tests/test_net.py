"""The job must keep TLS verification on for the university's servers.

Needs certifi and cryptography, which the job itself does not install.
"""

import datetime
import http.server
import ssl
import threading
from pathlib import Path

import pytest

from job import net

FIXTURES = Path(__file__).with_name("fixtures")


# One old root in certifi's bundle has a non-positive serial number.
@pytest.mark.filterwarnings("ignore:Parsed a serial number which wasn't positive")
def test_bundled_intermediate_verifies_the_university_certificate():
    # In 2024 the server sent no intermediate and the old importer failed with
    # "unable to get local issuer certificate". With certs/ loaded, the chain
    # verifies whether the server sends the intermediate or not.
    certifi = pytest.importorskip("certifi")
    x509 = pytest.importorskip("cryptography.x509")
    from cryptography.x509.verification import PolicyBuilder, Store, VerificationError

    leaf = x509.load_pem_x509_certificate((FIXTURES / "bogazici-leaf-2027-03.pem").read_bytes())
    roots = Store(x509.load_pem_x509_certificates(Path(certifi.where()).read_bytes()))
    bundled = [x509.load_pem_x509_certificate(p.read_bytes()) for p in net.CERTS.glob("*.pem")]
    verifier = (
        PolicyBuilder()
        .store(roots)
        .time(datetime.datetime(2026, 12, 6, tzinfo=datetime.UTC))
        .build_server_verifier(x509.DNSName("yemekhane.bogazici.edu.tr"))
    )
    verifier.verify(leaf, bundled)
    with pytest.raises(VerificationError):
        verifier.verify(leaf, [])


def test_plain_http_is_refused():
    with pytest.raises(ValueError, match="non-https"):
        net.get("http://yemekhane.bogazici.edu.tr/tr/json_calendar")


@pytest.fixture
def server(tmp_path, monkeypatch):
    """The address of an HTTPS server on this machine, which net.get trusts for the test."""
    x509 = pytest.importorskip("cryptography.x509")
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import ec

    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME, "localhost")])
    now = datetime.datetime.now(datetime.UTC)
    cert = (
        x509.CertificateBuilder(name, name, key.public_key(), x509.random_serial_number())
        .not_valid_before(now - datetime.timedelta(days=1))
        .not_valid_after(now + datetime.timedelta(days=1))
        .add_extension(x509.SubjectAlternativeName([x509.DNSName("localhost")]), critical=False)
        .sign(key, hashes.SHA256())
    )
    pem = tmp_path / "server.pem"
    pem.write_bytes(
        key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
        + cert.public_bytes(serialization.Encoding.PEM)
    )

    class Site(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            to = {"/moved": "/menu", "/downgrade": "http://localhost/menu"}.get(self.path)
            self.send_response(302 if to else 200)
            if to:
                self.send_header("Location", to)
            self.end_headers()
            self.wfile.write(b"" if to else b"menu")

        def log_message(self, *args):
            pass

    site = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Site)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(pem)
    site.socket = context.wrap_socket(site.socket, server_side=True)
    threading.Thread(target=site.serve_forever, daemon=True).start()
    monkeypatch.setattr(net, "tls_context", lambda: ssl.create_default_context(cafile=str(pem)))
    monkeypatch.setenv("no_proxy", "localhost")
    yield f"https://localhost:{site.server_port}"
    site.shutdown()
    site.server_close()


def test_a_redirect_to_plain_http_is_refused(server):
    # The check of the first URL alone let one redirect undo the TLS verification.
    assert net.get(f"{server}/moved") == b"menu"
    with pytest.raises(ValueError, match="redirects to the non-https URL http://localhost/menu"):
        net.get(f"{server}/downgrade")


def test_an_answer_without_end_fails_its_own_source(server, monkeypatch):
    # It would fill the runner's memory, and the run would commit nothing at all.
    monkeypatch.setattr(net, "MAX_BYTES", 4)
    assert net.get(f"{server}/menu") == b"menu"
    monkeypatch.setattr(net, "MAX_BYTES", 3)
    with pytest.raises(ValueError, match="more than 3 bytes"):
        net.get(f"{server}/menu")
