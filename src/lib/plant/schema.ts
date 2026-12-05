import { z } from 'zod';
import {
  BASELINE_CSTR_INPUT,
  type CstrInput,
  CstrInputSchema,
  type CstrResult,
} from '@/lib/cstr/schema';
import type {
  BellDelawareSummary,
  HxAxialNode,
  HxFlowArrangement,
  HxResistanceBreakdown,
  TubeHydraulicsSummary,
} from '@/lib/heatExchanger/schema';

export const PlantExchangerInputSchema = z.object({
  mColdKgS: z.number().min(1.0).max(15.0),
  tColdInC: z.number().min(10.0).max(36.0),
  foulingFactor: z.number().min(0.0).max(0.003),
  baffleCount: z.number().int().min(3).max(14),
  baffleCutPct: z.number().min(15.0).max(45.0),
  pluggedTubePct: z.number().min(0.0).max(60.0),
  flowArrangement: z.enum(['counter-current', 'co-current']),
  tubePasses: z.union([z.literal(1), z.literal(2)]),
});

export type PlantExchangerInput = z.infer<typeof PlantExchangerInputSchema>;

export const PlantColumnInputSchema = z
  .object({
    boilupKmolH: z.number().min(140.0).max(520.0),
    distillateFrac: z.number().min(0.12).max(0.55),
    stages: z.number().int().min(8).max(18),
    feedStage: z.number().int().min(2).max(17),
    topPressureBar: z.number().min(0.3).max(1.2),
    columnDiameterM: z.number().min(1.0).max(3.0),
  })
  .superRefine((val, ctx) => {
    if (val.feedStage >= val.stages) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['feedStage'],
        message: `feedStage (${val.feedStage}) must be strictly less than total stages (${val.stages}) because stage ${val.stages} is the partial reboiler.`,
      });
    }
  });

export type PlantColumnInput = z.infer<typeof PlantColumnInputSchema>;

export const PlantInputSchema = z.object({
  r100: CstrInputSchema,
  e100: PlantExchangerInputSchema,
  t101: PlantColumnInputSchema,
});

export type PlantInput = z.infer<typeof PlantInputSchema>;

/** Exact stoichiometry: MW(PO) + MW(H2O) = 58.080 + 18.015 = 76.095 = MW(PG). */
export const PLANT_MW = {
  po: 58.08,
  meoh: 32.042,
  h2o: 18.015,
  pg: 76.095,
} as const;

export const PLANT_SPEC = {
  r100MinConv: 0.78,
  r100MinTempC: 55.0,
  r100MaxTempC: 82.0,
  r100MaxPressureBar: 3.5,
  e100MaxOutletTempC: 55.0,
  t101MaxFloodFrac: 0.85,
  t101MinXd: 0.88,
  t101MaxXb: 0.04,
  t101MaxPoSlipKgH: 500.0,
} as const;

export const BASELINE_PLANT_INPUT: PlantInput = {
  r100: { ...BASELINE_CSTR_INPUT },
  e100: {
    mColdKgS: 4.8,
    tColdInC: 18.0,
    foulingFactor: 0.00015,
    baffleCount: 10,
    baffleCutPct: 25.0,
    pluggedTubePct: 0.0,
    flowArrangement: 'counter-current',
    tubePasses: 2,
  },
  t101: {
    boilupKmolH: 240.0,
    distillateFrac: 0.255,
    stages: 12,
    feedStage: 6,
    topPressureBar: 0.32,
    columnDiameterM: 1.45,
  },
};

export interface PlantSpeciesMolar {
  po: number;
  meoh: number;
  h2o: number;
  pg: number;
}

export interface PlantStream {
  id: 'S-1' | 'S-2' | 'S-3' | 'S-4' | 'S-5' | 'S-VENT';
  label: string;
  phase: 'liquid' | 'two-phase' | 'vapor';
  tempC: number;
  pressureBar: number;
  molarFlowKmolH: number;
  massFlowKgH: number;
  massFlowKgS: number;
  speciesKmolH: PlantSpeciesMolar;
  moleFrac: PlantSpeciesMolar;
  q: number;
  vaporFrac: number;
  enthalpyKW: number;
}

export interface PlantExchangerResult {
  mHotKgS: number;
  tHotInC: number;
  tHotOutC: number;
  tColdInC: number;
  tColdOutC: number;
  dutyKW: number;
  dutyMW: number;
  uOverallWm2K: number;
  uCleanWm2K: number;
  areaActiveM2: number;
  lmtdCounterC: number;
  ftCorrection: number;
  effectiveness: number;
  ntu: number;
  deltaTMinApproachC: number;
  flowArrangement: HxFlowArrangement;
  effectivePasses: 1 | 2;
  bellDelaware: BellDelawareSummary;
  tubeSide: TubeHydraulicsSummary;
  resistances: HxResistanceBreakdown;
  axialProfile: HxAxialNode[];
  energyBalanceErrRel: number;
  rateClosureErrRel: number;
  warnings: string[];
}

export interface PlantStageState {
  stage: number;
  tempC: number;
  pressureBar: number;
  xLight: number;
  yLight: number;
}

export interface PlantColumnResult {
  stages: number;
  feedStage: number;
  topPressureBar: number;
  bottomPressureBar: number;
  columnDeltaPBar: number;
  feedFlowKmolH: number;
  zFeedLight: number;
  qFeed: number;
  bubblePointFeedC: number;
  alphaEff: number;
  D: number;
  B: number;
  xD: number;
  xB: number;
  refluxRatio: number;
  Vrect: number;
  Lrect: number;
  Vstrip: number;
  Lstrip: number;
  qcKW: number;
  qrKW: number;
  rectFloodFrac: number;
  stripFloodFrac: number;
  maxFloodFrac: number;
  downcomerBackupFrac: number;
  weepRatio: number;
  hydraulicRegime:
    | 'normal'
    | 'approaching_flood'
    | 'jet_flooding'
    | 'downcomer_flooding'
    | 'weeping';
  stageProfiles: PlantStageState[];
  pgRecoveryPct: number;
  poSlipOverheadKgH: number;
  warnings: string[];
}

export type PlantUnitStatus = 'in_spec' | 'warning' | 'alarm';
export type PlantFocusId = 'overview' | 'r100' | 'e100' | 't101';

export type PlantWarningCode =
  | 'R100_WASHOUT_PO_SLIP'
  | 'R100_RUNAWAY_RELIEF'
  | 'E100_FOULING_OVERHEAT'
  | 'E100_COCURRENT_PINCH'
  | 'S3_FLASH_VAPOR'
  | 'T101_JET_FLOODING'
  | 'T101_DOWNCOMER_FLOOD'
  | 'T101_WEEPING'
  | 'PG_PURITY_DROP';

export interface PlantResult {
  inputs: PlantInput;
  streams: {
    s1: PlantStream;
    s2: PlantStream;
    s3: PlantStream;
    s4: PlantStream;
    s5: PlantStream;
    sVent: PlantStream;
  };
  r100: CstrResult;
  e100: PlantExchangerResult;
  t101: PlantColumnResult;
  unitStatus: {
    r100: PlantUnitStatus;
    e100: PlantUnitStatus;
    t101: PlantUnitStatus;
  };
  overallStatus: PlantUnitStatus;
  warnings: PlantWarningCode[];
  cascadeChain: string[];
  pgProdKgH: number;
  pgPurityMassFrac: number;
  massBalanceErrRel: number;
  energyBalanceErrRel: number;
  solveTimeMs: number;
}

export interface PlantAutopsyCase {
  id: string;
  caseNumber: string;
  title: string;
  severity: 'critical' | 'high' | 'moderate';
  faultUnit: 'r100' | 'e100' | 't101';
  symptomSummary: string;
  clues: string[];
  faultyInput: PlantInput;
  recoveryInput: PlantInput;
  faultLabel: string;
  faultDiagnosis: string;
  recommendedFix: string;
  recoveryCriteria: {
    minPgProdKgH?: number;
    maxS3TempC?: number;
    maxFloodFrac?: number;
    minR100Conv?: number;
    maxR100PressureBar?: number;
    minXd?: number;
    maxXb?: number;
    maxPoSlipKgH?: number;
  };
}

export interface PlantAutopsyCasesCatalog {
  cases: PlantAutopsyCase[];
}

export function normalizePlantInput(raw: PlantInput): PlantInput {
  return PlantInputSchema.parse(raw);
}

export type { CstrInput, CstrResult };
