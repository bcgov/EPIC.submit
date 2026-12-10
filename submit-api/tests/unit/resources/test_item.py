"""Test submission item review creation."""

import copy
from http import HTTPStatus
from unittest.mock import patch

from faker import Faker

from submit_api.enums.item_status import ItemStatus
from submit_api.enums.package_type import PackageTypeId
from submit_api.models.item_type import SubmissionItemTypeId
from submit_api.models.submission_review import SubmissionReviewStatus
from submit_api.models.submission_review_entry import SubmissionReviewEntryType
from submit_api.models.submission_review import SubmissionReview
from submit_api.schemas.submission_review import SubmissionReviewSchema
from submit_api.utils.roles import EpicSubmitRole
from tests.utilities.factory_scenarios import TestJwtClaims
from tests.utilities.factory_utils import create_contact_info_submission
from tests.utilities.factory_utils import factory_auth_header
from tests.utilities.factory_utils import factory_item_model
from tests.utilities.factory_utils import factory_package_model
from tests.utilities.factory_utils import factory_user_model
from tests.utilities.factory_utils import set_global_token_info
from tests.utilities.factory_utils import setup_authenticated_proponent

from submit_api.models import AccountUser, db


fake = Faker()

ITEMS_URL = "/api/items"


def test_create_review_consultation_record_success(client, session, jwt):
    """Test creating a review for a submission item."""
    claims = TestJwtClaims.staff_admin_role
    auth_guid = claims["preferred_username"]
    set_global_token_info(claims)
    factory_user_model(auth_guid=auth_guid)
    package = factory_package_model(package_type_id=PackageTypeId.MANAGEMENT_PLAN.value)
    package.submitted_on = fake.date_time_this_year()
    session.add(package)
    session.flush()
    cr_item = factory_item_model(package=package, item_type_id=SubmissionItemTypeId.CONSULTATION_RECORD.value,
                                 status=ItemStatus.SUBMITTED.value, submitted_by=auth_guid)
    factory_item_model(package=package, item_type_id=SubmissionItemTypeId.MANAGEMENT_PLAN_FORM.value,
                       status=ItemStatus.SUBMITTED.value, submitted_by=auth_guid)

    session.flush()

    # Generate authentication headers
    headers = factory_auth_header(jwt=jwt, claims=claims)

    # Payload for the review
    payload = {
        "form_answers": {
            "question_1": "Answer 1",
            "question_2": "Answer 2"
        },
        "status": SubmissionReviewStatus.APPROVED.value,
        "type": SubmissionReviewEntryType.MANAGER_CONFIRMATION.value
    }

    # Make the POST request to create a review
    response = client.post(
        f"{ITEMS_URL}/{cr_item.id}/review",
        json=payload,
        headers=headers,
    )

    # Assertions
    assert response.status_code == HTTPStatus.OK
    data = response.get_json()

    # Validate response against SubmissionReviewSchema
    schema = SubmissionReviewSchema()
    deserialized_data = schema.load(data)

    review_form = next(
        (entry['entry'] for entry in deserialized_data['entries'] if entry['type'].value == payload['type']),
        None
    )
    assert review_form == payload["form_answers"]
    assert deserialized_data["status"].value == payload["status"]
    assert deserialized_data["item_id"] == cr_item.id

    mp_item = next(
        item for item in package.items if item.type_id == SubmissionItemTypeId.MANAGEMENT_PLAN_FORM.value
    )
    # Validate that the management plan item status is updated to UNDER_REVIEW
    assert mp_item.status == ItemStatus.UNDER_REVIEW


def test_create_review_consultation_record_fail(client, session, jwt):
    """Test creating a review for a submission item."""
    claims = TestJwtClaims.staff_admin_role
    auth_guid = claims["preferred_username"]
    set_global_token_info(claims)
    user = factory_user_model(auth_guid=auth_guid)
    package = factory_package_model(package_type_id=PackageTypeId.MANAGEMENT_PLAN.value)
    package.submitted_on = fake.date_time_this_year()
    package.submitted_by = auth_guid
    session.add(package)
    session.flush()

    # Create an AccountUser linked to the user so emails can be sent
    from submit_api.models.account_project import AccountProject
    account_project = AccountProject.query.get(package.account_project_id)
    account_user = AccountUser(
        account_id=account_project.account_id,
        first_name=fake.first_name(),
        last_name=fake.last_name(),
        position=fake.job(),
        work_email_address=fake.email(),
        work_contact_number=fake.phone_number(),
        user_id=user.id,
    )
    db.session.add(account_user)
    db.session.flush()

    cr_item = factory_item_model(package=package, item_type_id=SubmissionItemTypeId.CONSULTATION_RECORD.value,
                                 status=ItemStatus.SUBMITTED.value, submitted_by=auth_guid)
    factory_item_model(package=package, item_type_id=SubmissionItemTypeId.MANAGEMENT_PLAN_FORM.value,
                       status=ItemStatus.SUBMITTED.value, submitted_by=auth_guid)

    session.flush()

    # Generate authentication headers
    headers = factory_auth_header(jwt=jwt, claims=claims)

    # Payload for the review (new format with section_notes)
    payload = {
        "form_answers": {
            "passedConsultationCheck": "NO",
            "section_notes": {
                str(SubmissionItemTypeId.CONSULTATION_RECORD.value): fake.paragraph()
            },
            "submission_item_types": [SubmissionItemTypeId.CONSULTATION_RECORD.value]
        },
        "status": SubmissionReviewStatus.REJECTED.value,
        "type": SubmissionReviewEntryType.MANAGER_CONFIRMATION.value
    }

    # Make the POST request to create a review
    response = client.post(
        f"{ITEMS_URL}/{cr_item.id}/review",
        json=payload,
        headers=headers,
    )

    # Assertions
    assert response.status_code == HTTPStatus.OK
    data = response.get_json()

    # Validate response against SubmissionReviewSchema
    schema = SubmissionReviewSchema()
    deserialized_data = schema.load(data)

    review_form = next(
        (entry['entry'] for entry in deserialized_data['entries'] if entry['type'].value == payload['type']),
        None
    )
    assert review_form == payload["form_answers"]
    assert deserialized_data["status"].value == payload["status"]
    assert deserialized_data["item_id"] == cr_item.id
    session.expire(package)
    assert len(package.update_requests) == 1


def test_approve_management_plan_item_satisfaction(client, session, jwt):
    """Test approving a management plan item."""
    claims = TestJwtClaims.staff_admin_role
    auth_guid = claims["preferred_username"]
    set_global_token_info(claims)
    factory_user_model(auth_guid=auth_guid)
    package = factory_package_model(package_type_id=PackageTypeId.MANAGEMENT_PLAN.value,
                                    submitted_to_eao_for='Satisfaction')
    package.submitted_on = fake.date_time_this_year()
    session.add(package)
    session.flush()
    factory_item_model(package=package, item_type_id=SubmissionItemTypeId.CONSULTATION_RECORD.value,
                       status=ItemStatus.SUBMITTED.value, submitted_by=auth_guid)
    mp_item = factory_item_model(package=package, item_type_id=SubmissionItemTypeId.MANAGEMENT_PLAN_FORM.value,
                                 status=ItemStatus.SUBMITTED.value, submitted_by=auth_guid)

    session.flush()

    # Generate authentication headers
    headers = factory_auth_header(jwt=jwt, claims=claims)

    # Payload for the review
    payload = {
        "form_answers": {
            "question_1": "Answer 1",
            "question_2": "Answer 2"
        },
        "status": SubmissionReviewStatus.APPROVED.value,
        "type": SubmissionReviewEntryType.MANAGER_CONFIRMATION.value
    }

    # Make the POST request to approve the management plan item
    response = client.post(
        f"{ITEMS_URL}/{mp_item.id}/review",
        json=payload,
        headers=headers,
    )

    # Assertions
    assert response.status_code == HTTPStatus.OK
    data = response.get_json()

    # Validate response against SubmissionReviewSchema
    schema = SubmissionReviewSchema()
    deserialized_data = schema.load(data)

    review_form = next(
        (entry['entry'] for entry in deserialized_data['entries'] if entry['type'].value == payload['type']),
        None
    )
    assert review_form == payload["form_answers"]
    assert deserialized_data["status"].value == payload["status"]
    assert deserialized_data["item_id"] == mp_item.id

    # Validate that the management plan item status is updated to APPROVED
    assert mp_item.status == ItemStatus.SATISFIED
    assert package.completed_on is not None


def test_approve_management_plan_item_acceptance(client, session, jwt):
    """Test approving a management plan item."""
    claims = TestJwtClaims.staff_admin_role
    auth_guid = claims["preferred_username"]
    set_global_token_info(claims)
    factory_user_model(auth_guid=auth_guid)
    package = factory_package_model(package_type_id=PackageTypeId.MANAGEMENT_PLAN.value,
                                    submitted_to_eao_for='Acceptance')
    package.submitted_on = fake.date_time_this_year()
    session.add(package)
    session.flush()
    factory_item_model(package=package, item_type_id=SubmissionItemTypeId.CONSULTATION_RECORD.value,
                       status=ItemStatus.SUBMITTED.value, submitted_by=auth_guid)
    mp_item = factory_item_model(package=package, item_type_id=SubmissionItemTypeId.MANAGEMENT_PLAN_FORM.value,
                                 status=ItemStatus.SUBMITTED.value, submitted_by=auth_guid)

    session.flush()

    # Generate authentication headers
    headers = factory_auth_header(jwt=jwt, claims=claims)

    # Payload for the review
    payload = {
        "form_answers": {
            "question_1": "Answer 1",
            "question_2": "Answer 2"
        },
        "status": SubmissionReviewStatus.APPROVED.value,
        "type": SubmissionReviewEntryType.MANAGER_CONFIRMATION.value
    }

    # Make the POST request to approve the management plan item
    response = client.post(
        f"{ITEMS_URL}/{mp_item.id}/review",
        json=payload,
        headers=headers,
    )

    # Assertions
    assert response.status_code == HTTPStatus.OK
    data = response.get_json()

    # Validate response against SubmissionReviewSchema
    schema = SubmissionReviewSchema()
    deserialized_data = schema.load(data)

    review_form = next(
        (entry['entry'] for entry in deserialized_data['entries'] if entry['type'].value == payload['type']),
        None
    )
    assert review_form == payload["form_answers"]
    assert deserialized_data["status"].value == payload["status"]
    assert deserialized_data["item_id"] == mp_item.id

    # Validate that the management plan item status is updated to APPROVED
    assert mp_item.status == ItemStatus.ACCEPTED
    assert package.completed_on is not None


def test_approve_management_plan_item_approval(client, session, jwt):
    """Test approving a management plan item."""
    claims = TestJwtClaims.staff_admin_role
    auth_guid = claims["preferred_username"]
    set_global_token_info(claims)
    factory_user_model(auth_guid=auth_guid)
    package = factory_package_model(package_type_id=PackageTypeId.MANAGEMENT_PLAN.value,
                                    submitted_to_eao_for='Approval')
    package.submitted_on = fake.date_time_this_year()
    session.add(package)
    session.flush()
    factory_item_model(package=package, item_type_id=SubmissionItemTypeId.CONSULTATION_RECORD.value,
                       status=ItemStatus.SUBMITTED.value, submitted_by=auth_guid)
    mp_item = factory_item_model(package=package, item_type_id=SubmissionItemTypeId.MANAGEMENT_PLAN_FORM.value,
                                 status=ItemStatus.SUBMITTED.value, submitted_by=auth_guid)

    session.flush()

    # Generate authentication headers
    headers = factory_auth_header(jwt=jwt, claims=claims)

    # Payload for the review
    payload = {
        "form_answers": {
            "question_1": "Answer 1",
            "question_2": "Answer 2"
        },
        "status": SubmissionReviewStatus.APPROVED.value,
        "type": SubmissionReviewEntryType.MANAGER_CONFIRMATION.value
    }

    # Make the POST request to approve the management plan item
    response = client.post(
        f"{ITEMS_URL}/{mp_item.id}/review",
        json=payload,
        headers=headers,
    )

    # Assertions
    assert response.status_code == HTTPStatus.OK
    data = response.get_json()

    # Validate response against SubmissionReviewSchema
    schema = SubmissionReviewSchema()
    deserialized_data = schema.load(data)

    review_form = next(
        (entry['entry'] for entry in deserialized_data['entries'] if entry['type'].value == payload['type']),
        None
    )
    assert review_form == payload["form_answers"]
    assert deserialized_data["status"].value == payload["status"]
    assert deserialized_data["item_id"] == mp_item.id

    # Validate that the management plan item status is updated to APPROVED
    assert mp_item.status == ItemStatus.APPROVED
    assert package.completed_on is not None


def test_review_iem_package(client, session, jwt):
    """Test reviewing an IEM package."""
    claims = TestJwtClaims.staff_admin_role
    auth_guid = claims["preferred_username"]
    set_global_token_info(claims)
    factory_user_model(auth_guid=auth_guid)
    package = factory_package_model(package_type_id=PackageTypeId.IEM.value, submitted_to_eao_for='Approval')
    package.submitted_on = fake.date_time_this_year()
    session.add(package)
    session.flush()
    factory_item_model(package=package, item_type_id=SubmissionItemTypeId.CONSULTATION_RECORD.value,
                       status=ItemStatus.SUBMITTED.value, submitted_by=auth_guid)
    iem_item = factory_item_model(package=package, item_type_id=SubmissionItemTypeId.IEM.value,
                                  status=ItemStatus.SUBMITTED.value, submitted_by=auth_guid)

    session.flush()

    # Generate authentication headers
    headers = factory_auth_header(jwt=jwt, claims=claims)

    # Payload for the review
    payload = {
        "form_answers": {
            "question_1": "Answer 1",
            "question_2": "Answer 2"
        },
        "status": SubmissionReviewStatus.APPROVED.value,
        "type": SubmissionReviewEntryType.MANAGER_CONFIRMATION.value
    }

    # Make the POST request to review the IEM package
    response = client.post(
        f"{ITEMS_URL}/{iem_item.id}/review",
        json=payload,
        headers=headers,
    )

    # Assertions
    assert response.status_code == HTTPStatus.OK
    data = response.get_json()

    # Validate response against SubmissionReviewSchema
    schema = SubmissionReviewSchema()
    deserialized_data = schema.load(data)

    review_form = next(
        (entry['entry'] for entry in deserialized_data['entries'] if entry['type'].value == payload['type']),
        None
    )
    assert review_form == payload["form_answers"]
    assert deserialized_data["status"].value == payload["status"]
    assert deserialized_data["item_id"] == iem_item.id

    # Validate that the IEM item status is updated to APPROVED
    assert iem_item.status == ItemStatus.APPROVED


def test_fail_management_plan_item(client, session, jwt):
    """Test approving a management plan item."""
    claims = TestJwtClaims.staff_admin_role
    auth_guid = claims["preferred_username"]
    set_global_token_info(claims)
    user = factory_user_model(auth_guid=auth_guid)
    package = factory_package_model(package_type_id=PackageTypeId.MANAGEMENT_PLAN.value,
                                    submitted_to_eao_for='Satisfaction')
    package.submitted_on = fake.date_time_this_year()
    package.submitted_by = auth_guid
    session.add(package)
    session.flush()

    # Create an AccountUser linked to the user so emails can be sent
    from submit_api.models.account_project import AccountProject
    account_project = AccountProject.query.get(package.account_project_id)
    account_user = AccountUser(
        account_id=account_project.account_id,
        first_name=fake.first_name(),
        last_name=fake.last_name(),
        position=fake.job(),
        work_email_address=fake.email(),
        work_contact_number=fake.phone_number(),
        user_id=user.id,
    )
    db.session.add(account_user)
    db.session.flush()

    contact_info_item = factory_item_model(package=package, item_type_id=SubmissionItemTypeId.CONTACT_INFORMATION.value,
                                           status=ItemStatus.SUBMITTED.value, submitted_by=auth_guid)
    factory_item_model(package=package, item_type_id=SubmissionItemTypeId.CONSULTATION_RECORD.value,
                       status=ItemStatus.SUBMITTED.value, submitted_by=auth_guid)
    mp_item = factory_item_model(package=package, item_type_id=SubmissionItemTypeId.MANAGEMENT_PLAN_FORM.value,
                                 status=ItemStatus.SUBMITTED.value, submitted_by=auth_guid)
    create_contact_info_submission(item_id=contact_info_item.id, auth_guid=auth_guid)
    session.flush()

    # Generate authentication headers
    headers = factory_auth_header(jwt=jwt, claims=claims)

    # Payload for the review
    payload = {
        "form_answers": {
            "passed": "NO",
            "reason": fake.paragraph(),
            "submission_item_types": [SubmissionItemTypeId.MANAGEMENT_PLAN_FORM.value]
        },
        "status": SubmissionReviewStatus.REJECTED.value,
        "type": SubmissionReviewEntryType.MANAGER_CONFIRMATION.value
    }

    # Make the POST request to reject the management plan item
    response = client.post(
        f"{ITEMS_URL}/{mp_item.id}/review",
        json=payload,
        headers=headers,
    )

    # Assertions
    assert response.status_code == HTTPStatus.OK
    data = response.get_json()

    # Validate response against SubmissionReviewSchema
    schema = SubmissionReviewSchema()
    deserialized_data = schema.load(data)

    review_form = next(
        (entry['entry'] for entry in deserialized_data['entries'] if entry['type'].value == payload['type']),
        None
    )
    assert review_form == payload["form_answers"]
    assert deserialized_data["status"].value == payload["status"]
    assert deserialized_data["item_id"] == mp_item.id
    versions_response = client.get(
        f"/api/packages/{package.version.original_package_id}/versions",
        json=payload,
        headers=headers,
    )

    versions = versions_response.get_json()

    assert versions_response.status_code == HTTPStatus.OK
    assert len(versions) == 2


def test_fail_iem_item(client, session, jwt):
    """Test approving a management plan item."""
    claims = TestJwtClaims.staff_admin_role
    auth_guid = claims["preferred_username"]
    set_global_token_info(claims)
    user = factory_user_model(auth_guid=auth_guid)
    package = factory_package_model(package_type_id=PackageTypeId.IEM.value,
                                    submitted_to_eao_for='Satisfaction')
    package.submitted_on = fake.date_time_this_year()
    package.submitted_by = auth_guid
    session.add(package)
    session.flush()

    # Create an AccountUser linked to the user so emails can be sent
    from submit_api.models.account_project import AccountProject
    account_project = AccountProject.query.get(package.account_project_id)
    account_user = AccountUser(
        account_id=account_project.account_id,
        first_name=fake.first_name(),
        last_name=fake.last_name(),
        position=fake.job(),
        work_email_address=fake.email(),
        work_contact_number=fake.phone_number(),
        user_id=user.id,
    )
    db.session.add(account_user)
    db.session.flush()

    contact_info_item = factory_item_model(package=package, item_type_id=SubmissionItemTypeId.CONTACT_INFORMATION.value,
                                           status=ItemStatus.SUBMITTED.value, submitted_by=auth_guid)
    factory_item_model(package=package, item_type_id=SubmissionItemTypeId.CONSULTATION_RECORD.value,
                       status=ItemStatus.SUBMITTED.value, submitted_by=auth_guid)
    iem_item = factory_item_model(package=package, item_type_id=SubmissionItemTypeId.IEM.value,
                                  status=ItemStatus.SUBMITTED.value, submitted_by=auth_guid)
    create_contact_info_submission(item_id=contact_info_item.id, auth_guid=auth_guid)
    session.flush()

    # Generate authentication headers
    headers = factory_auth_header(jwt=jwt, claims=claims)

    # Payload for the review
    payload = {
        "form_answers": {
            "passed": "NO",
            "reason": fake.paragraph(),
            "submission_item_types": [SubmissionItemTypeId.IEM.value]
        },
        "status": SubmissionReviewStatus.REJECTED.value,
        "type": SubmissionReviewEntryType.MANAGER_CONFIRMATION.value
    }

    # Make the POST request to reject the management plan item
    response = client.post(
        f"{ITEMS_URL}/{iem_item.id}/review",
        json=payload,
        headers=headers,
    )

    # Assertions
    assert response.status_code == HTTPStatus.OK
    data = response.get_json()

    # Validate response against SubmissionReviewSchema
    schema = SubmissionReviewSchema()
    deserialized_data = schema.load(data)

    review_form = next(
        (entry['entry'] for entry in deserialized_data['entries'] if entry['type'].value == payload['type']),
        None
    )
    assert review_form == payload["form_answers"]
    assert deserialized_data["status"].value == payload["status"]
    assert deserialized_data["item_id"] == iem_item.id
    versions_response = client.get(
        f"/api/packages/{package.version.original_package_id}/versions",
        json=payload,
        headers=headers,
    )

    versions = versions_response.get_json()

    assert versions_response.status_code == HTTPStatus.OK
    assert len(versions) == 2


def _submitted_mp_item(session, account_project=None):
    """Create a submitted Management Plan package and return its MP form item."""
    package = factory_package_model(account_project=account_project,
                                    package_type_id=PackageTypeId.MANAGEMENT_PLAN.value)
    package.submitted_on = fake.date_time_this_year()
    session.add(package)
    session.flush()
    mp_item = factory_item_model(package=package, item_type_id=SubmissionItemTypeId.MANAGEMENT_PLAN_FORM.value,
                                 status=ItemStatus.SUBMITTED.value)
    session.flush()
    return mp_item


# Sending a recommendation queues a manager email, which looks up staff in Keycloak.
EMAIL_QUEUE = "submit_api.services.submission_review_service.PackageVersionService.create_email_queue"

STAFF_RECOMMENDATION_PAYLOAD = {
    "form_answers": {},
    "status": SubmissionReviewStatus.PENDING_MANAGER_REVIEW.value,
    "type": SubmissionReviewEntryType.STAFF_RECOMMENDATION.value,
}


def test_proponent_cannot_post_review(client, session, jwt):
    """A proponent admin cannot record the EAO decision on their own submitted Management Plan."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    mp_item = _submitted_mp_item(session, account_project)
    payload = {
        "form_answers": {},
        "status": SubmissionReviewStatus.APPROVED.value,
        "type": SubmissionReviewEntryType.MANAGER_CONFIRMATION.value,
    }

    response = client.post(f"{ITEMS_URL}/{mp_item.id}/review", json=payload, headers=headers)

    assert response.status_code == HTTPStatus.FORBIDDEN
    assert mp_item.status == ItemStatus.SUBMITTED
    assert SubmissionReview.get_active_review_by_item_id(mp_item.id) is None


def test_proponent_cannot_undo_staff_recommendation(client, session, jwt):
    """A proponent admin cannot undo the staff recommendation on their own Management Plan."""
    staff_claims = TestJwtClaims.staff_admin_role
    factory_user_model(auth_guid=staff_claims["preferred_username"])
    staff_headers = factory_auth_header(jwt=jwt, claims=staff_claims)
    headers, account_project = setup_authenticated_proponent(session, jwt)
    mp_item = _submitted_mp_item(session, account_project)
    with patch(EMAIL_QUEUE):
        staff_response = client.post(f"{ITEMS_URL}/{mp_item.id}/review", json=STAFF_RECOMMENDATION_PAYLOAD,
                                     headers=staff_headers)
    assert staff_response.status_code == HTTPStatus.OK

    response = client.delete(f"{ITEMS_URL}/{mp_item.id}/review", headers=headers)

    assert response.status_code == HTTPStatus.FORBIDDEN
    review = SubmissionReview.get_active_review_by_item_id(mp_item.id)
    assert review.status == SubmissionReviewStatus.PENDING_MANAGER_REVIEW


def test_staff_with_mp_create_only_can_post_review(client, session, jwt):
    """Staff without full_access but with mp_create can still record a review on a Management Plan."""
    claims = copy.deepcopy(TestJwtClaims.staff_admin_role.value)
    claims["preferred_username"] = f"{fake.user_name()}@idir"
    claims["realm_access"]["roles"] = [EpicSubmitRole.MP_CREATE.value, EpicSubmitRole.MP_VIEW.value]
    factory_user_model(auth_guid=claims["preferred_username"])
    headers = factory_auth_header(jwt=jwt, claims=claims)
    mp_item = _submitted_mp_item(session)

    with patch(EMAIL_QUEUE):
        response = client.post(f"{ITEMS_URL}/{mp_item.id}/review", json=STAFF_RECOMMENDATION_PAYLOAD,
                               headers=headers)

    assert response.status_code == HTTPStatus.OK
    assert response.get_json()["status"] == SubmissionReviewStatus.PENDING_MANAGER_REVIEW.value


def test_proponent_with_create_package_can_still_create_version(client, session, jwt):
    """Package-version creation keeps the proponent CREATE_PACKAGE shortcut."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    package = factory_package_model(account_project=account_project)

    # Only the access gate is under test; the version-copy itself needs a fully built package.
    with patch("submit_api.resources.package.PackageService.create_new_package_version_with_contacts",
               return_value=package) as create_version:
        response = client.post(f"/api/packages/{package.version.original_package_id}/versions",
                               json={"package_id": package.id}, headers=headers)

    assert response.status_code == HTTPStatus.CREATED
    create_version.assert_called_once_with(package.id)
