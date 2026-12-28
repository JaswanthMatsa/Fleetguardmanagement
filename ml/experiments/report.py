"""Writes docs/EXPERIMENTAL_RESULTS.md from the result files, so no number is ever typed by hand."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RES = Path(__file__).parent / "results"
load = lambda n: json.loads((RES / f"{n}.json").read_text()) if (RES / f"{n}.json").exists() else None  # noqa: E731
f3 = lambda v: "n/a" if v is None else f"{v:.3f}"  # noqa: E731
rng = lambda c: "n/a" if not c else f"{c[0]:.3f} to {c[1]:.3f}"  # noqa: E731


def table(head, rows):
    return "\n".join(["| " + " | ".join(head) + " |", "|" + "---|" * len(head), *("| " + " | ".join(str(c) for c in r) + " |" for r in rows)])


def cm(c):
    return f"{c['tn']} / {c['fp']} / {c['fn']} / {c['tp']}"


def models(rows, extra=()):
    head = ["Model", "ROC AUC", "95% interval", "PR AUC", "Precision", "Recall", "F1", "MCC", "Brier", "TN / FP / FN / TP", *[h for h, _ in extra]]
    return table(head, [[m["model"], f3(m["roc_auc"]), rng(m["roc_auc_95ci"]), f3(m["pr_auc"]), f3(m["precision"]), f3(m["recall"]), f3(m["f1"]), f3(m["mcc"]), f3(m["brier"]), cm(m["confusion"]), *[g(m) for _, g in extra]] for m in rows])


def bullets(items):
    return "\n".join(f"- {i}" for i in items)


risk, blinks, aps, rag = map(load, ("risk_simulation", "drowsiness", "maintenance_aps", "rag"))
out = ["""# Experimental results

This file is written by `ml/experiments/report.py` from the JSON files in `ml/experiments/results/`. Do not edit it by hand. To repeat everything: `pip install -r ml/requirements-train.txt`, then `python ml/experiments/run_all.py`. Every script uses seed 42.

## Read this first

| Study | Question | Data | What it can support in a paper |
|---|---|---|---|
| A | Can the live risk model recover a known risk function? | **Simulated** | A method check. Not evidence about crashes. |
| B | Can blinks reveal drowsiness in a person never seen before? | **Real**, 58 people (UTA-RLDD) | A real result, with a known confound that the controls expose. |
| C | Can sensors predict air pressure system failure? | **Real**, 76,000 truck records (Scania, UCI) | A real benchmark with a published test set and cost rule. |
| D | Does retrieval find the right passage, and refuse when it should? | 74 questions written by this project | A small internal check. Outside users would score lower. |
"""]
out.append("""## System

```text
telemetry, camera, wrist band
        |
        v
 rule-based safety engine  ->  alerts (never wait for a model)
        |
        +--> LightGBM risk score  ->  exact TreeSHAP per reading          (study A)
        +--> LightGBM failure score on replayed Scania records + TreeSHAP (study C)
        +--> live records as short documents ---+
 manuals, rules, procedures, incident examples --+-> BM25 + LSA vectors in FAISS -> rank fusion -> refusal gate (study D)
                                                          |
                                                          v
                                        LLM (Groq, Gemini or OpenRouter), or quoted template
                                                          |
                                                          v
                                        citation check -> answer with sources and scores
```

- **Why LightGBM:** it handles missing sensors by itself, scores one row in under a millisecond, and gives exact Shapley values without the `shap` package at run time.
- **Why LSA vectors and not a neural embedder:** the free server has 512 MB. LSA is fitted on the knowledge base at start-up and needs only NumPy. The cost is weaker handling of paraphrases, which study D makes visible.
""")

if risk:
    d, o = risk["data"], risk["oracle"]
    s = risk["models"][-1]
    out.append(f"""## Study A: the live risk score

**Data.** {d['rows']:,} simulated drivers with nine inputs. Labels are coin flips whose odds come from a hand-set formula (`ml/fleetguard_ml/risk_features.py`). Split: {d['split']['train']:,} training, {d['split']['validation']:,} validation, {d['split']['test']:,} test.

**Method.** Random search over {risk['tuning']['monotone']['configs_tried']} settings with five-fold cross-validation on the training part. The decision threshold maximises F1 on the validation part. The test part is scored once. The served model is constrained so that risk can never fall when the eyes close, or when speed, yawning, steering, cornering, hours or past events rise.

{models(risk['models'], [("RMSE to truth", lambda m: f3(m['rmse_to_truth'])), ("MAE to truth", lambda m: f3(m['mae_to_truth'])), ("p50 / p95 ms", lambda m: f"{m['latency']['p50_ms']:.2f} / {m['latency']['p95_ms']:.2f}")])}

The true probabilities themselves score **{o['roc_auc']:.3f}** AUC. That is the ceiling, because the labels are random draws. The served model reaches {s['roc_auc']:.3f}. RMSE and MAE compare each prediction with the row's true probability, which is only possible because the data is simulated.

**Effect of the monotone constraint.** Without it, closing the eyes lowers the score somewhere for {risk['monotonicity']['unconstrained'] * 100:.1f}% of 500 test drivers. With it, for {risk['monotonicity']['monotone'] * 100:.1f}%. Accuracy does not suffer.

**Ablation: remove one input and retrain**

{table(["Removed", "ROC AUC", "Change"], [[a['removed'], f3(a['roc_auc']), f"{a['change']:+.4f}"] for a in risk['ablation_drop_one']])}

**Explanations.** Mean absolute SHAP value on the test part, in log-odds. `engine_temp` has no effect in the simulation, so it acts as a negative control.

{table(["Input", "Mean absolute SHAP"], [[g['feature'], f3(g['mean_abs_shap'])] for g in risk['global_shap']])}

**Limits**

{bullets(risk['limits'])}
""")

if blinks:
    d, names = blinks["data"], {"drowsy_vs_alert": "Drowsy against alert", "low_vigilance_vs_alert": "Low vigilance against alert (control)", "drowsy_vs_low_vigilance": "Drowsy against low vigilance (control)"}
    sev = blinks["severity_regression"]
    out.append(f"""## Study B: drowsiness from blinks

**Data.** Blink measurements that the authors of UTA-RLDD publish with their code ({d['licence']}, commit `{d['source_commit'][:10]}`): {d['people']} people, {d['windows']:,} windows of 30 blinks, each blink with frequency, amplitude, duration and opening speed relative to that person's own baseline. Cite {d['cite']}

**Method.** {blinks['protocol'][0].upper() + blinks['protocol'][1:]}. Features are the average, spread, 10th and 90th percentile, slope, and late-minus-early change of each signal. Every video has the same weight. Scores are averaged per video. Intervals resample people, not windows.
""")
    for k, title in names.items():
        rows = blinks["tasks"][k]
        out.append(f"### {title}\n\n{models(rows, [('Tuned LightGBM minus this, AUC 95%', lambda m: rng(m.get('lightgbm_minus_this_auc_95ci')))])}\n")
    main, forest = blinks["tasks"]["drowsy_vs_alert"][-1], blinks["tasks"]["drowsy_vs_alert"][2]
    hard = blinks["tasks"]["drowsy_vs_low_vigilance"]
    best_hard = max(hard, key=lambda m: m["roc_auc"])
    out.append(f"""### What this means

- Learned models clearly beat the single blink-length rule in the first two tasks.
- Tuned LightGBM ({main['roc_auc']:.3f}) does **not** beat a random forest ({forest['roc_auc']:.3f}) or logistic regression with any certainty: those intervals include zero.
- The personal baseline comes from the alert video. A model can therefore score well by noticing a different recording. The last task has no such shortcut, and there tuned LightGBM falls to {hard[-1]['roc_auc']:.3f} ({rng(hard[-1]['roc_auc_95ci'])}). The best model there is {best_hard['model'].lower()} at {best_hard['roc_auc']:.3f}.
- **Do not report {main['roc_auc']:.2f} as drowsiness accuracy without the controls.** FleetGuard shows this model but never lets it raise an alert.

**Severity as a number** ({sev['scale']}): RMSE {sev['lightgbm']['rmse']} and MAE {sev['lightgbm']['mae']} for LightGBM, against {sev['mean_predictor']['rmse']} and {sev['mean_predictor']['mae']} for always guessing the average.

**Ablation, drowsy against alert, tuned again for each row**

{table(["Features", "Count", "ROC AUC", "95% interval", "F1"], [[a['features'], a['count'], f3(a['roc_auc']), rng(a['roc_auc_95ci']), f3(a['f1'])] for a in blinks['ablation']])}

**Strongest features by mean absolute SHAP value** (fitted on everyone, for description only)

{table(["Feature", "Mean absolute SHAP"], [[g['feature'], f3(g['mean_abs_shap'])] for g in blinks['global_shap'][:8]])}

**Limits**

{bullets(blinks['limits'])}
""")

if aps:
    d, t, s = aps["data"], aps["tuning"], aps["models"][-1]
    others = [m for m in aps["models"][:-1]]
    beats = [m["model"] for m in others if m.get("extra_cost_vs_served_95ci") and m["extra_cost_vs_served_95ci"][0] > 0]
    unclear = [m["model"] for m in others if m["model"] not in beats]
    out.append(f"""## Study C: air pressure system failure

**Data.** {d['name']} (UCI repository, id 421, <{d['source']}>). {d['train_rows']:,} training trucks with {d['train_failures']:,} failures and {d['test_rows']:,} test trucks with {d['test_failures']} failures. {d['sensors']} anonymised sensor values, {d['missing_share'] * 100:.1f}% of them missing.

**Method.** {aps['protocol'][0].upper() + aps['protocol'][1:]}. {t['configs_tried']} settings were tried, and cross-validated cost ranged from {t['cv_cost_range'][0]:,} to {t['cv_cost_range'][1]:,}. Added features: the number of silent sensors, and the total, average position, spread and top share of each of the seven histograms. Cost follows Scania's rule: {aps['cost_rule']['needless_check']} for a needless check, {aps['cost_rule']['missed_failure']} for a missed failure.

{models(aps['models'], [("Test cost", lambda m: f"{m['test_cost']:,}"), ("Cost 95%", lambda m: f"{m['test_cost_95ci'][0]:,.0f} to {m['test_cost_95ci'][1]:,.0f}"), ("Extra cost against served, 95%", lambda m: f"{m['extra_cost_vs_served_95ci'][0]:,.0f} to {m['extra_cost_vs_served_95ci'][1]:,.0f}" if m.get('extra_cost_vs_served_95ci') else 'n/a'), ("p50 / p95 ms", lambda m: f"{m['latency']['p50_ms']:.2f} / {m['latency']['p95_ms']:.2f}")])}

The served model costs {s['test_cost']:,} on the test set. It is reliably cheaper than: {', '.join(beats) or 'none of the others'}. The difference is not settled against: {', '.join(unclear) or 'none'}.

**Ablation**

{table(["Variant", "Cross-validated cost", "Test cost", "ROC AUC"], [[a['variant'], f"{a['cv_cost']:,}", f"{a['test_cost']:,}", f"{a['roc_auc']:.4f}"] for a in aps['ablation']])}

**Strongest features by mean absolute SHAP value**

{table(["Feature", "Meaning", "Mean absolute SHAP"], [[g['feature'], g['label'], f3(g['mean_abs_shap'])] for g in aps['global_shap'][:10]])}

**Limits**

{bullets(aps['limits'])}
""")
else:
    out.append("""## Study C: air pressure system failure

**Not run yet.** The code is complete and was tested on made-up data with the same layout, but the dataset could not be downloaded where this report was made. Run `python ml/experiments/maintenance_aps.py` on a machine that can reach `archive.ics.uci.edu`, then `python ml/experiments/report.py`. No Scania result is claimed until then.
""")

if rag:
    d, g = rag["data"], rag["refusal"]
    out.append(f"""## Study D: retrieval

**Data.** {d['documents']} documents cut into {d['chunks']} passages, one per section. {d['questions_dev']} questions and {d['unanswerable_dev']} off-topic ones set the refusal threshold; {d['questions_test']} and {d['unanswerable_test']} others give the numbers below. {d['note']}

{table(["Method", "Recall@1", "Recall@3", "Recall@5", "95% interval", "MRR@10", "95% interval"], [[m['method'], f3(m['recall_at_1']), f3(m['recall_at_3']), f3(m['recall_at_5']), rng(m['recall_at_5_95ci']), f3(m['mrr_at_10']), rng(m['mrr_at_10_95ci'])] for m in rag['methods']])}

The intervals overlap almost completely. **Hybrid search is not shown to be better than plain BM25 on this set.** It is served because it can match related wording as well as exact terms, which is a design choice and not a measured gain.

**Chunking**

{table(["Chunks", "Count", "Recall@5", "MRR@10"], [[c['chunking'], c['chunks'], f3(c['recall_at_5']), f3(c['mrr_at_10'])] for c in rag['chunking']])}

Bigger windows reach a higher Recall@5 partly because each one covers more sections, so there are fewer to choose from.

**Vector size, on the tuning questions**

{table(["Dimensions", "Recall@1", "Recall@5", "MRR@10"], [[c['dimensions'], f3(c['recall_at_1']), f3(c['recall_at_5']), f3(c['mrr_at_10'])] for c in rag['lsa_dimensions_dev']])}

**Refusal.** With the threshold at {g['served']}, {g['answered_when_it_should'] * 100:.0f}% of real questions were answered and {g['refused_when_it_should'] * 100:.0f}% of off-topic questions were refused. One search takes {rag['latency']['p50_ms']:.2f} ms (95% under {rag['latency']['p95_ms']:.2f} ms), using {rag['backend']}.

**Misses in the top 3**

{table(["Question", "Wanted", "Got first"], [[m['question'], m['wanted'][0], m['got'][0]] for m in rag['misses']])}

**Limits**

{bullets(rag['limits'])}
""")

out.append("""## What is still missing for a journal paper

1. **Real accident or near-miss outcomes** for the live risk score. Until then, study A is a method check only.
2. **Drowsiness while driving**, with a baseline taken from a separate recording, to remove the confound in study B.
3. **Outside questions and a second annotator** for study D, and a rating of answer quality with a real LLM key (faithfulness, usefulness).
4. **Tests of the alert rules with drivers**, with ethics approval. The safety engine's limits are starting points.
""")
path = ROOT / "docs" / "EXPERIMENTAL_RESULTS.md"
path.parent.mkdir(exist_ok=True)
path.write_text("\n".join(out))
print(f"wrote {path}")
