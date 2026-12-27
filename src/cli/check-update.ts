/** CLI re-export of the manual npm update check. */
export {
  checkForUpdate,
  isNewerVersion,
} from '../updates/check-update.ts';
export type { CheckUpdateResult, RegistryFetcher } from '../updates/check-update.ts';
