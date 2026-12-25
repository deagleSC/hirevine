"""Deploys to Vercel production only the projects that a push to `main` changed.

Vercel's own Git deployments are off (`git.deploymentEnabled` in each vercel.json): they created one deployment
per project on every push, and even the skipped ones counted towards the daily limit.

For each project this finds the commit of its last successful production deployment, and deploys if anything the
project is built from has changed since. Comparing with that commit, not with the previous push, means a deploy
that failed or hit the limit is picked up by the next run.

    VERCEL_TOKEN=... python scripts/deploy_changed.py            # deploy what changed
    VERCEL_TOKEN=... python scripts/deploy_changed.py --dry-run  # only say what would deploy
    VERCEL_TOKEN=... python scripts/deploy_changed.py --projects hirevine-interview,hirevine

Standard library only, so CI can run it without installing anything.
"""

import argparse
import json
import os
import re
import subprocess
import sys
import time
import tomllib
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
API = "https://api.vercel.com"
TEAM_ID = os.environ.get("VERCEL_TEAM_ID") or "team_POS8E6TthpQoIWBN4USXpkGw"
APPS = {
    "apps/manager": "hirevine-manager",
    "apps/candidate": "hirevine-candidate",
    "apps/admin": "hirevine-admin-app",
    "apps/marketing": "hirevine",
}
WEB_SHARED = ("pnpm-lock.yaml", "pnpm-workspace.yaml", "turbo.json")
# Files that never reach a deployment.
NOT_DEPLOYED = re.compile(r"(^|/)(tests|migrations)/|(^|/)(Dockerfile|README\.md)$|\.(test|stories)\.[a-z]+$")
# The admin app shows these, so a change to one deploys it although it would deploy nothing else: the documents, and
# the component library (apps/design-system has no Vercel project of its own).
SHOWN_IN = {"apps/admin": r"^(docs/.*\.md|services/voice-agent/README\.md|apps/design-system/.*)$"}
BUILD_TIMEOUT_S = 45 * 60


@dataclass
class Project:
    name: str
    paths: list[str]
    # The package's name in uv.lock, for Python services.
    python_package: str | None = None
    service: str | None = None
    # Files outside `paths` that it shows, as a pattern. NOT_DEPLOYED doesn't apply to them.
    shows: str | None = None


def python_dependencies(root: Path, folder: str) -> list[str]:
    """The libs/ folders a service is built from, including the ones its libraries use."""
    found: list[str] = []
    todo = [folder]
    while todo:
        project = tomllib.loads((root / todo.pop() / "pyproject.toml").read_text())["project"]
        for requirement in project.get("dependencies", []):
            lib = "libs/" + re.split(r"[^A-Za-z0-9_-]", requirement)[0].replace("-", "_")
            if (root / lib).is_dir() and lib not in found:
                found.append(lib)
                todo.append(lib)
    return found


def web_dependencies(root: Path, folder: str) -> list[str]:
    """The packages/ folders an app is built from, including the ones its packages use."""
    manifests = root.glob("packages/*/package.json")
    by_name = {json.loads(p.read_text())["name"]: f"packages/{p.parent.name}" for p in manifests}
    found: list[str] = []
    todo = [folder]
    while todo:
        manifest = json.loads((root / todo.pop() / "package.json").read_text())
        for name in {**manifest.get("dependencies", {}), **manifest.get("devDependencies", {})}:
            package = by_name.get(name)
            if package and package not in found:
                found.append(package)
                todo.append(package)
    return found


def load_projects(root: Path = ROOT) -> list[Project]:
    projects = []
    for config in sorted(root.glob("services/*/vercel.json")):
        service = config.parent.name
        folder = f"services/{service}"
        name = f"hirevine-{service}"
        paths = [folder, *python_dependencies(root, folder)]
        projects.append(Project(name, paths, python_package=name, service=service))
    projects.append(Project("hirevine-gateway", ["gateway"]))
    for folder, name in APPS.items():
        paths = [folder, *web_dependencies(root, folder), *WEB_SHARED]
        projects.append(Project(name, paths, shows=SHOWN_IN.get(folder)))
    return projects


def locked_packages(lock: str, package: str) -> dict[str, list]:
    """Every uv.lock entry that `package` installs, directly or not."""
    entries: dict[str, list] = {}
    for entry in tomllib.loads(lock).get("package", []):
        entries.setdefault(entry["name"], []).append(entry)
    found: dict[str, list] = {}
    todo = [package]
    while todo:
        name = todo.pop()
        if name in found or name not in entries:
            continue
        found[name] = entries[name]
        for entry in entries[name]:
            extras = entry.get("optional-dependencies", {}).values()
            for dependency in [*entry.get("dependencies", []), *(d for group in extras for d in group)]:
                todo.append(dependency["name"])
    return found


def reason_to_deploy(project: Project, changed: list[str], old_lock: str, new_lock: str) -> str | None:
    """Why the project needs a deploy, given the files changed since its last one. None if it doesn't."""
    for file in changed:
        if project.shows and re.match(project.shows, file):
            return file
        if NOT_DEPLOYED.search(file):
            continue
        if any(file == path or file.startswith(f"{path}/") for path in project.paths):
            return file
    if (
        project.python_package
        and "uv.lock" in changed
        and locked_packages(old_lock, project.python_package) != locked_packages(new_lock, project.python_package)
    ):
        return "uv.lock"
    return None


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout  # noqa: S603, S607


def has_commit(sha: str) -> bool:
    command = ["git", "cat-file", "-e", f"{sha}^{{commit}}"]
    return subprocess.run(command, cwd=ROOT, capture_output=True).returncode == 0  # noqa: S603


class VercelError(Exception):
    pass


def vercel(method: str, path: str, query: dict | None = None, body: dict | None = None) -> dict:
    url = f"{API}{path}?{urllib.parse.urlencode({'teamId': TEAM_ID, **(query or {})})}"
    headers = {"Authorization": f"Bearer {os.environ['VERCEL_TOKEN']}", "Content-Type": "application/json"}
    request = urllib.request.Request(url, json.dumps(body).encode() if body else None, headers, method=method)  # noqa: S310
    # Reads are retried. A deploy request is not, because it may have been accepted.
    attempts = 4 if method == "GET" else 1
    for attempt in range(1, attempts + 1):
        try:
            with urllib.request.urlopen(request, timeout=60) as response:  # noqa: S310
                return json.load(response)
        except urllib.error.HTTPError as e:
            if attempt == attempts or e.code < 500:
                try:
                    message = json.load(e)["error"]["message"]
                except (ValueError, KeyError, TypeError):
                    message = e.reason
                raise VercelError(f"HTTP {e.code}: {message}") from e
        except OSError as e:
            if attempt == attempts:
                raise VercelError(str(e)) from e
        time.sleep(5 * attempt)
    raise AssertionError("unreachable")


def deployed_commit(project: Project) -> str | None:
    query = {"app": project.name, "target": "production", "state": "READY", "limit": 1}
    deployments = vercel("GET", "/v6/deployments", query)["deployments"]
    return deployments[0].get("meta", {}).get("githubCommitSha") if deployments else None


def why(project: Project, head: str) -> str | None:
    base = deployed_commit(project)
    if not base or not has_commit(base):
        return "no known production deployment to compare with"
    if base == head:
        return None
    changed = git("diff", "--name-only", "--no-renames", base, head).splitlines()
    old_lock, new_lock = (git("show", f"{ref}:uv.lock") if "uv.lock" in changed else "" for ref in (base, head))
    return reason_to_deploy(project, changed, old_lock, new_lock)


def start(project: Project, head: str) -> str:
    owner, repo = os.environ.get("GITHUB_REPOSITORY", "deagleSC/hirevine").split("/")
    body = {
        "name": project.name,
        "project": project.name,
        "target": "production",
        "gitSource": {"type": "github", "org": owner, "repo": repo, "ref": "main", "sha": head},
        # The decision is already made here, so Vercel must not skip the build.
        "projectSettings": {"commandForIgnoringBuildStep": "exit 1"},
    }
    query = {"forceNew": 1, "withCache": 1, "skipAutoDetectionConfirmation": 1}
    return vercel("POST", "/v13/deployments", query, body)["id"]


def wait(running: dict[str, Project]) -> tuple[list[Project], list[str]]:
    """Waits for the builds. Returns the projects that went live and a message for each that didn't."""
    live, failed = [], []
    deadline = time.monotonic() + BUILD_TIMEOUT_S
    while running and time.monotonic() < deadline:
        time.sleep(10)
        for deployment, project in list(running.items()):
            state = vercel("GET", f"/v13/deployments/{deployment}")["readyState"]
            if state == "READY":
                live.append(project)
                print(f"{project.name}: live", flush=True)
            elif state in ("ERROR", "CANCELED", "BLOCKED"):
                failed.append(f"{project.name}: build ended as {state}")
            else:
                continue
            del running[deployment]
    failed += [f"{project.name}: still building when the time ran out" for project in running.values()]
    return live, failed


def main() -> int:
    parser = argparse.ArgumentParser(description="Deploy the Vercel projects that changed.")
    parser.add_argument("--projects", default="", help="comma-separated names to deploy even if unchanged, or 'all'")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    if not os.environ.get("VERCEL_TOKEN"):
        print("::error::VERCEL_TOKEN is not set. Add it as a repository secret (docs/engineering/deployment.md).")
        return 1

    projects = load_projects()
    forced = {name.strip() for name in args.projects.split(",") if name.strip()}
    if unknown := forced - {"all"} - {p.name for p in projects}:
        print(f"::error::Unknown project: {', '.join(sorted(unknown))}")
        return 1

    head = git("rev-parse", "HEAD").strip()
    running: dict[str, Project] = {}
    failed: list[str] = []
    for project in projects:
        try:
            if forced and not forced & {"all", project.name}:
                continue
            reason = "asked for" if forced else why(project, head)
            print(f"{project.name}: {f'deploy ({reason})' if reason else 'unchanged'}", flush=True)
            if reason and not args.dry_run:
                running[start(project, head)] = project
        except VercelError as e:
            failed.append(f"{project.name}: {e}")

    live: list[Project] = []
    try:
        live, not_live = wait(running)
        failed += not_live
    except VercelError as e:
        failed.append(f"could not follow the builds: {e}")
    if output := os.environ.get("GITHUB_OUTPUT"):
        with open(output, "a") as f:
            f.write(f"services={' '.join(p.service for p in live if p.service)}\n")
    for message in failed:
        print(f"::error::{message}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
