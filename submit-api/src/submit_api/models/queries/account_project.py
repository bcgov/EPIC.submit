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
"""Model to handle all complex queries related to Account Project."""

from sqlalchemy import or_
from sqlalchemy.orm import joinedload, selectinload
from submit_api.auth import jwt
from submit_api.enums.role import RoleEnum
from submit_api.utils.roles import EpicSubmitRole
from submit_api.models import AccountProject, Project, db, User
from submit_api.models.account_project_search_options import AccountProjectSearchOptions
from submit_api.models.package import Package
from submit_api.models.queries.submitted_date import filter_by_submitted_date
from submit_api.models.item import Item
from submit_api.models.staff_user_work import StaffUserWork
from submit_api.models.user import UserType
from submit_api.schemas.project import AccountProjectSchema, StaffAccountProjectSchema
from submit_api.utils.token_info import TokenInfo
from submit_api.services.management_plan_listing import allowed_originals, management_plan_groups
from submit_api.services.project_search import (
    ProjectMatch, ProjectSearchInfo, matching_requirements, package_access_row, package_matches, search_certificates,
)
from submit_api.services.authorization import can_view_other_reports
from submit_api.services.package_service import PackageService
from submit_api.utils.constants import MP_VIEW_VISIBLE_PACKAGE_TYPES

BATCH_SIZE = 50        # Projects fetched per DB query in staff visible computation
MAX_BATCHES = 20       # Safety limit to prevent infinite loops


class ProjectQueries:
    """Query module for complex projects queries"""

    @classmethod
    def get_accessible_account_project_ids_for_user(cls, user):
        """Return all account_project_ids accessible by the user based on their roles."""
        if not user.account_user or not user.account_user.roles:
            return []

        active_roles = [role for role in user.account_user.roles if role.active]
        if not active_roles:
            return []

        account_project_ids = [
            role.account_project_id
            for role in active_roles
            if role.account_project_id
        ]

        return account_project_ids

    @classmethod
    def get_projects_by_proponent_id(cls, proponent_id: int):
        """Find projects by proponent_id"""
        return db.session.query(Project).filter(Project.proponent_id == proponent_id).all()

    @classmethod
    def get_account_project_by_id(cls, account_project_id: int, is_staff: bool):
        """Find account project by id."""
        # Get user type for status calculation
        user = User.get_by_guid(TokenInfo.get_username())
        user_type = user.type if user else None

        # Load account project with packages, items, and submissions for status calculation
        account_project = (
            db.session.query(AccountProject)
            .filter(AccountProject.id == account_project_id)
            .options(
                joinedload(AccountProject.packages)
                .joinedload(Package.items)
                .joinedload(Item.submissions)
            )
            .first()
        )

        # Pre-calculate statuses for all packages
        if account_project and user_type:
            for package in account_project.packages:
                package._calculated_status = PackageService.calculate_package_statuses(
                    package, user_type
                )

        schema_class = StaffAccountProjectSchema if is_staff else AccountProjectSchema
        account_project_dict = schema_class().dump(account_project)

        account_project_dict = cls._filter_packages_by_user_access([account_project_dict])
        account_project_dict = account_project_dict[0]
        account_project_dict["can_view_other_reports"] = can_view_other_reports(user, account_project)

        # Filter account_project_works for staff users without full_access role
        if is_staff and user and user.type == UserType.STAFF:
            if not jwt.contains_role([EpicSubmitRole.FULL_ACCESS.value]):
                has_gis_extended_edit = jwt.contains_role([EpicSubmitRole.GIS_EXTENDED_EDIT.value])
                accessible_work_ids = cls._get_accessible_work_ids_for_staff_user(user)
                if 'account_project_works' in account_project_dict:
                    account_project_dict['account_project_works'] = [
                        work for work in account_project_dict['account_project_works']
                        if work.get('work_id') in accessible_work_ids or has_gis_extended_edit
                    ]

        return account_project_dict

    @classmethod
    def get_full_account_projects(cls, is_proponent: bool, account_projects: list) -> list:
        """Retrieve full AccountProject objects, apply schema, and filter packages."""
        # Get user type for status calculation
        user = User.get_by_guid(TokenInfo.get_username())
        user_type = user.type if user else None

        # Pre-calculate statuses for all packages
        package_statuses = {}
        for account_project in account_projects:
            for package in account_project.packages:
                if user_type:
                    package_statuses[package.id] = PackageService.calculate_package_statuses(
                        package, user_type
                    )

        # Store calculated statuses on package objects for schema access
        for account_project in account_projects:
            for package in account_project.packages:
                if package.id in package_statuses:
                    package._calculated_status = package_statuses[package.id]

        schema_class = AccountProjectSchema if is_proponent else StaffAccountProjectSchema
        account_projects_list = schema_class(many=True).dump(account_projects)

        for card, project in zip(account_projects_list, account_projects):
            card["can_view_other_reports"] = can_view_other_reports(user, project)
        return account_projects_list

    @classmethod
    def get_filtered_account_projects_paginated(
            cls,
            search_options: AccountProjectSearchOptions = None,
            page: int = None,
            page_size: int = None,
            is_proponent: bool = True,
            user: User = None,
            search_info=None,
    ) -> tuple:
        """Main method to orchestrate filtered and paginated retrieval of AccountProjects."""
        if user is None:
            user = User.get_by_guid(TokenInfo.get_username())

        if search_options and (search_options.search_text or search_options.status
                               or search_options.submitted_on_start or search_options.submitted_on_end):
            return cls._search_projects(search_options, user, page, page_size, search_info or ProjectSearchInfo())

        # Staff path: pre-compute full visible list, then slice for requested page
        if not is_proponent and page and page_size:
            # Non-FULL_ACCESS staff: pre-compute visible projects, then slice
            visible_projects = cls._get_staff_visible_projects(
                search_options, is_proponent, user
            )
            return cls._project_page(visible_projects, page, page_size)

        # Unfiltered proponent listing.
        account_project_query = cls._filter_by_search_criteria(search_options)
        ordered_query = (
            account_project_query
            .add_columns(Project.name)
            .order_by(Project.name, AccountProject.id)
            .distinct()
        )

        if page and page_size:
            paginated_result = ordered_query.paginate(page=page, per_page=page_size)
            account_projects = [ap for ap, _ in paginated_result.items]
            total = paginated_result.total
        else:
            results = ordered_query.all()
            account_projects = [ap for ap, _ in results]
            total = len(account_projects)

        account_projects_list = cls.get_full_account_projects(is_proponent, account_projects)
        account_projects_list = cls._filter_packages_by_user_access(account_projects_list, user)

        return account_projects_list, total

    @classmethod
    def _search_candidates(cls, options, user, page_ids):
        """Load package identity and access fields without serializing cards or calculating statuses."""
        proponent = user.type == UserType.PROPONENT
        query = AccountProject.query.join(Project)
        if proponent:
            query = query.filter(AccountProject.id.in_(cls.get_accessible_account_project_ids_for_user(user)))
        if page_ids is not None:
            # Continuations are hints from the client. Recheck permissions and matches below.
            query = query.filter(AccountProject.id.in_(page_ids))
        dated_ids = None
        if options.submitted_on_start or options.submitted_on_end:
            dated = Package.query.filter(Package.account_project_id.in_(query.with_entities(AccountProject.id)))
            dated = filter_by_submitted_date(dated, options.submitted_on_start, options.submitted_on_end)
            query = query.filter(AccountProject.id.in_(dated.with_entities(Package.account_project_id)))
            dated_ids = {row.id for row in dated.with_entities(Package.id)}

        packages = selectinload(AccountProject.packages)
        projects = query.options(
            packages.lazyload("*"), packages.joinedload(Package.type),
            packages.joinedload(Package.version).lazyload("*"),
            packages.joinedload(Package.meta), packages.joinedload(Package.account_project_work).lazyload("*"),
        ).order_by(Project.name, AccountProject.id).all()
        return projects, dated_ids

    @classmethod
    def _search_projects(cls, options, user, page, page_size, info):
        """Resolve matches first. Only serialize full cards for the requested page."""
        projects, dated_ids = cls._search_candidates(options, user, info.page_ids)
        by_id = {project.id: project for project in projects}
        access_rows = [{"id": p.id, "packages": [package_access_row(pkg) for pkg in p.latest_packages]}
                       for p in projects]
        visible = cls._filter_packages_by_user_access(access_rows, user)
        matches = cls._matching_rows(visible, by_id, user, options, dated_ids, info)
        info.matching_ids = list(matches)
        ids, total = cls._project_page(info.matching_ids, page, page_size)
        cards = cls.get_full_account_projects(user.type == UserType.PROPONENT, [by_id[i] for i in ids])
        cards = cls._filter_packages_by_user_access(cards, user)
        for card in cards:
            match = matches[card["id"]]
            card["packages"] = [pkg for pkg in card["packages"] if pkg["id"] in match.package_ids]
            card["show_other_reports_row"] = match.show_other_reports
            if match.show_plans:
                card["management_plan_groups"] = management_plan_groups(card["packages"], match.pending)
        return cards, total

    @staticmethod
    def _matching_rows(visible, by_id, user, options, dated_ids, info):
        text = (options.search_text or "").strip().casefold()
        statuses = {status.value for status in options.status or []}
        can_view_plans = user.type == UserType.PROPONENT or jwt.contains_role(
            [EpicSubmitRole.FULL_ACCESS.value, EpicSubmitRole.MP_VIEW.value])
        plan_projects = {row["id"] for row in visible
                         if can_view_plans and by_id[row["id"]].project.has_approved_condition}
        pending_projects = {i for i in plan_projects if allowed_originals(i, user) is None}
        certificates = {}
        if dated_ids is None and (not statuses or "NOT_STARTED" in statuses):
            certificates = search_certificates(by_id[i].project.epic_guid for i in pending_projects)

        matches = {}
        for row in visible:
            project = by_id[row["id"]]
            project_match = text in project.project.name.casefold()
            row_text = "" if project_match else text
            accessible = {pkg["id"] for pkg in row["packages"]}
            package_ids = {pkg.id for pkg in project.latest_packages if pkg.id in accessible
                           and package_matches(pkg, row_text, statuses, dated_ids, user.type)}
            pending = None
            if project.id in pending_projects:
                pending = {"group": "not_started", "rows": [], "count": 0}
                if certificates:
                    pending = matching_requirements(project, certificates[project.project.epic_guid], row_text)
                    if pending["rows"] is None:
                        info.incomplete = True
            project_only = project_match and not statuses and dated_ids is None
            show_plans = project.id in plan_projects
            other_package = next((pkg for pkg in project.latest_packages if pkg.is_other_reports), None)
            show_other = can_view_other_reports(user, project) and (
                other_package.id in package_ids if other_package else
                not statuses and dated_ids is None and row_text in "other reports & recurring submissions"
            )
            show_empty_card = project_only and (show_plans or not project.packages)
            if package_ids or (pending and pending["rows"]) or show_empty_card or show_other:
                matches[project.id] = ProjectMatch(package_ids, show_plans, pending, show_other)
        return matches

    @staticmethod
    def _project_page(matches, page, page_size):
        """Page a list after visibility and row filters have determined its total."""
        if page and page_size:
            start = (page - 1) * page_size
            return matches[start:start + page_size], len(matches)
        return matches, len(matches)

    @classmethod
    def _get_staff_visible_projects(
        cls,
        search_options: AccountProjectSearchOptions,
        is_proponent: bool,
        user: User
    ) -> list:
        """Fetch ALL matching projects in batches, filter packages, keep visible ones."""
        visible_projects = []
        offset = 0
        batches_executed = 0

        status_requested = bool(search_options and search_options.status)
        can_view_plans = jwt.contains_role([EpicSubmitRole.MP_VIEW.value, EpicSubmitRole.FULL_ACCESS.value])

        while batches_executed < MAX_BATCHES:
            batches_executed += 1

            # Fetch a batch from the database
            query = cls._filter_by_search_criteria(search_options)
            ordered_query = (
                query
                .add_columns(Project.name)
                .order_by(Project.name, AccountProject.id)
                .distinct()
            )
            batch_results = ordered_query.offset(offset).limit(BATCH_SIZE).all()
            batch_projects = [ap for ap, _ in batch_results]

            if not batch_projects:
                break  # No more projects in DB

            projects_list = cls.get_full_account_projects(is_proponent, batch_projects)
            # A newly onboarded project or an MP card can be visible before it has a visible package.
            card_only_project_ids = {
                project["id"] for project in projects_list
                if not project["packages"] or project.get("can_view_other_reports")
                or (can_view_plans and project["project"]["has_approved_condition"])
            }

            # Filter packages by the staff user's access
            projects_list = cls._filter_packages_by_user_access(projects_list, user)

            if status_requested:
                projects_list = cls._filter_packages_by_computed_status(
                    projects_list, search_options.status
                )

            visible_projects.extend(
                p for p in projects_list
                if p.get("packages")
                or (not status_requested and p.get("id") in card_only_project_ids)
            )

            # If batch was smaller than BATCH_SIZE, DB is exhausted
            if len(batch_results) < BATCH_SIZE:
                break

            offset += BATCH_SIZE

        return visible_projects

    @classmethod
    def _filter_by_search_criteria(cls, search_options: AccountProjectSearchOptions):
        """Apply various filters based on search options."""
        query = db.session.query(AccountProject).outerjoin(Package).join(Project)
        if not search_options or not any(bool(search_option) for search_option in search_options.__dict__.values()):
            return query

        if search_options.search_text:
            query = cls._filter_by_search_text(
                query, search_options.search_text)
        return filter_by_submitted_date(query, search_options.submitted_on_start, search_options.submitted_on_end)

    @classmethod
    def _get_accessible_work_ids_for_staff_user(cls, user: User):
        """Get list of work IDs accessible to a staff user."""
        if not user or user.type != UserType.STAFF:
            return []

        staff_user = user.staff_user
        if not staff_user:
            return []
        # w_view and gis_default are only honoured on works the user is assigned to
        if not jwt.contains_role([EpicSubmitRole.W_VIEW.value, EpicSubmitRole.GIS_DEFAULT.value]):
            return []

        # Get all active work IDs for this staff user
        work_ids = db.session.query(StaffUserWork.work_id).filter(
            StaffUserWork.staff_user_id == staff_user.id,
            StaffUserWork.is_active == True  # noqa: E712
        ).all()

        return [work_id for (work_id,) in work_ids]

    @classmethod
    def _filter_packages_by_user_access(cls, account_project_list=None, user: User = None):
        """Filter packages by all accessible packages of the user."""
        if user is None:
            user = User.get_by_guid(TokenInfo.get_username())

        if not user:
            raise ValueError("User not found.")
        if user.type == UserType.STAFF:
            # Users with full_access role have access to all packages
            if jwt.contains_role([EpicSubmitRole.FULL_ACCESS.value]):
                return account_project_list

            # Filter packages based on staff user's work assignments and permissions
            staff_user = user.staff_user
            if not staff_user:
                return []
            accessible_work_ids = cls._get_accessible_work_ids_for_staff_user(user)
            # w_view and gis_default users see the packages of works they are assigned to
            has_w_view = jwt.contains_role([EpicSubmitRole.W_VIEW.value, EpicSubmitRole.GIS_DEFAULT.value])

            # Check if user has gis_extended_edit permission
            has_gis_extended_edit = jwt.contains_role([EpicSubmitRole.GIS_EXTENDED_EDIT.value])

            # Check if user has mp_view permission for management plans
            has_mp_view = jwt.contains_role([EpicSubmitRole.MP_VIEW.value])

            # Build filter conditions based on permissions
            for account_project in account_project_list:
                allowed_packages = []
                packages = account_project["packages"]
                work_related_packages = [
                    package for package in packages
                    if package.get("account_project_work_id") is not None
                ]
                # mp_view staff see management-plan packages AND read-only
                # report obligations in the listing (Reports & Recurring
                # Submissions section is gated like the Management Plans
                # section). Visibility only - edit/approve/status semantics are
                # unchanged (see MP_VIEW_VISIBLE_PACKAGE_TYPES).
                management_plan_related_packages = [
                    package for package in packages
                    if package.get("type").get("name") in MP_VIEW_VISIBLE_PACKAGE_TYPES
                ]
                # GIS_EXTENDED_EDIT users can access all work related packages
                if has_gis_extended_edit:
                    allowed_packages.extend(work_related_packages)
                # W_VIEW / GIS_DEFAULT users can access work related packages for works they are assigned to
                if has_w_view and not has_gis_extended_edit:
                    allowed_packages.extend([
                        package for package in work_related_packages
                        if package.get("account_project_work").get("work_id") in accessible_work_ids
                    ])
                # MP_VIEW users can access management plan related packages
                if has_mp_view:
                    allowed_packages.extend(management_plan_related_packages)
                account_project["packages"] = allowed_packages
                # Set the correct account_project_works
                # Skip the accesible work ids check if there is gis permission
                if 'account_project_works' in account_project:
                    account_project['account_project_works'] = [
                        work for work in account_project['account_project_works']
                        if work.get('work_id') in accessible_work_ids or has_gis_extended_edit
                    ]
        if user.type == UserType.PROPONENT:
            if not user.account_user or not user.account_user.roles:
                return []

            return cls._proponent_visible_projects(account_project_list, user)
        # return account_project_query
        return account_project_list

    @classmethod
    def _proponent_visible_projects(cls, projects, user):
        """Resolve a user's package grants separately for each project."""
        accessible_ids = set(cls.get_accessible_account_project_ids_for_user(user))
        visible = []
        for project in projects:
            if project["id"] not in accessible_ids:
                continue
            roles = [role for role in user.account_user.roles if role.account_project_id == project["id"]]
            if all(role.role.role_name == RoleEnum.SPECIFIC_SUBMISSION_CONTRIBUTOR.value for role in roles):
                allowed = {original for role in roles for original in role.original_package_ids or []}
                if not allowed:
                    continue
                project["packages"] = [
                    pkg for pkg in project["packages"]
                    if (pkg.get("version") or {}).get("original_package_id", pkg.get("id")) in allowed
                ]
            visible.append(project)
        return visible

    @classmethod
    def _filter_packages_by_computed_status(cls, account_project_list, requested_statuses):
        """Trim projects/packages down to those matching the calculated (display) status."""
        if not requested_statuses:
            return account_project_list

        requested_values = {status.value for status in requested_statuses}

        filtered_projects = []
        for account_project in account_project_list:
            matching_packages = [
                package for package in account_project.get("packages", [])
                if requested_values.intersection(package.get("status") or [])
            ]
            if matching_packages:
                filtered_projects.append({**account_project, "packages": matching_packages})

        return filtered_projects

    @classmethod
    def _filter_by_search_text(cls, query, search_text):
        """Filter by search text across package and project name."""
        return query.filter(
            or_(
                Package.name.ilike(f"%{search_text}%"),
                Project.name.ilike(f"%{search_text}%"),
            )
        )
