import { useState, useEffect } from 'react';
import { io } from 'socket.io-client';
import axios from 'axios';

export interface SafetyStateData {
  vehicleId: string;
  driverId?: string;
  cognitiveHeadroom: {
    cognitiveHeadroomIndex: number;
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
    predicted_seconds_to_critical?: number | null;
    forecast_confidence?: number;
    forecast_slope?: number | null;
    forecast_active?: boolean;
    forecast_tier?: string;
    forecast_delayed?: boolean;
    delay_reason?: string;
    recent_ch_i_history?: { timestamp: number; chI: number }[];
    macroMfi?: number;
    macroState?: string;
    forecastTargetThreshold?: number;
    macroAdvisoryEmitted?: boolean;
  };
  recoveryState: {
    vehicleId: string;
    driverId?: string;
    activeStage: number;
    requiredRecoveryWindowSec: number;
    observedAttentiveSec: number;
    isRecovered: boolean;
  };
  mlRisk: {
    riskProbability: number;
    riskScorePct: number;
    riskLevel: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
    recommendedAction: string;
    featureContributions: { factor: string; impact: number; status: string }[];
  };
  timestamp: string;
}

const DEFAULT_SAFETY_STATE: SafetyStateData = {
  vehicleId: 'KA-01-EQ-9821',
  cognitiveHeadroom: {
    cognitiveHeadroomIndex: 0.825,
    headroomLevel: 'OPTIMAL',
    rawStage: 0,
    modulatedStage: 0,
    isSuppressed: false,
    recommendedIntervention: 'NONE',
    safetyVectorBreakdown: {
      ocularStrain: 0.08,
      oralStrain: 0.03,
      steeringStrain: 0.04,
      lateralKinematicStrain: 0.015
    },
    macroMfi: 0.08,
    macroState: 'INACTIVE',
    forecastTargetThreshold: 0.30,
    macroAdvisoryEmitted: false
  },
  recoveryState: {
    vehicleId: 'KA-01-EQ-9821',
    activeStage: 0,
    requiredRecoveryWindowSec: 3.2,
    observedAttentiveSec: 0.0,
    isRecovered: true
  },
  mlRisk: {
    riskProbability: 0.12,
    riskScorePct: 12.0,
    riskLevel: 'LOW',
    recommendedAction: 'Nominal Driving Parameters • Safe Operation',
    featureContributions: [
      { factor: 'Driver Fatigue (EAR)', impact: 0.04, status: 'NORMAL' },
      { factor: 'Cruising Speed', impact: 0.18, status: 'NORMAL' },
      { factor: 'Kinematic Maneuver', impact: 0.03, status: 'NORMAL' }
    ]
  },
  timestamp: new Date().toISOString()
};

export const useSafetyState = (vehicleId?: string) => {
  const [safetyState, setSafetyState] = useState<SafetyStateData>(DEFAULT_SAFETY_STATE);

  useEffect(() => {
    const socket = io(import.meta.env.VITE_BACKEND_URL || window.location.origin, {
      transports: ['websocket', 'polling']
    });

    socket.on('connect', () => {
      socket.emit('join-room', 'fleet-telemetry');
    });

    socket.on('safety:state:update', (data: SafetyStateData) => {
      if (!vehicleId || data.vehicleId === vehicleId) {
        setSafetyState(data);
      }
    });

    // Initial fetch fallback
    const fetchLatest = async () => {
      try {
        const resp = await axios.get('/api/risk/latest');
        if (resp.data && Array.isArray(resp.data) && resp.data.length > 0) {
          const match = vehicleId ? resp.data.find((v: any) => v.vehicleId === vehicleId || v.plateNumber === vehicleId) : resp.data[0];
          setSafetyState(match || resp.data[0]);
        }
      } catch {}
    };
    fetchLatest();

    return () => {
      socket.disconnect();
    };
  }, [vehicleId]);

  return safetyState;
};

export default useSafetyState;
