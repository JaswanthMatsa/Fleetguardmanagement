# Experimental results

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

## Study E, the main contribution: Alarm Budget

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
| 0.2 | 9.0 | 4 |
| 0.1 | 4.5 | 9 |
| 0.05 | 2.25 | 19 |
| 0.02 | 0.9 | 49 |
| 0.01 | 0.45 | 99 |

So these 58 people can certify at best about 0.8 an hour. TRL's 0.5 an hour would need 89 alert drivers.

**What is new.** The conformal theorem is not. New, as far as we found, are the block restart, which makes an accumulating alarm exactly monotone and turns the promise into a rate, and the use of whole drivers as the exchangeable unit for a fatigue alarm.

### 4. Protocol

400 random splits of people: 26 train, 20 calibrate, 12 test. All methods share the same evidence, blocks and test people. Only the threshold rule differs. Features and the evidence model are those of study B. `gamma` and `kappa` are chosen inside the training people. The ± is twice the Monte Carlo error over splits; it does not cover the choice of these 58 people.

### 5. Results

**Budget 5% of alert blocks**

| Method | False alarms | Over budget? | Alert drivers disturbed | Drowsy blocks caught | Drowsy people caught | Same, equal viewing time | Low-vigilance people | Blinks to alarm |
|---|---|---|---|---|---|---|---|---|
| Tuned on the training drivers | 8.6% ± 0.9% | **yes** | 16.9% | 71.1% | 81.8% | 71.8% | 61.5% | 20 |
| Tuned on held-out drivers | 6.2% ± 0.7% | **yes** | 12.6% | 64.5% | 75.1% | 64.8% | 55.8% | 20 |
| Conformal, blocks as the unit | 3.3% ± 0.5% | no | 7.7% | 56.3% | 66.7% | 55.8% | 48.4% | 20 |
| Conformal, one score per recording | 1.7% ± 0.4% | no | 4.2% | 42.0% | 51.2% | 41.4% | 34.6% | 20 |
| Alarm Budget (ours) | 1.7% ± 0.4% | no | 4.2% | 41.6% | 50.6% | 41.1% | 34.5% | 20 |

**Budget 10% of alert blocks**

| Method | False alarms | Over budget? | Alert drivers disturbed | Drowsy blocks caught | Drowsy people caught | Same, equal viewing time | Low-vigilance people | Blinks to alarm |
|---|---|---|---|---|---|---|---|---|
| Tuned on the training drivers | 14.6% ± 1.1% | **yes** | 24.8% | 79.0% | 88.1% | 80.0% | 69.2% | 20 |
| Tuned on held-out drivers | 10.5% ± 1.0% | no | 19.2% | 72.3% | 82.7% | 73.6% | 63.4% | 20 |
| Conformal, blocks as the unit | 7.0% ± 0.7% | no | 14.2% | 67.1% | 78.3% | 67.8% | 58.2% | 20 |
| Conformal, one score per recording | 4.0% ± 0.6% | no | 9.1% | 59.0% | 69.4% | 58.9% | 51.0% | 20 |
| Alarm Budget (ours) | 6.7% ± 0.8% | no | 13.4% | 65.5% | 76.2% | 66.0% | 56.5% | 20 |

**Budget 20% of alert blocks**

| Method | False alarms | Over budget? | Alert drivers disturbed | Drowsy blocks caught | Drowsy people caught | Same, equal viewing time | Low-vigilance people | Blinks to alarm |
|---|---|---|---|---|---|---|---|---|
| Tuned on the training drivers | 21.9% ± 1.3% | **yes** | 32.4% | 83.6% | 90.5% | 85.6% | 75.7% | 20 |
| Tuned on held-out drivers | 17.2% ± 1.1% | no | 27.3% | 80.6% | 88.8% | 82.1% | 72.0% | 20 |
| Conformal, blocks as the unit | 13.7% ± 1.1% | no | 23.3% | 77.2% | 86.6% | 78.6% | 68.3% | 20 |
| Conformal, one score per recording | 10.1% ± 1.0% | no | 18.5% | 71.3% | 81.8% | 72.5% | 62.7% | 20 |
| Alarm Budget (ours) | 14.7% ± 1.1% | no | 24.5% | 78.3% | 87.2% | 79.6% | 69.6% | 20 |

**Budget 30% of alert blocks**

| Method | False alarms | Over budget? | Alert drivers disturbed | Drowsy blocks caught | Drowsy people caught | Same, equal viewing time | Low-vigilance people | Blinks to alarm |
|---|---|---|---|---|---|---|---|---|
| Tuned on the training drivers | 22.8% ± 1.3% | no | 33.2% | 84.0% | 90.6% | 86.0% | 76.1% | 20 |
| Tuned on held-out drivers | 20.9% ± 1.2% | no | 31.4% | 83.3% | 90.4% | 85.2% | 75.1% | 20 |
| Conformal, blocks as the unit | 18.4% ± 1.2% | no | 29.0% | 81.6% | 89.5% | 83.3% | 73.2% | 20 |
| Conformal, one score per recording | 15.7% ± 1.1% | no | 25.6% | 78.8% | 87.6% | 80.3% | 70.3% | 20 |
| Alarm Budget (ours) | 19.9% ± 1.2% | no | 30.2% | 82.6% | 90.0% | 84.4% | 74.4% | 20 |

**Fixed rules, no budget**

| Method | False alarms | Over budget? | Alert drivers disturbed | Drowsy blocks caught | Drowsy people caught | Same, equal viewing time | Low-vigilance people | Blinks to alarm |
|---|---|---|---|---|---|---|---|---|
| Fixed 0.5 probability | 24.0% ± 1.3% | n/a | 34.6% | 84.9% | 91.2% | 87.0% | 77.2% | 20 |
| Blink-length rule used before | 2.5% ± 0.3% | n/a | 6.6% | 45.8% | 61.3% | 51.0% | 50.6% | 20 |

**Longer trips.** Each method is judged by its own promise at a budget of 10%.

| Method | Its promise | 1 blocks | 2 blocks | 4 blocks | 8 blocks | 12 blocks |
|---|---|---|---|---|---|---|
| Conformal, one score per recording | at most 10% of trips have a false alarm | 2.2% | 8.4% | 11.9% | 11.5% | 35.6% |
| Alarm Budget (ours) | at most 10% of blocks have a false alarm | 4.0% | 9.6% | 6.9% | 6.4% | 9.4% |

People with that many alert blocks: 1: 58, 2: 26, 4: 13, 8: 5, 12: 4. The last columns rest on very few people.

**What this means**

- At a 5% budget, tuning on known drivers gives new drivers 8.6%. Alarm Budget gives 1.7%.
- **The promise has a price.** At that budget Alarm Budget catches 50.6% of drowsy people; the rule that breaks the budget catches 81.8%.
- The promise per recording breaks as trips grow: 35.6% instead of 10%. At the 10% budget ours stays at or under 9.6%. At the 20% budget it reaches 22.3% for the longest recordings, seen in 4 people. The promise is an average over all drivers, not over the few with long recordings.
- Treating blocks as independent has no guarantee, yet it stayed inside the budget here and at 5% caught more. On other data it may not.

**Ablation at a 10% budget**

| Method | False alarms | Over budget? | Alert drivers disturbed | Drowsy blocks caught | Drowsy people caught | Same, equal viewing time | Low-vigilance people | Blinks to alarm |
|---|---|---|---|---|---|---|---|---|
| Alarm Budget (ours) | 6.7% ± 0.8% | no | 13.4% | 65.5% | 76.2% | 66.0% | 56.5% | 20 |
| No accumulation | 6.6% ± 0.8% | no | 12.8% | 65.6% | 75.8% | 66.4% | 56.5% | 20 |
| Blocks half as long | 2.9% ± 0.6% | no | 4.5% | 39.4% | 51.7% | 40.6% | 35.4% | 10 |
| Blocks twice as long | 7.7% ± 0.6% | no | 21.0% | 80.5% | 86.3% | 80.1% | 66.1% | 40 |
| LightGBM evidence | 6.8% ± 0.7% | no | 13.8% | 76.5% | 82.2% | 78.1% | 72.8% | 20 |
| Without trend features | 6.5% ± 0.8% | no | 12.5% | 65.7% | 75.3% | 65.8% | 57.0% | 20 |
| Blink length only (camera version) | 7.1% ± 0.7% | no | 13.9% | 59.4% | 74.2% | 63.0% | 56.7% | 20 |
| Average blink length, no model | 8.5% ± 0.7% | no | 17.0% | 58.3% | 74.4% | 59.6% | 58.8% | 20 |

- Adding up evidence inside a block (`gamma`, `kappa`) brings **no measurable gain**. The simpler alarm without it is just as good.
- LightGBM evidence catches somewhat more than logistic regression at the same rate.
- The restart is needed for the proof. In this data an alarm counter without it was non-monotone for 0.0% of drivers, so its value here is the guarantee, not a visible repair.
- One look costs 0.34 microseconds after the features.

### 6. A version that failed

The first version had no restart. It bounded a capped rate of alarms per 100 blinks and was also meant to be independent of trip length. Calibrated on the first 40 blinks with a budget of 0.2, it reached about 0.42 on recordings of 240 blinks, as badly as the per-recording method. The cap hid alarms in short recordings, and a total that starts empty makes short footage look safe. The block design replaced it. It was designed after seeing that result on the same 58 people, so confirm it on new data.

### 7. What runs in the app

The camera measures only blink length today, and there the ablation shows no loss from using a plain average instead of a learned model. The app therefore uses `e_t` = average of the last 30 blinks in standard deviations above the driver's own usual, `gamma = kappa = 0`, certified on all 58 people:

| Setting | Budget per block | False alerts an hour, at most, on average | Threshold |
|---|---|---|---|
| quiet | 0.03 | 1.3 | 1.1361 |
| balanced | 0.05 | 2.2 | 0.8036 |
| early | 0.1 | 4.5 | 0.5304 |

The manager picks the setting in plain words under **Settings**. It can only start a gentle warning, never the siren. Code: `ml/fleetguard_ml/alarm_budget.py`, `backend/src/services/blink.service.ts`.

**Limits**

- People sat at home; nobody was driving.
- Each person's usual comes from the alert recording, so catching drowsy recordings is optimistic. The false-alarm results do not use the drowsy recordings.
- The promise is an average over new drivers who resemble the calibration group. It is not a promise for each single driver.
- Most alert recordings are short, so trips of hours have not been observed.
- The version in the app was chosen after seeing the ablation, and it was calibrated on published blink measurements, not on FleetGuard's own camera. It must be recalibrated on real drivers before anyone relies on the promise.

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

**Refusal.** With the threshold at 0.25, 83% of real questions were answered and 100% of off-topic questions were refused. One search takes 0.31 ms (95% under 0.55 ms), using faiss IndexFlatIP.

**Misses in the top 3**

| Question | Wanted | Got first |
|---|---|---|
| How do I track down where the brakes are losing air? | MAN-01#finding-an-air-leak | INC-03#what-happened |
| What does a driver do when a tyre bursts at speed? | MAN-04#blowout-on-the-road | MAN-06#steering-play-and-vibration |
| How often should the oil be changed? | MAN-07#service-intervals | MAN-03#hard-starting-in-the-morning |
| Can the wristband trigger an alarm by itself? | POL-03#wrist-band | INC-02#cause-and-lessons |

**Hindi and Hinglish.** Hindi and Hinglish questions, written after the word list was fixed. Even positions may be used to improve the word list, odd positions only test it. A word list turns the question into English search words; answers come from a Hindi digest of each section.

| Questions | Count | Recall@1 | Recall@3 | Recall@5 | 95% interval | Answered |
|---|---|---|---|---|---|---|
| dev | 12 | 0.500 | 1.000 | 1.000 | 1.000 to 1.000 | 0.750 |
| test | 12 | 0.583 | 0.917 | 0.917 | 0.750 to 1.000 | 1.000 |

Without the word list, Recall@5 on the test half is 0.000. The language was recognised for 100% of all questions, and 100% of 6 off-topic Hindi questions were refused.

**Limits**

- Small corpus and question set, both written by this project.
- Only retrieval is scored. No LLM key was available, so the wording of LLM answers has not been evaluated.

## Study F: seeing a microsleep coming

**Question.** Given two minutes of camera and vehicle readings, will this driver's eyes close for a second or more within the next 30, 60 or 120 seconds?

**Data.** 60 simulated drivers, 851,124 decisions, one every five seconds. A microsleep is drawn at random from hidden sleepiness, so no model can recover the label by inverting its own inputs. Share of decisions followed by one: 60s 0.074, 30s 0.040, 120s 0.126.

**Protocol.** 5-fold, split by driver, so no test driver was ever trained on. Hyper-parameters: first fold and the 60 s horizon only, on held-out drivers; the choice is reused for 30 s and 120 s. Probabilities are calibrated on drivers held out from fitting. The alarm threshold is chosen on half the drivers for 2.0 alarms an hour; what the table reports is what the other half of the drivers then got. One alarm covers the five minutes after it, so a single stretch of warning counts once.

### 60s ahead

| Model | ROC AUC | Across folds | PR AUC | Brier | Calibration error | False alarms an hour | Microsleeps missed | Warning time | Repeat warnings | Fit time |
|---|---|---|---|---|---|---|---|---|---|---|
| Always the base rate | 0.500 | 0.500 to 0.500 | 0.074 | 0.069 | 0.018 | 22.497 | 0.612 | 27 s | 27.878 | 1 s |
| Logistic regression | 0.859 | 0.821 to 0.893 | 0.416 | 0.052 | 0.015 | 1.424 | 0.587 | 27 s | 0.097 | 8 s |
| Random forest | 0.860 | 0.822 to 0.893 | 0.416 | 0.052 | 0.014 | 1.332 | 0.608 | 32 s | 0.098 | 274 s |
| LightGBM | 0.858 | 0.818 to 0.891 | 0.416 | 0.052 | 0.013 | 1.281 | 0.636 | 32 s | 0.249 | 26 s |
| GRU | 0.855 | 0.816 to 0.890 | 0.401 | 0.054 | 0.016 | 0.579 | 0.846 | 27 s | 0.105 | 151 s |
| Temporal convolution | 0.809 | 0.765 to 0.865 | 0.330 | 0.058 | 0.016 | 1.943 | 0.658 | 32 s | 2.178 | 171 s |

### 30s ahead

| Model | ROC AUC | Across folds | PR AUC | Brier | Calibration error | False alarms an hour | Microsleeps missed | Warning time | Repeat warnings | Fit time |
|---|---|---|---|---|---|---|---|---|---|---|
| Always the base rate | 0.500 | 0.500 to 0.500 | 0.040 | 0.039 | 0.010 | 23.286 | 0.796 | 17 s | 48.220 | 1 s |
| Logistic regression | 0.858 | 0.822 to 0.899 | 0.252 | 0.033 | 0.008 | 2.338 | 0.791 | 14 s | 0.273 | 6 s |
| Random forest | 0.859 | 0.825 to 0.897 | 0.258 | 0.033 | 0.008 | 2.202 | 0.796 | 12 s | 0.285 | 122 s |
| LightGBM | 0.854 | 0.819 to 0.895 | 0.250 | 0.033 | 0.007 | 2.145 | 0.786 | 14 s | 0.775 | 17 s |
| GRU | 0.852 | 0.816 to 0.898 | 0.238 | 0.034 | 0.008 | 1.222 | 0.896 | 12 s | 0.487 | 116 s |
| Temporal convolution | 0.769 | 0.723 to 0.852 | 0.164 | 0.036 | 0.009 | 1.955 | 0.884 | 14 s | 3.134 | 116 s |

### 120s ahead

| Model | ROC AUC | Across folds | PR AUC | Brier | Calibration error | False alarms an hour | Microsleeps missed | Warning time | Repeat warnings | Fit time |
|---|---|---|---|---|---|---|---|---|---|---|
| Always the base rate | 0.500 | 0.500 to 0.500 | 0.126 | 0.111 | 0.031 | 21.199 | 0.612 | 87 s | 27.878 | 1 s |
| Logistic regression | 0.856 | 0.815 to 0.879 | 0.566 | 0.073 | 0.020 | 0.552 | 0.569 | 82 s | 0.085 | 6 s |
| Random forest | 0.856 | 0.816 to 0.877 | 0.573 | 0.073 | 0.019 | 0.545 | 0.548 | 82 s | 0.096 | 118 s |
| LightGBM | 0.853 | 0.810 to 0.879 | 0.574 | 0.074 | 0.021 | 0.523 | 0.590 | 77 s | 0.076 | 18 s |
| GRU | 0.851 | 0.808 to 0.877 | 0.556 | 0.075 | 0.021 | 0.454 | 0.600 | 77 s | 0.190 | 124 s |
| Temporal convolution | 0.822 | 0.778 to 0.846 | 0.493 | 0.083 | 0.024 | 0.730 | 0.632 | 72 s | 1.461 | 127 s |

**What this means**

- At one minute ahead the best family is Random forest at 0.860 ROC AUC. The fold-to-fold interval shows how much that depends on which drivers are tested.
- Ranking well is not the same as warning well. Read the last four columns together: at about two false alarms an hour, a large share of microsleeps still goes unwarned.
- The two sequence models see a strip of twelve decisions, the others a single row. Whether that extra history pays for itself is visible in the same table.

**Limits**

- Drivers, roads and sensors are simulated. These numbers describe the method, not real driving.
- Microsleeps are drawn from hidden sleepiness, so the best reachable score is far below perfect.

## Study F2: what the forecast is worth when things are not ideal

All rows are the same LightGBM, retrained and scored by grouped cross-validation at the 60 second horizon.

**Which parts carry it**

| Features | Count | ROC AUC | PR AUC | Brier | False alarms an hour | Microsleeps missed | Warning time |
|---|---|---|---|---|---|---|---|
| Everything | 100 | 0.864 | 0.451 | 0.052 | 1.989 | 0.736 | 28 s |
| Without the trend features | 68 | 0.864 | 0.448 | 0.052 | 1.920 | 0.740 | 27 s |
| Without the personal baseline | 84 | 0.863 | 0.442 | 0.052 | 2.199 | 0.716 | 30 s |
| Averages and personal baseline only | 33 | 0.862 | 0.446 | 0.052 | 2.001 | 0.741 | 32 s |
| Only what the app can measure | 76 | 0.864 | 0.447 | 0.052 | 2.031 | 0.734 | 30 s |
| No enrolment trip at all | 100 | 0.863 | 0.442 | 0.052 | 2.199 | 0.716 | 30 s |

**A broken or noisy sensor.** One model trained on clean readings, then shown faulty ones from drivers it has never seen, which is what a deployed system faces.

| Condition | Window the camera saw | Features unusable | ROC AUC | False alarms an hour | Microsleeps missed |
|---|---|---|---|---|---|
| Clean readings | 100% | 0% | 0.847 | 0.404 | 0.926 |
| Noise, two and a half times | 100% | 0% | 0.840 | 0.431 | 0.906 |
| Camera blind 30% of the time | 87% | 0% | 0.865 | 0.872 | 0.863 |
| Camera drifting | 100% | 0% | 0.846 | 0.357 | 0.934 |
| Camera freezing | 100% | 0% | 0.865 | 0.946 | 0.879 |
| Camera 20 s late | 100% | 0% | 0.846 | 0.398 | 0.934 |

**When is it worth listening to?** The same model again, as the camera is taken away. The vehicle sensors stay perfect throughout.

| Condition | Window the camera saw | Camera features unusable | ROC AUC, every sensor | ROC AUC, the app's sensors | PR AUC, the app's sensors |
|---|---|---|---|---|---|
| Camera working | 100% | 0% | 0.847 | 0.847 | 0.389 |
| Camera blind 30% of the time | 87% | 0% | 0.865 | 0.867 | 0.408 |
| Camera blind 85% of the time | 63% | 100% | 0.669 | 0.502 | 0.075 |

Losing the camera is not a graceful degradation. A fully instrumented truck keeps some warning from how the vehicle is being driven, chiefly how the lane position wanders. The app has no lane camera, and on its sensors alone the forecast falls to chance, with precision-recall at the event rate of 0.075 — it is guessing. That is why the live model says "not sure" rather than printing a number when the camera has seen too little, and it is the strongest argument for fitting a lane camera if this is ever taken further.

**Another fleet entirely.** The whole simulation repeated with different seeds: different drivers, roads and weather.

| Seed | ROC AUC | PR AUC | False alarms an hour | Microsleeps missed |
|---|---|---|---|---|
| 7 | 0.845 | 0.421 | 1.743 | 0.686 |
| 13 | 0.820 | 0.248 | 2.347 | 0.763 |

**Limits**

- All of this is simulated. A sensor fault on a real truck may look nothing like these.
- Differences of a few hundredths of ROC AUC between these conditions sit inside the fold-to-fold spread of study F, so only the large moves are worth reading.
- The robustness rows reuse one model trained on clean readings, which is what a deployed system faces.
- A two-sided conformal band on the score itself was tried and abandoned: at any sensible error target it still decided more than 99% of the time, so it abstained from nothing. What the sufficiency table measures is the signal that does matter.

### What the app runs

The app has no lane camera and no fuel meter, so the served model is trained on the 76 features it can really fill: blink_ms, blink_rate, perclos, ear, mar, yawn_rate, steer_reversals, steer_sd, speed, accel, rpm, engine_temp. Measured the same way, on drivers it has never seen:

| ROC AUC | PR AUC | Brier | Calibration error | False alarms an hour | Microsleeps missed | Warning time |
|---|---|---|---|---|---|---|
| 0.864 | 0.447 | 0.052 | 0.007 | 2.031 | 0.734 | 30 s |

It says nothing when the camera saw too little of the window for its own readings to be usable. Files: `ml/artifacts/forecast_model.txt` and `forecast_meta.json`.

**Limits**

- Trained and measured on simulated drivers. It must be retrained on real driving before anyone relies on it.
- Without the camera the vehicle sensors alone carry no fatigue signal here, so the model says nothing rather than guess.

## Study G: which alarm policy is worth having

The forecast gives a number every five seconds. A policy turns that stream into the few alarms a driver hears. All five read the same scores, are tuned on 30 drivers to stay under 2.0 false alarms an hour, and are then measured on 30 drivers they have never seen.

| Policy | False alarms an hour | Microsleeps caught | Warning time | Repeat warnings | Alarms in all |
|---|---|---|---|---|---|
| Fixed threshold | 7.008 | 0.162 | 50 s | 0.937 | 5800 |
| Threshold with cooldown | 1.718 | 0.130 | 32 s | 1.991 | 1276 |
| Adaptive threshold | 2.150 | 0.022 | 28 s | 10.299 | 1315 |
| Persistence | 1.540 | 0.129 | 32 s | 1.558 | 1168 |
| Proposed, uncertainty aware | 1.640 | 0.134 | 34 s | 1.783 | 1237 |

Resampling the test drivers 40 times gives these intervals:

| Policy | False alarms an hour | Microsleeps caught |
|---|---|---|
| Fixed threshold | 1.840 to 13.842 | 0.061 to 0.259 |
| Threshold with cooldown | 1.243 to 2.418 | 0.108 to 0.153 |
| Adaptive threshold | 2.035 to 2.249 | 0.018 to 0.028 |
| Persistence | 1.061 to 1.889 | 0.101 to 0.142 |
| Proposed, uncertainty aware | 1.090 to 2.152 | 0.096 to 0.157 |

**The critical override.** A driver whose eyes are already shut must be warned whatever the policy is holding back. Every policy was run again with such moments marked:

| Policy | Trips where every critical moment rang |
|---|---|
| Fixed threshold | 120 of 120 |
| Threshold with cooldown | 120 of 120 |
| Adaptive threshold | 120 of 120 |
| Persistence | 120 of 120 |
| Proposed, uncertainty aware | 120 of 120 |

**Limits**

- Scores come from the simulated fleet, so the ordering of policies may differ on real drivers.
- The budget is met on tuning drivers; the test column shows what that buys on unseen ones.

## Study H: spotting unusual driving

Each detector is fitted on ordinary driving only, from 960 one-minute windows, and then shown 480 ordinary minutes and 40 unusual ones from drivers it has never seen. The unusual minutes are made by changing one habit at a time.

| Detector | ROC AUC | 95% interval | PR AUC | Harsh braking | Hard acceleration | Swerving | Speeding | Coasting in neutral |
|---|---|---|---|---|---|---|---|---|
| Worst single channel (rule) | 0.890 | 0.838 to 0.939 | 0.635 | 1.000 | 1.000 | 0.250 | 0.000 | 0.000 |
| Isolation Forest | 0.807 | 0.734 to 0.871 | 0.397 | 0.000 | 0.000 | 0.875 | 0.125 | 0.000 |
| Local outlier factor | 0.866 | 0.784 to 0.935 | 0.744 | 0.125 | 1.000 | 0.250 | 0.875 | 1.000 |
| Gaussian envelope | 0.953 | 0.915 to 0.981 | 0.740 | 1.000 | 1.000 | 0.125 | 0.000 | 0.000 |

The last columns are the share caught at one false alarm in a hundred ordinary minutes. They matter more than the AUC: the detectors disagree about which kind of bad driving they can see at all, and the best average is not the best at everything.

**Limits**

- Unusual minutes are made by changing one habit at a time, which is cleaner than real misbehaviour.
- A detector that scores well here has not been shown to catch the unusual driving of real drivers.

## Public datasets: what was checked, and what was used

Five candidate datasets were checked before settling on one real source plus a simulator (access terms read on 30 December 2026).

| Dataset | Access | Why it is or is not used here |
|---|---|---|
| UTA-RLDD | The authors publish per-blink features with their code, MIT licence | **Used**, in studies B and E. 58 people, and the features are exactly what a camera-only system can measure |
| DROZY (University of Liege) | Free download from the university repository after agreeing to a licence | Not used. The licence allows research and evaluation only and forbids developing commercial products, which does not fit an application meant to be deployable. 14 participants |
| NTHU-DDD | Request to the Computer Vision Laboratory at National Tsing Hua University | Not used. Frame-level labels on acted drowsiness in a simulator; access needs an institutional request this project cannot make on its own |
| YawDD | Open access on IEEE DataPort | Not used for the models. The videos carry no labels, so yawns would have to be annotated by hand, and yawning alone is a weak signal |
| UL-DD (2025) | Restricted on Zenodo: a registered account and a signed data-usage agreement | Not used. It is the closest match to this work, with video, biometrics and steering from 19 subjects, and it is the first dataset to seek if this is taken further |

No public dataset carries what studies F and G need: eye measurements, steering, lane position and vehicle data from the same drivers, over hours, with microsleeps marked. That is why those studies run on a simulator built from published human data, and why their numbers are labelled as describing a method rather than a driver.


## What is still missing for a journal paper

1. **A second, larger group of alert drivers** for study E, recorded while driving for hours and with the app's own camera: 89 people for 0.5 false alarms an hour. This is the most important gap.
2. **Real accident or near-miss outcomes** for the live risk score. Until then, study A is a method check only.
3. **Drowsiness while driving**, with a baseline taken from a separate recording, to remove the confound in study B.
4. **Outside questions and a second annotator** for study D, and a rating of answer quality with a real LLM key (faithfulness, usefulness).
5. **Tests of the alert rules with drivers**, with ethics approval. The safety engine's limits are starting points.
6. **Real driving for studies F, G and H.** The simulation is built on published human data, but it is still a simulation: every number there measures a method, not a driver. Remaining-useful-life prediction is deliberately absent, because neither the Scania records nor the simulation carries genuine run-to-failure histories.
