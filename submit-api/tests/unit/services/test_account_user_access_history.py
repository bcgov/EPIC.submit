"""DB-backed tests for per-package access history (SUBMIT-988)."""
import importlib.util
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

import pytest
from faker import Faker
from sqlalchemy import text
from werkzeug.exceptions import Forbidden

from submit_api.enums.role import RoleEnum
from submit_api.models import AccountUser, Role, UserRole
from submit_api.models.db import db
from submit_api.services.account_user_service import AccountUserService
from submit_api.services.authorization import has_access_to_package
from tests.utilities.factory_utils import (
    create_proponent_with_role, factory_account_model, factory_account_project_model, factory_package_model,
    factory_project_model)

fake = Faker()
SSC = RoleEnum.SPECIFIC_SUBMISSION_CONTRIBUTOR.value


@pytest.fixture()
def setup(session):
    """Account with two projects, three packages, an account admin and a collaborator on package one."""
    account = factory_account_model()
    ap_a = factory_account_project_model(account.id, factory_project_model(name=fake.uuid4()).id)
    ap_b = factory_account_project_model(account.id, factory_project_model(name=fake.uuid4()).id)
    pkg1 = factory_package_model(account_project=ap_a)
    pkg2 = factory_package_model(account_project=ap_a)
    pkg3 = factory_package_model(account_project=ap_b)
    admin_user, _, _ = create_proponent_with_role(
        session, auth_guid=fake.uuid4(), account_id=account.id,
        role_name=RoleEnum.ACCOUNT_PRIMARY_ADMIN.value, account_project_id=ap_a.id)
    _, target, _ = create_proponent_with_role(
        session, auth_guid=fake.uuid4(), account_id=account.id, role_name=SSC, account_project_id=ap_a.id)
    db.session.query(UserRole).filter_by(account_user_id=target.id).update({
        'original_package_ids': [pkg1.id],
        'access_start': datetime(2026, 11, 1),
    })
    db.session.commit()
    return {
        'guid': admin_user.auth_guid, 'target': target.id,
        'ap_a': ap_a.id, 'ap_b': ap_b.id, 'pkg1': pkg1.id, 'pkg2': pkg2.id, 'pkg3': pkg3.id,
    }


def _rows(account_user_id, active=None):
    query = UserRole.query.filter_by(account_user_id=account_user_id)
    if active is not None:
        query = query.filter_by(active=active)
    return query.all()


def _by_package(rows):
    return {tuple(r.original_package_ids or ()): r for r in rows}


def _set_ssc(s, packages, projects):
    AccountUserService.update_role(s['guid'], s['target'], {
        'role_name': SSC, 'account_project_ids': projects, 'original_package_ids': packages,
    })


def test_adding_package_keeps_existing_package_dates(setup):
    """Adding P2 leaves P1's row open with its original start and adds a row for P2."""
    s = setup
    _set_ssc(s, [s['pkg1'], s['pkg2']], [s['ap_a']])

    rows = _rows(s['target'])
    assert len(rows) == 2
    by_pkg = _by_package(rows)
    p1, p2 = by_pkg[(s['pkg1'],)], by_pkg[(s['pkg2'],)]
    assert p1.active and p1.access_end is None
    assert p1.access_start == datetime(2026, 11, 1)
    assert p2.active and p2.access_start > p1.access_start


def test_removing_package_closes_only_that_package(setup):
    """Removing P1 closes P1 and leaves P2 untouched."""
    s = setup
    _set_ssc(s, [s['pkg1'], s['pkg2']], [s['ap_a']])
    p2_start = _by_package(_rows(s['target'], active=True))[(s['pkg2'],)].access_start

    _set_ssc(s, [s['pkg2']], [s['ap_a']])

    active = _rows(s['target'], active=True)
    assert [r.original_package_ids for r in active] == [[s['pkg2']]]
    assert active[0].access_start == p2_start
    closed = _rows(s['target'], active=False)
    assert [r.original_package_ids for r in closed] == [[s['pkg1']]]
    assert closed[0].access_end is not None


def test_packages_are_filed_under_their_own_project(setup):
    """Packages from two projects get one row each, on the package's own project."""
    s = setup
    _set_ssc(s, [s['pkg1'], s['pkg3']], [s['ap_a'], s['ap_b']])

    by_pkg = _by_package(_rows(s['target'], active=True))
    assert by_pkg[(s['pkg1'],)].account_project_id == s['ap_a']
    assert by_pkg[(s['pkg3'],)].account_project_id == s['ap_b']
    assert len(by_pkg) == 2


def test_unchanged_save_writes_nothing(setup):
    """Saving the same access keeps the same single row open."""
    s = setup
    before = _rows(s['target'])
    _set_ssc(s, [s['pkg1']], [s['ap_a']])
    after = _rows(s['target'])
    assert [r.id for r in after] == [r.id for r in before]
    assert after[0].active and after[0].access_end is None


def test_role_change_closes_and_opens(setup):
    """Changing role on the same project closes the old row and opens a new one."""
    s = setup
    AccountUserService.update_role(s['guid'], s['target'], {
        'role_name': RoleEnum.SUBMISSION_ADMIN.value, 'account_project_ids': [s['ap_a']],
    })
    active = _rows(s['target'], active=True)
    assert len(active) == 1
    assert active[0].role.role_name == RoleEnum.SUBMISSION_ADMIN.value
    assert active[0].original_package_ids is None
    assert len(_rows(s['target'], active=False)) == 1


def test_legacy_multi_package_row_is_split_on_next_edit(setup):
    """A legacy row holding two packages is closed and replaced by one row per package."""
    s = setup
    db.session.query(UserRole).filter_by(account_user_id=s['target']).update(
        {'original_package_ids': [s['pkg1'], s['pkg2']]})
    db.session.commit()

    _set_ssc(s, [s['pkg1'], s['pkg2']], [s['ap_a']])

    assert sorted(r.original_package_ids for r in _rows(s['target'], active=True)) == sorted(
        [[s['pkg1']], [s['pkg2']]])


def test_reactivate_restores_only_access_closed_by_revoke(setup):
    """Reactivation gives back what revoke closed, not access removed earlier, and keeps history."""
    s = setup
    _set_ssc(s, [s['pkg1'], s['pkg2']], [s['ap_a']])
    _set_ssc(s, [s['pkg2']], [s['ap_a']])  # P1 removed before revoke
    db.session.query(UserRole).filter_by(account_user_id=s['target'], active=False).update(
        {'access_end': datetime(2026, 11, 15)})
    db.session.commit()

    with patch('submit_api.services.account_user_service.AccountUserService._build_user_response'):
        AccountUserService.reactivate_deactivate_user(s['guid'], s['target'], active=False)
        db.session.expire_all()
        AccountUserService.reactivate_deactivate_user(s['guid'], s['target'], active=True)
    db.session.expire_all()

    active = _rows(s['target'], active=True)
    assert [r.original_package_ids for r in active] == [[s['pkg2']]]
    closed = _rows(s['target'], active=False)
    assert len(closed) == 2  # P1 removed earlier + P2 closed by revoke
    assert all(r.access_end is not None for r in closed)
    assert datetime(2026, 11, 15) in {r.access_end for r in closed}


def test_access_history_groups_packages_with_own_dates(setup):
    """History shows one collaborator entry per project with each package's own dates."""
    s = setup
    _set_ssc(s, [s['pkg1'], s['pkg2']], [s['ap_a']])

    history = AccountUserService.get_access_history(s['target'])

    assert len(history) == 1
    entry = history[0]
    assert entry['active'] and entry['access_end'] is None
    assert entry['access_start'].startswith('2026-11-01')
    starts = {p['original_package_id']: p['access_start'] for p in entry['packages']}
    assert starts[s['pkg1']].startswith('2026-11-01')
    assert not starts[s['pkg2']].startswith('2026-11-01')
    assert len(entry['package_names']) == 2


def _load_split_migration():
    path = next(Path(__file__).parents[3].glob('migrations/versions/c4e8a2d6f1b9_*.py'))
    spec = importlib.util.spec_from_file_location('split_migration', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_split_migration(setup):
    """Migration splits multi-package and cross-project rows and keeps the same active packages."""
    s = setup
    role_id = Role.get_by_name(SSC).id
    start, end = datetime(2026, 10, 1), datetime(2026, 10, 20)
    db.session.query(UserRole).filter_by(account_user_id=s['target']).update(
        {'original_package_ids': [s['pkg1'], s['pkg2'], s['pkg3']], 'package_ids': [s['pkg1']]})
    db.session.add(UserRole(account_user_id=s['target'], role_id=role_id, account_project_id=s['ap_b'],
                            original_package_ids=[s['pkg1'], s['pkg3']], active=True,
                            access_start=datetime(2026, 10, 1)))
    db.session.add(UserRole(account_user_id=s['target'], role_id=role_id, account_project_id=s['ap_a'],
                            original_package_ids=[s['pkg1'], 999999], active=False,
                            access_start=start, access_end=end))
    db.session.commit()

    migration = _load_split_migration()
    with patch.object(migration.op, 'get_bind', return_value=db.session.connection(), create=True):
        migration.upgrade()
    db.session.execute(text('DROP TABLE IF EXISTS ssc_targets, ssc_split'))
    db.session.commit()
    db.session.expire_all()

    rows = _rows(s['target'])
    assert all(len(r.original_package_ids) == 1 for r in rows)
    active = _rows(s['target'], active=True)
    by_pkg = _by_package(active)
    assert sorted(by_pkg) == sorted([(s['pkg1'],), (s['pkg2'],), (s['pkg3'],)])
    assert by_pkg[(s['pkg1'],)].account_project_id == s['ap_a']
    assert by_pkg[(s['pkg3'],)].account_project_id == s['ap_b']
    assert by_pkg[(s['pkg1'],)].access_start == datetime(2026, 10, 1)  # earliest of the duplicates
    assert all(r.package_ids is None for r in active)
    closed = _rows(s['target'], active=False)
    assert [(r.original_package_ids, r.access_start, r.access_end) for r in closed] == [
        ([s['pkg1']], start, end)]


def test_assign_role_one_row_per_package_and_none_for_empty_project(setup):
    """Invite acceptance: N packages give N rows on their own projects; a project with none gets no row."""
    s = setup
    target = s['target']
    db.session.query(UserRole).filter_by(account_user_id=target).delete()
    role_id = Role.get_by_name(SSC).id
    invite = {'account_user_id': target, 'role_id': role_id, 'original_package_ids': [s['pkg1'], s['pkg2']]}

    AccountUserService.assign_role({**invite, 'account_project_id': s['ap_a']}, db.session)
    AccountUserService.assign_role({**invite, 'account_project_id': s['ap_b']}, db.session)
    db.session.commit()

    rows = _rows(target)
    assert sorted(r.original_package_ids for r in rows) == sorted([[s['pkg1']], [s['pkg2']]])
    assert all(r.account_project_id == s['ap_a'] for r in rows)


def test_duplicate_active_rows_collapse_to_one_on_save(setup):
    """Two active copies of the same access (old data) leave exactly one open after a save."""
    s = setup
    role_id = Role.get_by_name(SSC).id
    db.session.add(UserRole(account_user_id=s['target'], role_id=role_id, account_project_id=s['ap_a'],
                            original_package_ids=[s['pkg1']], active=True, access_start=datetime(2026, 11, 20)))
    db.session.commit()

    _set_ssc(s, [s['pkg1']], [s['ap_a']])

    assert len(_rows(s['target'], active=True)) == 1
    closed = _rows(s['target'], active=False)
    assert len(closed) == 1 and closed[0].access_end is not None


def test_collaborator_row_without_packages_is_forbidden_not_error(setup):
    """A collaborator row with no packages must give 403 on a package check, not a TypeError."""
    s = setup
    role_id = Role.get_by_name(SSC).id
    db.session.add(UserRole(account_user_id=s['target'], role_id=role_id, account_project_id=s['ap_b'],
                            original_package_ids=None, active=True, access_start=datetime(2026, 11, 1)))
    db.session.commit()
    auth_guid = AccountUser.query.get(s['target']).user.auth_guid

    with patch('submit_api.services.authorization.TokenInfo.get_username', return_value=auth_guid):
        with pytest.raises(Forbidden):
            has_access_to_package(s['pkg2'])


def _ssc_entry(account_user_id):
    return next(e for e in AccountUserService.get_access_history(account_user_id) if e['role_name'] == SSC)


def test_access_history_entry_state_with_mixed_packages(setup):
    """Entry stays open while any package is open; once all close, it ends at the latest package end."""
    s = setup
    _set_ssc(s, [s['pkg1'], s['pkg2']], [s['ap_a']])
    _set_ssc(s, [s['pkg2']], [s['ap_a']])  # P1 removed, P2 still open
    db.session.query(UserRole).filter_by(account_user_id=s['target'], active=False).update(
        {'access_end': datetime(2026, 11, 15)})
    db.session.commit()

    entry = _ssc_entry(s['target'])
    assert entry['active'] is True and entry['access_end'] is None
    assert entry['access_start'].startswith('2026-11-01')
    state = {p['original_package_id']: p['active'] for p in entry['packages']}
    assert state == {s['pkg1']: False, s['pkg2']: True}

    AccountUserService.update_role(s['guid'], s['target'], {
        'role_name': RoleEnum.SUBMISSION_ADMIN.value, 'account_project_ids': [s['ap_a']],
    })  # closes P2 today, after P1's Nov 15 end

    entry = _ssc_entry(s['target'])
    assert entry['active'] is False
    assert entry['access_end'] > datetime(2026, 11, 15).isoformat()
