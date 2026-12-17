import time

import pytest

from hirevine_storage import LocalStorage, ObjectNotFound, UploadRejected


async def test_local_upload_round_trip(tmp_path) -> None:
    s = LocalStorage(tmp_path, "http://gw", "/v1/screening/uploads", "secret")
    target = await s.upload_target("resumes/a/b.pdf", "application/pdf", 100)
    assert target.url.startswith("http://gw/v1/screening/uploads/") and target.method == "PUT"
    token = target.url.rsplit("/", 1)[1]
    assert await s.accept(token, b"%PDF-1") == "resumes/a/b.pdf"
    assert await s.get("resumes/a/b.pdf") == b"%PDF-1"
    await s.delete("resumes/a/b.pdf")
    with pytest.raises(ObjectNotFound):
        await s.get("resumes/a/b.pdf")


async def test_local_upload_refuses_tampered_expired_and_oversized(tmp_path, monkeypatch) -> None:
    s = LocalStorage(tmp_path, "http://gw", "/u", "secret")
    token = s.token("resumes/x.pdf", 10)
    with pytest.raises(UploadRejected):
        await s.accept(token, b"x" * 11)
    with pytest.raises(UploadRejected):
        await s.accept(token[:-2] + "aa", b"x")
    with pytest.raises(UploadRejected):
        await LocalStorage(tmp_path, "http://gw", "/u", "other").accept(token, b"x")
    old = s.token("resumes/x.pdf", 10, ttl=-1)
    with pytest.raises(UploadRejected):
        await s.accept(old, b"x")
    assert time.time()


def test_keys_cannot_escape_the_folder(tmp_path) -> None:
    s = LocalStorage(tmp_path, "http://gw", "/u", "secret")
    for bad in ("../x", "/etc/passwd", "a/../../b", "A.pdf"):
        with pytest.raises(ValueError):
            s.token(bad, 1)
