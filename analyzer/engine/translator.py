from __future__ import annotations

import os
import re
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout

from maps import MapperStore, looks_hebrew, suggest_merchant_english
from categorize import SUBSCRIPTIONS, normalize_subscription_vendor
from merchant_vendors import canonical_merchant_english
from models import Transaction


def translate_merchant_hebrew(text: str) -> str:
    """Best-effort Hebrew → English for display (e.g. Review cards)."""
    return _auto_translate(text)


# deep-translator calls Google with no network timeout, so one slow answer could hold a
# request (and the free Render instance) for minutes. Each call gets a deadline instead.
TRANSLATE_TIMEOUT_S = float(os.environ.get("TRANSLATE_TIMEOUT_S", "6"))
_translate_pool = ThreadPoolExecutor(max_workers=4, thread_name_prefix="translate")


def _google_translate(text: str) -> str:
    from deep_translator import GoogleTranslator

    return GoogleTranslator(source="iw", target="en").translate(text)


def _auto_translate(text: str) -> str:
    try:
        import deep_translator  # noqa: F401
    except ImportError:
        return text
    future = _translate_pool.submit(_google_translate, text)
    try:
        return future.result(timeout=TRANSLATE_TIMEOUT_S) or text
    except FutureTimeout:
        print(f"translate timed out after {TRANSLATE_TIMEOUT_S:g}s", flush=True)
        return text
    except Exception:
        return text


def translate_transactions(
    transactions: list[Transaction],
    mapper: MapperStore,
    *,
    auto_translate_unknown: bool = True,
) -> list[Transaction]:
    for tx in transactions:
        known_en, known = mapper.resolve_merchant(tx.merchant_he)
        if known_en:
            tx.merchant_en = known_en
            tx.merchant_known = True
        elif not looks_hebrew(tx.merchant_he):
            tx.merchant_en = tx.merchant_he
            tx.merchant_known = True
        elif (hint := suggest_merchant_english(tx.merchant_he)):
            tx.merchant_en = hint
            tx.merchant_known = True
        elif auto_translate_unknown:
            translated = _auto_translate(tx.merchant_he).strip()
            if translated and not looks_hebrew(translated) and translated != tx.merchant_he.strip():
                tx.merchant_en = translated
                tx.merchant_known = True
            else:
                tx.merchant_en = ""
                tx.merchant_known = False
        else:
            tx.merchant_en = ""
            tx.merchant_known = False

        tx.category_en = mapper.resolve_category(
            tx.merchant_he, tx.category_he, tx.merchant_en
        )
        if tx.category_en == SUBSCRIPTIONS and tx.merchant_en:
            tx.merchant_en = normalize_subscription_vendor(tx.merchant_en)
        elif tx.merchant_en:
            tx.merchant_en = canonical_merchant_english(tx.merchant_en, tx.merchant_he)

    return transactions
