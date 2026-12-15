"""One filing of an unlisted report, including its supporting documents."""
from .db import db


class ReportSubmissionGroup(db.Model):  # pylint: disable=too-few-public-methods
    """The title and certificate reference are recorded as entered when filed."""

    __tablename__ = "report_submission_groups"

    id = db.Column(db.Integer, primary_key=True)
    package_id = db.Column(db.Integer, db.ForeignKey("packages.id", ondelete="CASCADE"), nullable=False, index=True)
    request_id = db.Column(db.String(36))
    __table_args__ = (db.UniqueConstraint("package_id", "request_id", name="uq_report_group_request"),)
    report_name = db.Column(db.Text, nullable=False)
    condition_reference = db.Column(db.Text, nullable=False)
    phase = db.Column(db.Text, nullable=False)
    frequency = db.Column(db.Text)
    submitted_on = db.Column(db.Date, nullable=False)
    submitted_by = db.Column(db.String, db.ForeignKey("users.auth_guid"), nullable=False)
