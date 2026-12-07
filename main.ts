// Token Launch Radar — make.fun token-radar-01 entry (Node 22, stdlib only).
//
// Reads the sealed DefiLlama snapshot (/input/snapshot.json, or --input),
// ranks every rankable pre-token protocol with lib/model.ts, writes
// /output/board.json and /output/data.js, copies dashboard/ and
// screenshots/ into /output, and writes /output/dossier.json last with
// the vendored make.fun library so the scorer rebuilds identical bytes.
//
// Local run: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input kit/input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && process.argv[at + 1]) return process.argv[at + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq ? eq.slice(name.length + 3) : fallback;
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snap = parseSnapshot(readFileSync(inputFile, 'utf8'));
const radar = buildRadar(snap);
const issue = boardIssue(radar.rows, snap);
if (issue) {
  process.stderr.write(`token radar: board refused by gate self-check: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({
  model: radar.model_version, as_of: radar.as_of, source: 'DefiLlama /protocols sealed snapshot',
  note: 'Implied value is this entry\'s model claim if a token launched at snapshot figures; protocols record no token in DefiLlama, which is not proof none exists.',
  rows: radar.rows,
})}\n`);
writeFileSync(join(out, 'data.js'), dataScript(radar));

function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from).sort()) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

const dash = copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length}, need 3\n`);
  process.exit(1);
}

writeFileSync(join(out, 'dossier.json'), buildDossier(out, {
  text_max_bytes: 65_536,
  screenshots: { max: 4, max_bytes: 524_288 },
  dashboard: { max_files: 400, max_bytes: 4_194_304 },
}));

const top = radar.rows[0]!;
process.stdout.write(
  `token radar: ${radar.universe} protocols, ${radar.rows.length} pre-token rows ` +
  `(${radar.watchlist_size} watchlist covered), ${radar.live_peers} live peers calibrate ` +
  `global multiple ${radar.global_multiple}x\n` +
  `token radar: #1 ${top.name} implied $${top.implied_value_usd.toLocaleString('en-US')} ` +
  `(TVL $${top.tvl_usd.toLocaleString('en-US')}, signal ${top.signal})\n` +
  `token radar: wrote board.json, data.js, dashboard (${dash.length} files), ` +
  `screenshots (${shots.length}), dossier.json to ${out}\n`,
);
