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
"""Document work phase schema class."""
from marshmallow import EXCLUDE, Schema, fields


class DocumentWorkPhaseSchema(Schema):
    """Schema for a work and the phase label its documents were submitted for."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    work_id = fields.Int(data_key="work_id")
    work_title = fields.Str(data_key="work_title", allow_none=True)
    phase = fields.Str(data_key="phase")
