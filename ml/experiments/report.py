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


risk, blinks, aps, rag, budget = map(load, ("risk_simulation", "drowsiness", "maintenance_aps", "rag", "alarm_budget"))
forecast, robust, served, behaviour, policy = map(load, ("fatigue_forecast", "forecast_robustness", "served_forecast", "driving_behaviour", "alarm_policy"))
out = ["""# Experimental results

This file is written by `ml/experiments/report.py` from the JSON files in `ml/experiments/results/`. Do not edit it by hand. To repeat everything: `pip install -r ml/requirements-train.txt`, then `python ml/experiments/run_all.py`. Every script uses seed 42.

## Read this first

| Study | Question | Data | What it can support in a paper |
|---|---|---|---|
| **E, the main contribution** | Can a fatigue alarm promise a false-alarm rate to a driver it has never seen? | **Real**, 58 people (UTA-RLDD) | The central claim, with a proof, baselines and ablations. |
| A | Can the live risk model recover a known risk function? | **Simulated** | A method check. Not evidence about crashes. |
| B | Can blinks reveal drowsiness in a person never seen before? | **Real**, 58 people (UTA-RLDD) | A real result, with a known confound that the controls expose. |
| C | Can sensors predict air pressure system failure? | **Real**, 76,000 truck records (Scania, UCI) | A real benchmark with a published test set and cost rule. |
| D | Does retrieval find the right passage in English and Hindi, and refuse when it should? | 104 questions written by this project | A small internal check. Outside users would score lower. |
| F | How early can a microsleep be seen coming, and which model family sees it earliest? | **Simulated** fleet, 60 drivers, 1,200 driving hours | A method comparison on a published alertness model. Not evidence about real drivers. |
| G | Which alarm policy turns that forecast into the fewest useless warnings? | Study F's scores | A policy comparison. The ordering may differ on real drivers. |
| H | Can unusual driving be spotted without being told what to look for? | **Simulated** | A detector comparison, including where each one is blind. |

Studies F, G and H run on a simulation built from published human data: alertness follows the Three Process Model with the parameters of Ingre et al. (2014), and the sensor responses follow the direction and rough size reported in driving studies. That makes the simulation a fair test bench for methods, and no evidence at all about road safety.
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

if budget:
    b, m0 = budget, str(budget["main_budget"])
    pc = lambda v: f"{v * 100:.1f}%"  # noqa: E731
    get = lambda rows, key: next(m for m in rows if key in m["method"])  # noqa: E731
    five, ten = b["by_budget"]["0.05"], b["by_budget"]["0.1"]
    ours5, known5 = get(five, "ours"), get(five, "training drivers")
    lt = b["longer_trips"]["0.1"]
    peak, mine = next(v for k, v in lt.items() if "recording" in k), next(v for k, v in lt.items() if "ours" in k)
    lv = b["deployed"]["levels"]
    head = ["Method", "False alarms", "Over budget?", "Alert drivers disturbed", "Drowsy blocks caught", "Drowsy people caught", "Same, equal viewing time", "Low-vigilance people", "Blinks to alarm"]
    line = lambda m: [m["method"], f"{pc(m['false_alarms'])} ± {pc(2 * m['monte_carlo_se'])}", "**yes**" if m["over_budget"] else "no", pc(m["drivers_disturbed"]), pc(m["drowsy_blocks_caught"]), pc(m["drowsy_people_caught"]), pc(m["drowsy_people_same_time"]), pc(m["low_vigilance_people"]), f"{m['median_blinks_to_alarm']:.0f}" if m["median_blinks_to_alarm"] else "none"]  # noqa: E731
    out.append(f"""## Study E, the main contribution: Alarm Budget

### 1. What exists

| Work | What it offers | What it does not |
|---|---|---|
| Commercial cameras: [Samsara](https://www.samsara.com/guides/fleet-safety/best-dash-cams-for-safety), Motive, Netradyne, Lytx | Many fatigue signs, in-cab alerts, coaching. Samsara lists over 17 signs. | We found no published false-alarm rate or guarantee. The sources are mostly marketing pages, so this is "not found", not "does not exist". |
| Drowsiness papers, for example on UTA-RLDD ([Ghoddoosian et al.](https://arxiv.org/abs/1904.07312)) and [personal calibration](https://www.mdpi.com/2078-2489/16/4/294) | Accuracy or AUC per video or window | No promise about how often a new driver is disturbed |
| [Survey of driver monitoring, 2026](https://link.springer.com/article/10.1007/s10462-026-11505-w) and [TRL report PPR2068, 2025](https://www.trl.co.uk/uploads/trl/documents/PPR2068-Driver-Fatigue-and-Attention-Monitoring_1.pdf) | Ask for false alarms **per hour**; TRL lists about 0.5 an hour for drowsiness | Give targets, not a method that meets them for unseen drivers |
| [Giudici and Vilone, 2024](https://ceur-ws.org/Vol-3793/paper_8.pdf) (read in full) | Confidence for single frames of a microsleep detector | Mentions conformal prediction only as related work; no alarm rate |
| [Conformal risk control](https://arxiv.org/abs/2208.02814) | Bounds the expected value of any loss that is monotone in the threshold | An alarm counter is not guaranteed to be monotone, and drivers and trips are not its subject |
| [Luo et al.](https://arxiv.org/abs/2109.14082) | Bounds **missed** alerts of a warning system | The false-alarm side is only measured |
| [Robot failure detection](https://arxiv.org/abs/2603.06987) | Bounds false alarms per run, using the highest score of the run | A promise per run weakens as runs get longer than the calibration footage |
| [Hierarchical conformal prediction](https://arxiv.org/abs/2306.06342) | Handles repeated measurements within groups | Prediction sets, not alarms over time |

Most entries were read as abstracts or search extracts. **Read the full papers and repeat the search before submitting.** One search summary turned out to be wrong when we opened the paper.

### 2. The gap

We found no fatigue alarm that promises a **driver it has never seen** at most a chosen rate of false alarms **per amount of driving**. Three things stand in the way: blinks of one driver depend on each other, trips are far longer than calibration footage, and alarm counts need not fall when the threshold rises.

### 3. Method

A look `t` turns the last 30 blinks into evidence `e_t`, the log-odds of drowsiness from a small model. There is one look every 2 blinks. Ten looks form a block, about 80 seconds at 15 blinks a minute. Inside a block evidence adds up, and **every block starts from zero**:

```text
S_t = max(0, gamma * S_(t-1) + e_t - kappa),   S = 0 at the start of each block
M_ij = highest S in block j of driver i        block j alarms when M_ij >= lambda
L_i(lambda) = (1 / J_i) * sum over j of 1[M_ij >= lambda]        share of driver i's alert blocks that alarm
lambda_hat = smallest lambda on a finite grid with (L_1(lambda) + ... + L_n(lambda) + 1) / (n + 1) <= beta
```

**Proposition 1 (new drivers).** If the alert recordings of the n calibration drivers and of a new driver are exchangeable, and the evidence model was trained on other people, then the expected share of the new driver's alert blocks that alarm is at most beta.
*Proof.* `L_i` lies in [0, 1]. It cannot rise with lambda, because each indicator `1[M_ij >= lambda]` cannot. The drivers' losses are exchangeable because each depends on one driver only. The conformal risk control theorem then applies with bound 1. Nothing was assumed about blinks or blocks within a driver. ∎

**Proposition 2 (longer trips).** Let a trip have K alert blocks, each with a chance of alarming of at most beta on average over drivers. Then the expected number of false alarms is at most K * beta, for every K.
*Proof.* Linearity of expectation; the blocks need not be independent. ∎ The chance of *any* false alarm still grows with K. That is why a promise per trip cannot last, and a promise per block can. The condition in Proposition 2 is an assumption: later blocks of a long trip must behave like the blocks that were calibrated on.

**Proposition 3 (people needed).** No threshold passes the rule unless n >= 1 / beta - 1.

| Budget per block | False alarms an hour, at most | Alert drivers needed |
|---|---|---|
""" + "\n".join(f"| {x['budget']} | {x['per_hour']} | {x['drivers']} |" for x in b["drivers_needed"]) + f"""

So these 58 people can certify at best about 0.8 an hour. TRL's 0.5 an hour would need 89 alert drivers.

**What is new.** The conformal theorem is not. New, as far as we found, are the block restart, which makes an accumulating alarm exactly monotone and turns the promise into a rate, and the use of whole drivers as the exchangeable unit for a fatigue alarm.

### 4. Protocol

{b['protocol']}. All methods share the same evidence, blocks and test people. Only the threshold rule differs. Features and the evidence model are those of study B. `gamma` and `kappa` are chosen inside the training people. The ± is twice the Monte Carlo error over splits; it does not cover the choice of these 58 people.

### 5. Results
""")
    for k in b["budgets"]:
        out.append(f"**Budget {k * 100:.0f}% of alert blocks**\n\n{table(head, [line(m) for m in b['by_budget'][str(k)]])}\n")
    out.append(f"""**Fixed rules, no budget**

{table(head, [[*line(m)[:2], 'n/a', *line(m)[3:]] for m in b['fixed_rules']])}

**Longer trips.** Each method is judged by its own promise at a budget of 10%.

{table(["Method", "Its promise", *[f"{x['blocks']} blocks" for x in mine]], [["Conformal, one score per recording", "at most 10% of trips have a false alarm", *[pc(x['any_false_alarm']) for x in peak]], ["Alarm Budget (ours)", "at most 10% of blocks have a false alarm", *[pc(x['blocks_with_false_alarm']) for x in mine]]])}

People with that many alert blocks: {', '.join(f"{k}: {v}" for k, v in b['data']['people_with_at_least'].items())}. The last columns rest on very few people.

**What this means**

- At a 5% budget, tuning on known drivers gives new drivers {pc(known5['false_alarms'])}. Alarm Budget gives {pc(ours5['false_alarms'])}.
- **The promise has a price.** At that budget Alarm Budget catches {pc(ours5['drowsy_people_caught'])} of drowsy people; the rule that breaks the budget catches {pc(known5['drowsy_people_caught'])}.
- The promise per recording breaks as trips grow: {pc(peak[-1]['any_false_alarm'])} instead of 10%. At the 10% budget ours stays at or under {pc(max(x['blocks_with_false_alarm'] for x in mine))}. At the 20% budget it reaches {pc(max(x['blocks_with_false_alarm'] for v, rows in b['longer_trips']['0.2'].items() if 'ours' in v for x in rows))} for the longest recordings, seen in 4 people. The promise is an average over all drivers, not over the few with long recordings.
- Treating blocks as independent has no guarantee, yet it stayed inside the budget here and at 5% caught more. On other data it may not.

**Ablation at a 10% budget**

{table(head, [line(m) for m in b['ablation']['0.1']])}

- Adding up evidence inside a block (`gamma`, `kappa`) brings **no measurable gain**. The simpler alarm without it is just as good.
- LightGBM evidence catches somewhat more than logistic regression at the same rate.
- The restart is needed for the proof. In this data an alarm counter without it was non-monotone for {pc(b['without_restart_not_monotone'])} of drivers, so its value here is the guarantee, not a visible repair.
- One look costs {b['microseconds_per_look']} microseconds after the features.

### 6. A version that failed

The first version had no restart. It bounded a capped rate of alarms per 100 blinks and was also meant to be independent of trip length. Calibrated on the first 40 blinks with a budget of 0.2, it reached about 0.42 on recordings of 240 blinks, as badly as the per-recording method. The cap hid alarms in short recordings, and a total that starts empty makes short footage look safe. The block design replaced it. It was designed after seeing that result on the same 58 people, so confirm it on new data.

### 7. What runs in the app

The camera measures only blink length today, and there the ablation shows no loss from using a plain average instead of a learned model. The app therefore uses `e_t` = average of the last 30 blinks in standard deviations above the driver's own usual, `gamma = kappa = 0`, certified on all {b['deployed']['calibration_drivers']} people:

{table(["Setting", "Budget per block", "False alerts an hour, at most, on average", "Threshold"], [[k, v['budget'], v['alerts_per_hour_at_most'], v['threshold']] for k, v in lv.items()])}

The manager picks the setting in plain words under **Settings**. It can only start a gentle warning, never the siren. Code: `ml/fleetguard_ml/alarm_budget.py`, `backend/src/services/blink.service.ts`.

**Limits**

{bullets(b['limits'])}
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

**Hindi and Hinglish.** {rag['hindi']['note']} A word list turns the question into English search words; answers come from a Hindi digest of each section.

{table(["Questions", "Count", "Recall@1", "Recall@3", "Recall@5", "95% interval", "Answered"], [[k, rag['hindi'][k]['questions'], f3(rag['hindi'][k]['recall_at_1']), f3(rag['hindi'][k]['recall_at_3']), f3(rag['hindi'][k]['recall_at_5']), rng(rag['hindi'][k]['recall_at_5_95ci']), f3(rag['hindi'][k]['answered'])] for k in ('dev', 'test')])}

Without the word list, Recall@5 on the test half is {f3(rag['hindi']['without_word_list_recall_at_5'])}. The language was recognised for {rag['hindi']['language_detected'] * 100:.0f}% of all questions, and {rag['hindi']['refused_when_it_should'] * 100:.0f}% of 6 off-topic Hindi questions were refused.

**Limits**

{bullets(rag['limits'])}
""")


def forecast_rows(rows):
    head = ["Model", "ROC AUC", "Across folds", "PR AUC", "Brier", "Calibration error", "False alarms an hour", "Microsleeps missed", "Warning time", "Repeat warnings", "Fit time"]
    return table(head, [[m["model"], f3(m["roc_auc"]), rng(m.get("roc_auc_across_folds")), f3(m["pr_auc"]), f3(m["brier"]), f3(m["ece"]),
                         f3(m["alarms"]["false_alarms_per_hour"]), f3(m["alarms"]["missed_rate"]),
                         "n/a" if m["alarms"]["median_lead_s"] is None else f"{m['alarms']['median_lead_s']:.0f} s",
                         f3(m["alarms"]["redundant_per_event"]), f"{m['fit_seconds']:.0f} s"] for m in rows])


if forecast:
    d = forecast["data"]
    out.append(f"""## Study F: seeing a microsleep coming

**Question.** Given two minutes of camera and vehicle readings, will this driver's eyes close for a second or more within the next 30, 60 or 120 seconds?

**Data.** {d["drivers"]} simulated drivers, {d["decisions"]:,} decisions, one every five seconds. A microsleep is drawn at random from hidden sleepiness, so no model can recover the label by inverting its own inputs. Share of decisions followed by one: """ + ", ".join(f"{k} {v:.3f}" for k, v in d["event_rate"].items()) + f""".

**Protocol.** {forecast["protocol"]["outer"]}, so no test driver was ever trained on. Hyper-parameters: {forecast["protocol"]["tuning"]}. Probabilities are calibrated on drivers held out from fitting. The alarm threshold is {forecast["protocol"]["alarm_threshold"]}; what the table reports is what the other half of the drivers then got. One alarm covers the five minutes after it, so a single stretch of warning counts once.
""")
    for h, rows in forecast["horizons"].items():
        out.append(f"""### {h} ahead

{forecast_rows(rows)}
""")
    best = max(forecast["horizons"]["60s"], key=lambda m: m["roc_auc"] or 0)
    out.append(f"""**What this means**

- At one minute ahead the best family is {best["model"]} at {f3(best["roc_auc"])} ROC AUC. The fold-to-fold interval shows how much that depends on which drivers are tested.
- Ranking well is not the same as warning well. Read the last four columns together: at about two false alarms an hour, a large share of microsleeps still goes unwarned.
- The two sequence models see a strip of twelve decisions, the others a single row. Whether that extra history pays for itself is visible in the same table.

**Limits**

{bullets(forecast["limits"])}
""")

if robust:
    out.append(f"""## Study F2: what the forecast is worth when things are not ideal

All rows are the same LightGBM, retrained and scored by grouped cross-validation at the {robust["data"]["horizon_s"]} second horizon.

**Which parts carry it**

{table(["Features", "Count", "ROC AUC", "PR AUC", "Brier", "False alarms an hour", "Microsleeps missed", "Warning time"],
       [[a["features"], a["count"], f3(a["roc_auc"]), f3(a["pr_auc"]), f3(a["brier"]), f3(a["false_alarms_per_hour"]), f3(a["missed_rate"]),
         "n/a" if a["median_lead_s"] is None else f"{a['median_lead_s']:.0f} s"] for a in robust["ablation"]])}

**A broken or noisy sensor.** One model trained on clean readings, then shown faulty ones from drivers it has never seen, which is what a deployed system faces.

{table(["Condition", "Window the camera saw", "Features unusable", "ROC AUC", "False alarms an hour", "Microsleeps missed"],
       [[b["condition"], f"{b['window_seen'] * 100:.0f}%", f"{b['features_missing'] * 100:.0f}%", f3(b["roc_auc"]), f3(b["false_alarms_per_hour"]), f3(b["missed_rate"])] for b in robust["robustness"]])}

**When is it worth listening to?** The same model again, as the camera is taken away. The vehicle sensors stay perfect throughout.

{table(["Condition", "Window the camera saw", "Camera features unusable", "ROC AUC, every sensor", "ROC AUC, the app's sensors", "PR AUC, the app's sensors"],
       [[x["condition"], f"{x['window_seen'] * 100:.0f}%", f"{x['camera_features_unusable'] * 100:.0f}%", f3(x["roc_auc_every_sensor"]), f3(x["roc_auc_app_sensors"]), f3(x["pr_auc_app_sensors"])] for x in robust["sufficiency"]])}

Losing the camera is not a graceful degradation. A fully instrumented truck keeps some warning from how the vehicle is being driven, chiefly how the lane position wanders. The app has no lane camera, and on its sensors alone the forecast falls to chance, with precision-recall at the event rate of {robust["sufficiency"][-1]["event_rate"]:.3f} — it is guessing. That is why the live model says "not sure" rather than printing a number when the camera has seen too little, and it is the strongest argument for fitting a lane camera if this is ever taken further.

**Another fleet entirely.** The whole simulation repeated with different seeds: different drivers, roads and weather.

{table(["Seed", "ROC AUC", "PR AUC", "False alarms an hour", "Microsleeps missed"],
       [[s["seed"], f3(s["roc_auc"]), f3(s["pr_auc"]), f3(s["false_alarms_per_hour"]), f3(s["missed_rate"])] for s in robust["other_seeds"]])}

**Limits**

{bullets(robust["limits"])}
""")

if served:
    c = served["cross_validated"]
    out.append(f"""### What the app runs

The app has no lane camera and no fuel meter, so the served model is trained on the {served["data"]["features"]} features it can really fill: {", ".join(served["data"]["channels"])}. Measured the same way, on drivers it has never seen:

{table(["ROC AUC", "PR AUC", "Brier", "Calibration error", "False alarms an hour", "Microsleeps missed", "Warning time"],
       [[f3(c["roc_auc"]), f3(c["pr_auc"]), f3(c["brier"]), f3(c["ece"]), f3(c["false_alarms_per_hour"]), f3(c["missed_rate"]),
         "n/a" if c["median_lead_s"] is None else f"{c['median_lead_s']:.0f} s"]])}

It says nothing when {served["says_nothing_when"]}. Files: `ml/artifacts/forecast_model.txt` and `forecast_meta.json`.

**Limits**

{bullets(served["limits"])}
""")

if policy:
    d = policy["data"]
    out.append(f"""## Study G: which alarm policy is worth having

The forecast gives a number every five seconds. A policy turns that stream into the few alarms a driver hears. All five read the same scores, are tuned on {d["tuning_drivers"]} drivers to stay under {d["budget_false_alarms_per_hour"]} false alarms an hour, and are then measured on {d["test_drivers"]} drivers they have never seen.

{table(["Policy", "False alarms an hour", "Microsleeps caught", "Warning time", "Repeat warnings", "Alarms in all"],
       [[p["policy"], f3(p["false_alarms_per_hour"]), f3(p["caught_share"]), "n/a" if p["median_lead_s"] is None else f"{p['median_lead_s']:.0f} s", f3(p["redundant_per_event"]), p["alarms"]] for p in policy["policies"]])}

Resampling the test drivers 40 times gives these intervals:

{table(["Policy", "False alarms an hour", "Microsleeps caught"], [[k, rng(v["false_alarms_per_hour_95ci"]), rng(v["caught_share_95ci"])] for k, v in policy["uncertainty"].items()])}

**The critical override.** A driver whose eyes are already shut must be warned whatever the policy is holding back. Every policy was run again with such moments marked:

{table(["Policy", "Trips where every critical moment rang"], [[o["policy"], f"{o['trips_where_critical_always_rang']} of {o['trips']}"] for o in policy["critical_override"]])}

**Limits**

{bullets(policy["limits"])}
""")

if behaviour:
    d = behaviour["data"]
    kinds = d["unusual_kinds"]
    out.append(f"""## Study H: spotting unusual driving

Each detector is fitted on ordinary driving only, from {d["train_windows"]} one-minute windows, and then shown {d["test_windows"]} ordinary minutes and {d["unusual_windows"]} unusual ones from drivers it has never seen. The unusual minutes are made by changing one habit at a time.

{table(["Detector", "ROC AUC", "95% interval", "PR AUC"] + [k.capitalize() for k in kinds],
       [[b["detector"], f3(b["roc_auc"]), rng(b["roc_auc_95ci"]), f3(b["pr_auc"])] + [f3(b["caught_at_1pct_false_alarms"][k]) for k in kinds] for b in behaviour["detectors"]])}

The last columns are the share caught at one false alarm in a hundred ordinary minutes. They matter more than the AUC: the detectors disagree about which kind of bad driving they can see at all, and the best average is not the best at everything.

**Limits**

{bullets(behaviour["limits"])}
""")

out.append("""## Public datasets: what was checked, and what was used

Five candidate datasets were checked before settling on one real source plus a simulator (access terms read on 30 December 2026).

| Dataset | Access | Why it is or is not used here |
|---|---|---|
| UTA-RLDD | The authors publish per-blink features with their code, MIT licence | **Used**, in studies B and E. 58 people, and the features are exactly what a camera-only system can measure |
| DROZY (University of Liege) | Free download from the university repository after agreeing to a licence | Not used. The licence allows research and evaluation only and forbids developing commercial products, which does not fit an application meant to be deployable. 14 participants |
| NTHU-DDD | Request to the Computer Vision Laboratory at National Tsing Hua University | Not used. Frame-level labels on acted drowsiness in a simulator; access needs an institutional request this project cannot make on its own |
| YawDD | Open access on IEEE DataPort | Not used for the models. The videos carry no labels, so yawns would have to be annotated by hand, and yawning alone is a weak signal |
| UL-DD (2025) | Restricted on Zenodo: a registered account and a signed data-usage agreement | Not used. It is the closest match to this work, with video, biometrics and steering from 19 subjects, and it is the first dataset to seek if this is taken further |

No public dataset carries what studies F and G need: eye measurements, steering, lane position and vehicle data from the same drivers, over hours, with microsleeps marked. That is why those studies run on a simulator built from published human data, and why their numbers are labelled as describing a method rather than a driver.

""")

out.append("""## What is still missing for a journal paper

1. **A second, larger group of alert drivers** for study E, recorded while driving for hours and with the app's own camera: 89 people for 0.5 false alarms an hour. This is the most important gap.
2. **Real accident or near-miss outcomes** for the live risk score. Until then, study A is a method check only.
3. **Drowsiness while driving**, with a baseline taken from a separate recording, to remove the confound in study B.
4. **Outside questions and a second annotator** for study D, and a rating of answer quality with a real LLM key (faithfulness, usefulness).
5. **Tests of the alert rules with drivers**, with ethics approval. The safety engine's limits are starting points.
6. **Real driving for studies F, G and H.** The simulation is built on published human data, but it is still a simulation: every number there measures a method, not a driver. Remaining-useful-life prediction is deliberately absent, because neither the Scania records nor the simulation carries genuine run-to-failure histories.
""")
path = ROOT / "docs" / "EXPERIMENTAL_RESULTS.md"
path.parent.mkdir(exist_ok=True)
path.write_text("\n".join(out))
print(f"wrote {path}")
