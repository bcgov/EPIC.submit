"""Unit tests for package withdraw eligibility (can_withdraw flag and withdraw validation)."""
from unittest.mock import Mock

import pytest

from submit_api.exceptions import BadRequestError, ResourceNotFoundError
from submit_api.models.package import PackageStatus
from submit_api.services.package_service import PackageService

WITHDRAWABLE = [
    PackageStatus.SUBMITTED,
    PackageStatus.INTERNAL_VERIFICATION,
    PackageStatus.VERIFIED,
    PackageStatus.READY_FOR_ACKNOWLEDGEMENT,
    PackageStatus.ACKNOWLEDGED,
    PackageStatus.READY_FOR_APPROVAL,
]
NOT_WITHDRAWABLE = [status for status in PackageStatus if status not in WITHDRAWABLE]


def _package(status, versioning_enabled=True, submitted_on="2026-01-01"):
    """Create a mock package."""
    package = Mock()
    package.status = status if isinstance(status, list) else [status]
    package.submitted_on = submitted_on
    package.type.versioning_enabled = versioning_enabled
    return package


class TestCanWithdraw:
    """can_withdraw mirrors the rules the withdraw endpoint enforces."""

    @pytest.mark.parametrize("status", WITHDRAWABLE)
    def test_withdrawable_statuses_can_be_withdrawn(self, status):
        """Every status the endpoint accepts also enables the button."""
        assert PackageService.can_withdraw(_package(status)) is True

    @pytest.mark.parametrize("status", NOT_WITHDRAWABLE)
    def test_other_statuses_cannot_be_withdrawn(self, status):
        """Every other stored status disables the button."""
        assert PackageService.can_withdraw(_package(status)) is False

    def test_acknowledged_package_can_be_withdrawn(self):
        """Acknowledged packages (the reported scenario) can be withdrawn."""
        assert PackageService.can_withdraw(_package([PackageStatus.ACKNOWLEDGED])) is True

    def test_not_versioned_package_cannot_be_withdrawn(self):
        """A package type without versioning is never withdrawable."""
        assert PackageService.can_withdraw(_package(PackageStatus.SUBMITTED, versioning_enabled=False)) is False

    def test_unsubmitted_package_cannot_be_withdrawn(self):
        """A package that was never submitted is not withdrawable."""
        assert PackageService.can_withdraw(_package(PackageStatus.SUBMITTED, submitted_on=None)) is False

    @pytest.mark.parametrize("terminal", [PackageStatus.APPROVED, PackageStatus.NOT_APPROVED,
                                          PackageStatus.ACCEPTED, PackageStatus.WITHDRAWN])
    def test_terminal_status_blocks_withdrawal(self, terminal):
        """A terminal status blocks withdrawal even next to a withdrawable one."""
        package = _package([PackageStatus.ACKNOWLEDGED, terminal])

        assert PackageService.can_withdraw(package) is False


class TestValidatePackageForWithdrawal:
    """The endpoint validation raises with the same reason can_withdraw reports."""

    def test_valid_package_passes(self):
        """A withdrawable package raises nothing."""
        PackageService._validate_package_for_withdrawal(_package(PackageStatus.SUBMITTED))

    def test_missing_package_raises_not_found(self):
        """A missing package is a 404."""
        with pytest.raises(ResourceNotFoundError):
            PackageService._validate_package_for_withdrawal(None)

    def test_wrong_status_raises_bad_request(self):
        """A non-withdrawable status raises the status message."""
        with pytest.raises(BadRequestError, match="Submitted or Acknowledged"):
            PackageService._validate_package_for_withdrawal(_package(PackageStatus.NEW))

    def test_blocker_reason_matches_validation_error(self):
        """The reason returned by get_withdraw_blocker is the validation error message."""
        package = _package(PackageStatus.WITHDRAWN)

        reason = PackageService.get_withdraw_blocker(package)

        with pytest.raises(BadRequestError, match=reason):
            PackageService._validate_package_for_withdrawal(package)

    def test_blocker_is_none_when_withdrawable(self):
        """No blocker is reported for a withdrawable package."""
        assert PackageService.get_withdraw_blocker(_package(PackageStatus.ACKNOWLEDGED)) is None
