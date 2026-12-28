"""python -m pytest ml/tests"""
import json
import sys
from pathlib import Path

import httpx
import numpy as np
import pytest

ML = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ML), str(ML / "src")]
from fastapi.testclient import TestClient  # noqa: E402
from fleetguard_ml.aps_features import add_features, engineered_names, HISTOGRAMS  # noqa: E402
from fleetguard_ml.copilot import Copilot, parse_llm  # noqa: E402
from fleetguard_ml.llm import LlmClient  # noqa: E402
from fleetguard_ml.rag import index as rag_index  # noqa: E402
from predict import RiskPredictor, predictor  # noqa: E402
import app as service  # noqa: E402

client = TestClient(service.app)
AWAKE = dict(speed=80, ear=0.32, mar=0.12, steer_rate=2, lat_accel=0.04, session_hours=2, hour_of_day=14, cumulative_strain=0)
ASLEEP = {**AWAKE, "ear": 0.10, "speed": 95}


def fake(handler, **env):
    return LlmClient({"LLM_PROVIDERS": "groq,gemini", **env}, httpx.MockTransport(handler), clock=lambda: 0.0)


def reply(content):
    return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})


def test_risk_rises_when_eyes_close():
    a, b = predictor.predict(AWAKE), predictor.predict(ASLEEP)
    assert predictor.model is not None and a["source"] == "model"
    assert a["risk_level"] == "LOW" and b["risk_level"] in ("HIGH", "CRITICAL")
    assert b["feature_contributions"][0]["feature"] == "ear"
    scores = [predictor.predict({**AWAKE, "ear": e})["risk_probability"] for e in np.linspace(0.05, 0.4, 30)]
    assert all(x >= y for x, y in zip(scores, scores[1:]))


def test_shap_adds_up_to_the_score():
    out = predictor.predict(ASLEEP)
    margin = out["explanation"]["base_value"] + sum(c["impact"] for c in out["feature_contributions"])
    assert abs(1 / (1 + np.exp(-margin)) - out["risk_probability"]) < 0.002


def test_formula_when_model_is_missing(tmp_path):
    out = RiskPredictor(tmp_path / "none.txt").predict(ASLEEP)
    assert out["source"] == "formula" and out["risk_level"] in ("HIGH", "CRITICAL") and out["feature_contributions"][0]["feature"] == "ear"


def test_api_rejects_nonsense():
    assert client.post("/predict", json={"ear": 5}).status_code == 422
    assert client.post("/copilot", json={"question": "x"}).status_code == 422
    assert client.get("/health").json()["status"] == "online"


def test_template_answer_quotes_its_sources():
    out = Copilot(LlmClient({})).ask("The compressor never seems to shut off, what could that mean?")
    assert out["generator"]["mode"] == "template"
    assert any(c["chunk_id"].startswith("MAN-01#") for c in out["citations"])
    text = " ".join(c["snippet"] for c in out["citations"])
    for part in [out["answer"]["summary"], *out["answer"]["actions"]]:
        for s in filter(None, __import__("re").split(r"\s*\[\d+\]\s*", part)):
            assert s in text


def test_refuses_off_topic_questions():
    out = Copilot(LlmClient({})).ask("Who won the cricket world cup in 2011?")
    assert out["generator"]["mode"] == "abstain" and out["citations"] == []


def test_live_records_are_ranked_and_pinned():
    ctx = [{"title": "KA-01 now", "text": "Engine temperature 111 °C at 75 km/h."}, {"title": "MH-12 now", "text": "Idle."}]
    out = Copilot(LlmClient({})).ask("Summarise the state of this truck", ctx, focus="KA-01")
    assert "KA-01 now" in [c["title"] for c in out["citations"]]


def test_llm_answer_with_fake_citation_is_cleaned():
    good = json.dumps({"summary": "Leak likely [1] or not [99].", "root_cause": "", "actions": ["Check lines [1]"], "risk_alert": ""})
    bot = Copilot(fake(lambda r: reply(f"```json\n{good}\n```"), GROQ_API_KEY="k"))
    out = bot.ask("How do I find an air leak in the brakes?")
    assert out["generator"] == {"mode": "llm", "provider": "groq", "model": "openai/gpt-oss-120b"}
    assert "[99]" not in out["answer"]["summary"] and "[1]" in out["answer"]["summary"]
    assert bot.ask("How do I find an air leak in the brakes?")["cached"]
    assert parse_llm('{"summary": "No sources used"}', 3) is None


def test_rate_limit_moves_to_the_next_provider_then_to_the_template():
    seen = []
    def handler(req):
        seen.append(req.url.host)
        return httpx.Response(429, headers={"retry-after": "30"}) if "groq" in req.url.host else reply(json.dumps({"summary": "Ok [1]"}))
    llm = fake(handler, GROQ_API_KEY="a", GEMINI_API_KEY="b")
    assert Copilot(llm).ask("Why is the engine overheating?")["generator"]["provider"] == "gemini"
    Copilot(llm).ask("Why is the engine overheating?")
    assert seen.count("api.groq.com") == 1  # resting, so it is not asked again
    out = Copilot(fake(lambda r: httpx.Response(500), GROQ_API_KEY="secret-key")).ask("Why is the engine overheating?")
    assert out["generator"] == {"mode": "template", "reason": "groq: HTTP 500"} and "secret-key" not in json.dumps(out)


def test_env_file(tmp_path, monkeypatch):
    from fleetguard_ml.env import load_env
    monkeypatch.setenv("FG_SET", "real"); monkeypatch.delenv("FG_NEW", raising=False)
    (tmp_path / ".env").write_text('# note\nFG_SET="file"\nFG_NEW="a b" \nFG_EMPTY=""\n')
    load_env(tmp_path / ".env")
    import os
    assert (os.environ["FG_SET"], os.environ["FG_NEW"], os.environ["FG_EMPTY"]) == ("real", "a b", "")


def test_search_is_the_same_without_faiss(monkeypatch):
    c = Copilot(LlmClient({}))
    a = [h.chunk.id for h in c.index.search("battery is weak in the morning", 5)]
    c.index.faiss = None
    assert a == [h.chunk.id for h in c.index.search("battery is weak in the morning", 5)]


def test_histogram_features_use_only_their_own_row():
    names = [f"{h}_{i:03d}" for h in HISTOGRAMS for i in range(10)]
    x = np.random.default_rng(0).gamma(1, 10, (5, 70)); x[2, 3] = np.nan; x[3, :10] = np.nan
    full = add_features(x, names)
    assert full.shape == (5, 70 + len(engineered_names())) and full[2, 70] == 1 and np.isnan(full[3, 71])
    np.testing.assert_allclose(add_features(x[[2]], names)[0], full[2])


@pytest.mark.skipif(not service.maintenance.available, reason="Scania model not trained")
def test_maintenance_says_it_is_a_replay():
    out = client.get("/maintenance/KA-01-EQ-9821").json()
    assert 0 <= out["failure_score"] <= 1 and "not data from this vehicle" in out["replay"]["note"]
    assert out == client.get("/maintenance/KA-01-EQ-9821").json()


def test_daily_limit_stops_before_the_free_quota_does():
    calls = []
    llm = fake(lambda r: calls.append(1) or reply("hello"), GROQ_API_KEY="k", LLM_DAILY_LIMIT="2")
    assert [llm.chat([])[1] for _ in range(3)] == [None, None, "daily limit reached"]
    assert len(calls) == 2
