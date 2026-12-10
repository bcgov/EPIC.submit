"""Upload configuration schema.

Validates the layout (sections, labels, folders) an admin configures for a DOCUMENT_UPLOAD item type.
"""
import re

from marshmallow import EXCLUDE, Schema, ValidationError, fields, post_load, validate, validates_schema


SLUG_PATTERN = r'^[a-z][a-z0-9_]{0,63}$'
SECTION_ROLES = ('main', 'supporting')
UPLOAD_CONFIG_KIND = 'document_upload'
MAX_SECTIONS = 6
EXTENSION_PATTERN = r'^[a-z0-9]{1,10}$'
MAX_FILE_TYPES = 20
MAX_FILE_SIZE_MB_LIMIT = 500
MAX_FILES_LIMIT = 20
INTRO_MAX_LENGTH = 5000

# Folders that already carry behaviour in the platform (S3 roots). The report folders (reports,
# report_supporting_documents) are intentionally not reserved: report package types are configured to use them.
RESERVED_FOLDERS = frozenset({
    'submissions', 'internal_staff_documents',
})

_MARKUP_CHARS = re.compile(r'[<>]')
_HTML_TAG = re.compile(r'<[^>]*>')


def _plain_text(value: str):
    """Reject anything that looks like markup; the UI renders these values as plain text."""
    if _MARKUP_CHARS.search(value):
        raise ValidationError('Must be plain text without < or > characters')


def slugify(value: str) -> str:
    """Return a folder-safe slug (lowercase letters, digits and underscores) for a label."""
    slug = re.sub(r'[^a-z0-9]+', '_', (value or '').lower()).strip('_')[:64].strip('_')
    if not slug:
        return 'section'
    return slug if slug[0].isalpha() else f's_{slug}'[:64]


class UploadSectionSchema(Schema):
    """One upload section of an item type; the folder identifies the section."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    role = fields.Str(
        required=True, validate=validate.OneOf(SECTION_ROLES),
        metadata={"description": "main (required document) or supporting"}
    )
    label = fields.Str(
        required=True, validate=[validate.Length(min=1, max=255), _plain_text],
        metadata={"description": "Label shown above the upload area"}
    )
    table_header = fields.Str(
        required=False, allow_none=True, validate=[validate.Length(max=255), _plain_text],
        metadata={"description": "Header of the documents table; defaults to the label"}
    )
    description = fields.Str(
        required=False, allow_none=True, validate=[validate.Length(max=500), _plain_text],
        metadata={"description": "Helper text shown under the label"}
    )
    folder = fields.Str(
        required=False, allow_none=True, validate=validate.Regexp(SLUG_PATTERN),
        metadata={"description": "Storage folder of the section; defaults to a slug of the label"}
    )
    accepted_file_types = fields.List(
        fields.Str(validate=validate.Regexp(EXTENSION_PATTERN)), required=False, allow_none=True,
        validate=validate.Length(max=MAX_FILE_TYPES),
        metadata={"description": "Accepted file extensions without a dot, e.g. pdf; empty means the platform default"}
    )
    max_files = fields.Int(
        required=False, allow_none=True, strict=True, validate=validate.Range(min=1, max=MAX_FILES_LIMIT),
        metadata={"description": "Maximum number of files the section accepts; empty means no limit"}
    )
    max_files_message = fields.Str(
        required=False, allow_none=True, validate=[validate.Length(max=255), _plain_text],
        metadata={"description": "Message shown when more files than max_files are added"}
    )
    max_file_size_mb = fields.Int(
        required=False, allow_none=True, strict=True, validate=validate.Range(min=1, max=MAX_FILE_SIZE_MB_LIMIT),
        metadata={"description": "Maximum size of one uploaded file in MB; empty means the platform default"}
    )


class UploadConfigSchema(Schema):
    """Upload layout of a DOCUMENT_UPLOAD item type."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    kind = fields.Str(
        required=False, load_default=UPLOAD_CONFIG_KIND, validate=validate.OneOf([UPLOAD_CONFIG_KIND]),
        metadata={"description": "Layout kind; only document_upload is supported"}
    )
    title = fields.Str(
        required=False, allow_none=True, validate=[validate.Length(max=255), _plain_text],
        metadata={"description": "Page section title"}
    )
    intro = fields.Str(
        required=False, allow_none=True, validate=validate.Length(max=INTRO_MAX_LENGTH),
        metadata={"description": "Rich-text HTML shown above the sections; it is sanitized when displayed"}
    )
    sections = fields.List(
        fields.Nested(UploadSectionSchema), required=True,
        validate=validate.Length(min=1, max=MAX_SECTIONS),
        metadata={"description": "Upload sections in display order"}
    )

    @validates_schema
    def validate_sections(self, data, **kwargs):  # pylint: disable=unused-argument
        """Require a main section and unique folders that avoid reserved names."""
        sections = data.get('sections') or []
        if not any(section.get('role') == 'main' for section in sections):
            raise ValidationError('At least one section must have the main role', 'sections')

        folders = [self._resolved_folder(section) for section in sections]
        if len(folders) != len(set(folders)):
            raise ValidationError('Section folders must be unique', 'sections')

        reserved = sorted(set(folders) & RESERVED_FOLDERS)
        if reserved:
            raise ValidationError(f"Folder(s) reserved by the platform: {', '.join(reserved)}", 'sections')

    @post_load
    def normalize(self, data, **kwargs):  # pylint: disable=unused-argument
        """Persist the resolved folder and drop empty optional values."""
        data['sections'] = [self._normalized_section(section) for section in data['sections']]
        if data.get('intro') is not None and not _HTML_TAG.sub('', data['intro']).strip():
            data.pop('intro')
        return {key: value for key, value in data.items() if value is not None}

    @staticmethod
    def _resolved_folder(section):
        """Return the explicit folder or the slug of the label."""
        return section.get('folder') or slugify(section.get('label', ''))

    @classmethod
    def _normalized_section(cls, section):
        """Return the section with its folder filled in and empty optional values removed."""
        normalized = {**section, 'folder': cls._resolved_folder(section)}
        normalized = {key: value for key, value in normalized.items() if value not in (None, '', [])}
        if 'accepted_file_types' in normalized:
            normalized['accepted_file_types'] = list(dict.fromkeys(normalized['accepted_file_types']))
        return normalized
