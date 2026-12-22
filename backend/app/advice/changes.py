"""Правка из строки эффекта: шаги → новое значение в пределах гаража, текст «+0,2 %» или «P3 → P2»."""

from __future__ import annotations

from app.catalog import SLOT_NAMES, SLOTS
from app.knowledge.effects import Effect


def _fmt(value: float, decimals: int, lang: str) -> str:
    s = f"{abs(value):.{decimals}f}"
    if lang == "ru":
        s = s.replace(".", ",")
    return ("+" if value > 0 else "−" if value < 0 else "") + s


def _current(param: dict, setup: dict) -> list | str | float:
    v = setup.get(param["id"])
    kind = param["kind"]
    if kind == "choice":
        return v if isinstance(v, str) and any(o["value"] == v for o in param["options"]) else param["base"]
    if kind == "scalar":
        return float(v) if isinstance(v, (int, float)) else float(param["range"]["base"])
    n = 2 if kind == "axle" else 4
    if isinstance(v, list) and len(v) == n and all(isinstance(x, (int, float)) for x in v):
        return [float(x) for x in v]
    return [float(param["front"]["base"])] * (n // 2) + [float(param["rear"]["base"])] * (n // 2)


def _range(param: dict, i: int) -> dict:
    if param["kind"] == "scalar":
        return param["range"]
    if param["kind"] == "axle":
        return param["front"] if i == 0 else param["rear"]
    return param["front"] if i < 2 else param["rear"]


def build_change(effect: Effect, param: dict, setup: dict, steps: int, lang: str) -> dict | None:
    """None, если правку некуда делать: значение уже на краю диапазона.

    Направление эффекта — физическое: «increase» значит жёстче, сильнее помощь. У регулировки с обратной шкалой
    (inverted: «клики от закрытого», ABS и TC у Mercedes-AMG) это меньшее число.
    """
    sign = 1 if effect.direction == "increase" else -1
    if param.get("inverted"):
        sign = -sign
    cur = _current(param, setup)
    base = {"effect_id": effect.id, "param": param["id"], "label": param["label"], "group": param["group"], "slot": effect.slot,
            "slot_label": SLOT_NAMES[lang].get(effect.slot, ""), "direction": effect.direction, "unit": param.get("unit", "")}

    if param.get("native"):
        supplied = setup.get(param["id"])
        unknown = supplied in (None, "")
        if param["kind"] == "choice":
            if unknown:
                return {**base, "manual": True, "steps": 1, "text": ("+1" if sign > 0 else "−1") + (" клик" if lang == "ru" else " click")}
            if cur != supplied:
                return None
        else:
            r = param["range"]
            if not unknown and (not isinstance(supplied, (int, float)) or not r["min"] <= supplied <= r["max"]):
                return None
            if param.get("variable"):
                if not unknown and (supplied >= r["max"] if sign > 0 else supplied <= r["min"]):
                    return None
                return {**base, "manual": True, "steps": 1, "text": ("+1" if sign > 0 else "−1") + (" клик" if lang == "ru" else " click")}
            if unknown:
                cur = r["min"] if sign > 0 else r["max"]
            elif abs((supplied - r["min"]) / param["step"] - round((supplied - r["min"]) / param["step"])) > 1e-6:
                return None

    if param["kind"] == "choice":
        values = [o["value"] for o in param["options"]]
        labels = {o["value"]: o["label"] for o in param["options"]}
        i = values.index(cur)
        # «Как в базе» — значение базового сетапа неизвестно: больше эффекта — крайний вариант, меньше — первый
        lo = 1 if values[0] == "base" else 0
        if cur == "base":
            j = len(values) - 1 if sign > 0 else lo
        else:
            j = max(lo, min(len(values) - 1, i + sign * steps))
        if j == i:
            return None
        return {**base, "steps": abs(j - i), "from": cur, "to": values[j], "text": f"{labels[cur]} → {labels[values[j]]}"}

    step, dec = float(param["step"]), int(param["decimals"])
    slots = SLOTS[param["kind"]].get(effect.slot) or ([] if param["kind"] == "scalar" else SLOTS[param["kind"]]["all"])
    idx = [None] if param["kind"] == "scalar" else slots
    for n in range(steps, 0, -1):
        delta = round(sign * n * step, dec)
        ok = True
        for i in idx:
            v = cur if i is None else cur[i]  # type: ignore[index]
            r = _range(param, 0 if i is None else i)
            if not (r["min"] - 1e-9 <= v + delta <= r["max"] + 1e-9):
                ok = False
        if ok:
            unit = f" {param['unit']}" if param.get("unit") else ""
            indexes = [] if param["kind"] == "scalar" else slots
            return {**base, "steps": n, "delta": delta, "indexes": indexes, "text": f"{_fmt(delta, dec, lang)}{unit}"}
    return None
