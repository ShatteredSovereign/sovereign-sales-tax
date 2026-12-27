/**
 * CLI command table. Keeps the dispatcher fan-out small.
 */
import { cmdCalc, cmdInit, cmdRate } from './commands-core.ts';
import {
  cmdCertAdd,
  cmdExportArchive,
  cmdExportGl,
  cmdNexus,
  cmdReturnPrep,
  cmdRollover,
} from './commands-file.ts';
import { cmdFeedback } from './feedback.ts';
import { cmdLicense } from './license.ts';
import type { CliIo } from './parse.ts';
import { cmdUi } from './ui.ts';
import { cmdWhatsNew } from './whats-new.ts';

/** Handler for one CLI command. */
export type CommandHandler = (
  flags: ReadonlyMap<string, string | true>,
  io: CliIo,
  positionals?: readonly string[],
) => number | Promise<number>;

/** Looks up a command handler, including check-update supplied by the caller. */
export function commandHandler(command: string, checkUpdate: CommandHandler): CommandHandler | undefined {
  const commands = new Map<string, CommandHandler>([
    ['init', cmdInit],
    ['rate', cmdRate],
    ['calc', cmdCalc],
    ['nexus', cmdNexus],
    ['cert-add', cmdCertAdd],
    ['return-prep', cmdReturnPrep],
    ['export-gl', cmdExportGl],
    ['rollover', cmdRollover],
    ['export-client-archive', cmdExportArchive],
    ['check-update', checkUpdate],
    ['whats-new', cmdWhatsNew],
    ['ui', cmdUi],
    ['license', cmdLicense],
    ['feedback', cmdFeedback],
  ]);
  return commands.get(command);
}
