// Loads src/engine/formats.json for the tests (the browser gets it as a module made by tools/build.js).
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const FORMATS_PATH = join(REPO_ROOT, 'src', 'engine', 'formats.json');

/** A fresh copy each call, so a test may change it. */
export function loadFormats() {
  return JSON.parse(readFileSync(FORMATS_PATH, 'utf8'));
}
