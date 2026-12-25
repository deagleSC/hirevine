import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from deploy_changed import ROOT, load_projects, locked_packages, reason_to_deploy  # noqa: E402

LOCK = """
[[package]]
name = "hirevine-interview"
version = "0"
dependencies = [{ name = "livekit-api" }]
[[package]]
name = "livekit-api"
version = "1.0"
dependencies = [{ name = "aiohttp" }]
[[package]]
name = "aiohttp"
version = "3.0"
[[package]]
name = "hirevine-plan"
version = "0"
"""


def deployed(changed: list[str], old_lock: str = "", new_lock: str = "") -> set[str]:
    return {p.name for p in load_projects() if reason_to_deploy(p, changed, old_lock, new_lock)}


def test_every_vercel_project_is_known():
    assert len(load_projects()) == len(list(ROOT.glob("services/*/vercel.json"))) + 5


@pytest.mark.parametrize(
    ("changed", "expected"),
    [
        (["services/interview/app/main.py"], {"hirevine-interview"}),
        (["apps/admin/src/main.tsx"], {"hirevine-admin-app"}),
        (["services/admin/app/main.py"], {"hirevine-admin"}),
        (["apps/marketing/app/page.tsx"], {"hirevine"}),
        (["gateway/routes.json"], {"hirevine-gateway"}),
        (["libs/hirevine_storage/src/hirevine_storage/__init__.py"], {"hirevine-assessment", "hirevine-screening"}),
        (["docs/a.md"], {"hirevine-admin-app"}),
        (["docs/README.md", "docs/screenshots/a.png"], {"hirevine-admin-app"}),
        (["services/voice-agent/README.md"], {"hirevine-admin-app"}),
        (["apps/design-system/src/stories/blocks/a.stories.tsx"], {"hirevine-admin-app"}),
        (["docs/screenshots/a.png", "README.md", ".github/workflows/ci.yml", "scripts/seed.mjs"], set()),
        (["services/voice-agent/agent.py", "libs/hirevine_testing/src/x.py"], set()),
        (["services/plan/tests/test_a.py", "services/plan/migrations/001.sql", "gateway/gateway.test.mjs"], set()),
    ],
)
def test_only_affected_projects_deploy(changed, expected):
    assert deployed(changed) == expected


def test_a_core_library_change_deploys_every_service_but_no_app():
    names = deployed(["libs/hirevine_core/src/hirevine_core/app.py"])
    assert names == {p.name for p in load_projects() if p.service}


def test_a_shared_package_change_deploys_the_apps_that_use_it():
    assert deployed(["packages/web-core/src/index.ts"]) == {
        "hirevine-manager",
        "hirevine-candidate",
        "hirevine-admin-app",
    }


def test_a_lock_change_deploys_only_services_that_install_the_package():
    assert set(locked_packages(LOCK, "hirevine-interview")) == {"hirevine-interview", "livekit-api", "aiohttp"}
    assert deployed(["uv.lock"], LOCK, LOCK.replace('"3.0"', '"3.1"')) == {"hirevine-interview"}
