"""Unit tests for package delete eligibility (can_delete flag and delete blocker)."""
from unittest.mock import Mock

import pytest

from submit_api.enums.package_type import PackageApprovalType
from submit_api.services.package_service import PackageService


def _package(approval_type=PackageApprovalType.A, name="Additional Information", project_report_id=None,
             submitted_on=None, is_deleted=False, mandatory=False):
    """Create a mock package with the fields the delete rule reads."""
    package = Mock()
    package.type.approval_type = approval_type
    package.type.name = name
    package.type.mandatory = mandatory
    package.project_report_id = project_report_id
    package.submitted_on = submitted_on
    package.is_deleted = is_deleted
    return package


class TestCanDelete:
    """can_delete mirrors the rules the delete endpoint enforces."""

    def test_unsubmitted_type_a_can_be_deleted(self):
        """An unsubmitted Type A package can be deleted."""
        assert PackageService.can_delete(_package()) is True

    @pytest.mark.parametrize("approval_type", [PackageApprovalType.B, PackageApprovalType.C, None])
    def test_type_b_and_c_cannot_be_deleted(self, approval_type):
        """Only Type A packages can be deleted."""
        package = _package(approval_type=approval_type)

        assert PackageService.can_delete(package) is False
        assert PackageService.get_delete_blocker(package) == "Only Type A packages can be deleted"

    def test_report_type_name_cannot_be_deleted(self):
        """Report packages are Type A but are never deleted here."""
        package = _package(name="Report")

        assert PackageService.can_delete(package) is False
        assert PackageService.get_delete_blocker(package) == "Report packages cannot be deleted"

    def test_package_with_project_report_cannot_be_deleted(self):
        """A package tied to a project report is a report package."""
        package = _package(project_report_id=7)

        assert PackageService.get_delete_blocker(package) == "Report packages cannot be deleted"

    def test_submitted_package_cannot_be_deleted(self):
        """A submitted package cannot be deleted."""
        package = _package(submitted_on="2026-01-01")

        assert PackageService.can_delete(package) is False
        assert PackageService.get_delete_blocker(package) == "Cannot delete a package that has been submitted"

    def test_mandatory_type_a_can_be_deleted(self):
        """Mandatory Type A packages follow the same rule."""
        assert PackageService.can_delete(_package(mandatory=True)) is True

    def test_deleted_package_cannot_be_deleted_again(self):
        """A deleted package cannot be deleted again."""
        package = _package(is_deleted=True)

        assert PackageService.can_delete(package) is False
        assert PackageService.get_delete_blocker(package) == "Package has already been deleted"
