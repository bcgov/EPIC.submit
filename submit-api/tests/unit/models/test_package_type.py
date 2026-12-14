"""Test PackageType model ORM methods."""
import pytest

from submit_api.enums.package_type import PackageApprovalType, PackageTypeEnum
from submit_api.exceptions import BadRequestError
from submit_api.models.package_type import PackageType
from tests.utilities.factory_utils import factory_package_model, factory_track_phase


def test_find_by_name(session):
    """Returns the package type matching the given name."""
    package = factory_package_model()
    pt = PackageType.find_by_id(package.type_id)
    result = PackageType.find_by_name(pt.name)
    assert result.id == pt.id


def test_find_by_name_not_found(session):
    """Returns None when no package type matches the given name."""
    result = PackageType.find_by_name('Nonexistent Package Type')
    assert result is None


def _make_phase_range_type(session, start, end, label=None):
    """Persist a package type bound to a start/end phase pair."""
    package_type = PackageType(
        name=f"Range {start.id}-{end.id}", title="Range", start_phase_id=start.id,
        end_phase_id=end.id, phase_label=label)
    session.add(package_type)
    session.flush()
    return package_type


def test_find_by_phase_id_matches_start_and_end_phase(session):
    """A package type is found for both its start phase and its end phase, but not for others."""
    start, end, other = (factory_track_phase(session) for _ in range(3))
    package_type = _make_phase_range_type(session, start, end)

    assert package_type.id in [p.id for p in PackageType.find_by_phase_id(start.id)]
    assert package_type.id in [p.id for p in PackageType.find_by_phase_id(end.id)]
    assert package_type.id not in [p.id for p in PackageType.find_by_phase_id(other.id)]


def test_find_by_phase_id_ignores_phase_without_enable_submit(session):
    """A phase with enable_submit off yields no package types, even if one is configured for it."""
    start = factory_track_phase(session, enable_submit=False)
    end = factory_track_phase(session, enable_submit=True)
    package_type = _make_phase_range_type(session, start, end)

    assert PackageType.find_by_phase_id(start.id) == []
    assert package_type.id in [p.id for p in PackageType.find_by_phase_id(end.id)]


def test_find_by_phase_id_unknown_phase_returns_empty(session):
    """An unknown phase id yields no package types."""
    assert PackageType.find_by_phase_id(-1) == []


def test_find_by_name_and_phases(session):
    """Lookup by name and phase pair finds the matching type; a different pair returns None."""
    start, end = factory_track_phase(session), factory_track_phase(session)
    package_type = _make_phase_range_type(session, start, end)

    assert PackageType.find_by_name_and_phases(package_type.name, start.id, end.id).id == package_type.id
    assert PackageType.find_by_name_and_phases(package_type.name, start.id, start.id) is None


def _make_named_type(session, name, start=None, end=None):
    """Persist a package type with the given name and phases."""
    package_type = PackageType(
        name=name, title=name, start_phase_id=start.id if start else None, end_phase_id=end.id if end else None)
    session.add(package_type)
    session.flush()
    return package_type


def test_find_all_by_name_returns_every_same_name_row(session):
    """Same-name package types with different phases are all returned."""
    p1, p2, p3, p4 = (factory_track_phase(session) for _ in range(4))
    first = _make_named_type(session, 'Same Name', p1, p2)
    second = _make_named_type(session, 'Same Name', p3, p4)

    assert [pt.id for pt in PackageType.find_all_by_name('Same Name')] == [first.id, second.id]


def test_find_unique_by_name_returns_single_row(session):
    """A name used by one row resolves to that row."""
    start, end = factory_track_phase(session), factory_track_phase(session)
    package_type = _make_named_type(session, 'Only One', start, end)

    assert PackageType.find_unique_by_name('Only One').id == package_type.id


def test_find_unique_by_name_returns_none_when_missing(session):
    """An unknown name resolves to None."""
    assert PackageType.find_unique_by_name('Does Not Exist') is None


def test_find_unique_by_name_raises_when_ambiguous(session):
    """Several rows with the name are refused instead of picking one."""
    p1, p2, p3, p4 = (factory_track_phase(session) for _ in range(4))
    _make_named_type(session, 'Repeated', p1, p2)
    _make_named_type(session, 'Repeated', p3, p4)

    with pytest.raises(BadRequestError, match='ambiguous'):
        PackageType.find_unique_by_name('Repeated')


def test_find_for_work_phase_picks_the_row_for_the_phase(session):
    """Only the same-name row whose start or end phase is the work phase is returned."""
    p1, p2, p3, p4 = (factory_track_phase(session) for _ in range(4))
    first = _make_named_type(session, 'Phased', p1, p2)
    second = _make_named_type(session, 'Phased', p3, p4)

    assert [pt.id for pt in PackageType.find_for_work_phase('Phased', p1.id)] == [first.id]
    assert [pt.id for pt in PackageType.find_for_work_phase('Phased', p4.id)] == [second.id]


def test_find_for_work_phase_without_match_or_phase_is_empty(session):
    """An unrelated phase, another name or no phase yields no rows."""
    start, end, other = (factory_track_phase(session) for _ in range(3))
    _make_named_type(session, 'Phased Two', start, end)

    assert PackageType.find_for_work_phase('Phased Two', other.id) == []
    assert PackageType.find_for_work_phase('Another Name', start.id) == []
    assert PackageType.find_for_work_phase('Phased Two', None) == []


def test_find_overlapping_detects_a_shared_start_or_end_phase(session):
    """A same-name row sharing either phase is an overlap; unrelated phases are not."""
    p1, p2, p3, p4 = (factory_track_phase(session) for _ in range(4))
    existing = _make_named_type(session, 'Overlap', p1, p2)

    assert [pt.id for pt in PackageType.find_overlapping('Overlap', p2.id, p3.id)] == [existing.id]
    assert [pt.id for pt in PackageType.find_overlapping('Overlap', p3.id, p1.id)] == [existing.id]
    assert PackageType.find_overlapping('Overlap', p3.id, p4.id) == []
    assert PackageType.find_overlapping('Other Name', p1.id, p2.id) == []


def test_find_overlapping_excludes_the_row_being_updated(session):
    """A package type does not overlap itself."""
    start, end = factory_track_phase(session), factory_track_phase(session)
    existing = _make_named_type(session, 'Self Overlap', start, end)

    assert PackageType.find_overlapping('Self Overlap', start.id, end.id, exclude_id=existing.id) == []


def test_find_overlapping_ignores_phase_less_types(session):
    """A phase-less pair has no phases to share."""
    _make_named_type(session, 'No Phases')

    assert PackageType.find_overlapping('No Phases', None, None) == []


def test_matches_phase_and_has_phase():
    """matches_phase is true only for the start and end phase; phase-less types have no phase."""
    ranged = PackageType(name="R", start_phase_id=1, end_phase_id=2)
    phaseless = PackageType(name="P")

    assert ranged.has_phase
    assert ranged.matches_phase(1) and ranged.matches_phase(2)
    assert not ranged.matches_phase(3)
    assert not ranged.matches_phase(None)
    assert not phaseless.has_phase
    assert not phaseless.matches_phase(1)


def test_report_type_b_is_not_seeded(session):
    """The retired Report_TypeB package type no longer exists."""
    assert PackageType.find_by_name('Report_TypeB') is None


def test_report_type_uses_verify_only_flow(session):
    """The regular Report type keeps the Verify-only (A) flow and is not versioned."""
    report_type = PackageType.find_by_name(PackageTypeEnum.REPORT.value)
    assert report_type is not None
    assert report_type.approval_type == PackageApprovalType.A
    assert report_type.versioning_enabled is False
