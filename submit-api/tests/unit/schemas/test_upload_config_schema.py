"""Unit tests for the upload configuration schema."""
import pytest
from marshmallow import ValidationError

from submit_api.schemas.upload_config import INTRO_MAX_LENGTH, UploadConfigSchema, slugify


def _section(**overrides):
    """Build a valid section."""
    return {'role': 'main', 'label': 'Detailed Project Description', **overrides}


def _config(*sections, **overrides):
    """Build a config with the given sections."""
    return {'sections': list(sections) or [_section()], **overrides}


class TestUploadConfigSchema:
    """Validation and normalization of upload layouts."""

    def test_valid_config_fills_default_folder_and_kind(self):
        """A section without a folder gets a slug of its label."""
        result = UploadConfigSchema().load(_config())

        assert result['kind'] == 'document_upload'
        assert result['sections'][0]['folder'] == 'detailed_project_description'

    def test_explicit_folder_is_kept(self):
        """An explicit folder is preserved."""
        result = UploadConfigSchema().load(_config(_section(folder='dpds')))

        assert result['sections'][0]['folder'] == 'dpds'

    def test_empty_optional_values_are_dropped(self):
        """Blank or null optional values are not stored."""
        result = UploadConfigSchema().load(_config(_section(description='', table_header=None), title=None))

        assert 'description' not in result['sections'][0]
        assert 'table_header' not in result['sections'][0]
        assert 'title' not in result

    def test_file_rules_are_kept(self):
        """Accepted file types and the size limit are stored on the section."""
        result = UploadConfigSchema().load(_config(_section(accepted_file_types=['pdf'], max_file_size_mb=500)))

        assert result['sections'][0]['accepted_file_types'] == ['pdf']
        assert result['sections'][0]['max_file_size_mb'] == 500

    def test_empty_file_rules_are_dropped(self):
        """Blank file rules mean the platform defaults, so nothing is stored."""
        result = UploadConfigSchema().load(_config(_section(accepted_file_types=[], max_file_size_mb=None)))

        assert 'accepted_file_types' not in result['sections'][0]
        assert 'max_file_size_mb' not in result['sections'][0]

    def test_duplicate_file_types_are_removed(self):
        """Repeated extensions are stored once, in order."""
        result = UploadConfigSchema().load(_config(_section(accepted_file_types=['pdf', 'docx', 'pdf'])))

        assert result['sections'][0]['accepted_file_types'] == ['pdf', 'docx']

    @pytest.mark.parametrize('types', [['.pdf'], ['PDF'], ['p df'], [''], ['a' * 11], ['pdf'] * 21])
    def test_rejects_invalid_file_types(self, types):
        """Extensions must be lowercase letters or digits without a dot."""
        with pytest.raises(ValidationError):
            UploadConfigSchema().load(_config(_section(accepted_file_types=types)))

    @pytest.mark.parametrize('size', [0, -1, 501, 1.5, '10'])
    def test_rejects_invalid_file_size(self, size):
        """The size limit is a whole number of MB between 1 and 500."""
        with pytest.raises(ValidationError):
            UploadConfigSchema().load(_config(_section(max_file_size_mb=size)))

    def test_max_files_rules_are_kept(self):
        """The file count limit and its message are stored on the section."""
        result = UploadConfigSchema().load(_config(_section(max_files=1, max_files_message='One plan only.')))

        assert result['sections'][0]['max_files'] == 1
        assert result['sections'][0]['max_files_message'] == 'One plan only.'

    def test_empty_max_files_rules_are_dropped(self):
        """Blank file count rules mean no limit, so nothing is stored."""
        result = UploadConfigSchema().load(_config(_section(max_files=None, max_files_message='')))

        assert 'max_files' not in result['sections'][0]
        assert 'max_files_message' not in result['sections'][0]

    @pytest.mark.parametrize('count', [0, -1, 21, 1.5, '2'])
    def test_rejects_invalid_max_files(self, count):
        """max_files is a whole number from 1 to 20."""
        with pytest.raises(ValidationError):
            UploadConfigSchema().load(_config(_section(max_files=count)))

    def test_rejects_markup_in_max_files_message(self):
        """The message is plain text."""
        with pytest.raises(ValidationError):
            UploadConfigSchema().load(_config(_section(max_files_message='<b>one</b>')))

    def test_requires_a_main_section(self):
        """At least one section must be the main document."""
        with pytest.raises(ValidationError, match='main role'):
            UploadConfigSchema().load(_config(_section(role='supporting')))

    def test_key_is_not_stored(self):
        """Sections are identified by their folder; a key in older files is ignored."""
        result = UploadConfigSchema().load(_config(_section(key='main', folder='dpds')))

        assert 'key' not in result['sections'][0]

    def test_rejects_duplicate_folders(self):
        """Two sections may not share a folder, explicit or derived."""
        with pytest.raises(ValidationError, match='folders must be unique'):
            UploadConfigSchema().load(
                _config(_section(folder='shared'), _section(role='supporting', folder='shared'))
            )

    @pytest.mark.parametrize('folder', ['submissions', 'internal_staff_documents'])
    def test_rejects_reserved_folders(self, folder):
        """Folders that carry platform behaviour cannot be reused."""
        with pytest.raises(ValidationError, match='reserved'):
            UploadConfigSchema().load(_config(_section(folder=folder)))

    @pytest.mark.parametrize('folder', ['reports', 'report_supporting_documents'])
    def test_report_folders_are_allowed(self, folder):
        """Report package types need the report folders, so they are not reserved."""
        result = UploadConfigSchema().load(_config(_section(folder=folder)))

        assert result['sections'][0]['folder'] == folder

    def test_reserved_folder_derived_from_label_is_rejected(self):
        """A label that slugs to a reserved folder is rejected as well."""
        with pytest.raises(ValidationError, match='reserved'):
            UploadConfigSchema().load(_config(_section(label='Submissions')))

    @pytest.mark.parametrize('folder', ['Bad Folder', '1abc', 'a-b', '../x'])
    def test_rejects_invalid_folder_names(self, folder):
        """Folders are lowercase slugs."""
        with pytest.raises(ValidationError):
            UploadConfigSchema().load(_config(_section(folder=folder)))

    def test_rejects_markup(self):
        """Labels and descriptions are plain text; only the introduction may hold markup."""
        with pytest.raises(ValidationError):
            UploadConfigSchema().load(_config(_section(label='<b>Bold</b>')))

    def test_intro_keeps_rich_text_markup(self):
        """The introduction is rich text; it is sanitized when displayed."""
        intro = '<p>See the <a href="https://example.com/guide.pdf">guide</a>.</p>'
        result = UploadConfigSchema().load(_config(intro=intro))
        assert result['intro'] == intro

    @pytest.mark.parametrize('intro', ['', '   ', '<p></p>', '<p><br></p>', '<p> </p><p></p>'])
    def test_blank_intro_is_dropped(self, intro):
        """An introduction without visible text is not stored."""
        result = UploadConfigSchema().load(_config(intro=intro))
        assert 'intro' not in result

    def test_intro_length_is_limited(self):
        """The introduction cannot exceed the limit."""
        UploadConfigSchema().load(_config(intro='a' * INTRO_MAX_LENGTH))
        with pytest.raises(ValidationError):
            UploadConfigSchema().load(_config(intro='a' * (INTRO_MAX_LENGTH + 1)))

    def test_limits_section_count(self):
        """No more than six sections."""
        sections = [_section(role='main' if i == 0 else 'supporting', label=f'Label {i}')
                    for i in range(7)]
        with pytest.raises(ValidationError):
            UploadConfigSchema().load({'sections': sections})

    def test_requires_sections(self):
        """A config without sections is invalid."""
        with pytest.raises(ValidationError):
            UploadConfigSchema().load({'sections': []})

    def test_rejects_unknown_role(self):
        """Only main and supporting roles exist."""
        with pytest.raises(ValidationError):
            UploadConfigSchema().load(_config(_section(role='primary')))


class TestSlugify:
    """Folder slug derivation."""

    @pytest.mark.parametrize('label, expected', [
        ('Detailed Project Description', 'detailed_project_description'),
        ('  Table of Responses!  ', 'table_of_responses'),
        ('2024 Plan', 's_2024_plan'),
        ('???', 'section'),
        ('', 'section'),
    ])
    def test_slugify(self, label, expected):
        """Labels become lowercase underscore slugs that start with a letter."""
        assert slugify(label) == expected

    def test_slug_is_capped_at_64_characters(self):
        """Long labels are truncated."""
        assert len(slugify('a' * 200)) == 64
