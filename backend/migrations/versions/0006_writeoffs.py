"""Add write-off ledger, price book and kitchen staff."""
from alembic import op
from app.main import Base

revision = "0006_writeoffs"
down_revision = "0005_min_order"
branch_labels = None
depends_on = None

tables = [Base.metadata.tables[name] for name in ("kitchen_employees", "writeoff_prices", "writeoffs")]


def upgrade():
    for table in tables:
        table.create(op.get_bind(), checkfirst=True)


def downgrade():
    for table in reversed(tables):
        table.drop(op.get_bind(), checkfirst=True)
