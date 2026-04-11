import { Fingerprint } from './storage';

export const PENALTY_LEVEL = -100; // dBm penalty for missing APs

export const computeDistance = (sig1: Record<string, number>, sig2: Record<string, number>): number => {
  const allBssids = new Set([...Object.keys(sig1), ...Object.keys(sig2)]);
  let distanceSq = 0;
  
  for (const bssid of allBssids) {
    const level1 = sig1[bssid] ?? PENALTY_LEVEL;
    const level2 = sig2[bssid] ?? PENALTY_LEVEL;
    distanceSq += Math.pow(level1 - level2, 2);
  }
  
  return Math.sqrt(distanceSq);
};

export const predictKnn = (
  currentScan: Record<string, number>,
  fingerprints: Fingerprint[],
  k: number = 5
): { label: string; x: number; y: number; confidence: number } | null => {
  if (fingerprints.length === 0) return null;

  // Calculate distances
  const distances = fingerprints.map(fp => {
    return {
      fp,
      distance: computeDistance(currentScan, fp.signals),
    };
  });

  // Sort by distance ascending
  distances.sort((a, b) => a.distance - b.distance);

  // Take top K
  const topK = distances.slice(0, k);

  const labelCounts: Record<string, number> = {};
  let sumX = 0;
  let sumY = 0;

  for (const item of topK) {
    labelCounts[item.fp.label] = (labelCounts[item.fp.label] || 0) + 1;
    sumX += item.fp.x;
    sumY += item.fp.y;
  }

  let bestLabel = topK[0].fp.label;
  let maxCount = 0;
  for (const [lbl, cnt] of Object.entries(labelCounts)) {
    if (cnt > maxCount) {
      maxCount = cnt;
      bestLabel = lbl;
    }
  }

  const confidence = maxCount / Math.min(k, fingerprints.length);

  return {
    label: bestLabel,
    x: sumX / topK.length,
    y: sumY / topK.length,
    confidence
  };
};

export class PredictionSmoother {
  private history: string[] = [];
  private lastPrediction: { label: string; x: number; y: number; confidence: number } | null = null;
  
  public getSmoothedPrediction(
    currentScan: Record<string, number>,
    fingerprints: Fingerprint[],
    k: number = 5
  ) {
    const pred = predictKnn(currentScan, fingerprints, k);
    if (!pred) return null;

    let effectivePrediction = pred;

    // 1. Confidence Threshold
    if (pred.confidence < 0.60) {
       if (this.lastPrediction) {
          effectivePrediction = this.lastPrediction;
       }
    } else {
       this.lastPrediction = pred;
    }

    // 2. Majority Voting over last 2
    this.history.push(effectivePrediction.label);
    if (this.history.length > 2) {
      this.history.shift();
    }

    let majorityLabel = effectivePrediction.label;

    if (effectivePrediction.confidence > 0.85) {
      majorityLabel = effectivePrediction.label;
    } else {
      const counts: Record<string, number> = {};
      for (const h of this.history) {
        counts[h] = (counts[h] || 0) + 1;
      }
      let maxLabelCount = 0;
      for (const [lbl, count] of Object.entries(counts)) {
        if (count > maxLabelCount) {
          maxLabelCount = count;
          majorityLabel = lbl;
        }
      }
      // Break ties by preferring the newest effective prediction
      if (maxLabelCount <= 1) {
        majorityLabel = effectivePrediction.label;
      }
    }

    return {
       ...effectivePrediction,
       label: majorityLabel
    };
  }

  public reset() {
    this.history = [];
    this.lastPrediction = null;
  }
}

export const crossValidate = (fingerprints: Fingerprint[], k: number = 5): number => {
  if (fingerprints.length <= 1) return 0;
  
  let correct = 0;
  for (let i = 0; i < fingerprints.length; i++) {
    const testSample = fingerprints[i];
    const trainingSet = fingerprints.filter((_, idx) => idx !== i);
    
    const pred = predictKnn(testSample.signals, trainingSet, k);
    // Simple exact match validation
    if (pred && pred.label === testSample.label) {
      correct++;
    }
  }
  return Math.round((correct / fingerprints.length) * 100); // return percentage
};
