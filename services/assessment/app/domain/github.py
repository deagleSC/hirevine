"""Public GitHub repositories for take-home submissions: check a link when it is handed in, pin the commit,
and later download that exact commit for review.

Only public repositories are accepted. GitHub answers 404 for a private repository to anyone without access,
so "not found" and "private" get the same message. The commit is pinned when the candidate hands in, before the
deadline, so pushes after that never change what is reviewed. A Protocol so tests and the e2e stack swap in a
fake.
"""

from __future__ import annotations

import io
import re
import tarfile
from dataclasses import dataclass
from typing import Protocol

import httpx

from app.config import Settings

_URL = re.compile(
    r"^(?:https?://)?(?:www\.)?github\.com/(?P<owner>[A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))/"
    r"(?P<repo>[A-Za-z0-9._-]{1,100}?)(?:\.git)?/?(?:#.*)?$")


class Rejected(ValueError):
    """The submission can't be accepted; `code` names why and the message says what to do."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


class Unavailable(RuntimeError):
    """GitHub didn't answer (down, or the rate limit): nothing is recorded and the candidate tries again."""


@dataclass(frozen=True)
class RepoInfo:
    full_name: str
    private: bool
    size_kb: int
    default_branch: str
    html_url: str


def parse_url(url: str) -> tuple[str, str]:
    """(owner, repo) from a repository link. Links into a branch, file or pull request are refused: the
    review needs the repository itself."""
    m = _URL.match(url.strip())
    if not m or m.group("repo").lower() in {"settings", "pulls", "issues"}:
        raise Rejected("not_a_repo", "That isn't a link to a GitHub repository. Paste a link like "
                                     "https://github.com/your-name/your-project.")
    return m.group("owner"), m.group("repo")


class GitHub(Protocol):
    async def repo(self, owner: str, name: str) -> RepoInfo | None: ...
    async def head(self, owner: str, name: str, branch: str) -> str | None: ...
    async def tarball(self, owner: str, name: str, sha: str, max_bytes: int) -> bytes: ...


class HttpGitHub:
    """api.github.com for the checks and codeload.github.com for the download. A token (no scopes needed)
    only raises the rate limit from 60 to 5,000 requests an hour; private repositories stay refused."""

    def __init__(self, settings: Settings) -> None:
        self.api = settings.github_api_url.rstrip("/")
        self.codeload = settings.github_codeload_url.rstrip("/")
        self.headers = {"accept": "application/vnd.github+json", "x-github-api-version": "2022-11-28",
                        "user-agent": "hirevine-takehome"}
        if settings.github_token:
            self.headers["authorization"] = f"Bearer {settings.github_token}"

    async def _get(self, path: str) -> httpx.Response:
        try:
            async with httpx.AsyncClient(timeout=15, headers=self.headers) as client:
                resp = await client.get(f"{self.api}{path}")
        except httpx.HTTPError as exc:
            raise Unavailable(str(exc)) from exc
        if resp.status_code in (403, 429) and resp.headers.get("x-ratelimit-remaining") == "0":
            raise Unavailable("rate limited")
        if resp.status_code >= 500:
            raise Unavailable(f"GitHub answered {resp.status_code}")
        return resp

    async def repo(self, owner: str, name: str) -> RepoInfo | None:
        resp = await self._get(f"/repos/{owner}/{name}")
        if resp.status_code in (404, 451, 403):
            return None
        resp.raise_for_status()
        d = resp.json()
        return RepoInfo(full_name=d["full_name"], private=bool(d.get("private")), size_kb=int(d.get("size") or 0),
                        default_branch=d.get("default_branch") or "main", html_url=d["html_url"])

    async def head(self, owner: str, name: str, branch: str) -> str | None:
        resp = await self._get(f"/repos/{owner}/{name}/commits/{branch}")
        if resp.status_code in (404, 409, 422):  # 409: the repository is empty
            return None
        resp.raise_for_status()
        return str(resp.json()["sha"])

    async def tarball(self, owner: str, name: str, sha: str, max_bytes: int) -> bytes:
        data = bytearray()
        async with httpx.AsyncClient(timeout=60, headers={"user-agent": "hirevine-takehome"},
                                     follow_redirects=True) as client:
            async with client.stream("GET", f"{self.codeload}/{owner}/{name}/tar.gz/{sha}") as resp:
                if resp.status_code == 404:
                    raise Rejected("not_found", "The repository or its pinned commit is gone.")
                resp.raise_for_status()
                async for chunk in resp.aiter_bytes():
                    data.extend(chunk)
                    if len(data) > max_bytes:
                        raise Rejected("too_large", "The repository download is too large to review.")
        return bytes(data)


def untar(data: bytes, max_file_bytes: int, max_files: int = 5000) -> list[tuple[str, bytes | None, int]]:
    """(path, bytes, size) for each regular file in a codeload tarball, without its top folder. Files over
    `max_file_bytes` come back with bytes None, so the filter can count them as skipped without reading them
    (a tar bomb can't fill memory). Links and folders are left out."""
    out: list[tuple[str, bytes | None, int]] = []
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:*") as tar:
        for member in tar:
            if not member.isfile():
                continue
            path = member.name.split("/", 1)[1] if "/" in member.name else member.name
            if not path or path.startswith("/") or ".." in path.split("/"):
                continue
            if len(out) >= max_files:
                break
            if member.size > max_file_bytes:
                out.append((path, None, member.size))
                continue
            f = tar.extractfile(member)
            out.append((path, f.read() if f else b"", member.size))
    return out
