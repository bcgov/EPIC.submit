"""Unit tests for the Accept Update request body (SUBMIT-881)."""
from submit_api.schemas.package import AcceptUpdateRequestSchema


def test_verify_documents_defaults_to_false():
    """A request without a body accepts without verifying, as before."""
    assert AcceptUpdateRequestSchema().load({}) == {'verify_documents': False}


def test_verify_documents_is_read_from_the_body():
    """Staff who keep the box checked send verify_documents: true."""
    assert AcceptUpdateRequestSchema().load({'verify_documents': True}) == {'verify_documents': True}
