"""Next Gen. Team Conti Class A chart, in its printed column order."""
from __future__ import annotations

import re
from app.catalog import get_catalog

# LF LR RF RR (psi), LR RR (pit clicks of 0.031 inch).
PIT = {
    ("oversteer", "entry"): (-1, 0, 0, -1, 1, 1),
    ("oversteer", "mid"): (-1, 0, 1, -1, -1, 1),
    ("oversteer", "exit"): (0, 1, 1, -1, 1, 1),
    ("understeer", "entry"): (0, -1, -1, 1, -1, -1),
    ("understeer", "mid"): (0, -1, -1, 1, 1, -1),
    ("understeer", "exit"): (0, -1, -1, 1, 0, -1),
}
SOURCE = {"title": "Team Conti · Pitstop Adjustments · iRacing Class A", "url": "", "manual": "team-conti", "quote": "Brake bias → Tire PSI change → Spring perch number"}
GUIDES = {
    "shorttrack": "Short track: separate braking, rotation and traction off slow corners. Check rear grip on throttle and avoid overloading RF over a run.",
    "superspeedway": "Superspeedway: distinguish pack air, draft and clean-air balance at sustained speed. Avoid braking and lockup warnings unless explicitly reported. Preserve aero platform.",
    "oval": "Speedway: distinguish aero push in traffic from mechanical balance. Compare RF wear and corner exit at the same fuel load.",
    "road": "Road course: check both left and right turns. Prioritize braking, kerbs, changes of direction. Do not prescribe asymmetric oval fixes.",
}


def profile(track: dict) -> str:
    if track["kind"] == "road":
        return "road"
    if track.get("package") == "shorttrack":
        return "shorttrack"
    if track["id"] in {"daytona", "talladega", "atlanta"}:
        return "superspeedway"
    return "oval"


def reading(text: str, previous: list[str]) -> dict:
    """Only unambiguous current ARB positions, never a requested target."""
    s = text.lower().replace("п", "p")
    if re.search(r"хочу|совету|pоставить|pоменять|should|want|try|\?", s):
        return {}
    match = re.search(r"(?:у меня|уже|стоит|сейчас|currently|already|is at|running|set to|i have|i am at|^)(?:\s*[:=]?\s*)p\s*([1-5])\b", s)
    if not match:
        match = re.search(r"(?:arb|ар[бb]|arm)\s*[:=]?\s*p([1-5])\b", s)
    if not match or len(re.findall(r"p\s*[1-5]\b", s)) != 1:
        return {}
    arms = [p for p in previous if p in ("arbFrontArm", "arbRearArm")]
    arm = "arbRearArm" if re.search(r"rear|задн", s) else "arbFrontArm" if re.search(r"front|pередн", s) else arms[0] if len(arms) == 1 else None
    return {arm: "P" + match[1]} if arm else {}


def display(value, unit, decimals, units, lang, signed=False):
    symbol, factor, digits, *_ = get_catalog().units.get(unit, {}).get(units, [unit, 1, decimals])
    n = value * factor
    text = f"{abs(n):.{digits}f}"
    if lang == "ru":
        text = text.replace(".", ",")
    if unit == "in/32" and units == "imperial":
        text += "/32"
    return ("−" if n < 0 else "+" if signed and n > 0 else "") + text + (" " + symbol if symbol else "")


def decorate(change, param, setup, units, lang):
    """Keep apply deltas in native units, display both ends from native values."""
    if param["id"].endswith("Diameter") and "from" in change:
        choices = {"soft": 1.375, "stiff": 2}
        change["text"] = " → ".join(display(choices[change[k]], "in", 3, units, lang) for k in ("from", "to"))
        return change
    if "delta" not in change:
        return change
    unit, dec = param.get("unit", ""), param["decimals"]
    if change.get("batch") == "perch":
        dec = 3
    delta = change["delta"]
    change["native_unit"] = unit
    change["decimals"] = dec
    change["unit"] = get_catalog().units.get(unit, {}).get(units, [unit])[0]
    change["text"] = display(delta, unit, dec, units, lang, True)
    if param.get("native"):
        current = setup.get(param["id"])
        if isinstance(current, (float, int)):
            target = round(current + delta, dec)
            change.update(current=current, target=target, text=display(current, unit, dec, units, lang) + " → " + display(target, unit, dec, units, lang))
        else:
            change["manual"] = True
    return change


def race_copy(result: dict, lang: str) -> dict:
    """Render saved Class A moves without recalculating the setup or pit limits."""
    ru = lang == "ru"
    changes = result["changes"]
    if result.get("reason") == "bias_limit":
        return {**result, "summary": "Front Brake Bias уже на пределе." if ru else "Front Brake Bias is at its limit."}
    if changes and changes[0]["effect_id"] == "race-bias":
        forward = changes[0]["direction"] == "increase"
        if forward:
            direction = "Вперёд (+)" if ru else "Forward (+)"
            why = "Сместите баланс к передним колёсам." if ru else "Shift braking toward the front."
        else:
            direction = "Назад (−)" if ru else "Rearward (−)"
            why = "Сместите баланс к задним колёсам." if ru else "Shift braking toward the rear."
        watch = "Шаг задают Front MC и Rear MC. Сверьте его в кокпите." if ru else "Front MC and Rear MC determine the step. Check the in-car display."
        summary = "Сначала проверьте баланс на торможении." if ru else "First check the balance under braking."
        return {**result, "summary": summary, "changes": [{**changes[0], "text": direction, "why": why, "watch": watch}]}

    blocked = result.get("blocked_labels", [])
    if not changes and not blocked:
        return {**result, "summary": "Для этой комбинации нет правила Class A." if ru else "No Class A rule covers this combination."}
    if blocked:
        prefix = ("Используйте только доступную группу. " if ru else "Use only the available group. ") if changes else ""
        summary = prefix + ("За пределами диапазона — " if ru else "Outside limits — ") + ", ".join(blocked)
    elif result.get("adjustment") == "pitstop":
        summary = "Сначала попробуйте давление. Spring Perch — отдельный вариант." if ru else "Try pressures first. Spring Perch is a separate option."
    else:
        summary = "Измените давление на следующем пит-стопе." if ru else "Adjust pressures at the next pit stop."
    check = "Остальные колёса без изменений. Проверьте зазор под диффузором и пределы iRacing." if ru else "Leave other wheels unchanged. Check diffuser clearance and iRacing limits."
    return {**result, "summary": summary, "check": check}


def race_advice(req, diag, params, track, setup, lang):
    mode = req["adjustment"]
    row = PIT.get((diag.symptom, diag.phase))
    result = dict(status="unknown", changes=[], adjustment=mode, check="", question="")
    if not row or track["kind"] != "oval" or "lr_cold_pressure_psi" not in params:
        return race_copy({**result, "reason": "no_rule"}, lang)
    changes = []
    loose = diag.symptom == "oversteer"
    if mode == "in_car":
        cur = setup.get("brakeBias")
        r = params["brakeBias"]["range"]
        if isinstance(cur, (float, int)) and (cur >= r["max"] if loose else cur <= r["min"]):
            return race_copy({**result, "reason": "bias_limit"}, lang)
        change = dict(effect_id="race-bias", param="brakeBias", label="Front Brake Bias", slot="all",
                      direction="increase" if loose else "decrease", manual=True, source=SOURCE)
        return race_copy({**result, "status": "advice", "changes": [change]}, lang)

    # Each row represents a coordinated change. Never silently trim a group at a bound.
    blocked = []
    for group, values, wheels in [("pressure", row[:4], ("lf","lr","rf","rr")), ("perch", row[4:], ("lr","rr"))]:
        if mode == "quick" and group == "perch":
            continue
        pressure = group == "pressure"
        batch = []
        for wheel, step in zip(wheels, values):
            if not step:
                continue
            pid = wheel + ("_cold_pressure_psi" if pressure else "_shock_collar_offset_in")
            param = params[pid]
            delta = step if pressure else step * 0.031
            v, r = setup.get(pid), param["range"]
            count = req.get("pit_clicks", {}).get(wheel, 0)
            invalid = v not in (None, "") and (
                type(v) not in (int, float)
                or not r["min"] <= v <= r["max"]
                or not r["min"] <= round(v + delta, 4) <= r["max"]
                or (pressure and not float(2 * v).is_integer())
            )
            if invalid or (not pressure and (abs(count) > 10 or abs(count + step) > 10)):
                blocked.append(param["label"])
                batch.clear()
                break
            ch = dict(effect_id="pit-" + pid, param=pid, slot="all", label=param["label"], direction="increase" if step > 0 else "decrease",
                      steps=2 if pressure else 1, delta=delta, batch=group, source=SOURCE)
            if not pressure:
                ch.update(pit_wheel=wheel, pit_step=step)
            batch.append(decorate(ch, param, setup, req.get("units", "metric"), lang))
        changes.extend(batch)
    return race_copy({**result, "status": "advice" if changes else "unknown", "changes": changes, "blocked_labels": blocked}, lang)
