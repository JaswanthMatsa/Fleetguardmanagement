# PASS 4: Real-data calibration and evaluation

## Evidence status

No YawDD, UTA-RLDD, DMD, or user-recorded fixture data were present in the workspace during this pass. Therefore no real-data AUC, ROC, sensitivity, false-alarm rate, confidence interval, learned threshold, or lead-time estimate is claimed. Run the extraction, replay, and metric commands below after obtaining data under its applicable terms. Synthetic scenario results are reported separately and are not real-world evidence.

| Evaluation | Split / protocol | Result |
| --- | --- | --- |
| YawDD yawn vs speech | Subject-held-out; Var(MAR) 0.0005–0.01 plus EAR/pitch event change | Pending labeled YawDD videos |
| UTA-RLDD MFI vs drowsy | Subject-wise; deterministic 5-way subject folds from discovered IDs | Pending labeled UTA-RLDD videos |
| DMD microsleep lead time | Subject-held-out; reactive, forecast, forecast + Stage 1 | Pending interval annotations |
| Calibration | Training subjects only; held-out fold metrics | Pending real labels |
| Risk microservice | No real outcome labels available | Unchanged; no synthetic labels treated as outcomes |

## Reproducible workflow

Feature CSVs contain `timestampMs,ear,mar,pitch,yaw,faceValid,quality,blinkDurationMs` and dataset labels. Frames are processed in memory and are never written by the extractor.

```bash
python ml/extract_features.py --dataset yawdd --data_root /data/YawDD --out_dir ml/features/yawdd --sample_every_n 3
python ml/metrics/yawdd_metrics.py --feature_dir ml/features/yawdd --out_dir ml/metrics/results/yawdd

python ml/extract_features.py --dataset rldd --data_root /data/UTA-RLDD --out_dir ml/features/rldd-fold0 --fold 0 --subjects 12 --sample_every_n 3
python ml/metrics/rldd_metrics.py --feature_dir ml/features/rldd-fold0 --out_dir ml/metrics/results/rldd

python ml/extract_features.py --dataset dmd --data_root /data/DMD --out_dir ml/features/dmd --subjects 12 --sample_every_n 3
python ml/replay/replay_source.py --csv_dir ml/features/dmd --out_dir ml/replay/timelines/dmd
python ml/metrics/dmd_metrics.py --timeline_dir ml/replay/timelines/dmd --feature_dir ml/features/dmd --out_dir ml/metrics/results/dmd

python ml/calibration/calibrate.py --dataset UTA-RLDD --feature_dir ml/features/rldd-fold0 --timeline_dir ml/replay/timelines/rldd --out ml/calibration/results/rldd.json --write-policy
```

Replay invokes the production TypeScript `MacroFatigueService`, `ForecastEngine`, and `InterventionEngine`. It requires the backend npm dependencies and writes Prisma state only to `pass4_replay.db` under the replay output folder. It refuses a non-replay SQLite URL. `CH_I <= 0.30` remains an engine invariant. Learned research parameters are recorded with provenance and are not silently applied to runtime policy. The RLDD adapter's generated five-way subject fold map is deterministic but is **not claimed to match the dataset's official fold assignment**; use the official assignment manifest before publishing comparable benchmark results.

## Results table to complete after data run

| Dataset / task | Subjects / videos | Held-out split | Metric | Estimate (95% CI) | Per-fold results |
| --- | ---: | --- | --- | --- | --- |
| YawDD: Var(MAR) ROC | — | Subject-wise | AUC, TPR/FPR by threshold | N/A | N/A |
| YawDD: second event feature | — | Subject-wise | AUC | N/A | N/A |
| RLDD: EAR only / +MAR / +pitch | — | Official subject folds | AUC; sensitivity at 1 FA/hour | N/A | N/A |
| DMD: reactive / forecast / coupled | — | Subject-wise | Hit rate, lead time, false alerts/hour | N/A | N/A |
| Calibration vs hand-set policy | — | Training-only fit; held-out evaluation | AUC and parameter values | N/A | N/A |

## Failure analysis to record

Report performance and invalid-face fraction by visible glasses/occlusion, illumination, facial hair, head pose, camera placement, and face size. Keep “not observed” distinct from “no effect”; the current workspace contains no annotated examples for these strata.

## Limitations

- RGB-only feature extraction cannot establish performance on NIR/IR sensors.
- Dataset behavior may be acted or self-reported and may not represent naturally occurring fatigue while driving.
- A small number of independent subjects can make confidence intervals wide even when each subject contributes many frames; inference must resample subjects, not frames.
- Dataset-level labels repeated across a video do not provide event onset timing. DMD microsleep lead-time scoring requires timestamped event annotations; coarse video labels are insufficient.
- The edge worker currently lives in an embedded checkout whose parent Git repository has a gitlink but no `.gitmodules` mapping. Until that component is restored as a managed submodule, changes to its edge code cannot be committed reproducibly alongside this pipeline. The feature primitives in `ml/shared/` are the intended common module.

## License and consent checklist

- [ ] Confirm dataset license and research/commercial use rights before downloading or running extraction.
- [ ] Confirm participant consent covers this specific secondary analysis; do not infer permission from public availability.
- [ ] Keep raw video outside Git and outside replay outputs; commit only aggregate metrics and approved derived feature CSVs.
- [ ] Verify whether derived facial measurements remain personal/sensitive data under the dataset terms and applicable institutional rules.
- [ ] Cite each dataset and retain its access/consent documentation with the experiment record.
- [ ] YawDD is distributed through IEEE DataPort; check its access terms and participant-information file before use: https://doi.org/10.21227/e1qm-hb90
- [ ] UTA-RLDD's official page requests citation of its paper and documents five subject folds; confirm any access terms presented at download: https://sites.google.com/view/utarldd/home
- [ ] DMD's current official site states academic-only use and CC BY-NC-ND 4.0; honor attribution and noncommercial/no-derivatives restrictions: https://dmd.vicomtech.org/

## Proposed outcome-label sources

Use dataset-provided DMD temporal annotations, UTA-RLDD participant state labels with official subject folds, YawDD folder/video behavior labels, or a consented user-recorded fixture with timestamped independent annotations. For deployment outcomes, consider consented, de-identified safety-event adjudication and verified incident / near-miss records only after governance review. None of these labels are currently available in this workspace.
