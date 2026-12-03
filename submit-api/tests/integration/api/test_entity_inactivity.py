"""Verify login and inactivity state on the Submit database."""
from uuid import uuid4

from submit_api.models.user_status import UserStatusEnum
from submit_api.services.user_service import UserService
from tests.utilities.factory_utils import create_proponent_with_role, factory_account_model


def test_login_reactivates_entity_and_preserves_explicit_revocation(session):
    """Only successful Entity sign-ins advance the timestamp and restore activity."""
    account = factory_account_model()
    user, profile, _ = create_proponent_with_role(session, auth_guid=str(uuid4()), account_id=account.id)
    assert profile.inactivity_tracking_started_at is not None
    assert profile.last_login_at is None
    for before, after in [(UserStatusEnum.INACTIVE, UserStatusEnum.ACTIVE),
                          (UserStatusEnum.ACCESS_REVOKED, UserStatusEnum.ACCESS_REVOKED)]:
        user.status_id = before.value
        previous_login = profile.last_login_at
        session.commit()
        UserService.get_or_provision_by_auth_guid(user.auth_guid)
        session.refresh(user)
        session.refresh(profile)
        assert user.status_id == after.value
        if before == UserStatusEnum.ACCESS_REVOKED:
            assert profile.last_login_at == previous_login
        else:
            assert profile.last_login_at is not None


def test_login_holds_user_lock_until_timestamp_is_saved(db, monkeypatch):
    """A concurrent cron transaction skips the user throughout the login write."""
    from sqlalchemy.orm import scoped_session, sessionmaker

    from submit_api.models import AccountUser, User

    # The usual rollback fixture hides seeded rows from a second connection.
    sessions = sessionmaker(bind=db.engine)
    login = scoped_session(sessions)
    monkeypatch.setattr(db, 'session', login)
    guid = str(uuid4())
    account = factory_account_model(proponent_id=uuid4().int % 2_000_000_000)
    user, _, _ = create_proponent_with_role(login, auth_guid=guid, account_id=account.id)
    user_id = user.id
    login.commit()

    def visible_to_cron():
        with sessions() as cron:
            return cron.query(User.id).filter_by(id=user_id).with_for_update(of=User, skip_locked=True).first()

    save_login = AccountUser.touch_last_login

    def check_lock_and_save(profile):
        assert visible_to_cron() is None
        return save_login(profile)

    try:
        assert visible_to_cron() is not None
        monkeypatch.setattr(AccountUser, 'touch_last_login', check_lock_and_save)
        UserService.get_or_provision_by_auth_guid(guid)
        assert visible_to_cron() is not None
        assert user.account_user.last_login_at is not None
    finally:
        login.rollback()
        proponent = account.proponent
        login.delete(account)  # Cascades to the profile and its roles.
        login.flush()
        login.delete(user)
        login.delete(proponent)
        login.commit()
        login.remove()
