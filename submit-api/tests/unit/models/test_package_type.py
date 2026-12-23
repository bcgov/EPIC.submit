"""Test PackageType model ORM methods."""
import pytest
from sqlalchemy.exc import IntegrityError

from submit_api.enums.package_type import PackageApprovalType, PackageTypeEnum
from submit_api.exceptions import BadRequestError
from submit_api.models.package_type import PackageType
from submit_api.models.package_type_phase_mapping import PackageTypePhaseMapping
from submit_api.models.track_phase import TrackPhase
from tests.utilities.factory_utils import factory_package_model, factory_package_type, factory_track_phase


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
    return factory_package_type(
        session, name=f"Range {start.id}-{end.id}", title="Range", phases=[start, end], phase_label=label)


def test_find_by_phase_id_matches_start_and_end_phase(session):
    """A package type is found for both its start phase and its end phase, but not for others."""
    start, end, other = (factory_track_phase(session) for _ in range(3))
    package_type = _make_phase_range_type(session, start, end)

    assert package_type.id in [p.id for p in PackageType.find_by_phase_id(start.id)]
    assert package_type.id in [p.id for p in PackageType.find_by_phase_id(end.id)]
    assert package_type.id not in [p.id for p in PackageType.find_by_phase_id(other.id)]


def test_find_by_phase_id_matches_middle_phase(session):
    """A package type is also found for a phase between its start and end phase."""
    start, middle, end = (factory_track_phase(session) for _ in range(3))
    package_type = factory_package_type(session, phases=[start, middle, end])

    assert package_type.id in [p.id for p in PackageType.find_by_phase_id(middle.id)]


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


def test_find_by_name_and_phase_ids(session):
    """Lookup by name and the exact phase set finds the matching type; a different set returns None."""
    start, middle, end = (factory_track_phase(session) for _ in range(3))
    package_type = factory_package_type(session, name='Exact Set', phases=[start, middle, end])

    assert PackageType.find_by_name_and_phase_ids('Exact Set', {start.id, middle.id, end.id}).id == package_type.id
    assert PackageType.find_by_name_and_phase_ids('Exact Set', {start.id, end.id}) is None
    assert PackageType.find_by_name_and_phase_ids('Exact Set', set()) is None


def test_find_by_name_and_phase_ids_empty_set_finds_phase_less_type(session):
    """An empty phase set matches the phase-less package type with that name."""
    package_type = factory_package_type(session, name='Phase Less Lookup')

    assert PackageType.find_by_name_and_phase_ids('Phase Less Lookup', set()).id == package_type.id


def _make_named_type(session, name, *phases):
    """Persist a package type with the given name and phases."""
    return factory_package_type(session, name=name, title=name, phases=phases)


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
    """Only the same-name row mapped to the work phase is returned."""
    p1, p2, p3, p4 = (factory_track_phase(session) for _ in range(4))
    first = _make_named_type(session, 'Phased', p1, p2)
    second = _make_named_type(session, 'Phased', p3, p4)

    assert [pt.id for pt in PackageType.find_for_work_phase('Phased', p1.id)] == [first.id]
    assert [pt.id for pt in PackageType.find_for_work_phase('Phased', p4.id)] == [second.id]


def test_find_for_work_phase_matches_a_middle_phase(session):
    """A work in a middle phase resolves to the package type."""
    start, middle, end = (factory_track_phase(session) for _ in range(3))
    package_type = _make_named_type(session, 'Phased Middle', start, middle, end)

    assert [pt.id for pt in PackageType.find_for_work_phase('Phased Middle', middle.id)] == [package_type.id]


def test_find_for_work_phase_without_match_or_phase_is_empty(session):
    """An unrelated phase, another name or no phase yields no rows."""
    start, end, other = (factory_track_phase(session) for _ in range(3))
    _make_named_type(session, 'Phased Two', start, end)

    assert PackageType.find_for_work_phase('Phased Two', other.id) == []
    assert PackageType.find_for_work_phase('Another Name', start.id) == []
    assert PackageType.find_for_work_phase('Phased Two', None) == []


def test_find_overlapping_detects_any_shared_phase(session):
    """A same-name row sharing any phase, including a middle one, is an overlap; unrelated phases are not."""
    p1, p2, p3, p4, p5 = (factory_track_phase(session) for _ in range(5))
    existing = _make_named_type(session, 'Overlap', p1, p2, p3)

    assert [pt.id for pt in PackageType.find_overlapping('Overlap', [p3.id, p4.id])] == [existing.id]
    assert [pt.id for pt in PackageType.find_overlapping('Overlap', [p4.id, p2.id])] == [existing.id]
    assert PackageType.find_overlapping('Overlap', [p4.id, p5.id]) == []
    assert PackageType.find_overlapping('Other Name', [p1.id, p2.id]) == []


def test_find_overlapping_returns_a_row_once_when_several_phases_are_shared(session):
    """A row sharing several phases is listed once."""
    p1, p2 = factory_track_phase(session), factory_track_phase(session)
    existing = _make_named_type(session, 'Overlap Once', p1, p2)

    assert [pt.id for pt in PackageType.find_overlapping('Overlap Once', [p1.id, p2.id])] == [existing.id]


def test_find_overlapping_excludes_the_row_being_updated(session):
    """A package type does not overlap itself."""
    start, end = factory_track_phase(session), factory_track_phase(session)
    existing = _make_named_type(session, 'Self Overlap', start, end)

    assert PackageType.find_overlapping('Self Overlap', [start.id, end.id], exclude_id=existing.id) == []


def test_find_overlapping_ignores_phase_less_types(session):
    """An empty phase set has no phases to share."""
    _make_named_type(session, 'No Phases')

    assert PackageType.find_overlapping('No Phases', []) == []


def test_set_phases_flags_the_earliest_as_start_and_the_latest_as_end(session):
    """The start and end follow the phase sort order, not the order the phases are passed in."""
    first, middle, last = (factory_track_phase(session) for _ in range(3))
    package_type = factory_package_type(session, phases=[last, first, middle])

    assert [phase.id for phase in package_type.phases] == [first.id, middle.id, last.id]
    assert package_type.start_phase.id == first.id
    assert package_type.end_phase.id == last.id
    flags = {mapping.phase_id: (mapping.is_start, mapping.is_end) for mapping in package_type.phase_mappings}
    assert flags == {first.id: (True, False), middle.id: (False, False), last.id: (False, True)}


def test_set_phases_single_phase_is_both_start_and_end(session):
    """One phase is the start and the end."""
    phase = factory_track_phase(session)
    package_type = factory_package_type(session, phases=[phase])

    assert len(package_type.phase_mappings) == 1
    assert package_type.phase_mappings[0].is_start and package_type.phase_mappings[0].is_end


def test_set_phases_replaces_the_mapped_phases(session):
    """Changing the phases keeps a phase that stays mapped and drops the one that does not."""
    first, second, third = (factory_track_phase(session) for _ in range(3))
    package_type = factory_package_type(session, phases=[first, second])

    package_type.set_phases([second, third])
    session.flush()
    session.expire(package_type)

    assert package_type.phase_ids == {second.id, third.id}
    assert package_type.start_phase.id == second.id
    assert package_type.end_phase.id == third.id


def test_set_phases_empty_makes_the_package_type_phase_less(session):
    """An empty collection removes every mapping."""
    package_type = factory_package_type(session, phases=[factory_track_phase(session)])

    package_type.set_phases([])
    session.flush()
    session.expire(package_type)

    assert package_type.has_phase is False
    assert package_type.start_phase is None and package_type.end_phase is None


def test_mapping_rejects_two_start_phases(session):
    """The database allows only one start phase per package type."""
    first, second = factory_track_phase(session), factory_track_phase(session)
    package_type = factory_package_type(session, phases=[first, second])

    with pytest.raises(IntegrityError):
        with session.begin_nested():
            second_mapping = next(m for m in package_type.phase_mappings if m.phase_id == second.id)
            second_mapping.is_start = True
            session.flush()


def test_mapping_rejects_the_same_phase_twice(session):
    """A phase can be mapped to a package type only once."""
    phase = factory_track_phase(session)
    package_type = factory_package_type(session, phases=[phase])

    with pytest.raises(IntegrityError):
        with session.begin_nested():
            session.add(PackageTypePhaseMapping(package_type_id=package_type.id, phase_id=phase.id))
            session.flush()


def test_matches_phase_and_has_phase():
    """matches_phase is true for every mapped phase; phase-less types have no phase."""
    start, middle, end = (TrackPhase(id=i, name=str(i), sort_order=i) for i in (1, 2, 3))
    ranged = factory_package_type(name="R", phases=[start, middle, end])
    phaseless = factory_package_type(name="P")

    assert ranged.has_phase
    assert ranged.matches_phase(1) and ranged.matches_phase(2) and ranged.matches_phase(3)
    assert not ranged.matches_phase(4)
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


@pytest.mark.parametrize('versioning_enabled', [True, False])
@pytest.mark.parametrize('mandatory', [True, False])
def test_approval_type_a_is_a_named_submission_whatever_the_versioning_and_mandatory_flags(
        versioning_enabled, mandatory):
    """Every approval type A package type works like Additional Information."""
    package_type = factory_package_type(
        name="Documents related to Process Planning", approval_type=PackageApprovalType.A,
        versioning_enabled=versioning_enabled, mandatory=mandatory)
    assert package_type.is_named_submission


def test_additional_information_is_a_named_submission():
    """Additional Information is approval type A, so it is a named submission."""
    package_type = factory_package_type(
        name=PackageTypeEnum.ADDITIONAL_INFORMATION.value, approval_type=PackageApprovalType.A)
    assert package_type.is_named_submission


def test_report_type_is_not_a_named_submission():
    """Report is approval type A but has its own submission flow."""
    package_type = factory_package_type(name=PackageTypeEnum.REPORT.value, approval_type=PackageApprovalType.A)
    assert not package_type.is_named_submission


@pytest.mark.parametrize('approval_type', [PackageApprovalType.B, PackageApprovalType.C, None])
def test_other_approval_types_are_not_named_submissions(approval_type):
    """Types B and C, and types without an approval type, are not named submissions."""
    package_type = factory_package_type(name="Some Type", approval_type=approval_type)
    assert not package_type.is_named_submission
