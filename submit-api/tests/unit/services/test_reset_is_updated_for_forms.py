"""Database test for limiting the is_updated reset to form submissions (SUBMIT-881)."""
from submit_api.models import db
from submit_api.models.submission import SubmissionType
from submit_api.services.package_service import PackageService
from tests.utilities.factory_utils import (
    create_contact_info_submission, factory_document_submission_model, factory_item_model, factory_package_model,
    factory_user_model)


def test_reset_limited_to_forms_leaves_documents_flagged(session):  # pylint: disable=unused-argument
    """Limiting the reset to forms clears flagged forms and leaves flagged documents."""
    user = factory_user_model()
    package = factory_package_model()
    item = factory_item_model(package=package)
    form = create_contact_info_submission(item.id, user.auth_guid)
    document = factory_document_submission_model(item, user.auth_guid)
    form.is_updated = True
    document.is_updated = True
    db.session.commit()

    PackageService._reset_is_updated_for_item_types(
        package, {item.type_id}, db.session, submission_types={SubmissionType.FORM})
    db.session.commit()
    db.session.refresh(form)
    db.session.refresh(document)

    assert form.is_updated is False
    assert document.is_updated is True
