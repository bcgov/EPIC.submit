"""Service for account management."""
from submit_api.exceptions import ResourceNotFoundError
from submit_api.models.account import Account as AccountModel
from submit_api.models.queries.package import PackageQueries
from submit_api.models.user import User as UserModel
from submit_api.utils.token_info import TokenInfo


class AccountService:
    """Account management service."""

    @classmethod
    def get_account_by_id(cls, _account_id):
        """Get account by id."""
        db_account = AccountModel.find_by_id(_account_id)
        return db_account

    @classmethod
    def get_account_by_proponent_id(cls, _proponent_id):
        """Get account by id."""
        db_account = AccountModel.get_by_proponent_id(_proponent_id)
        return db_account

    @classmethod
    def get_all_accounts(cls):
        """Get all accounts."""
        accounts = AccountModel.get_all()
        return accounts

    @classmethod
    def update_account(cls, account_id, account_data):
        """Update account."""
        updated_account = AccountModel.update_account(account_id, account_data)
        return updated_account

    @classmethod
    def delete_account(cls, account_id):
        """Update account."""
        account = AccountModel.find_by_id(account_id)
        if not account:
            return None

        account.delete()
        return account

    @classmethod
    def get_all_account_packages(cls, account_id):
        """Get packages by account id."""
        user = UserModel.get_by_guid(TokenInfo.get_username())
        if not user:
            raise ResourceNotFoundError("User not found")
        account_project_ids = [
            role.account_project_id
            for role in user.account_user.roles
            if role.account_project_id
        ] if user.account_user else None
        return PackageQueries.get_latest_account_project_packages(account_id, account_project_ids)
