# Copyright © 2019 Province of British Columbia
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
"""Tests for the item type schema payload."""
from types import SimpleNamespace

from submit_api.models.item_type import SubmissionMethod
from submit_api.schemas.item_type import ItemTypeSchema


def _item_type(upload_config):
    return SimpleNamespace(
        id=7, name='Engagement Plan', submission_method=SubmissionMethod.DOCUMENT_UPLOAD, upload_config=upload_config
    )


def test_item_type_schema_includes_upload_config():
    """The saved upload layout is returned to the front end."""
    config = {'kind': 'document_upload', 'sections': [{'role': 'main', 'label': 'Plan', 'folder': 'plans'}]}

    dumped = ItemTypeSchema().dump(_item_type(config))

    assert dumped['upload_config'] == config
    assert dumped['submission_method'] == 'DOCUMENT_UPLOAD'


def test_item_type_schema_returns_null_without_upload_config():
    """An item type with no saved layout serializes upload_config as null."""
    dumped = ItemTypeSchema().dump(_item_type(None))

    assert dumped['upload_config'] is None
