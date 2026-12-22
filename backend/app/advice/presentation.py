"""Localize the view of a saved answer. Do not change the stored advice or the driver's words."""
from __future__ import annotations

import re

from app.advice.engine import TEXT, track_summary
from app.advice.race import display, profile, race_copy
from app.catalog import SLOT_NAMES, get_catalog
from app.knowledge.effects import all_effects
from app.models import Advice


def _change(change: dict, lang: str, units: str, effects: dict) -> dict:
    ch = change.copy()
    effect = effects.get(ch.get("effect_id"))
    if effect:
        ch["why"] = ch["effect"] = effect.effect[lang]
        ch["watch"] = ch["tradeoff"] = effect.tradeoff[lang]
    if "slot_label" in ch:
        ch["slot_label"] = SLOT_NAMES[lang].get(ch["slot"], "")
    if "native_unit" in ch and "delta" in ch:
        unit, digits = ch["native_unit"], ch["decimals"]
        if "current" in ch and "target" in ch:
            ch["text"] = " → ".join(display(ch[k], unit, digits, units, lang) for k in ("current", "target"))
        else:
            ch["text"] = display(ch["delta"], unit, digits, units, lang, True)
    elif ch.get("manual") and ch.get("steps") == 1 and effect:
        ch["text"] = ("+1" if ch["direction"] == "increase" else "−1") + (" клик" if lang == "ru" else " click")
    return ch


def localized_result(a: Advice, lang: str | None) -> dict:
    saved = a.result
    if not lang:
        return saved
    # Guard against occasional mixed-language prose from the model as well.
    prose = [saved.get(k, "") for k in ("summary", "question", "check")]
    prose.extend(c.get(k, "") for c in saved.get("changes", []) for k in ("why", "watch", "text"))
    wrong_language = lang == "en" and any(re.search("[а-яё]", s, re.I) for s in prose)
    if a.input.get("lang", "ru") == lang and not wrong_language:
        return saved

    catalog = get_catalog()
    effects = {e.id: e for e in all_effects()}
    changes = [_change(c, lang, a.input.get("units", "metric"), effects) for c in saved["changes"]]
    result = {**saved, "changes": changes}
    if result["status"] == "question":
        question = TEXT[lang]["question"]
        if "Front ARB" in saved["question"] and "Rear ARB" in saved["question"]:
            question = ("Уточните, какое положение сейчас у Front ARB или Rear ARB." if lang == "ru"
                        else "Which bar and current position do you mean, Front ARB or Rear ARB?")
        return {**result, "summary": "", "question": question}

    mode = result.get("adjustment", a.input.get("adjustment", "garage"))
    track = catalog.tracks.get(a.track_id, {})
    if mode in ("in_car", "pitstop") or (mode == "quick" and a.class_id == "nascar" and track.get("kind") == "oval"):
        # Older records only carried the limit / excluded groups in the summary.
        if "Front Brake Bias" in saved["summary"] and not changes:
            result["reason"] = "bias_limit"
        if "blocked_labels" not in result:
            parts = re.split(r"(?:За пределами диапазона|Outside limits) — ", saved["summary"])
            if len(parts) == 2:
                result["blocked_labels"] = parts[1].split(", ")
        return race_copy({**result, "adjustment": mode}, lang)

    if result["status"] == "unknown":
        return {**result, "summary": TEXT[lang]["unknown"]}
    # Free model prose is not re-sent to an LLM on page load. Use the same
    # bilingual manual passages for the chosen effect IDs and the same setup.
    summary = track_summary(profile(track), lang) if a.class_id == "nascar" else (
        "Проверьте изменения по одному." if lang == "ru" else "Test one adjustment at a time."
    )
    if result.get("corrections") and a.car_id in catalog.cars:
        params = catalog.car_params(a.car_id)
        summary = ("Учёл текущее положение. " if lang == "ru" else "Updated current position. ") + ", ".join(
            params[key]["label"] + " " + value for key, value in result["corrections"].items() if key in params
        )
    return {**result, "summary": summary, "check": TEXT[lang]["check"]}
