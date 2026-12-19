"""A hanging translation call returns the original text after the deadline."""
import time

import translator


def test_slow_translation_gives_up(monkeypatch):
    monkeypatch.setattr(translator, "TRANSLATE_TIMEOUT_S", 0.3)
    monkeypatch.setattr(translator, "_google_translate", lambda text: time.sleep(2) or "late")
    started = time.monotonic()
    assert translator._auto_translate("שלום") == "שלום"
    assert time.monotonic() - started < 1.0


def test_translation_result_is_used(monkeypatch):
    monkeypatch.setattr(translator, "_google_translate", lambda text: "Hello")
    assert translator._auto_translate("שלום") == "Hello"
