"""Unit tests for resolving the package type of a new package by name and phases."""
from unittest.mock import MagicMock, Mock, patch

import pytest

from submit_api.exceptions import BadRequestError, UnprocessableEntityError
from submit_api.services.package_service import PackageService


MODULE_PATH = 'submit_api.services.package_service'


def _work(phase_id):
    """Build an account project work whose work is in the given phase."""
    return Mock(work=Mock(current_phase_id=phase_id))


@pytest.fixture(name='type_model')
def fixture_type_model():
    """Patch the package type model used by the service."""
    with patch(f'{MODULE_PATH}.PackageTypeModel') as model:
        model.find_for_work_phase.return_value = []
        yield model


@pytest.fixture(name='work_model')
def fixture_work_model():
    """Patch the account project work model used by the service."""
    with patch(f'{MODULE_PATH}.AccountProjectWorkModel') as model:
        yield model


class TestResolvePackageType:
    """Name + phases identify a package type."""

    def test_type_id_wins(self, type_model):
        """Internal callers that hold the row are resolved by id."""
        result = PackageService._resolve_package_type({'type_id': 3, 'type': 'IPD'})  # pylint: disable=protected-access

        assert result is type_model.find_by_id.return_value
        type_model.find_by_id.assert_called_once_with(3)

    def test_explicit_phase_selects_the_row_mapped_to_it(self, type_model, work_model):
        """The phase id sent by the client selects the same-name row mapped to that phase."""
        row = Mock()
        type_model.find_for_work_phase.return_value = [row]

        result = PackageService._resolve_package_type(  # pylint: disable=protected-access
            {'type': 'IPD', 'phase_id': 7, 'account_project_work_id': 11})

        assert result is row
        type_model.find_for_work_phase.assert_called_once_with('IPD', 7)
        work_model.find_by_id.assert_not_called()
        type_model.find_unique_by_name.assert_not_called()

    def test_explicit_phase_not_mapped_to_the_type_is_refused(self, type_model):
        """A phase that is not one of the type's mapped phases is a 400, not a guess by name."""
        type_model.find_for_work_phase.return_value = []

        with pytest.raises(BadRequestError, match='not available in this phase'):
            PackageService._resolve_package_type({'type': 'IPD', 'phase_id': 7})  # pylint: disable=protected-access

        type_model.find_unique_by_name.assert_not_called()

    def test_explicit_phase_matching_several_rows_is_ambiguous(self, type_model):
        """Two rows mapped to the phase are refused, not guessed."""
        type_model.find_for_work_phase.return_value = [Mock(), Mock()]

        with pytest.raises(BadRequestError, match='ambiguous'):
            PackageService._resolve_package_type({'type': 'IPD', 'phase_id': 7})  # pylint: disable=protected-access

    def test_work_phase_selects_the_matching_row(self, type_model, work_model):
        """Without phases, the work's current phase picks the same-name row."""
        row = Mock()
        type_model.find_for_work_phase.return_value = [row]
        work_model.find_by_id.return_value = _work(phase_id=5)

        result = PackageService._resolve_package_type(  # pylint: disable=protected-access
            {'type': 'IPD', 'account_project_work_id': 11})

        assert result is row
        type_model.find_for_work_phase.assert_called_once_with('IPD', 5)

    def test_work_phase_matching_several_rows_is_ambiguous(self, type_model, work_model):
        """Two rows for the work's phase are refused, not guessed."""
        type_model.find_for_work_phase.return_value = [Mock(), Mock()]
        work_model.find_by_id.return_value = _work(phase_id=5)

        with pytest.raises(BadRequestError, match='ambiguous'):
            PackageService._resolve_package_type(  # pylint: disable=protected-access
                {'type': 'IPD', 'account_project_work_id': 11})

    def test_work_phase_without_match_falls_back_to_unique_name(self, type_model, work_model):
        """A type not tied to the work's phase still resolves when the name is unique."""
        type_model.find_for_work_phase.return_value = []
        work_model.find_by_id.return_value = _work(phase_id=5)

        result = PackageService._resolve_package_type(  # pylint: disable=protected-access
            {'type': 'Additional Information', 'account_project_work_id': 11})

        assert result is type_model.find_unique_by_name.return_value
        type_model.find_unique_by_name.assert_called_once_with('Additional Information')

    def test_non_work_package_uses_unique_name(self, type_model):
        """A package without a work resolves by name and must be unique."""
        result = PackageService._resolve_package_type({'type': 'Management Plan'})  # pylint: disable=protected-access

        assert result is type_model.find_unique_by_name.return_value
        type_model.find_for_work_phase.assert_called_once_with('Management Plan', None)

    def test_ambiguous_name_without_phase_information_is_refused(self, type_model):
        """The unique-name lookup raises when several rows share the name."""
        type_model.find_unique_by_name.side_effect = BadRequestError('ambiguous')

        with pytest.raises(BadRequestError, match='ambiguous'):
            PackageService._resolve_package_type({'type': 'IPD'})  # pylint: disable=protected-access


class TestCreateFirstPackage:
    """The package is only created once the type is resolved."""

    @patch(f'{MODULE_PATH}.session_scope')
    @patch.object(PackageService, '_create_first_version')
    @patch.object(PackageService, '_resolve_package_type')
    def test_creates_package_on_the_resolved_type(self, mock_resolve, mock_create, mock_scope):
        """The resolved type is passed on to package creation."""
        mock_scope.return_value.__enter__.return_value = session = MagicMock()
        mock_resolve.return_value.is_named_submission = False
        data = {'type': 'IPD'}

        result = PackageService.create_first_package(7, data)

        assert result is mock_create.return_value
        mock_create.assert_called_once_with(session, 7, data, mock_resolve.return_value)

    @patch(f'{MODULE_PATH}.session_scope')
    @patch.object(PackageService, '_create_first_version')
    @patch.object(PackageService, '_resolve_package_type')
    def test_named_submission_with_a_name_is_created(self, mock_resolve, mock_create, mock_scope):
        """A named submission type is created when the proponent entered a name."""
        mock_scope.return_value.__enter__.return_value = session = MagicMock()
        mock_resolve.return_value.is_named_submission = True
        data = {'type': 'Documents related to Process Planning', 'name': 'Round 2 documents'}

        result = PackageService.create_first_package(7, data)

        assert result is mock_create.return_value
        mock_create.assert_called_once_with(session, 7, data, mock_resolve.return_value)

    @pytest.mark.parametrize('data', [
        {'type': 'Documents related to Process Planning'},
        {'type': 'Documents related to Process Planning', 'name': ''},
        {'type': 'Documents related to Process Planning', 'name': '   '},
    ])
    @patch(f'{MODULE_PATH}.session_scope')
    @patch.object(PackageService, '_create_first_version')
    @patch.object(PackageService, '_resolve_package_type')
    def test_named_submission_without_a_name_creates_nothing(self, mock_resolve, mock_create, mock_scope, data):
        """A named submission type needs a name; nothing is written without one."""
        mock_resolve.return_value.is_named_submission = True

        with pytest.raises(UnprocessableEntityError, match='name of your submission'):
            PackageService.create_first_package(7, data)

        mock_scope.assert_not_called()
        mock_create.assert_not_called()

    @patch(f'{MODULE_PATH}.session_scope')
    @patch.object(PackageService, '_create_first_version')
    @patch.object(PackageService, '_resolve_package_type', return_value=None)
    def test_unknown_type_creates_nothing(self, _mock_resolve, mock_create, mock_scope):
        """No matching package type is a 400 and nothing is written."""
        with pytest.raises(BadRequestError, match='Invalid package type'):
            PackageService.create_first_package(7, {'type': 'Nope'})

        mock_scope.assert_not_called()
        mock_create.assert_not_called()

    @patch(f'{MODULE_PATH}.session_scope')
    @patch.object(PackageService, '_create_first_version')
    @patch.object(PackageService, '_resolve_package_type', side_effect=BadRequestError('ambiguous'))
    def test_ambiguous_type_creates_nothing(self, _mock_resolve, mock_create, mock_scope):
        """An ambiguous name stops before any package is created."""
        with pytest.raises(BadRequestError, match='ambiguous'):
            PackageService.create_first_package(7, {'type': 'IPD'})

        mock_scope.assert_not_called()
        mock_create.assert_not_called()


class TestCreateReportPackage:
    """The Report package type must be unique."""

    def test_ambiguous_report_type_creates_nothing(self, type_model):
        """Two Report rows stop the report package before anything is added."""
        type_model.find_unique_by_name.side_effect = BadRequestError('ambiguous')
        session = MagicMock()

        with pytest.raises(BadRequestError, match='ambiguous'):
            PackageService.create_report_package(session, 7, Mock(display_name='Annual', report_type='Annual'))

        session.add.assert_not_called()

    def test_missing_report_type_is_a_bad_request(self, type_model):
        """A missing Report package type is reported as not configured."""
        type_model.find_unique_by_name.return_value = None

        with pytest.raises(BadRequestError, match='not configured'):
            PackageService.create_report_package(MagicMock(), 7, Mock(display_name='Annual', report_type='Annual'))
