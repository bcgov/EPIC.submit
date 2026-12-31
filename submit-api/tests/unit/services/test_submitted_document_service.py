"""Tests for the submitted document service work phases lookup."""
from unittest.mock import Mock, patch

import pytest

from submit_api.exceptions import ResourceNotFoundError
from submit_api.services.submitted_document_service import DocumentService


MODULE = "submit_api.services.submitted_document_service"


class TestDocumentWorkPhases:
    """Work phase options for a project's documents."""

    def test_staff_gets_work_phases_without_a_project_permission_check(self):
        """Staff are not checked against the project's account project."""
        rows = [Mock(work_id=1, work_title="Work", phase="Early")]
        with patch(f"{MODULE}.Project") as project, patch(f"{MODULE}.DocumentQueries") as queries, \
                patch(f"{MODULE}.authorization") as authorization:
            project.find_by_id.return_value = Mock()
            queries.get_work_phases_by_project_id.return_value = rows

            result = DocumentService.get_work_phases_by_project_id(5, is_staff=True)

        assert result == rows
        queries.get_work_phases_by_project_id.assert_called_once_with(5)
        authorization.check_has_permissions_on_project.assert_not_called()

    def test_proponent_access_is_checked_on_the_account_project(self):
        """A proponent is checked against the project's account project before the lookup."""
        with patch(f"{MODULE}.Project") as project, patch(f"{MODULE}.AccountProject") as account_project, \
                patch(f"{MODULE}.DocumentQueries") as queries, patch(f"{MODULE}.authorization") as authorization:
            project.find_by_id.return_value = Mock()
            account_project.get_by_project_id.return_value = Mock(id=9)
            queries.get_work_phases_by_project_id.return_value = []

            DocumentService.get_work_phases_by_project_id(5)

        authorization.check_has_permissions_on_project.assert_called_once_with(account_project_ids=[9])
        queries.get_work_phases_by_project_id.assert_called_once_with(5)

    def test_unknown_project_is_not_found(self):
        """A project that does not exist raises not found and runs no query."""
        with patch(f"{MODULE}.Project") as project, patch(f"{MODULE}.DocumentQueries") as queries:
            project.find_by_id.return_value = None

            with pytest.raises(ResourceNotFoundError):
                DocumentService.get_work_phases_by_project_id(5, is_staff=True)

        queries.get_work_phases_by_project_id.assert_not_called()

    def test_proponent_without_account_project_is_not_found(self):
        """A proponent asking for a project with no account project gets not found."""
        with patch(f"{MODULE}.Project") as project, patch(f"{MODULE}.AccountProject") as account_project, \
                patch(f"{MODULE}.DocumentQueries") as queries:
            project.find_by_id.return_value = Mock()
            account_project.get_by_project_id.return_value = None

            with pytest.raises(ResourceNotFoundError):
                DocumentService.get_work_phases_by_project_id(5)

        queries.get_work_phases_by_project_id.assert_not_called()
