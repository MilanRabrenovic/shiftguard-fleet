import calibrationArtifact from "../../../fixtures/shiftguard/uci-hydraulic-calibration.json" with {type: "json"};

type PlantPoint = {pressure: number; temperature: number; vibration: number};

const round = (value: number, digits = 2): number => Number(value.toFixed(digits));
const pair = (value: number[]): readonly [number, number] => [value[0]!, value[1]!];
const interpolate = (from: PlantPoint, to: PlantPoint, progress: number): PlantPoint => ({
  pressure: round(from.pressure + (to.pressure - from.pressure) * progress, 1),
  temperature: round(from.temperature + (to.temperature - from.temperature) * progress, 1),
  vibration: round(from.vibration + (to.vibration - from.vibration) * progress, 2)
});

const mapping = calibrationArtifact.simulatorMapping;

export const UCI_HYDRAULIC_CALIBRATION = {
  source: calibrationArtifact.source,
  selection: calibrationArtifact.selection,
  statistics: calibrationArtifact.conditionStatistics,
  healthy: mapping.syntheticHealthyBaseline,
  reducedCooling: mapping.mappedReducedCooling,
  nearTotalFailure: mapping.mappedNearTotalFailure,
  referenceBands: {
    healthy: {
      pressure: pair(mapping.mappedReferenceBands.healthy.pressure),
      temperature: pair(mapping.mappedReferenceBands.healthy.temperature),
      vibration: pair(mapping.mappedReferenceBands.healthy.vibration)
    },
    reducedCooling: {
      pressure: pair(mapping.mappedReferenceBands.reducedCooling.pressure),
      temperature: pair(mapping.mappedReferenceBands.reducedCooling.temperature),
      vibration: pair(mapping.mappedReferenceBands.reducedCooling.vibration)
    }
  },
  interventionOutcomesAreSimulated: mapping.interventionOutcomesAreSimulated
} as const;

export const SHIFTGUARD_DETECTOR_BANDS = {
  pressureDelta: UCI_HYDRAULIC_CALIBRATION.healthy.pressure - UCI_HYDRAULIC_CALIBRATION.reducedCooling.pressure,
  temperatureDelta: UCI_HYDRAULIC_CALIBRATION.reducedCooling.temperature - UCI_HYDRAULIC_CALIBRATION.healthy.temperature,
  vibrationDelta: UCI_HYDRAULIC_CALIBRATION.reducedCooling.vibration - UCI_HYDRAULIC_CALIBRATION.healthy.vibration,
  correlatedRatio: 0.55,
  incidentIndex: 55
} as const;

export const mappedDegradationTarget = (strength: "MILD" | "NOMINAL" | "SEVERE"): PlantPoint => {
  const healthy = UCI_HYDRAULIC_CALIBRATION.healthy;
  if (strength === "MILD") return interpolate(healthy, UCI_HYDRAULIC_CALIBRATION.reducedCooling, 0.7);
  if (strength === "SEVERE") return UCI_HYDRAULIC_CALIBRATION.nearTotalFailure;
  return UCI_HYDRAULIC_CALIBRATION.reducedCooling;
};

export const mappedDegradationSample = (strength: "MILD" | "NOMINAL" | "SEVERE", progress: number): PlantPoint =>
  interpolate(UCI_HYDRAULIC_CALIBRATION.healthy, mappedDegradationTarget(strength), progress);

export const FIRST_ACTION_TARGETS = {
  RESPONSIVE: interpolate(UCI_HYDRAULIC_CALIBRATION.reducedCooling, UCI_HYDRAULIC_CALIBRATION.healthy, 0.32),
  RESISTANT: interpolate(UCI_HYDRAULIC_CALIBRATION.reducedCooling, UCI_HYDRAULIC_CALIBRATION.nearTotalFailure, 0.45)
} as const;

export const RECOVERY_TARGET: PlantPoint = {pressure: 96.2, temperature: 72, vibration: 2.3};
export const RECOVERY_ENVELOPE = {minimumPressure: 95, maximumTemperature: 75, maximumVibration: 2.35} as const;
