"""/health must keep answering while a statement upload is being processed."""
import asyncio
import time

import httpx
import pytest

import service.main as service_main


def test_health_answers_during_slow_upload(monkeypatch):
    def slow_analyze_file(*_args, **_kwargs):
        time.sleep(2)  # stands in for parsing plus slow translation calls
        raise RuntimeError("stop after the delay")

    monkeypatch.setattr(service_main, "analyze_file", slow_analyze_file)

    async def scenario() -> float:
        transport = httpx.ASGITransport(app=service_main.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            started = time.monotonic()
            upload = asyncio.create_task(
                client.post("/analyze-file", files={"file": ("s.xlsx", b"x")})
            )
            await asyncio.sleep(0.2)
            health = await client.get("/health")
            waited = time.monotonic() - started  # the upload alone takes 2 s
            assert health.status_code == 200
            assert (await upload).status_code == 500
            return waited

    assert asyncio.run(scenario()) < 1.5
