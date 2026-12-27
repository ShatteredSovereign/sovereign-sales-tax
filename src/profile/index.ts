/** Public shared entity-profile API. */
export { parseEntityProfile, emptyEntityProfile } from './schema.ts';
export {
  entityProfileCandidates,
  entityProfileWritePath,
  findEntityProfilePath,
  loadEntityProfileIfPresent,
  saveEntityProfile,
} from './io.ts';
export { einDigits, isMaskedEinPlaceholder, maskEin } from './mask.ts';
export { applyProfileToStore, maskProfileForUi, registrationsFromProfile } from './prefill.ts';
export {
  ENTITY_PROFILE_FILE,
  ENTITY_PROFILE_SCHEMA,
} from './types.ts';
export type { AccountingBasis, EntityProfile, MaskedEntityProfile } from './types.ts';
