"""Enquiries from hiring teams: anyone can send one, only admins read them, and they never mix with support."""

from __future__ import annotations

import json
import uuid

from httpx import AsyncClient

from tests.conftest import FakeDownstream, auth
from tests.test_admin import user_row
from tests.test_invites import invite_row

ENQUIRY = {"name": "Asha Rao", "email": "asha@northwind.in", "company": "Northwind", "team_size": "11-50",
           "message": "We hire ten engineers a quarter."}


async def send(client: AsyncClient, **kw: str):
    ip = {"x-forwarded-for": f"198.51.100.{uuid.uuid4().int % 250}, 10.0.0.1"}
    return await client.post("/v1/enquiries", headers=ip, json=ENQUIRY | {"email": f"{uuid.uuid4().hex}@x.in"} | kw)


async def find(client: AsyncClient, company: str) -> dict:
    [row] = (await client.get(f"/v1/admin/enquiries?q={company}", headers=auth())).json()["items"]
    return row


async def test_an_enquiry_reaches_admins_and_not_the_support_inbox(client: AsyncClient) -> None:
    company = uuid.uuid4().hex
    before = (await client.get("/v1/admin/enquiries/summary", headers=auth())).json()["new"]
    assert (await send(client, company=company)).status_code == 204
    row = await find(client, company)
    assert row["status"] == "new" and row["message"] == ENQUIRY["message"] and row["team_size"] == "11-50"
    assert (await client.get("/v1/admin/enquiries/summary", headers=auth())).json()["new"] == before + 1
    support = (await client.get("/v1/admin/support/requests?limit=200", headers=auth())).json()
    assert row["email"] not in json.dumps(support)
    for role in ("manager", "candidate"):
        headers = auth(role, workspace_id=uuid.uuid4())
        assert (await client.get("/v1/admin/enquiries", headers=headers)).status_code == 403
        assert (await client.get(f"/v1/admin/enquiries/{row['id']}", headers=headers)).status_code == 403


async def test_what_the_form_refuses(client: AsyncClient) -> None:
    for bad in ({"email": "nope"}, {"company": " "}, {"team_size": "lots"}, {"message": ""}, {"name": "x" * 121}):
        assert (await send(client, **bad)).status_code == 422, bad
    codes = [(await send(client, email="again@northwind.in")).status_code for _ in range(6)]
    assert codes == [204] * 5 + [429]


async def test_following_one_up_to_an_invite(client: AsyncClient, down: FakeDownstream) -> None:
    admin, company = uuid.uuid4(), uuid.uuid4().hex
    down.on("identity", "GET", f"/internal/admin/users/{admin}", user_row(admin, email="ops@hirevine.in", role="admin"))
    await send(client, company=company)
    path = f"/v1/admin/enquiries/{(await find(client, company))['id']}"
    r = await client.post(f"{path}/notes", headers=auth(user_id=admin), json={"message": "Called them on Monday"})
    assert [(n["author_email"], n["body"]) for n in r.json()["notes"]] == [("ops@hirevine.in", "Called them on Monday")]
    r = await client.post(f"{path}/status", headers=auth(user_id=admin), json={"status": "contacted"})
    assert r.json()["status"] == "contacted"
    # Only making the invite says it was made.
    assert (await client.post(f"{path}/status", headers=auth(), json={"status": "invited"})).status_code == 422

    row = invite_row(organisation=company)
    down.on("identity", "POST", "/internal/admin/invites", {"invite": row, "code": "c"})
    body = {"organisation": company, "email": "asha@northwind.in", "listings": 3, "reason": "From their enquiry"}
    r = await client.post("/v1/admin/invites", headers=auth(user_id=admin),
                          json=body | {"enquiry_id": path.rsplit("/", 1)[1]})
    assert r.status_code == 201
    after = (await client.get(path, headers=auth())).json()
    assert (after["status"], after["invite_id"]) == ("invited", row["id"])
    r = await client.post("/v1/admin/invites", headers=auth(), json=body | {"enquiry_id": str(uuid.uuid4())})
    assert r.status_code == 404

    log = (await client.get(f"/v1/admin/audit?target_id={after['id']}", headers=auth())).json()["items"]
    assert [e["action"] for e in log] == ["enquiry.status_changed", "enquiry.note_added"]
    assert "Monday" not in json.dumps(log)
