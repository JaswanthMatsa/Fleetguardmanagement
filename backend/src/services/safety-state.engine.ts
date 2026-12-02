/**
 * FleetGuard AI - Cognitive Headroom Engine (Safety State Processor)
 * Patentable Technology: Cognitive Load-Aware Closed-Loop Intervention
 * 
 * Computes Cognitive Headroom Index (CH_I):
 * CH_I = 1.0 - [0.4 * (1 - EAR) + 0.2 * MAR] - [0.3 * |d_theta_steer/dt| + 0.1 * |a_lat|]
 */

export interface DriverBioKinematicVector {
  ear: number;            // Eye Aspect Ratio (0.0 to 0.45)
  mar?: number;           // Mouth Aspect Ratio (0.0 to 0.8)
  steerRate: number;      // |d(theta_steer)/dt| in rad/s or normalized [0.0 - 1.0]
  latAccel: number;       // Lateral acceleration in g [0.0 - 1.0]
  rawStage: number;       // 0: Attentive, 1: Advisory, 2: Warning, 3: Critical
  speed: number;          // Vehicle speed in km/h
}

export interface CognitiveStateResult {
  cognitiveHeadroomIndex: number; // [0.0 to 1.0]
  headroomLevel: 'OPTIMAL' | 'MODERATE' | 'LOW' | 'CRITICAL_STRAIN';
  rawStage: number;
  modulatedStage: number;
  isSuppressed: boolean;
  suppressionReason?: string;
  recommendedIntervention: 'LEVEL_1_VISUAL' | 'LEVEL_2_HAPTIC' | 'LEVEL_3_ACOUSTIC_EMERGENCY' | 'NONE';
  safetyVectorBreakdown: {
    ocularStrain: number;
    oralStrain: number;
    steeringStrain: number;
    lateralKinematicStrain: number;
  };
  // Predictive Time-to-Critical Forecasting Data Contract
  predicted_seconds_to_critical?: number | null;
  forecast_confidence?: number;
  forecast_slope?: number | null;
  forecast_active?: boolean;
  forecast_tier?: string;
  forecast_delayed?: boolean;
  delay_reason?: string;
  recent_ch_i_history?: { timestamp: number; chI: number }[];
  tier1Text?: string;
  voiceNote?: string;
  macroMfi?: number;
  macroState?: string;
  forecastTargetThreshold?: number;
  macroAdvisoryEmitted?: boolean;
}

export class SafetyStateEngine {
  /**
   * Computes the Cognitive Headroom Index (CH_I) and applies patentable alert modulation.
   */
  public static evaluateHeadroom(vector: DriverBioKinematicVector): CognitiveStateResult {
    const ear = Math.max(0.0, Math.min(1.0, vector.ear));
    const mar = Math.max(0.0, Math.min(1.0, vector.mar || 0.15));

    // Normalize steering rate to [0.0 - 1.0] (where 30 deg/s or 0.5 rad/s is high load)
    const normSteerRate = Math.min(1.0, Math.abs(vector.steerRate) / 25.0);
    // Normalize lateral acceleration to [0.0 - 1.0] (where 0.3g is high cornering/swerving)
    const normLatAccel = Math.min(1.0, Math.abs(vector.latAccel) / 0.35);

    // Partial strain components
    const ocularStrain = 0.4 * (1.0 - ear);
    const oralStrain = 0.2 * mar;
    const steeringStrain = 0.3 * normSteerRate;
    const lateralKinematicStrain = 0.1 * normLatAccel;

    // Total Cognitive Headroom Index (CH_I)
    let chi = 1.0 - (ocularStrain + oralStrain) - (steeringStrain + lateralKinematicStrain);
    chi = Math.max(0.0, Math.min(1.0, chi));
    chi = Math.round(chi * 1000) / 1000;

    // Headroom Level Classification
    let headroomLevel: 'OPTIMAL' | 'MODERATE' | 'LOW' | 'CRITICAL_STRAIN';
    if (chi >= 0.60) {
      headroomLevel = 'OPTIMAL';
    } else if (chi >= 0.45) {
      headroomLevel = 'MODERATE';
    } else if (chi >= 0.30) {
      headroomLevel = 'LOW';
    } else {
      headroomLevel = 'CRITICAL_STRAIN';
    }

    // Modulation & Suppression State Machine
    let modulatedStage = vector.rawStage;
    let isSuppressed = false;
    let suppressionReason: string | undefined;
    let recommendedIntervention: 'LEVEL_1_VISUAL' | 'LEVEL_2_HAPTIC' | 'LEVEL_3_ACOUSTIC_EMERGENCY' | 'NONE' = 'NONE';

    // Rule 1: High Headroom (CH_I >= 0.60) -> Unrestricted Level 3 Acoustic Siren
    if (chi >= 0.60) {
      if (vector.rawStage === 3) {
        recommendedIntervention = 'LEVEL_3_ACOUSTIC_EMERGENCY';
      } else if (vector.rawStage === 2) {
        recommendedIntervention = 'LEVEL_2_HAPTIC';
      } else if (vector.rawStage === 1) {
        recommendedIntervention = 'LEVEL_1_VISUAL';
      }
    }
    // Rule 2: Low Headroom (CH_I < 0.35) during active vehicle maneuvers -> Suppress loud siren to avoid startle reflex
    else if (chi < 0.35 && (normSteerRate > 0.4 || normLatAccel > 0.4)) {
      if (vector.rawStage === 3) {
        // Downgrade Stage 3 loud acoustic alarm to Level 2 subtle haptic/visual pulse until maneuver subsides
        modulatedStage = 2;
        isSuppressed = true;
        suppressionReason = `Acoustic startle hazard prevented: Low Headroom (CH_I=${chi}) during high kinematics (|a_lat|=${vector.latAccel.toFixed(2)}g, SteerRate=${vector.steerRate.toFixed(1)}°/s). Downgraded to Haptic/Visual.`;
        recommendedIntervention = 'LEVEL_2_HAPTIC';
      } else if (vector.rawStage === 2) {
        recommendedIntervention = 'LEVEL_2_HAPTIC';
      } else if (vector.rawStage === 1) {
        recommendedIntervention = 'LEVEL_1_VISUAL';
      }
    } else {
      // Moderate Headroom
      if (vector.rawStage === 3) {
        recommendedIntervention = 'LEVEL_3_ACOUSTIC_EMERGENCY';
      } else if (vector.rawStage === 2) {
        recommendedIntervention = 'LEVEL_2_HAPTIC';
      } else if (vector.rawStage === 1) {
        recommendedIntervention = 'LEVEL_1_VISUAL';
      }
    }

    return {
      cognitiveHeadroomIndex: chi,
      headroomLevel,
      rawStage: vector.rawStage,
      modulatedStage,
      isSuppressed,
      suppressionReason,
      recommendedIntervention,
      safetyVectorBreakdown: {
        ocularStrain: Math.round(ocularStrain * 1000) / 1000,
        oralStrain: Math.round(oralStrain * 1000) / 1000,
        steeringStrain: Math.round(steeringStrain * 1000) / 1000,
        lateralKinematicStrain: Math.round(lateralKinematicStrain * 1000) / 1000
      }
    };
  }
}
