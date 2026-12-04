"""Track Phase resource for staff administrators."""
from http import HTTPStatus

from flask import request
from flask_restx import Namespace, Resource
from marshmallow import EXCLUDE, Schema, ValidationError, fields, validates_schema

from submit_api.auth import auth
from submit_api.exceptions import UnprocessableEntityError
from submit_api.resources.apihelper import Api as ApiHelper
from submit_api.services.track_phase_admin_service import TrackPhaseAdminService
from submit_api.utils.roles import EpicSubmitRole
from submit_api.utils.util import cors_preflight


API = Namespace('track-phases', description='Phases that accept submissions')


class PhaseSubmitUpdateSchema(Schema):
    """Turn submissions on or off for a phase."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    enable_submit = fields.Bool(
        required=True, metadata={"description": "Whether Submit accepts submissions for the phase"}
    )

    @validates_schema(pass_original=True)
    def validate_boolean(self, data, original_data, **kwargs):  # pylint: disable=unused-argument
        """Accept only a real JSON boolean; marshmallow would also take values such as "true", "1" or 1."""
        if not isinstance(original_data.get('enable_submit'), bool):
            raise ValidationError('enable_submit must be true or false', 'enable_submit')


phase_submit_update_model = ApiHelper.convert_ma_schema_to_restx_model(
    API, PhaseSubmitUpdateSchema(), 'PhaseSubmitUpdate'
)


@cors_preflight('GET,OPTIONS')
@API.route('', methods=['GET', 'OPTIONS'])
class TrackPhasesResource(Resource):
    """Resource for listing phases."""

    @API.doc('list_track_phases')
    @API.response(code=HTTPStatus.OK, description='Phases retrieved successfully')
    @auth.has_one_of_staff_roles([EpicSubmitRole.FULL_ACCESS.value])
    def get(self):
        """List active phases with the works and package types that depend on them."""
        return TrackPhaseAdminService.list_phases(), HTTPStatus.OK


@cors_preflight('PUT,OPTIONS')
@API.route('/<int:phase_id>', methods=['PUT', 'OPTIONS'])
@API.doc(params={'phase_id': 'The phase identifier'})
class TrackPhaseResource(Resource):
    """Resource for turning submissions on or off for one phase."""

    @API.doc('update_track_phase')
    @API.expect(phase_submit_update_model)
    @API.response(code=HTTPStatus.OK, description='Phase updated')
    @API.response(HTTPStatus.NOT_FOUND, 'Phase not found')
    @API.response(HTTPStatus.UNPROCESSABLE_ENTITY, 'Validation error')
    @auth.has_one_of_staff_roles([EpicSubmitRole.FULL_ACCESS.value])
    def put(self, phase_id):
        """Enable or disable submissions for a phase."""
        try:
            data = PhaseSubmitUpdateSchema().load(request.get_json())
        except ValidationError as err:
            raise UnprocessableEntityError(str(err.messages)) from err
        return TrackPhaseAdminService.set_enable_submit(phase_id, data['enable_submit']), HTTPStatus.OK
