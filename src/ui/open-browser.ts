/** Cross-platform default-browser opener. Failures are non-fatal. */
import { spawn } from 'node:child_process';

const OPEN_TIMEOUT_MS = 10_000;

function commandFor(platform: NodeJS.Platform): { readonly cmd: string; readonly args: readonly string[] } {
  if (platform === 'darwin') return { cmd: 'open', args: [] };
  if (platform === 'win32') return { cmd: 'cmd', args: ['/c', 'start', ''] };
  return { cmd: 'xdg-open', args: [] };
}

function listenForSpawn(child: ReturnType<typeof spawn>, resolve: (ok: boolean) => void): void {
  child.once('error', () => {
    resolve(false);
  });
  child.once('spawn', () => {
    child.unref();
    resolve(true);
  });
}

function spawnBrowser(cmd: string, args: readonly string[], url: string, resolve: (ok: boolean) => void): void {
  try {
    const child = spawn(cmd, [...args, url], { detached: true, stdio: 'ignore', timeout: OPEN_TIMEOUT_MS });
    listenForSpawn(child, resolve);
  } catch {
    resolve(false);
  }
}

/** Opens the default browser. Returns false when the environment is headless or the opener fails. */
export async function openDefaultBrowser(
  url: string,
  platform: NodeJS.Platform = process.platform,
): Promise<boolean> {
  const spec = commandFor(platform);
  return await new Promise((resolve) => {
    spawnBrowser(spec.cmd, spec.args, url, resolve);
  });
}
