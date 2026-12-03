// The hand-in program. Everything the site reads comes from what this writes.
//
// It copies the game and its screenshots out of this repository and lets the kit's buildDossier
// describe them; the gate rebuilds that description with its own copy of the library and compares
// the two byte for byte, so the caps and the shape below are fixed by the rules, not by taste.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Outside the grader's container MAKEFUN_OUTPUT_DIR stands in for /output.
import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const target = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/**
 * The numbers the gate itself enforces: a text budget for the dossier, at most four screenshots of
 * at most 256 KiB each, and a ceiling on how many files and bytes game/ may hold. A local run
 * refuses what the gate would refuse rather than shipping a broken entry.
 */
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Copy one of the repository's directories into the output, if the repository has it. */
function copyInto(name: string): void {
  const from = join(root, name);
  if (!existsSync(from)) return;
  cpSync(from, join(target, name), { recursive: true });
}

/** How many files and directories sit under `dir`: what the file cap counts. */
function entriesUnder(dir: string): number {
  let count = 0;
  const walk = (current: string): void => {
    for (const name of readdirSync(current)) {
      count += 1;
      const full = join(current, name);
      if (statSync(full).isDirectory()) walk(full);
    }
  };
  if (existsSync(dir)) walk(dir);
  return count;
}

mkdirSync(target, { recursive: true });
copyInto('game');
mkdirSync(join(target, 'screenshots'), { recursive: true });
copyInto('screenshots');

try {
  writeFileSync(join(target, 'dossier.json'), buildDossier(target, CAPS));
  const dossierBytes = statSync(join(target, 'dossier.json')).size;
  const gameEntries = entriesUnder(join(target, 'game'));
  const shots = existsSync(join(target, 'screenshots'))
    ? readdirSync(join(target, 'screenshots')).filter((name) => !name.startsWith('.')).sort()
    : [];
  // The first screenshot by name is the cover: say which file that is, so a local run shows the
  // judge's first impression rather than leaving it to be guessed.
  console.log(`written: dossier.json ${dossierBytes} bytes, game/ ${gameEntries} entries`);
  console.log(`cover: ${shots[0] ?? 'none'} (${shots.length} screenshot${shots.length === 1 ? '' : 's'})`);
} catch (error) {
  if (!(error instanceof DossierError)) throw error;
  // buildDossier stops at the first refusal; a local run is the only place we get to read it.
  console.error(`no dossier.json written: buildDossier refused this entry`);
  console.error(`  limit broken: ${String(error.code ?? 'unknown')}`);
  console.error(`  in: ${relative(process.cwd(), target) || '.'}`);
  console.error(`  buildDossier's words: ${error.message}`);
  process.exitCode = 1;
}