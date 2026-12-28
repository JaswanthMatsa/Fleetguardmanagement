import { useEffect, useState } from 'react';
import type { Confusion } from '../components/Charts';
import api, { errorText } from '../services/api';

export interface Model { model: string; roc_auc: number; pr_auc: number; roc_auc_95ci: [number, number] | null; precision: number; recall: number; f1: number; brier: number; ece: number; confusion: Confusion; latency?: { p50_ms: number; p95_ms: number }; rmse_to_truth?: number; mae_to_truth?: number; test_cost?: number; test_cost_95ci?: [number, number]; features?: number; lightgbm_minus_this_auc_95ci?: [number, number]; extra_cost_vs_served_95ci?: [number, number] }
type Curves = Record<string, [number, number][]>;
type Shap = { feature: string; label?: string; mean_abs_shap: number }[];
interface BudgetRow { method: string; false_alarms: number; monte_carlo_se: number; over_budget: boolean; drowsy_blocks_caught: number; drowsy_people_caught: number; median_blinks_to_alarm: number | null }
export interface Research {
  alarm_budget?: { data: { people: number; people_with_at_least: Record<string, number> }; protocol: string; budgets: number[]; by_budget: Record<string, BudgetRow[]>; ablation: Record<string, BudgetRow[]>; longer_trips: Record<string, Record<string, { blocks: number; any_false_alarm: number; blocks_with_false_alarm: number }[]>>; drivers_needed: { budget: number; per_hour: number; drivers: number }[]; microseconds_per_look: number; limits: string[] };
  risk_simulation?: { data: { rows: number; split: { train: number; validation: number; test: number } }; oracle: { roc_auc: number }; models: Model[]; ablation_drop_one: { removed: string; roc_auc: number; change: number }[]; monotonicity: { unconstrained: number; monotone: number }; global_shap: Shap; roc: Curves; limits: string[] };
  drowsiness?: { data: { people: number; windows: number; cite: string }; protocol: string; tasks: Record<string, Model[]>; ablation: { features: string; count: number; roc_auc: number; roc_auc_95ci: [number, number] }[]; severity_regression: Record<'lightgbm' | 'mean_predictor', { rmse: number; mae: number }>; roc: Curves; global_shap: Shap; limits: string[] };
  maintenance_aps?: { data: { train_rows: number; test_rows: number; test_failures: number; sensors: number }; protocol: string; models: Model[]; ablation: { variant: string; cv_cost: number; test_cost: number; roc_auc: number }[]; roc: Curves; global_shap: Shap; limits: string[] };
  rag?: { data: { documents: number; chunks: number; questions_test: number; unanswerable_test: number; note: string }; methods: { method: string; recall_at_1: number; recall_at_3: number; recall_at_5: number; mrr_at_10: number; recall_at_5_95ci: [number, number]; mrr_at_10_95ci: [number, number] }[]; chunking: { chunking: string; chunks: number; recall_at_5: number; mrr_at_10: number }[]; refusal: { answered_when_it_should: number; refused_when_it_should: number }; latency: { p50_ms: number; p95_ms: number }; limits: string[] };
}

let cache: Research | null = null;
export const useResearch = () => {
  const [data, setData] = useState(cache);
  const [error, setError] = useState('');
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (cache) return;
    api.get<Research>('/ai/research').then((r) => { cache = r.data; setData(r.data); setError(''); }).catch((e) => setError(errorText(e)));
  }, [tries]);
  return { data, error, reload: () => { setError(''); setTries((n) => n + 1); } };
};
export const served = (m?: Model[]) => m?.find((x) => /served|tuned/.test(x.model)) ?? m?.[m.length - 1];
