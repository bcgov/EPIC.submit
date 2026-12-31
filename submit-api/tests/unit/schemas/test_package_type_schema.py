"""Tests for the package type schema."""
from submit_api.schemas.package_type import PackageTypeSchema
from tests.utilities.factory_utils import factory_package_type, factory_track_phase


def test_dump_lists_the_phases_in_workflow_order_with_start_and_end_flags(session):
    """Each mapped phase is listed with its id, name, order, submit flag and start and end flags."""
    start = factory_track_phase(session, name='Start phase', display_name='Display start')
    middle = factory_track_phase(session, name='Middle phase', enable_submit=False)
    end = factory_track_phase(session, name='End phase')
    package_type = factory_package_type(session, phases=[end, start, middle])

    phases = PackageTypeSchema().dump(package_type)['phases']

    assert [phase['id'] for phase in phases] == [start.id, middle.id, end.id]
    assert [phase['name'] for phase in phases] == ['Display start', 'Middle phase', 'End phase']
    assert [(phase['is_start'], phase['is_end']) for phase in phases] == [
        (True, False), (False, False), (False, True)]
    assert [phase['enable_submit'] for phase in phases] == [True, False, True]
    assert phases[0]['sort_order'] == start.sort_order


def test_dump_single_phase_is_both_start_and_end(session):
    """A one-phase package type has a single entry flagged as the start and the end."""
    phase = factory_track_phase(session)

    phases = PackageTypeSchema().dump(factory_package_type(session, phases=[phase]))['phases']

    assert len(phases) == 1
    assert phases[0]['is_start'] is True and phases[0]['is_end'] is True


def test_dump_phase_less_package_type_has_no_phases(session):
    """A phase-less package type dumps an empty phases list."""
    assert PackageTypeSchema().dump(factory_package_type(session))['phases'] == []
