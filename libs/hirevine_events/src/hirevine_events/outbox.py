"""Publishing through the transactional outbox, the after-commit relay and the sweep."""

from __future__ import annotations

import json
import logging
from collections.abc import Sequence

from hirevine_core.db import Database, Tx
from hirevine_events.dispatcher import Dispatcher
from hirevine_events.envelope import Envelope

log = logging.getLogger("hirevine.events")

SWEEP_AFTER_SECONDS = 30
SWEEP_BATCH = 100


async def write(tx: Tx, envelope: Envelope) -> None:
    await tx.execute(
        "insert into outbox (id, type, version, envelope) values (:id, :type, :v, cast(:env as jsonb))",
        {"id": envelope.id, "type": envelope.type, "v": envelope.version, "env": json.dumps(envelope.to_json())},
    )


async def mark_sent(db: Database, ids: Sequence[object]) -> None:
    async with db.transaction() as tx:
        await tx.execute("update outbox set sent_at = now(), attempts = attempts + 1 "
                         "where id = any(:ids) and sent_at is null", {"ids": list(ids)})


async def relay(db: Database, dispatcher: Dispatcher, envelopes: Sequence[Envelope]) -> None:
    """After commit: send, then mark sent. A failure leaves the rows for the sweep."""
    try:
        await dispatcher.send(envelopes)
    except Exception as exc:
        log.warning("event send failed, the sweep will retry: %s", exc)
        async with db.transaction() as tx:
            await tx.execute("update outbox set attempts = attempts + 1, last_error = :e where id = any(:ids)",
                             {"ids": [e.id for e in envelopes], "e": str(exc)[:500]})
        return
    await mark_sent(db, [e.id for e in envelopes])


async def sweep(db: Database, dispatcher: Dispatcher, older_than_seconds: int = SWEEP_AFTER_SECONDS) -> int:
    """Send anything the after-commit relay left behind. Rows are locked so two sweeps never overlap."""
    async with db.transaction() as tx:
        rows = await tx.fetch_all(
            "select id, envelope from outbox where sent_at is null "
            "and created_at < now() - make_interval(secs => :age) "
            "order by created_at limit :n for update skip locked",
            {"age": older_than_seconds, "n": SWEEP_BATCH},
        )
        if not rows:
            return 0
        envelopes = [Envelope.model_validate(r["envelope"]) for r in rows]
        try:
            await dispatcher.send(envelopes)
        except Exception as exc:
            log.error("outbox sweep send failed: %s", exc)
            await tx.execute("update outbox set attempts = attempts + 1, last_error = :e where id = any(:ids)",
                             {"ids": [r["id"] for r in rows], "e": str(exc)[:500]})
            return 0
        await tx.execute("update outbox set sent_at = now(), attempts = attempts + 1 where id = any(:ids)",
                         {"ids": [r["id"] for r in rows]})
    log.info("outbox sweep sent %d event(s)", len(rows))
    return len(rows)


async def backlog(db: Database) -> int:
    async with db.transaction() as tx:
        row = await tx.fetch_one("select count(*) as n from outbox where sent_at is null")
    return int(row["n"]) if row else 0
