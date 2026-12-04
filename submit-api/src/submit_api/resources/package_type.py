"""Package Type resource for staff users."""
from http import HTTPStatus

from flask import request
from flask_restx import Namespace, Resource
from marshmallow import ValidationError

from submit_api.auth import auth
from submit_api.exceptions import UnprocessableEntityError
from submit_api.models.package_type import PackageType
from submit_api.resources.apihelper import Api as ApiHelper
from submit_api.schemas.package_type import PackageTypeSchema
from submit_api.schemas.package_type_admin import PackageTypeUpdateSchema
from submit_api.schemas.package_type_create import PackageTypeCreateSchema
from submit_api.schemas.package_type_response import PackageTypeResponseSchema
from submit_api.schemas.package_type_transfer import PackageTypeExportSchema
from submit_api.services.package_type_admin_service import PackageTypeAdminService
from submit_api.services.package_type_service import PackageTypeService
from submit_api.services.package_type_transfer_service import PackageTypeTransferService
from submit_api.utils.roles import EpicSubmitRole
from submit_api.utils.util import cors_preflight


API = Namespace('package-types', description='Package Type Management')

"""Custom exception messages
"""

package_type_create_model = ApiHelper.convert_ma_schema_to_restx_model(
    API, PackageTypeCreateSchema(), "PackageTypeCreate"
)

package_type_response_model = ApiHelper.convert_ma_schema_to_restx_model(
    API, PackageTypeResponseSchema(), "PackageTypeResponse"
)

package_type_update_model = ApiHelper.convert_ma_schema_to_restx_model(
    API, PackageTypeUpdateSchema(), "PackageTypeUpdate"
)


@cors_preflight('GET,OPTIONS')
@API.route('/phase/<int:phase_id>', methods=['GET', 'OPTIONS'])
class PackageTypeByPhaseResource(Resource):
    """Resource for fetching package types by phase."""

    @API.doc('get_package_types_by_phase')
    @API.response(
        code=HTTPStatus.OK,
        model=[package_type_response_model],
        description='Package types retrieved successfully'
    )
    @auth.require
    def get(self, phase_id):
        """Get all package types for a given phase."""
        package_types = PackageType.find_by_phase_id(phase_id)
        schema = PackageTypeSchema(many=True)
        return schema.dump(package_types), HTTPStatus.OK


@cors_preflight('GET,OPTIONS')
@API.route('/project/<int:project_id>', methods=['GET', 'OPTIONS'])
class PackageTypeByProjectResource(Resource):
    """Resource for fetching package types by project."""

    @API.doc('get_package_types_by_project')
    @API.response(
        code=HTTPStatus.OK,
        model=[package_type_response_model],
        description='Package types retrieved successfully'
    )
    @auth.require
    def get(self, project_id):
        """Get all package types available for a given project."""
        package_types = PackageTypeService.get_by_project_id(project_id)
        return PackageTypeSchema(many=True).dump(package_types), HTTPStatus.OK


@cors_preflight('GET,POST,OPTIONS')
@API.route('', methods=['GET', 'POST', 'OPTIONS'])
class PackageTypeResource(Resource):
    """Resource for listing and creating/updating package types."""

    @API.doc('list_package_types')
    @API.response(code=HTTPStatus.OK, description='Package types retrieved successfully')
    @auth.has_one_of_staff_roles([EpicSubmitRole.FULL_ACCESS.value])
    def get(self):
        """List every package type with phase names, flags and usage counts."""
        return PackageTypeAdminService.list_package_types(), HTTPStatus.OK

    @API.doc('create_package_type')
    @API.expect(package_type_create_model)
    @API.response(
        code=HTTPStatus.OK,
        model=package_type_response_model,
        description='Package type created/updated successfully'
    )
    @API.response(HTTPStatus.BAD_REQUEST, 'Validation error')
    @API.response(HTTPStatus.NOT_FOUND, 'Phase or item types not found')
    @auth.has_one_of_staff_roles([EpicSubmitRole.FULL_ACCESS.value])
    def post(self):
        """Create or update a package type with phase association.

        This endpoint is idempotent - it will create a new package type if it doesn't exist,
        or update the existing one if it does. It also supports creating new item types on the fly.

        The phase is identified by:
        - EA Act name (e.g., "EA Act (2018)")
        - Work Type name (e.g., "Assessment", "Amendment")
        - Phase name (e.g., "Early Engagement", "EAC Application Review")

        Item types can be specified in two ways:
        1. By ID for existing item types: {"id": 1}
        2. By name and submission_method for new item types:
           {"name": "Custom Document", "submission_method": "DOCUMENT_UPLOAD"}
        """
        # Validate request data
        schema = PackageTypeCreateSchema()
        data = schema.load(request.get_json())

        # Create or update package type
        result = PackageTypeService.create_or_update_package_type(data)

        return result, HTTPStatus.OK


@cors_preflight('GET,OPTIONS')
@API.route('/lookups', methods=['GET', 'OPTIONS'])
class PackageTypeLookupsResource(Resource):
    """Resource for the phase tree and item types used by the configuration screens."""

    @API.doc('get_package_type_lookups')
    @API.response(code=HTTPStatus.OK, description='Lookups retrieved successfully')
    @auth.has_one_of_staff_roles([EpicSubmitRole.FULL_ACCESS.value])
    def get(self):
        """Return EA Acts, work types, phases, item types and approval types."""
        return PackageTypeAdminService.get_lookups(), HTTPStatus.OK


@cors_preflight('GET,PUT,OPTIONS')
@API.route('/<int:package_type_id>', methods=['GET', 'PUT', 'OPTIONS'])
@API.doc(params={'package_type_id': 'The package type identifier'})
class PackageTypeByIdResource(Resource):
    """Resource for reading and updating one package type."""

    @API.doc('get_package_type')
    @API.response(code=HTTPStatus.OK, description='Package type retrieved successfully')
    @API.response(HTTPStatus.NOT_FOUND, 'Package type not found')
    @auth.has_one_of_staff_roles([EpicSubmitRole.FULL_ACCESS.value])
    def get(self, package_type_id):
        """Return a package type with its ordered item types."""
        return PackageTypeAdminService.get_package_type(package_type_id), HTTPStatus.OK

    @API.doc('update_package_type')
    @API.expect(package_type_update_model)
    @API.response(code=HTTPStatus.OK, description='Package type updated successfully')
    @API.response(HTTPStatus.NOT_FOUND, 'Package type not found')
    @API.response(HTTPStatus.CONFLICT, 'The change is not allowed while packages use the package type')
    @API.response(HTTPStatus.UNPROCESSABLE_ENTITY, 'Validation error')
    @auth.has_one_of_staff_roles([EpicSubmitRole.FULL_ACCESS.value])
    def put(self, package_type_id):
        """Update a package type; omitted fields keep their current value."""
        try:
            data = PackageTypeUpdateSchema().load(request.get_json())
        except ValidationError as err:
            raise UnprocessableEntityError(str(err.messages)) from err
        return PackageTypeAdminService.update_package_type(package_type_id, data), HTTPStatus.OK


@cors_preflight('GET,OPTIONS')
@API.route('/<int:package_type_id>/export', methods=['GET', 'OPTIONS'])
@API.doc(params={'package_type_id': 'The package type identifier'})
class PackageTypeExportResource(Resource):
    """Resource for exporting one package type configuration."""

    @API.doc('export_package_type')
    @API.response(code=HTTPStatus.OK, description='Configuration identified by names, without database ids')
    @API.response(HTTPStatus.NOT_FOUND, 'Package type not found')
    @auth.has_one_of_staff_roles([EpicSubmitRole.FULL_ACCESS.value])
    def get(self, package_type_id):
        """Return the package type, its phases and item types by name, for import in another environment."""
        return PackageTypeTransferService.export_package_type(package_type_id), HTTPStatus.OK


@cors_preflight('POST,OPTIONS')
@API.route('/import', methods=['POST', 'OPTIONS'])
class PackageTypeImportResource(Resource):
    """Resource for importing a package type configuration exported from another environment."""

    @API.doc('import_package_type', params={'dry_run': 'true to report the changes without saving them'})
    @API.response(code=HTTPStatus.OK, description='Import applied, or the changes a dry run would make')
    @API.response(HTTPStatus.BAD_REQUEST, 'A phase or item type does not match this environment')
    @API.response(HTTPStatus.CONFLICT, 'The change is not allowed while packages use the package type')
    @API.response(HTTPStatus.UNPROCESSABLE_ENTITY, 'The file is not a valid package type export')
    @auth.has_one_of_staff_roles([EpicSubmitRole.FULL_ACCESS.value])
    def post(self):
        """Create or update the package type described by the file; nothing is saved on a dry run."""
        try:
            data = PackageTypeExportSchema().load(request.get_json(silent=True) or {})
        except ValidationError as err:
            raise UnprocessableEntityError(str(err.messages)) from err
        dry_run = request.args.get('dry_run', 'false').lower() == 'true'
        return PackageTypeTransferService.import_package_type(data, dry_run), HTTPStatus.OK
