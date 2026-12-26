#!/usr/bin/env node
/** Executable entry point for sst / sovereign-sales-tax. */
import { runCli } from './main.ts';

const code = await runCli(process.argv.slice(2), {
  stdout: (text) => {
    process.stdout.write(text.endsWith('\n') ? text : `${text}\n`);
  },
  stderr: (text) => {
    process.stderr.write(text.endsWith('\n') ? text : `${text}\n`);
  },
});
if (code !== 0) process.exitCode = code;
