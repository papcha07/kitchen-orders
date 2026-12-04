from alembic import op
import sqlalchemy as sa

revision = '0005_min_order'
down_revision = '0004_daily_checklists'
branch_labels = None
depends_on = None


def upgrade():
    columns = sa.inspect(op.get_bind()).get_columns('products')
    if not any(column['name'] == 'min_order' for column in columns):
        op.add_column('products', sa.Column('min_order', sa.Float(), nullable=True))


def downgrade():
    op.drop_column('products', 'min_order')
