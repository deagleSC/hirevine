import asyncio

import asyncpg
import pytest

from hirevine_core.migrate import Migration, apply, schema_for
from hirevine_testing import create_test_database


@pytest.fixture(scope="module")
def admin_url() -> str:
    return create_test_database(["template"], name="hirevine_test_core")["admin"]


def test_service_names_are_validated():
    assert schema_for("my-service") == "my_service"
    with pytest.raises(ValueError):
        schema_for('x"; drop table y; --')


def test_rerun_is_a_no_op_and_edited_migrations_are_refused(admin_url):
    async def run():
        conn = await asyncpg.connect(admin_url.replace("postgresql+asyncpg://", "postgresql://"))
        try:
            first = Migration("9001_demo", "create table demo (id int primary key);")
            assert await apply(conn, "template", [first], verbose=False) == 1
            assert await apply(conn, "template", [first], verbose=False) == 0
            edited = Migration("9001_demo", "create table demo (id bigint primary key);")
            with pytest.raises(SystemExit, match="changed after it was applied"):
                await apply(conn, "template", [edited], verbose=False)
        finally:
            await conn.close()

    asyncio.run(run())
