"""The job must keep TLS verification on for the university's servers.

Needs certifi and cryptography, which the job itself does not install.
"""

import datetime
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
