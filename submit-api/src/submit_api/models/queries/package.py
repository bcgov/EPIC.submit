# Copyright © 2024 Province of British Columbia
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#     http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.
"""Model to handle all complex operations related to Package."""
from sqlalchemy import func
from submit_api.enums.item_status import ItemStatus
from submit_api.enums.package_type import PackageApprovalType
from submit_api.utils.constants import MP_VIEW_PACKAGE_TYPES
from submit_api.models import AccountProject, db
from submit_api.models.package import Package as PackageModel
from submit_api.models.package import PackageStatus
from submit_api.models.package_version import PackageVersion
from submit_api.models.package_item_type import PackageItemType
from submit_api.models.submission import SubmissionStatus, SubmissionType, is_virus_rejected


# pylint: disable=too-few-public-methods
class PackageQueries:
    """Query module for complex package queries"""

    @classmethod
    def get_latest_account_project_packages(cls, account_id: int, account_project_ids: int = None):
        """Fetch project_id and related packages (id, name) for a given account_id.

        Only includes packages with the latest version_id matching the highest version
        of the original_package_id from package_versions.
        """
        # Subquery to get the latest version_id for each original_package_id
        latest_versions_subquery = (
            db.session.query(
                PackageVersion.original_package_id,
                func.max(PackageVersion.id).label(
                    "latest_version_id")  # Get the latest version_id
            )
            # Deleted packages never count as the latest version
            .join(PackageModel, PackageModel.version_id == PackageVersion.id)
            .filter(PackageModel.is_deleted.is_(False))
            # Group by original_package_id
            .group_by(PackageVersion.original_package_id)
            .subquery()
        )

        query = (
            db.session.query(
                AccountProject.project_id,
                func.array_agg(
                    func.json_build_object(
                        "id", PackageModel.id,
                        "name", PackageModel.name,
                        "original_package_id", PackageVersion.original_package_id,
                    )
                ).label("packages")  # Aggregate packages as a JSON array
            )
            .join(PackageModel, PackageModel.account_project_id == AccountProject.id)
            # Join with PackageVersion to filter by version_id
            .join(PackageVersion,
                  PackageModel.version_id == PackageVersion.id, isouter=True)
            .join(latest_versions_subquery,
                  # Only fetch packages with the latest version_id
                  PackageModel.version_id == latest_versions_subquery.c.latest_version_id, isouter=True)
            .filter(AccountProject.account_id == account_id,
                    PackageModel.is_deleted.is_(False),
                    db.or_(
                        PackageModel.version_id == latest_versions_subquery.c.latest_version_id,
                        PackageModel.version_id is None
                    )
                    )
        )

        if account_project_ids:
            query = query.filter(AccountProject.id.in_(account_project_ids))

        query = query.group_by(AccountProject.project_id)  # Group by project_id

        account_projects = query.all()

        return [
            {"project_id": project_id, "account_packages": packages}
            for project_id, packages in account_projects
        ]


class PackageItemQueries:
    """Query module for complex item status driven aggregation."""

    @classmethod
    def _get_required_item_statuses(cls, items: list) -> list[str]:
        """Get statuses of only required items based on package_item_types configuration."""
        if not items:
            return []

        # Get the package from the first item to determine package_type_id
        package = PackageModel.find_by_id(items[0].package_id)
        if not package:
            # If package not found, treat all items as required (backward compatible)
            return [item.status.value if isinstance(item.status, ItemStatus) else item.status for item in items]

        # Get required item type IDs from package_item_types
        package_item_types = PackageItemType.get_by_package_type_id(package.type_id)
        required_item_type_ids = {pit.item_type_id for pit in package_item_types if pit.is_required}

        # Filter for required items only
        required_items = [item for item in items if item.type_id in required_item_type_ids]

        return [item.status.value if isinstance(item.status, ItemStatus) else item.status for item in required_items]

    @classmethod
    def _add_partially_completed_status(cls, aggregated_statuses: set, statuses: list[str]):
        """Find partially completed packages (based on required items only)"""
        if (ItemStatus.PARTIALLY_COMPLETED.value
                in statuses or len(statuses) > statuses.count(ItemStatus.COMPLETED.value) > 0):
            aggregated_statuses.add(PackageStatus.PARTIALLY_COMPLETED.value)

    @classmethod
    def _add_completed_status(cls, aggregated_statuses: set, statuses: list[str]):
        """Find completed packages (based on required items only)"""
        # Only add COMPLETED if nothing is already SUBMITTED
        if PackageStatus.SUBMITTED.value in aggregated_statuses:
            return
        if statuses and all(status == ItemStatus.COMPLETED.value for status in statuses):
            aggregated_statuses.add(PackageStatus.COMPLETED.value)

    @classmethod
    def _add_submitted_status(cls, aggregated_statuses: set, required_statuses: list[str], all_statuses: list[str]):
        """Find submitted packages"""
        # Add SUBMITTED if all required items are submitted
        if required_statuses:
            if all(status == ItemStatus.SUBMITTED.value for status in required_statuses):
                aggregated_statuses.add(PackageStatus.SUBMITTED.value)
        # If no items are required, add SUBMITTED if any item is submitted
        elif all_statuses:
            if any(status == ItemStatus.SUBMITTED.value for status in all_statuses):
                aggregated_statuses.add(PackageStatus.SUBMITTED.value)

    @classmethod
    def _add_passed_consultation_check(cls, aggregated_statuses: set, statuses: list[str]):
        """Find packages that passed consultation check"""
        if any(status in [ItemStatus.ACCEPTED.value, ItemStatus.APPROVED.value,
                          ItemStatus.SATISFIED.value] for status in statuses):
            return
        if any(status == ItemStatus.PASSED_CONSULTATION_CHECK.value for status in statuses):
            aggregated_statuses.add(
                PackageStatus.PASSED_CONSULTATION_CHECK.value)

    @classmethod
    def _add_review_rejected(cls, aggregated_statuses: set, statuses: list[str]):
        """Find packages that have been rejected during review"""
        if any(status == ItemStatus.REVIEW_REJECTED.value for status in statuses):
            aggregated_statuses.add(PackageStatus.REVIEW_REJECTED.value)

    @classmethod
    def _add_review_not_completed(cls, aggregated_statuses: set, statuses: list[str]):
        """Find packages that have not been completed during review"""
        if any(status == ItemStatus.REVIEW_NOT_COMPLETED.value for status in statuses):
            aggregated_statuses.add(PackageStatus.REVIEW_NOT_COMPLETED.value)

    @classmethod
    def _add_under_review(cls, aggregated_statuses: set, statuses: list[str]):
        """Find packages that have been rejected during review"""
        if any(status == ItemStatus.UNDER_REVIEW.value for status in statuses):
            aggregated_statuses.add(PackageStatus.UNDER_REVIEW.value)

    @classmethod
    def _add_under_cc_check(cls, aggregated_statuses: set, statuses: list[str]):
        """Find packages that have been rejected during review"""
        if any(status == ItemStatus.UNDER_CONSULTATION_CHECK.value for status in statuses):
            aggregated_statuses.add(
                PackageStatus.UNDER_CONSULTATION_CHECK.value)

    @classmethod
    def _add_mp_approved(cls, aggregated_statuses: set, statuses: list[str]):
        """Find packages that have been rejected during review"""
        if any(status == ItemStatus.APPROVED.value for status in statuses):
            aggregated_statuses.add(PackageStatus.APPROVED.value)
        elif any(status == ItemStatus.ACCEPTED.value for status in statuses):
            aggregated_statuses.add(PackageStatus.ACCEPTED.value)
        elif any(status == ItemStatus.SATISFIED.value for status in statuses):
            aggregated_statuses.add(PackageStatus.SATISFIED.value)
        elif any(status == ItemStatus.REVIEWED.value for status in statuses):
            aggregated_statuses.add(PackageStatus.REVIEWED.value)

    @classmethod
    def add_awaiting_manager_review(cls, aggregated_statuses: set, statuses: list[str]):
        """Find packages that have been rejected during review"""
        cls._add_awaiting_cc_manager_review(aggregated_statuses, statuses)
        cls._add_awaiting_mp_manager_review(aggregated_statuses, statuses)

    @classmethod
    def _add_awaiting_cc_manager_review(cls, aggregated_statuses: set, statuses: list[str]):
        """Find packages that have been rejected during review"""
        if any(status == ItemStatus.CC_AWAITING_MANAGER_APPROVAL.value for status in statuses):
            aggregated_statuses.add(
                PackageStatus.CC_AWAITING_MANAGER_APPROVAL.value)

    @classmethod
    def _add_awaiting_mp_manager_review(cls, aggregated_statuses: set, statuses: list[str]):
        """Find packages that have been rejected during review"""
        if any(status == ItemStatus.MP_AWAITING_MANAGER_APPROVAL.value for status in statuses):
            aggregated_statuses.add(
                PackageStatus.MP_AWAITING_MANAGER_APPROVAL.value)

    @classmethod
    def _add_in_progress_status_for_mp_iem(cls, aggregated_statuses: set, statuses: list[str]):
        """Add IN_PROGRESS for MP/IEM packages when any item has moved beyond NEW."""
        if PackageStatus.SUBMITTED.value in aggregated_statuses:
            return
        progress_statuses = (ItemStatus.PARTIALLY_COMPLETED.value, ItemStatus.COMPLETED.value)
        if any(status in progress_statuses for status in statuses):
            aggregated_statuses.add(PackageStatus.IN_PROGRESS.value)

    @classmethod
    def aggregate_item_statuses(cls, items: list):
        """Aggregate item statuses (considers only required items for completion/submission status)"""
        # Get all item statuses for review-related statuses (these apply to all items)
        all_statuses = [item.status.value if isinstance(item.status, ItemStatus)
                        else item.status
                        for item in items]

        if ItemStatus.PROVIDED.value in all_statuses:
            return [PackageStatus.PROVIDED.value]

        # Get required item statuses for completion/submission checks
        required_statuses = cls._get_required_item_statuses(items)

        aggregated_statuses = set()

        # Review-related statuses check all items
        cls._add_mp_approved(aggregated_statuses, all_statuses)
        cls._add_review_rejected(aggregated_statuses, all_statuses)
        if aggregated_statuses:
            return list(aggregated_statuses)

        # Determine if package is MP or IEM (use IN_PROGRESS instead of PARTIALLY_COMPLETED/COMPLETED)
        is_mp_or_iem = False
        if items:
            package = PackageModel.find_by_id(items[0].package_id)
            if package and package.type:
                is_mp_or_iem = package.type.name in MP_VIEW_PACKAGE_TYPES

        # Completion/submission statuses check only required items
        cls._add_submitted_status(aggregated_statuses, required_statuses, all_statuses)
        if is_mp_or_iem:
            cls._add_in_progress_status_for_mp_iem(aggregated_statuses, required_statuses)
        else:
            cls._add_partially_completed_status(aggregated_statuses, required_statuses)
            cls._add_completed_status(aggregated_statuses, required_statuses)

        # Other statuses check all items
        cls._add_passed_consultation_check(aggregated_statuses, all_statuses)
        cls._add_review_not_completed(aggregated_statuses, all_statuses)
        cls._add_under_review(aggregated_statuses, all_statuses)
        cls._add_under_cc_check(aggregated_statuses, all_statuses)
        cls.add_awaiting_manager_review(aggregated_statuses, all_statuses)

        aggregated_statuses_list = list(aggregated_statuses)
        return aggregated_statuses_list

    @staticmethod
    def update_package_status(package_id, session, package=None):
        """Update the status of the package based on the statuses of its items."""
        if not package:
            package = session.query(
                PackageModel).filter_by(id=package_id).one()
        # Determine new package statuses based on item statuses
        new_statuses = PackageItemQueries.aggregate_item_statuses(package.items)
        if set(package.status) != set(new_statuses):
            package.status = list(new_statuses)
            session.add(package)


class PackageSubmissionQueries:
    """Query module for complex submission status driven aggregation."""

    @classmethod
    def _add_internal_verification_status(
        cls, aggregated_statuses, statuses: set[SubmissionStatus]
    ):
        """Add INTERNAL_VERIFICATION status when at least one doc is past the VERIFIED stage."""
        if (
            statuses == {SubmissionStatus.SUBMITTED.value, SubmissionStatus.VERIFIED.value} or
            statuses == {SubmissionStatus.SUBMITTED.value, SubmissionStatus.ACKNOWLEDGED.value} or
            statuses == {
                SubmissionStatus.SUBMITTED.value,
                SubmissionStatus.ACKNOWLEDGED.value,
                SubmissionStatus.VERIFIED.value
            }
        ):
            aggregated_statuses.append(PackageStatus.INTERNAL_VERIFICATION.value)

    @classmethod
    def _add_verified_status(
        cls,
        aggregated_statuses,
        statuses: set[SubmissionStatus],
        approval_type: PackageApprovalType | None = None
    ):
        """Add the all-documents-verified status.

        When all docs are VERIFIED, or are some combination of VERIFIED and ACKNOWLEDGED:
        - Types B and C: READY_FOR_ACKNOWLEDGEMENT on its own (no VERIFIED chip), since
          the package can now be acknowledged.
        - Type A (and packages without an approval type): VERIFIED, its terminal status.
        """
        if (
            statuses == {SubmissionStatus.VERIFIED.value} or
            statuses == {SubmissionStatus.VERIFIED.value, SubmissionStatus.ACKNOWLEDGED.value}
        ):
            if approval_type in (PackageApprovalType.B, PackageApprovalType.C):
                aggregated_statuses.append(PackageStatus.READY_FOR_ACKNOWLEDGEMENT.value)
            else:
                aggregated_statuses.append(PackageStatus.VERIFIED.value)

    @classmethod
    def aggregate_submission_statuses(cls, package) -> list[str]:
        """Derive package display status(es) from the aggregate state of its submissions and update requests.

        This handles the logic for Type A/B/C staged workflows up to
        VERIFIED status, as further package status changes are done at
        the package level and do not require aggregated submission statuses.

        For packages without an approval_type (e.g. Additional Information, which has
        no formal approval workflow), the same verification progression applies but
        there is no acknowledgement-readiness stage derived from submission statuses alone.
        """
        # Check for IN_PROGRESS status for work-related packages
        in_progress_status = cls._add_in_progress_status(package)
        if in_progress_status:
            return in_progress_status

        approval_type = package.type.approval_type
        submissions = [
            s for item in package.items
            for s in item.submissions
            if s.active and not s.deleted and s.type == SubmissionType.DOCUMENT
            # Documents EAO staff uploaded on behalf of the holder never take part in the
            # verification workflow, so they must not hold the package in a partly verified state.
            and not getattr(s, 'is_eao_uploaded', False)
        ]
        # If no submissions, return NEW status
        if not submissions:
            return [PackageStatus.NEW.value]

        # A document the virus scan rejected is treated as if it did not exist, so it
        # must not hold the package back from being verified or acknowledged.
        statuses = {s.status.value if isinstance(s.status, SubmissionStatus)
                    else s.status
                    for s in submissions
                    if not is_virus_rejected(s)}
        # Unsubmitted (PENDING) documents are invisible to staff and must not block verification.
        statuses.discard(SubmissionStatus.PENDING.value)

        aggregated_statuses = []

        # Type A staged workflow
        if approval_type == PackageApprovalType.A:
            cls._add_internal_verification_status(aggregated_statuses, statuses)
            cls._add_verified_status(aggregated_statuses, statuses, approval_type=approval_type)

        # Type B/C staged workflow
        elif approval_type in [PackageApprovalType.B, PackageApprovalType.C]:
            cls._add_internal_verification_status(aggregated_statuses, statuses)
            cls._add_verified_status(aggregated_statuses, statuses, approval_type=approval_type)

        else:
            # Still apply verification progression so status doesn't fall through
            # to an empty list (which would render as "CREATED" on the frontend).
            cls._add_internal_verification_status(aggregated_statuses, statuses)
            cls._add_verified_status(aggregated_statuses, statuses)
        # Add submitted status
        cls._add_submitted_status(aggregated_statuses, package)

        # # Overlay update request state last — it sits on top of whatever base state we have
        # cls._add_update_request_overlay(aggregated_statuses, package)

        return aggregated_statuses

    @classmethod
    def _add_in_progress_status(cls, package):
        """Add IN_PROGRESS status for work-related packages with submissions.

        Returns:
            list[str] or None: Returns [IN_PROGRESS] if conditions are met, None otherwise.
        """
        # For work-related packages, add IN_PROGRESS when items have submissions and package hasn't been submitted yet
        if package.account_project_work_id and not package.submitted_on:
            # Check if any item has at least one submission
            has_submissions = any(
                item.submissions for item in package.items
            )
            if has_submissions:
                # Only set IN_PROGRESS if package is currently in NEW status (not yet submitted)
                if package.status == [PackageStatus.NEW]:
                    return [PackageStatus.IN_PROGRESS.value]
        return None

    @classmethod
    def _add_submitted_status(cls, aggregated_statuses, package):
        """Add submitted status to aggregated statuses."""
        # If we already have a status, don't add submitted
        if aggregated_statuses:
            return
        # Get all item statuses for review-related statuses (these apply to all items)
        all_statuses = [item.status.value if isinstance(item.status, ItemStatus)
                        else item.status
                        for item in package.items]

        # Get required item statuses for completion/submission checks
        required_statuses = PackageItemQueries._get_required_item_statuses(package.items)
        # Add SUBMITTED if all required items are submitted
        if required_statuses:
            if all(status == ItemStatus.SUBMITTED.value for status in required_statuses):
                aggregated_statuses.append(PackageStatus.SUBMITTED.value)
        # If no items are required, add SUBMITTED if any item is submitted
        elif all_statuses:
            if any(status == ItemStatus.SUBMITTED.value for status in all_statuses):
                aggregated_statuses.append(PackageStatus.SUBMITTED.value)

    @staticmethod
    def update_package_status_from_submissions(package_id, session, package=None):
        """Update package status based on submission states."""
        if not package:
            package = session.query(PackageModel).filter_by(id=package_id).one()

        new_statuses = PackageSubmissionQueries.aggregate_submission_statuses(package)
        if len(new_statuses) > 0 and package.status != new_statuses:
            package.status = new_statuses
            session.add(package)
