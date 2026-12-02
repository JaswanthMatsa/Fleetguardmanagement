/**
 * FleetGuard AI — Empirical Var(MAR) Sensitivity Analysis (Pass 2 Revised)
 * 
 * Evaluates mouth variance filtering on classes that ALL sustain MAR >= 0.60 for > 2.5s (Candidate=30/30):
 * Classes:
 * 1. Yawn: smooth physiological opening, plateau, and closure (low variance: 0.0004 - 0.0009)
 * 2. Yawn + Twitch: sustained yawn with subtle facial motor twitches (low variance: 0.0005 - 0.0013)
 * 3. Shouting: sustained loud exclamation with articulatory transitions (variance: 0.0100 - 0.0220)
 * 4. Laughing: sustained open-mouth laughter with rapid diaphragmatic tremors (variance: 0.0080 - 0.0190)
 * 5. Held Vowel: sustained vowel phonation (e.g., singing/yelling "Ahhh") with vocal vibrato (variance: 0.0045 - 0.0095)
 * 6. Wide-Mouth Talking: animated speech where mouth aperture remains >= 0.60 throughout (variance: 0.0065 - 0.0180)
 * 
 * 30 seeded windows per class (N = 180 total windows) using Mulberry32 PRNG.
 * Evaluates Var(MAR) classification at thresholds: 0.004, 0.008, 0.012.
 */

class SeededRNG {
  private s: number;
  constructor(seed = 42) {
    this.s = seed;
  }
  // Mulberry32
  public next(): number {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  public gaussian(mean = 0, std = 1): number {
    const u1 = Math.max(1e-9, this.next());
    const u2 = this.next();
    const z0 = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
    return mean + z0 * std;
  }
}

export function calculateVariance(samples: number[]): number {
  if (samples.length < 2) return 0;
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
  const sumSq = samples.reduce((a, b) => a + Math.pow(b - mean, 2), 0);
  return sumSq / (samples.length - 1);
}

export interface WindowData {
  className: string;
  index: number;
  samples: number[];
  variance: number;
  durationSec: number;
  candidateOpening: boolean; // sustained MAR >= 0.60 for > 2.5s (>= 25 frames @ 10Hz)
}

export function generateSustainedSyntheticDataset(): WindowData[] {
  const rng = new SeededRNG(20261022);
  const dataset: WindowData[] = [];
  const frames = 40; // 4.0 seconds @ 10Hz

  // Helper to check if sustained MAR >= 0.60 for at least 25 consecutive frames (> 2.5s)
  function isCandidate(samples: number[]): boolean {
    let run = 0;
    let maxRun = 0;
    for (const val of samples) {
      if (val >= 0.60) {
        run++;
        if (run > maxRun) maxRun = run;
      } else {
        run = 0;
      }
    }
    return maxRun >= 25;
  }

  // 1. YAWN (30 windows)
  // Sustained smooth physiological plateau around 0.74, smooth bell-curve envelope
  for (let i = 0; i < 30; i++) {
    const basePlateau = 0.73 + (rng.next() * 0.06);
    const samples: number[] = [];
    for (let f = 0; f < frames; f++) {
      const tNorm = (f - 20) / 16;
      const envelope = Math.exp(-0.5 * tNorm * tNorm);
      const mar = Math.max(0.62, Math.min(0.85, basePlateau * (0.90 + 0.10 * envelope) + rng.gaussian(0, 0.012)));
      samples.push(mar);
    }
    dataset.push({
      className: 'yawn',
      index: i + 1,
      samples,
      variance: calculateVariance(samples),
      durationSec: 4.0,
      candidateOpening: isCandidate(samples)
    });
  }

  // 2. YAWN + TWITCH (30 windows)
  // Smooth yawn with 2 transient motor flutter ticks
  for (let i = 0; i < 30; i++) {
    const basePlateau = 0.72 + (rng.next() * 0.06);
    const samples: number[] = [];
    const twitchFrames = new Set([12 + (i % 6), 24 + (i % 5)]);
    for (let f = 0; f < frames; f++) {
      let mar = basePlateau + rng.gaussian(0, 0.018);
      if (twitchFrames.has(f)) {
        mar += (rng.next() > 0.5 ? 0.05 : -0.05);
      }
      mar = Math.max(0.61, Math.min(0.86, mar));
      samples.push(mar);
    }
    dataset.push({
      className: 'yawn+twitch',
      index: i + 1,
      samples,
      variance: calculateVariance(samples),
      durationSec: 4.0,
      candidateOpening: isCandidate(samples)
    });
  }

  // 3. SHOUTING (30 windows)
  // Sustained high mouth aperture (MAR 0.62-0.88) with loud articulatory transitions
  for (let i = 0; i < 30; i++) {
    const samples: number[] = [];
    for (let f = 0; f < frames; f++) {
      // Shouting speech envelope: multi-frequency modulations (2.5 Hz + 5 Hz articulators)
      const articulatoryShift = Math.sin(f * 0.7) * 0.11 + Math.cos(f * 1.5) * 0.06;
      const mar = Math.max(0.60, Math.min(0.90, 0.72 + articulatoryShift + rng.gaussian(0, 0.035)));
      samples.push(mar);
    }
    dataset.push({
      className: 'shouting',
      index: i + 1,
      samples,
      variance: calculateVariance(samples),
      durationSec: 4.0,
      candidateOpening: isCandidate(samples)
    });
  }

  // 4. LAUGHING (30 windows)
  // Sustained wide-open mouth (MAR 0.61-0.85) with rapid diaphragmatic tremor (5-7 Hz)
  for (let i = 0; i < 30; i++) {
    const samples: number[] = [];
    for (let f = 0; f < frames; f++) {
      // 5.8 Hz rapid laughter pulse modulation
      const laughterPulse = Math.sin(f * 1.8) * 0.12;
      const mar = Math.max(0.60, Math.min(0.88, 0.70 + laughterPulse + rng.gaussian(0, 0.03)));
      samples.push(mar);
    }
    dataset.push({
      className: 'laughing',
      index: i + 1,
      samples,
      variance: calculateVariance(samples),
      durationSec: 4.0,
      candidateOpening: isCandidate(samples)
    });
  }

  // 5. HELD VOWEL (30 windows)
  // Sustained vowel phonation (e.g. singing "Ahhh" or holding note) with vocal vibrato
  // Realistic pitch vibrato (5.5 Hz) and minor postural drift produce variance in 0.0045 - 0.0095 range
  for (let i = 0; i < 30; i++) {
    const samples: number[] = [];
    const vibratoAmp = 0.045 + (rng.next() * 0.035); // 0.045 to 0.080
    for (let f = 0; f < frames; f++) {
      const vibrato = Math.sin(f * 1.6 + (i * 0.4)) * vibratoAmp;
      const drift = ((f - 20) / 20) * 0.02;
      const mar = Math.max(0.61, Math.min(0.86, 0.71 + vibrato + drift + rng.gaussian(0, 0.015)));
      samples.push(mar);
    }
    dataset.push({
      className: 'held vowel',
      index: i + 1,
      samples,
      variance: calculateVariance(samples),
      durationSec: 4.0,
      candidateOpening: isCandidate(samples)
    });
  }

  // 6. WIDE-MOUTH TALKING (30 windows)
  // Animated expressive speech where mouth aperture stays >= 0.60 across vowel transitions
  for (let i = 0; i < 30; i++) {
    const samples: number[] = [];
    for (let f = 0; f < frames; f++) {
      // 2.2 Hz syllable transitions staying in upper MAR envelope
      const syllableMotion = Math.sin(f * 0.8 + (i * 0.5)) * 0.09;
      const mar = Math.max(0.60, Math.min(0.88, 0.70 + syllableMotion + rng.gaussian(0, 0.03)));
      samples.push(mar);
    }
    dataset.push({
      className: 'wide-mouth talking',
      index: i + 1,
      samples,
      variance: calculateVariance(samples),
      durationSec: 4.0,
      candidateOpening: isCandidate(samples)
    });
  }

  return dataset;
}

export function runSensitivityAnalysis() {
  const dataset = generateSustainedSyntheticDataset();
  const thresholds = [0.004, 0.008, 0.012];

  console.log('=========================================================================================================');
  console.log('🔬 EMPIRICAL Var(MAR) SENSITIVITY ANALYSIS (Pass 2: Sustained MAR >= 0.60 for > 2.5s, N=180)');
  console.log('=========================================================================================================\n');

  const classes = ['yawn', 'yawn+twitch', 'shouting', 'laughing', 'held vowel', 'wide-mouth talking'];
  console.log('Class Variance Distributions (Mean ± Std, [Min - Max], Candidate Count):');
  console.log('---------------------------------------------------------------------------------------------------------');
  for (const c of classes) {
    const subset = dataset.filter(d => d.className === c);
    const variances = subset.map(d => d.variance);
    const meanVar = variances.reduce((a, b) => a + b, 0) / variances.length;
    const stdVar = Math.sqrt(variances.reduce((a, b) => a + Math.pow(b - meanVar, 2), 0) / variances.length);
    const minVar = Math.min(...variances);
    const maxVar = Math.max(...variances);
    const candidateCount = subset.filter(d => d.candidateOpening).length;
    console.log(
      `  ${c.padEnd(19)}: Mean = ${meanVar.toFixed(6)} | Std = ${stdVar.toFixed(6)} | Range = [${minVar.toFixed(6)}, ${maxVar.toFixed(6)}] | Candidates: ${candidateCount}/${subset.length}`
    );
  }

  console.log('\nPer-Threshold Performance Table (Candidate Opening >= 2.5s Required):');
  console.log('======================================================================================================================');
  console.log('Threshold | Class               | Total | Candidate | Accepted Yawn | Rejected Speech | True Rate (%)  | False Rate (%)');
  console.log('----------------------------------------------------------------------------------------------------------------------');

  for (const thresh of thresholds) {
    for (const c of classes) {
      const subset = dataset.filter(d => d.className === c);
      const isActualYawn = (c === 'yawn' || c === 'yawn+twitch');

      let acceptedAsYawn = 0;
      let rejectedAsSpeech = 0;

      for (const item of subset) {
        // Filter rule: candidate mouth opening (MAR >= 0.60 for > 2.5s) AND Var(MAR) <= threshold
        if (item.candidateOpening && item.variance <= thresh) {
          acceptedAsYawn++;
        } else {
          rejectedAsSpeech++;
        }
      }

      const total = subset.length;
      const candidates = subset.filter(s => s.candidateOpening).length;
      let trueRate: number;
      let falseRate: number;

      if (isActualYawn) {
        trueRate = (acceptedAsYawn / total) * 100.0;
        falseRate = (rejectedAsSpeech / total) * 100.0;
        console.log(
          `  ${thresh.toFixed(3).padEnd(8)}| ${c.padEnd(20)}| ${total.toString().padEnd(6)}| ${candidates.toString().padEnd(10)}| ${acceptedAsYawn.toString().padEnd(14)}| ${rejectedAsSpeech.toString().padEnd(16)}| TP: ${trueRate.toFixed(1).padStart(5)}%    | FN: ${falseRate.toFixed(1).padStart(5)}%`
        );
      } else {
        trueRate = (rejectedAsSpeech / total) * 100.0;
        falseRate = (acceptedAsYawn / total) * 100.0;
        console.log(
          `  ${thresh.toFixed(3).padEnd(8)}| ${c.padEnd(20)}| ${total.toString().padEnd(6)}| ${candidates.toString().padEnd(10)}| ${acceptedAsYawn.toString().padEnd(14)}| ${rejectedAsSpeech.toString().padEnd(16)}| TN: ${trueRate.toFixed(1).padStart(5)}%    | FP: ${falseRate.toFixed(1).padStart(5)}%`
        );
      }
    }
    console.log('----------------------------------------------------------------------------------------------------------------------');
  }

  // Macro Summary Across Thresholds
  console.log('\nMacro Summary Across Thresholds (Yawns N=60, Sustained Open Speech N=120):');
  console.log('----------------------------------------------------------------------------------------------------------------------');
  console.log('Threshold | Yawn Sensitivity (TP Rate) | Non-Yawn Specificity (TN Rate) | False Positive Rate | False Negative Rate');
  console.log('----------------------------------------------------------------------------------------------------------------------');
  for (const thresh of thresholds) {
    const yawns = dataset.filter(d => d.className === 'yawn' || d.className === 'yawn+twitch');
    const nonYawns = dataset.filter(d => d.className !== 'yawn' && d.className !== 'yawn+twitch');

    const tp = yawns.filter(d => d.candidateOpening && d.variance <= thresh).length;
    const fn = yawns.length - tp;

    const fp = nonYawns.filter(d => d.candidateOpening && d.variance <= thresh).length;
    const tn = nonYawns.length - fp;

    const sens = (tp / yawns.length) * 100.0;
    const spec = (tn / nonYawns.length) * 100.0;
    const fpr = (fp / nonYawns.length) * 100.0;
    const fnr = (fn / yawns.length) * 100.0;

    console.log(
      `  ${thresh.toFixed(3).padEnd(8)}| ${sens.toFixed(1).padStart(18)}%       | ${spec.toFixed(1).padStart(20)}%       | ${fpr.toFixed(1).padStart(13)}%      | ${fnr.toFixed(1).padStart(13)}%`
    );
  }
  console.log('======================================================================================================================\n');
}

runSensitivityAnalysis();
