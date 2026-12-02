"""Marking a required document section complete without a main file."""
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest

from submit_api.exceptions import BadRequestError
from submit_api.models.item_type import SubmissionMethod
from submit_api.services.submission import SubmissionService
from submit_api.utils.submission_validation import MISSING_SECTION_FILE_MESSAGE


SERVICE_MODULE = 'submit_api.services.submission'


def test_marking_required_section_complete_without_main_file_uses_standard_message():
    """The section-complete check shows the same plain message as package submit."""
    item = SimpleNamespace(
        package_id=10,
        type_id=20,
        type=SimpleNamespace(
            name='Initial Project Description',
            submission_method=SubmissionMethod.DOCUMENT_UPLOAD,
        ),
    )
    session = MagicMock()
    session.query.return_value.filter_by.return_value.filter.return_value.first.return_value = None

    with patch(f'{SERVICE_MODULE}.ItemModel') as item_model, \
            patch(f'{SERVICE_MODULE}.PackageModel') as package_model, \
            patch(f'{SERVICE_MODULE}.PackageItemType') as package_item_type:
        item_model.find_by_id.return_value = item
        package_model.find_by_id.return_value = SimpleNamespace(type_id=30)
        package_item_type.query.filter_by.return_value.first.return_value = (
            SimpleNamespace(is_required=True)
        )

        with pytest.raises(BadRequestError) as exc:
            SubmissionService._validate_required_document_submission(1, session)

    assert exc.value.description == MISSING_SECTION_FILE_MESSAGE
    assert 'IPD' not in exc.value.description
