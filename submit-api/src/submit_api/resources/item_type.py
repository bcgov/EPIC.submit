"""Item Type resource for staff administrators."""
from http import HTTPStatus

from flask import request
from flask_restx import Namespace, Resource
from marshmallow import ValidationError

from submit_api.auth import auth
from submit_api.exceptions import UnprocessableEntityError
from submit_api.resources.apihelper import Api as ApiHelper
from submit_api.schemas.package_type_admin import ItemTypeCreateSchema, ItemTypeUpdateSchema
from submit_api.services.item_type_admin_service import ItemTypeAdminService
from submit_api.utils.roles import EpicSubmitRole
from submit_api.utils.util import cors_preflight


API = Namespace('item-types', description='Item Type Management')

item_type_create_model = ApiHelper.convert_ma_schema_to_restx_model(API, ItemTypeCreateSchema(), 'ItemTypeCreate')
item_type_update_model = ApiHelper.convert_ma_schema_to_restx_model(API, ItemTypeUpdateSchema(), 'ItemTypeUpdate')


@cors_preflight('GET,POST,OPTIONS')
@API.route('', methods=['GET', 'POST', 'OPTIONS'])
class ItemTypesResource(Resource):
    """Resource for listing and creating item types."""

    @API.doc('list_item_types')
    @API.response(code=HTTPStatus.OK, description='Item types retrieved successfully')
    @auth.has_one_of_staff_roles([EpicSubmitRole.FULL_ACCESS.value])
    def get(self):
        """List item types with the package types that use them."""
        return ItemTypeAdminService.list_item_types(), HTTPStatus.OK

    @API.doc('create_item_type')
    @API.expect(item_type_create_model)
    @API.response(code=HTTPStatus.CREATED, description='Item type created')
    @API.response(HTTPStatus.CONFLICT, 'An item type with that name already exists')
    @API.response(HTTPStatus.UNPROCESSABLE_ENTITY, 'Validation error')
    @auth.has_one_of_staff_roles([EpicSubmitRole.FULL_ACCESS.value])
    def post(self):
        """Create an item type, optionally with an upload configuration."""
        try:
            data = ItemTypeCreateSchema().load(request.get_json())
        except ValidationError as err:
            raise UnprocessableEntityError(str(err.messages)) from err
        return ItemTypeAdminService.create_item_type(data), HTTPStatus.CREATED


@cors_preflight('PUT,OPTIONS')
@API.route('/<int:item_type_id>', methods=['PUT', 'OPTIONS'])
@API.doc(params={'item_type_id': 'The item type identifier'})
class ItemTypeByIdResource(Resource):
    """Resource for updating the submission method or upload configuration of one item type."""

    @API.doc('update_item_type')
    @API.expect(item_type_update_model)
    @API.response(code=HTTPStatus.OK, description='Item type updated')
    @API.response(HTTPStatus.NOT_FOUND, 'Item type not found')
    @API.response(HTTPStatus.CONFLICT, 'Packages already contain the item type, or the layout drops uploaded documents')
    @API.response(HTTPStatus.UNPROCESSABLE_ENTITY, 'Validation error')
    @auth.has_one_of_staff_roles([EpicSubmitRole.FULL_ACCESS.value])
    def put(self, item_type_id):
        """Update the submission method and/or upload configuration of an item type."""
        try:
            data = ItemTypeUpdateSchema().load(request.get_json())
        except ValidationError as err:
            raise UnprocessableEntityError(str(err.messages)) from err
        return ItemTypeAdminService.update_item_type(item_type_id, data), HTTPStatus.OK
