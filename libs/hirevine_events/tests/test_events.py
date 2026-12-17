import uuid

import pytest

from hirevine_events.catalog import CATALOG, validate
from hirevine_events.envelope import Envelope


def test_envelope_new_validates_and_uses_uuid7():
    ping = uuid.uuid4()
    env = Envelope.new(type="platform.pinged", source="template", subject=ping, data={"ping_id": ping},
                       workspace_id=None)
    assert env.id.version == 7
    assert env.version == 1
    assert env.data == {"ping_id": str(ping)}
    assert Envelope.model_validate(env.to_json()) == env


def test_envelope_ids_sort_by_time():
    ids = [Envelope.new(type="user.deleted", source="identity", subject="u", data={"user_id": uuid.uuid4()},
                        workspace_id=None).id for _ in range(20)]
    assert ids == sorted(ids)


def test_unknown_event_type_is_refused():
    with pytest.raises(ValueError, match="Unknown event type"):
        validate("nope.happened", {})


def test_wrong_version_is_refused():
    with pytest.raises(ValueError, match="version 1"):
        validate("platform.pinged", {"ping_id": str(uuid.uuid4())}, version=2)


def test_extra_fields_are_refused():
    # Event data carries IDs only; anything else (like an email) must be rejected.
    with pytest.raises(ValueError):
        validate("user.deleted", {"user_id": str(uuid.uuid4()), "email": "a@b.c"})


def test_catalog_entries_are_consistent():
    for name, spec in CATALOG.items():
        assert name == spec.type
        assert spec.version >= 1
        assert spec.producer
