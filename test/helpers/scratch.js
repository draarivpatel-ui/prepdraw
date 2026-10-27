// Where tests may write temporary files: PREPDRAW_SCRATCH if set, else /private/tmp/prepdraw-build on a Mac (the
// build brief's scratch area), else the system temporary folder. Each test makes its own subfolder and removes it.
import { mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const SCRATCH = process.env.PREPDRAW_SCRATCH || (process.platform === 'darwin' ? '/private/tmp/prepdraw-build' : tmpdir());

/** @param {string} prefix */
export async function scratchDir(prefix) {
  await mkdir(SCRATCH, { recursive: true });
  return mkdtemp(join(SCRATCH, `${prefix}-`));
}
