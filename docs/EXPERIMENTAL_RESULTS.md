# Experimental results

This file is written by `ml/experiments/report.py` from the JSON files in `ml/experiments/results/`. Do not edit it by hand. To repeat everything: `pip install -r ml/requirements-train.txt`, then `python ml/experiments/run_all.py`. Every script uses seed 42.

## Read this first

| Study | Question | Data | What it can support in a paper |
|---|---|---|---|
| A | Can the live risk model recover a known risk function? | **Simulated** | A method check. Not evidence about crashes. |
| B | Can blinks reveal drowsiness in a person never seen before? | **Real**, 58 people (UTA-RLDD) | A real result, with a known confound that the controls expose. |
| C | Can sensors predict air pressure system failure? | **Real**, 76,000 truck records (Scania, UCI) | A real benchmark with a published test set and cost rule. |
| D | Does retrieval find the right passage, and refuse when it should? | 74 questions written by this project | A small internal check. Outside users would score lower. |

## System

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

## Study A: the live risk score

**Data.** 20,000 simulated drivers with nine inputs. Labels are coin flips whose odds come from a hand-set formula (`ml/fleetguard_ml/risk_features.py`). Split: 12,000 training, 4,000 validation, 4,000 test.

**Method.** Random search over 16 settings with five-fold cross-validation on the training part. The decision threshold maximises F1 on the validation part. The test part is scored once. The served model is constrained so that risk can never fall when the eyes close, or when speed, yawning, steering, cornering, hours or past events rise.

| Model | ROC AUC | 95% interval | PR AUC | Precision | Recall | F1 | MCC | Brier | TN / FP / FN / TP | RMSE to truth | MAE to truth | p50 / p95 ms |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Base rate | 0.500 | n/a | 0.504 | 0.504 | 1.000 | 0.670 | 0.000 | 0.250 | 0 / 1984 / 0 / 2016 | 0.246 | 0.219 | 0.01 / 0.01 |
| Logistic regression | 0.771 | 0.757 to 0.786 | 0.781 | 0.677 | 0.760 | 0.716 | 0.395 | 0.195 | 1252 / 732 / 483 / 1533 | 0.078 | 0.065 | 0.26 / 0.37 |
| Random forest | 0.774 | 0.760 to 0.788 | 0.787 | 0.640 | 0.812 | 0.716 | 0.362 | 0.192 | 1061 / 923 / 378 / 1638 | 0.048 | 0.038 | 92.98 / 106.39 |
| LightGBM | 0.777 | 0.762 to 0.791 | 0.790 | 0.627 | 0.842 | 0.719 | 0.355 | 0.191 | 973 / 1011 / 319 / 1697 | 0.035 | 0.029 | 0.52 / 0.71 |
| LightGBM, monotone (served) | 0.777 | 0.763 to 0.791 | 0.791 | 0.625 | 0.843 | 0.718 | 0.353 | 0.191 | 966 / 1018 / 317 / 1699 | 0.035 | 0.028 | 0.57 / 0.71 |

The true probabilities themselves score **0.780** AUC. That is the ceiling, because the labels are random draws. The served model reaches 0.777. RMSE and MAE compare each prediction with the row's true probability, which is only possible because the data is simulated.

**Effect of the monotone constraint.** Without it, closing the eyes lowers the score somewhere for 0.6% of 500 test drivers. With it, for 0.0%. Accuracy does not suffer.

**Ablation: remove one input and retrain**

| Removed | ROC AUC | Change |
|---|---|---|
| ear | 0.596 | -0.1807 |
| mar | 0.768 | -0.0091 |
| speed | 0.770 | -0.0073 |
| steer_rate | 0.775 | -0.0023 |
| session_hours | 0.775 | -0.0015 |
| lat_accel | 0.777 | -0.0002 |
| hour_of_day | 0.777 | -0.0002 |
| cumulative_strain | 0.777 | +0.0001 |
| engine_temp | 0.777 | +0.0002 |

**Explanations.** Mean absolute SHAP value on the test part, in log-odds. `engine_temp` has no effect in the simulation, so it acts as a negative control.

| Input | Mean absolute SHAP |
|---|---|
| ear | 0.979 |
| mar | 0.271 |
| speed | 0.166 |
| steer_rate | 0.153 |
| session_hours | 0.103 |
| lat_accel | 0.064 |
| hour_of_day | 0.026 |
| engine_temp | 0.020 |
| cumulative_strain | 0.001 |

**Limits**

- Labels come from a formula, not from accidents. Scores describe how well a model recovers that formula.
- Inputs are drawn uniformly and independently, unlike real driving.

## Study B: drowsiness from blinks

**Data.** Blink measurements that the authors of UTA-RLDD publish with their code (MIT (authors' code repository), commit `2bafc985c4`): 58 people, 8,661 windows of 30 blinks, each blink with frequency, amplitude, duration and opening speed relative to that person's own baseline. Cite Ghoddoosian, Galib, Athitsos. CVPR Workshops 2019.

**Method.** Nested person-grouped CV: 5 outer folds (authors'), 4 inner folds for tuning and threshold. Features are the average, spread, 10th and 90th percentile, slope, and late-minus-early change of each signal. Every video has the same weight. Scores are averaged per video. Intervals resample people, not windows.

### Drowsy against alert

| Model | ROC AUC | 95% interval | PR AUC | Precision | Recall | F1 | MCC | Brier | TN / FP / FN / TP | Tuned LightGBM minus this, AUC 95% |
|---|---|---|---|---|---|---|---|---|---|---|
| Blink length rule | 0.732 | 0.644 to 0.816 | 0.796 | 0.844 | 0.466 | 0.600 | 0.424 | 0.310 | 53 / 5 / 31 / 27 | 0.111 to 0.298 |
| Logistic regression | 0.922 | 0.869 to 0.968 | 0.939 | 0.873 | 0.828 | 0.850 | 0.708 | 0.112 | 51 / 7 / 10 / 48 | -0.042 to 0.062 |
| Random forest | 0.938 | 0.895 to 0.974 | 0.953 | 0.907 | 0.845 | 0.875 | 0.760 | 0.099 | 53 / 5 / 9 / 49 | -0.029 to 0.017 |
| LightGBM (tuned) | 0.934 | 0.892 to 0.974 | 0.943 | 0.907 | 0.845 | 0.875 | 0.760 | 0.093 | 53 / 5 / 9 / 49 | n/a |

### Low vigilance against alert (control)

| Model | ROC AUC | 95% interval | PR AUC | Precision | Recall | F1 | MCC | Brier | TN / FP / FN / TP | Tuned LightGBM minus this, AUC 95% |
|---|---|---|---|---|---|---|---|---|---|---|
| Blink length rule | 0.631 | 0.534 to 0.726 | 0.736 | 0.750 | 0.517 | 0.612 | 0.363 | 0.256 | 48 / 10 / 28 / 30 | 0.158 to 0.368 |
| Logistic regression | 0.771 | 0.697 to 0.846 | 0.829 | 0.750 | 0.672 | 0.709 | 0.451 | 0.189 | 45 / 13 / 19 / 39 | 0.057 to 0.188 |
| Random forest | 0.886 | 0.835 to 0.935 | 0.905 | 0.793 | 0.793 | 0.793 | 0.586 | 0.135 | 46 / 12 / 12 / 46 | -0.019 to 0.030 |
| LightGBM (tuned) | 0.893 | 0.839 to 0.944 | 0.919 | 0.814 | 0.828 | 0.821 | 0.638 | 0.127 | 47 / 11 / 10 / 48 | n/a |

### Drowsy against low vigilance (control)

| Model | ROC AUC | 95% interval | PR AUC | Precision | Recall | F1 | MCC | Brier | TN / FP / FN / TP | Tuned LightGBM minus this, AUC 95% |
|---|---|---|---|---|---|---|---|---|---|---|
| Blink length rule | 0.598 | 0.516 to 0.680 | 0.616 | 0.587 | 0.466 | 0.519 | 0.141 | 0.292 | 39 / 19 / 31 / 27 | -0.127 to 0.082 |
| Logistic regression | 0.646 | 0.555 to 0.740 | 0.656 | 0.632 | 0.414 | 0.500 | 0.184 | 0.233 | 44 / 14 / 34 / 24 | -0.150 to 0.003 |
| Random forest | 0.533 | 0.450 to 0.624 | 0.548 | 0.533 | 0.414 | 0.466 | 0.053 | 0.263 | 37 / 21 / 34 / 24 | -0.008 to 0.087 |
| LightGBM (tuned) | 0.572 | 0.478 to 0.670 | 0.571 | 0.538 | 0.483 | 0.509 | 0.069 | 0.256 | 34 / 24 / 30 / 28 | n/a |

### What this means

- Learned models clearly beat the single blink-length rule in the first two tasks.
- Tuned LightGBM (0.934) does **not** beat a random forest (0.938) or logistic regression with any certainty: those intervals include zero.
- The personal baseline comes from the alert video. A model can therefore score well by noticing a different recording. The last task has no such shortcut, and there tuned LightGBM falls to 0.572 (0.478 to 0.670). The best model there is logistic regression at 0.646.
- **Do not report 0.93 as drowsiness accuracy without the controls.** FleetGuard shows this model but never lets it raise an alert.

**Severity as a number** (0 alert, 5 low vigilance, 10 drowsy): RMSE 3.065 and MAE 2.633 for LightGBM, against 4.082 and 3.333 for always guessing the average.

**Ablation, drowsy against alert, tuned again for each row**

| Features | Count | ROC AUC | 95% interval | F1 |
|---|---|---|---|---|
| All features | 24 | 0.934 | 0.892 to 0.974 | 0.875 |
| Without trend features | 16 | 0.928 | 0.882 to 0.972 | 0.893 |
| Averages only | 4 | 0.919 | 0.870 to 0.964 | 0.847 |
| Without frequency | 18 | 0.912 | 0.865 to 0.956 | 0.792 |
| Without amplitude | 18 | 0.937 | 0.892 to 0.977 | 0.895 |
| Without duration | 18 | 0.907 | 0.856 to 0.955 | 0.836 |
| Without speed | 18 | 0.951 | 0.919 to 0.980 | 0.850 |

**Strongest features by mean absolute SHAP value** (fitted on everyone, for description only)

| Feature | Mean absolute SHAP |
|---|---|
| frequency_p10 | 1.104 |
| duration_p90 | 0.756 |
| speed_mean | 0.315 |
| amplitude_mean | 0.247 |
| speed_p10 | 0.238 |
| duration_mean | 0.212 |
| frequency_std | 0.152 |
| amplitude_p10 | 0.152 |

**Limits**

- People sat at home; nobody was driving.
- The per-person baseline comes from the alert recording, so 'drowsy vs alert' is optimistic. 'Drowsy vs low vigilance' has no such shortcut.
- Because of this, the model is reported but never raises an alert.

## Study C: air pressure system failure

**Data.** APS Failure at Scania Trucks (UCI repository, id 421, <https://archive.ics.uci.edu/static/public/421/aps+failure+at+scania+trucks.zip>). 60,000 training trucks with 1,000 failures and 16,000 test trucks with 375 failures. 170 anonymised sensor values, 8.3% of them missing.

**Method.** Tuning, features and threshold on 5-fold CV of the official training set; official test set scored once. 12 settings were tried, and cross-validated cost ranged from 33,760 to 41,830. Added features: the number of silent sensors, and the total, average position, spread and top share of each of the seven histograms. Cost follows Scania's rule: 10 for a needless check, 500 for a missed failure.

| Model | ROC AUC | 95% interval | PR AUC | Precision | Recall | F1 | MCC | Brier | TN / FP / FN / TP | Test cost | Cost 95% | Extra cost against served, 95% | p50 / p95 ms |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| No model, inspect all | 0.500 | n/a | 0.023 | 0.023 | 1.000 | 0.046 | 0.000 | 0.023 | 0 / 15625 / 0 / 375 | 156,250 | 155,880 to 156,620 | 144,258 to 150,250 | 0.01 / 0.01 |
| Logistic regression | 0.990 | 0.984 to 0.994 | 0.826 | 0.393 | 0.957 | 0.557 | 0.601 | 0.028 | 15071 / 554 / 16 / 359 | 13,540 | 9,627 to 17,360 | 1,069 to 8,393 | 68.89 / 76.74 |
| Random forest | 0.994 | 0.991 to 0.997 | 0.893 | 0.363 | 0.981 | 0.530 | 0.584 | 0.007 | 14979 / 646 / 7 / 368 | 9,960 | 7,450 to 12,721 | -2,222 to 4,460 | 104.60 / 118.26 |
| LightGBM, default | 0.996 | 0.992 to 0.998 | 0.927 | 0.402 | 0.987 | 0.571 | 0.618 | 0.005 | 15074 / 551 / 5 / 370 | 8,010 | 5,960 to 10,542 | -3,210 to 1,650 | 0.62 / 0.81 |
| LightGBM, tuned (served) | 0.996 | 0.994 to 0.998 | 0.933 | 0.459 | 0.976 | 0.625 | 0.659 | 0.005 | 15194 / 431 / 9 / 366 | 8,810 | 6,080 to 11,920 | n/a | 1.01 / 1.12 |

The served model costs 8,810 on the test set. It is reliably cheaper than: No model, inspect all, Logistic regression. The difference is not settled against: Random forest, LightGBM, default.

**Ablation**

| Variant | Cross-validated cost | Test cost | ROC AUC |
|---|---|---|---|
| Full model (served) | 33,760 | 8,810 | 0.9964 |
| Tuned, raw sensors only | 36,430 | 7,940 | 0.9958 |
| Tuned, 20 strongest features | 42,630 | 12,130 | 0.9937 |
| Tuned, 0.5 threshold instead of cost threshold | 121,160 | 39,140 | 0.9964 |
| Tuned, missing values filled with the median | 34,760 | 8,880 | 0.9962 |

**Strongest features by mean absolute SHAP value**

| Feature | Meaning | Mean absolute SHAP |
|---|---|---|
| aa_000 | Counter AA | 0.452 |
| bs_000 | Counter BS | 0.296 |
| bk_000 | Counter BK | 0.290 |
| cb_000 | Counter CB | 0.272 |
| ay_006 | Histogram AY, bin 7 | 0.246 |
| cs_top_share | Histogram CS: share in fullest bin | 0.233 |
| ck_000 | Counter CK | 0.228 |
| ci_000 | Counter CI | 0.191 |
| az_006 | Histogram AZ, bin 7 | 0.186 |
| az_spread | Histogram AZ: spread | 0.172 |

**Limits**

- Sensor names are anonymised, so an explanation can name a histogram but not a part.
- One maker, one system, heavy use; other fleets need their own check.
- The app replays test records from this dataset; FleetGuard's own vehicles do not send these sensors.

## Study D: retrieval

**Data.** 18 documents cut into 60 passages, one per section. 29 questions and 8 off-topic ones set the refusal threshold; 29 and 8 others give the numbers below. Written by hand in a manager's or driver's words, without copying the documents. The same project wrote the documents, so scores are optimistic compared with outside users. Even positions tune, odd positions test.

| Method | Recall@1 | Recall@3 | Recall@5 | 95% interval | MRR@10 | 95% interval |
|---|---|---|---|---|---|---|
| BM25 only | 0.586 | 0.793 | 0.931 | 0.828 to 1.000 | 0.718 | 0.582 to 0.848 |
| LSA vectors only | 0.517 | 0.862 | 0.931 | 0.828 to 1.000 | 0.699 | 0.579 to 0.816 |
| Hybrid, words only | 0.517 | 0.862 | 0.897 | 0.759 to 1.000 | 0.687 | 0.560 to 0.810 |
| Hybrid (served) | 0.552 | 0.862 | 0.897 | 0.759 to 1.000 | 0.712 | 0.588 to 0.835 |

The intervals overlap almost completely. **Hybrid search is not shown to be better than plain BM25 on this set.** It is served because it can match related wording as well as exact terms, which is a design choice and not a measured gain.

**Chunking**

| Chunks | Count | Recall@5 | MRR@10 |
|---|---|---|---|
| one section each (served) | 60 | 0.897 | 0.712 |
| 40-word windows, 10 overlap | 101 | 0.793 | 0.623 |
| 80-word windows, 20 overlap | 55 | 0.862 | 0.721 |
| 160-word windows, 40 overlap | 28 | 1.000 | 0.707 |

Bigger windows reach a higher Recall@5 partly because each one covers more sections, so there are fewer to choose from.

**Vector size, on the tuning questions**

| Dimensions | Recall@1 | Recall@5 | MRR@10 |
|---|---|---|---|
| 8 | 0.310 | 0.759 | 0.482 |
| 16 | 0.586 | 0.931 | 0.744 |
| 32 | 0.690 | 0.966 | 0.799 |
| 48 | 0.793 | 0.931 | 0.871 |
| 64 | 0.759 | 0.966 | 0.838 |

**Refusal.** With the threshold at 0.25, 83% of real questions were answered and 100% of off-topic questions were refused. One search takes 0.32 ms (95% under 0.40 ms), using faiss IndexFlatIP.

**Misses in the top 3**

| Question | Wanted | Got first |
|---|---|---|
| How do I track down where the brakes are losing air? | MAN-01#finding-an-air-leak | INC-03#what-happened |
| What does a driver do when a tyre bursts at speed? | MAN-04#blowout-on-the-road | MAN-06#steering-play-and-vibration |
| How often should the oil be changed? | MAN-07#service-intervals | MAN-03#hard-starting-in-the-morning |
| Can the wristband trigger an alarm by itself? | POL-03#wrist-band | INC-02#cause-and-lessons |

**Limits**

- Small corpus and question set, both written by this project.
- Only retrieval is scored. No LLM key was available, so the wording of LLM answers has not been evaluated.

## What is still missing for a journal paper

1. **Real accident or near-miss outcomes** for the live risk score. Until then, study A is a method check only.
2. **Drowsiness while driving**, with a baseline taken from a separate recording, to remove the confound in study B.
3. **Outside questions and a second annotator** for study D, and a rating of answer quality with a real LLM key (faithfulness, usefulness).
4. **Tests of the alert rules with drivers**, with ethics approval. The safety engine's limits are starting points.
