/** Public economic-nexus API. */
export { evaluateNexus, evaluateNexusState, getNexusThreshold, inclusionFor } from './evaluate.ts';
export type {
  LegacyNexusStatus,
  NexusEvaluation,
  NexusInclusionOverride,
  NexusInclusionRule,
  NexusSale,
  NexusStateOptions,
  NexusStatus,
  NexusWindow,
} from './evaluate.ts';
export { NEXUS_STATUS_ALIASES } from './evaluate.ts';
export { NEXUS_THRESHOLDS } from './thresholds-data.ts';
export type { NexusCombinator, NexusThresholdRecord } from './thresholds-data.ts';
