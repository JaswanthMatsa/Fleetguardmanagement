"""
Study D. Does retrieval find the right section, and does it stay quiet when it should?      python ml/experiments/rag_eval.py

Half of the questions choose the refusal threshold; the other half are scored once.
"""
import json
from pathlib import Path

import numpy as np
from common import ci, r, save
from fleetguard_ml.copilot import MIN_COVERAGE
from fleetguard_ml.language import detect, to_english
from fleetguard_ml.paths import KNOWLEDGE, SEED
from fleetguard_ml.rag.chunk import chunk_fixed, load_knowledge, read_document
from fleetguard_ml.rag.embed import LsaEmbedder
from fleetguard_ml.rag.index import HybridIndex


def score(ranked_sets, gold):
    """ranked_sets: for each question, the sections touched by results 1, 2, 3 ... in order."""
    rows = []
    for ranked, want in zip(ranked_sets, gold):
        pos = [i for i, s in enumerate(ranked) if s & set(want)]
        first = pos[0] if pos else None
        rows.append([first == 0, first is not None and first < 3, first is not None and first < 5, 1 / (first + 1) if first is not None and first < 10 else 0])
    return np.array(rows, float)


def summary(m):
    rng = np.random.default_rng(SEED)
    b = np.array([m[rng.integers(0, len(m), len(m))].mean(0) for _ in range(2000)])
    return {k: r(m[:, i].mean(), 3) for i, k in enumerate(("recall_at_1", "recall_at_3", "recall_at_5", "mrr_at_10"))} | {"recall_at_5_95ci": ci(b[:, 2]), "mrr_at_10_95ci": ci(b[:, 3])}


def hindi(ix, q):
    """The same index, asked in Hindi and Hinglish through the word list in fleetguard_ml/language.py."""
    find = lambda t: ix.search(to_english(t), 10)  # noqa: E731
    out = {"note": q["hindi_note"], "language_detected": r(np.mean([detect(t) == "hi" for t, _ in q["hindi"]] + [detect(t) == "en" for t, _ in q["answerable"]]), 3)}
    for name, qs in (("dev", q["hindi"][0::2]), ("test", q["hindi"][1::2])):
        out[name] = {"questions": len(qs), **summary(score([[{h.chunk.id} for h in find(t)] for t, _ in qs], [g for _, g in qs])), "answered": r(np.mean([max(h.coverage for h in find(t)[:5]) >= MIN_COVERAGE for t, _ in qs]), 3)}
    out["without_word_list_recall_at_5"] = r(np.mean(score([[{h.chunk.id} for h in ix.search(t, 10)] for t, _ in q["hindi"][1::2]], [g for _, g in q["hindi"][1::2]])[:, 2]), 3)
    out["refused_when_it_should"] = r(np.mean([max(h.coverage for h in find(t)[:5]) < MIN_COVERAGE for t in q["hindi_unanswerable"]]), 3)
    return out


def main():
    q = json.loads((Path(__file__).parent / "rag_questions.json").read_text(encoding="utf-8"))
    dev, test = q["answerable"][0::2], q["answerable"][1::2]
    no_dev, no_test = q["unanswerable"][0::2], q["unanswerable"][1::2]
    chunks = load_knowledge(KNOWLEDGE)
    known = {c.id for c in chunks}
    assert all(s in known for _, want in q["answerable"] for s in want), "a question points at a section that does not exist"
    ix = HybridIndex(chunks)

    run = lambda index, mode, qs: [[{h.chunk.id} for h in index.search(t, 10, mode=mode)] for t, _ in qs]  # noqa: E731
    gold = [g for _, g in test]
    plain = HybridIndex(chunks, embedder=LsaEmbedder([c.searchable for c in chunks], use_grams=False))
    per = {"BM25 only": score(run(ix, "bm25", test), gold), "LSA vectors only": score(run(ix, "dense", test), gold), "Hybrid, words only": score(run(plain, "hybrid", test), gold), "Hybrid (served)": score(run(ix, "hybrid", test), gold)}
    methods = [{"method": k, **summary(v)} for k, v in per.items()]

    chunking = [{"chunking": "one section each (served)", "chunks": len(chunks), **summary(per["Hybrid (served)"])}]
    docs = [read_document(p) for p in sorted(KNOWLEDGE.glob("*.md"))]
    for size, over in ((40, 10), (80, 20), (160, 40)):
        pairs = [p for d in docs for p in chunk_fixed(*d, size, over)]
        owner = {c.id: s for c, s in pairs}
        fx = HybridIndex([c for c, _ in pairs])
        chunking.append({"chunking": f"{size}-word windows, {over} overlap", "chunks": len(pairs), **summary(score([[owner[h.chunk.id] for h in fx.search(t, 10)] for t, _ in test], gold))})
    dims = [{"dimensions": d, **{k: v for k, v in summary(score(run(HybridIndex(chunks, dim=d), "dense", dev), [g for _, g in dev])).items() if not k.endswith("ci")}} for d in (8, 16, 32, 48, 64)]

    best = lambda t: max(h.coverage for h in ix.search(t, 5))  # noqa: E731
    yes, no = np.array([best(t) for t, _ in dev]), np.array([best(t) for t in no_dev])
    grid = np.round(np.arange(0.05, 0.9, 0.05), 2)
    chosen = float(grid[np.argmax([(yes >= g).mean() + (no < g).mean() for g in grid])])
    ty, tn = np.array([best(t) for t, _ in test]), np.array([best(t) for t in no_test])
    lat = [ix.search(t, 5) and 0 for t, _ in test]
    import time
    lat = []
    for _ in range(10):
        for t, _ in test:
            s = time.perf_counter(); ix.search(t, 5); lat.append((time.perf_counter() - s) * 1000)
    rep = save("rag", {
        "data": {"documents": len(docs), "chunks": len(chunks), "questions_dev": len(dev), "questions_test": len(test), "unanswerable_dev": len(no_dev), "unanswerable_test": len(no_test), "note": q["note"]},
        "methods": methods, "chunking": chunking, "lsa_dimensions_dev": dims,
        "refusal": {"best_on_dev": chosen, "served": MIN_COVERAGE, "answered_when_it_should": r((ty >= MIN_COVERAGE).mean(), 3), "refused_when_it_should": r((tn < MIN_COVERAGE).mean(), 3)},
        "hindi": hindi(ix, q),
        "latency": {"p50_ms": r(np.percentile(lat, 50), 3), "p95_ms": r(np.percentile(lat, 95), 3)},
        "backend": ix.backend,
        "misses": [{"question": t, "wanted": g, "got": [h.chunk.id for h in ix.search(t, 3)]} for (t, g), row in zip(test, per["Hybrid (served)"]) if not row[1]],
        "limits": ["Small corpus and question set, both written by this project.", "Only retrieval is scored. No LLM key was available, so the wording of LLM answers has not been evaluated."],
    })
    print(json.dumps({k: rep[k] for k in ("methods", "chunking", "lsa_dimensions_dev", "refusal", "latency", "misses")}, indent=1))


if __name__ == "__main__":
    main()
