import json
import re
import pytest

from app.catalog import get_catalog
from app.advice.race import profile
from app.advice.changes import build_change
from app.knowledge.effects import all_effects
from app.advice.race import decorate

CAR = "nascar-next-gen-chevrolet-camaro"


def ask(client, **options):
    r = client.post("/api/v2/advice", json={"car_id": CAR, "track_id": "daytona", "thread_id": "one",
                    "symptom": "understeer", "phase": "mid", **options})
    assert r.status_code == 200, r.text
    return r.json()


@pytest.mark.parametrize("symptom,phase,psi,offset", [
    ("oversteer", "entry", [-1,0,0,-1], [1,1]),
    ("oversteer", "mid", [-1,0,1,-1], [-1,1]),
    ("oversteer", "exit", [0,1,1,-1], [1,1]),
    ("understeer", "entry", [0,-1,-1,1], [-1,-1]),
    ("understeer", "mid", [0,-1,-1,1], [1,-1]),
    ("understeer", "exit", [0,-1,-1,1], [0,-1]),
])
def test_class_a_chart(client, user, llm, symptom, phase, psi, offset):
    args = dict(symptom=symptom, phase=phase, units="imperial", lang="en")
    pit = ask(client, adjustment="pitstop", **args)
    moves = {c["param"]: c["delta"] for c in pit["changes"]}
    assert [moves.get(w + "_cold_pressure_psi", 0) for w in ("lf","lr","rf","rr")] == psi
    assert [moves.get(w + "_shock_collar_offset_in", 0) for w in ("lr","rr")] == [v*0.031 for v in offset]
    assert all(c["steps"] == (2 if c["batch"] == "pressure" else 1) for c in pit["changes"])
    quick = ask(client, adjustment="quick", **args)
    assert all(c["batch"] == "pressure" for c in quick["changes"])
    bias, = ask(client, adjustment="in_car", **args)["changes"]
    assert bias["param"] == "brakeBias" and bias["manual"] and "delta" not in bias
    assert bias["direction"] == ("increase" if symptom == "oversteer" else "decrease")
    assert not llm.calls


def test_correction_in_own_thread(client, user, llm):
    llm.fail = True
    first = ask(client, setup={"arbFrontArm": "P3"})
    assert first["changes"][0]["text"] == "P3 → P2"
    assert ask(client, thread_id="another", symptom=None, phase=None, text="у меня уже П2")["status"] == "question"
    second = ask(client, symptom=None, phase=None, text="у меня уже П2")
    assert second["corrections"] == {"arbFrontArm": "P2"}
    assert second["changes"][0]["text"] == "P2 → P1"
    end = ask(client, text="уже P1")
    assert not any(c["param"] == "arbFrontArm" for c in end["changes"])
    assert len(client.get("/api/v2/advice?thread_id=one").json()["advice"]) == 3


def test_actual_values_in_context(client, user, llm):
    ask(client, setup={"arbFrontArm": "P3", "diffPreload": 0, "lr_toe_in_native": -1, "crossWeight": 50})
    context = json.loads(llm.calls[-1]["messages"][1]["content"])["context"]
    assert [p["current"] for p in context["current_setup"]] == ["P3",0,-1]
    assert "Superspeedway" in context["track_guide"]


def test_reject_out_of_range_batches_and_wrong_classes(client, user):
    assert not ask(client, adjustment="pitstop", setup={"lr_cold_pressure_psi":15}, pit_clicks={"rr":-10})["changes"]
    assert not ask(client, adjustment="pitstop", track_id="spa")["changes"]
    assert not ask(client, adjustment="in_car", car_id="ferrari-296-gt3", track_id="spa")["changes"]
    assert not ask(client, adjustment="in_car", setup={"front_mc":"7/8","rear_mc":"27/32","brakeBias":42.6})["changes"]
    assert ask(client, adjustment="pitstop", track_id="bristol", setup={"rf_cold_pressure_psi":21})["changes"][1]["target"] == 20


def test_no_assumed_p3_or_derived_values(client, user, llm):
    llm.fail = True
    arm = ask(client)["changes"][0]
    assert arm["manual"] and "from" not in arm and "P3" not in arm["text"]
    assert not {e.param for e in all_effects()} & {"crossWeight","arbFrontPreload","cornerWeight"}
    assert not any(c["param"] == "arbFrontArm" for c in ask(client, setup={"front_arb_attached":"Detached"})["changes"])


def test_native_steps_and_limits():
    cat = get_catalog()
    params = cat.car_params(CAR)
    eff = {e.id: e for e in all_effects()}
    for name,pid,n,delta,metric,us in [
        ("nas-diff-up","diffPreload",0,5,"7 Nm","5 ft-lbs"),
        ("nas-rtoe-in-rr","rr_toe_in_native",0,1,"0.794 mm","1/32 in"),
        ("nas-rtoe-in-lr","lr_toe_in_native",0,-1,"−0.794 mm","−1/32 in"),
    ]:
        p = params[pid]
        for unit,expected in [("metric",metric),("imperial",us)]:
            ch = build_change(eff[name], p, {pid:n}, 1, "en")
            decorate(ch,p,{pid:n},unit,"en")
            assert ch["delta"] == delta and ch["text"].endswith(expected)
    assert build_change(eff["nas-diff-up"], params["diffPreload"], {"diffPreload":70}, 3, "en")["steps"] == 1
    assert not build_change(eff["nas-diff-up"], params["diffPreload"], {"diffPreload":75}, 1, "en")
    assert not build_change(eff["nas-rtoe-out-rr"], params["rr_toe_in_native"], {"rr_toe_in_native":0}, 1, "en")


def test_catalog_english_and_track_packages():
    c = get_catalog()
    assert {profile(t) for t in c.tracks.values()} == {"superspeedway","shorttrack","oval","road"}
    for car_id in c.cars:
        for p in c.car_params(car_id).values():
            assert not re.search("[а-яА-Я]", p["label"] + p.get("unit", ""))
    for t,lo in [("bristol",20),("daytona",40),("spa",15)]:
        params = c.track_params(c.cars[CAR], c.tracks[t], {})
        assert params["rf_cold_pressure_psi"]["range"]["min"] == lo
        assert "fuel" not in params
        assert c.classes["nascar"]["tankL"] == 75.7
        assert [params[w+"_toe_in_native"]["label"] for w in ["lf","rf","lr","rr"]] == [w+" · Toe-In" for w in ["LF","RF","LR","RR"]]


def saved(client, lang):
    r = client.get("/api/v2/advice", params={"lang": lang, "thread_id": "one"})
    assert r.status_code == 200
    return r.json()["advice"][0]


@pytest.mark.parametrize("symptom,direction,why", [
    ("oversteer", "Forward (+)", "Shift braking toward the front."),
    ("understeer", "Rearward (−)", "Shift braking toward the rear."),
])
def test_localized_bias_keeps_saved_advice(client, user, llm, symptom, direction, why):
    original = ask(client, adjustment="in_car", symptom=symptom, phase="exit", text="Моя заметка")
    translated = saved(client, "en")
    assert original["id"] == translated["id"]
    assert original["text"] == translated["text"] == "Моя заметка"
    assert translated["summary"] == "First check the balance under braking."
    ch, = translated["changes"]
    assert ch["label"] == "Front Brake Bias" and ch["text"] == direction and ch["why"] == why
    assert ch["watch"] == "Front MC and Rear MC determine the step. Check the in-car display."
    assert saved(client, "ru")["changes"] == original["changes"]
    assert not llm.calls


@pytest.mark.parametrize("mode", ["in_car", "pitstop", "quick", "garage"])
def test_language_switch_is_read_only(client, user, llm, mode):
    llm.fail = True
    args = dict(adjustment=mode, setup={"lr_cold_pressure_psi": 17, "arbFrontArm": "P3"})
    english = ask(client, lang="en", **args)
    calls = len(llm.calls)
    russian = saved(client, "ru")
    assert re.search("[а-я]", russian["summary"])
    assert [c["effect_id"] for c in russian["changes"]] == [c["effect_id"] for c in english["changes"]]
    assert len(llm.calls) == calls
    assert saved(client, "en")["changes"] == english["changes"]
    again = ask(client, lang="ru", **args)
    assert again["remaining_today"] == 3
    translated = saved(client, "en")
    assert not re.search("[а-яё]", json.dumps(translated, ensure_ascii=False), re.I)


def test_pit_limits_survive_language_switch(client, user):
    original = ask(client, adjustment="pitstop", setup={"lr_cold_pressure_psi": 15})
    english = saved(client, "en")
    assert "Outside limits" in english["summary"] and "LR · Cold Air Pressure" in english["summary"]
    assert {c["batch"] for c in english["changes"]} == {"perch"}
    assert [c["delta"] for c in english["changes"]] == [c["delta"] for c in original["changes"]]
    ask(client, adjustment="in_car", setup={"brakeBias": 21.3})
    assert saved(client, "en")["summary"] == "Front Brake Bias is at its limit."


def test_legacy_pit_answer_with_excluded_group_has_no_new_moves():
    from app.advice.presentation import localized_result
    from app.models import Advice

    old = Advice(
        car_id=CAR, class_id="nascar", track_id="daytona", input={"lang": "ru", "adjustment": "pitstop"},
        result={"status": "unknown", "changes": [], "check": "Проверьте зазор под диффузором.",
                "summary": "За пределами диапазона — LF · Cold Air Pressure, RR · Shock Collar Offset"},
    )
    view = localized_result(old, "en")
    assert view["summary"] == "Outside limits — LF · Cold Air Pressure, RR · Shock Collar Offset"
    assert not view["changes"] and old.result["summary"].startswith("За пределами")


def test_english_advice_replaces_mixed_model_prose(client, user, llm):
    llm.select = lambda ids: {"status": "advice", "question": "", "summary": "Oversteer на выходе",
                              "picks": [{"candidate": ids[0], "steps": "1", "why": "", "watch": ""}], "check": "Сравните"}
    answer = ask(client, lang="en", symptom="oversteer", phase="exit")
    assert answer["changes"] and not re.search("[а-яё]", json.dumps(answer, ensure_ascii=False), re.I)
    assert saved(client, "en")["changes"] == answer["changes"]


def test_nextgen_garage_order_and_arb_context():
    c = get_catalog()
    for groups in [c.templates["nascar"], *c.packages.values(), *(
        c.garages[k] for k, car in c.cars.items() if car["category"] == "nascar"
    )]:
        sections = {group["title"]: group["params"] for group in groups}
        assert list(sections) == ["Tires", "Front", "Front ARB", "Left Front", "Right Front", "Left Rear", "Right Rear", "Rear"]
        assert [p["label"] for p in sections["Front ARB"]] == ["Diameter", "ARB Arm", "Link Slack", "Attach"]
        assert [p["label"] for p in sections["Rear"]][-5:] == ["Diff Preload", "Diameter", "ARB Arm", "ARB Preload", "Attach"]
        assert all(p["scope"] == "Rear ARB" for p in sections["Rear"][-4:])
        assert all(p["scope"] == "Front ARB" for p in sections["Front ARB"])
        for corner in ["Left Front", "Right Front", "Left Rear", "Right Rear"]:
            expected = ["Shock Collar Offset", "Spring Rate", "LS Compression", "HS Compression", "HS Comp Slope",
                        "LS Rebound", "HS Rebound", "HS Reb Slope", "Camber"]
            if corner.endswith("Front"):
                expected.append("Caster")
            assert [p["label"].split(" · ")[-1] for p in sections[corner]] == expected + ["Toe-In"]
        assert all(p["id"] != "fuel" for group in groups for p in group["params"])
    params = c.car_params(CAR)
    assert params["arbFrontArm"]["label"] == "Front ARB · ARB Arm"
    assert params["arbRearArm"]["label"] == "Rear ARB · ARB Arm"
    assert params["arbRearArm"]["group"] == "rear"
    for car_id, car in c.cars.items():
        if car["category"] != "nascar":
            assert "fuel" in c.car_params(car_id)
