// Token Launch Radar — valuation model (radar-2).
//
// Universe: every protocol in the sealed snapshot that records no token
// (mcap, gecko_id and symbol all null) and is not a wrapped / staked /
// bridged product of a token that already trades, not a CEX, and not a
// versioned pool of another protocol. That is the house watchlist plus
// every smaller or parent-linked pre-token protocol above the snapshot's
// $5M inclusion line — 198 rows on this snapshot, none cherry-picked.
// Protocols whose token already trades are never ranked; they are used
// only to calibrate what a token is worth per dollar of TVL.
//
// Implied value (the entry's own claim, from snapshot figures only):
//
//   multiple   category median of live peers' mcap/TVL in this snapshot,
//              shrunk toward the global median by sample size, clamped
//   growth     1 + clamp(change_7d, -50, +80)% x 0.35  (unreported: 0.98)
//   maturity   0.72 -> 1.05 as age without a token runs 0 -> 3 years
//   breadth    +2% per extra chain, capped at +10%
//   scale      1 / (1 + 0.14 x log10(TVL / $100M)) above $100M TVL:
//              a curator's token captures less of each TVL dollar
//   implied    TVL x multiple x growth x maturity x breadth x scale
//
// Signal (0-100) is a separate readiness score: size, age with no token,
// 7d momentum, watchlist membership and chain breadth. EV per $1k is the
// model's farmer arithmetic: 8% of implied value to farmers, pro-rata to
// a $1,000 position against TVL, halved for dilution and missed windows.

export interface P {
  slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; change_7d: number | null; mcap_usd: number | null;
  listed_at: string | null; gecko_id: string | null; symbol: string | null;
}
export interface Snapshot { as_of: string; source: string; floor_usd: number; protocols: P[]; watchlist: string[]; }

export const MODEL_VERSION = 'radar-2';
const EXCLUDED = new Set(['CEX', 'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);
const EXCHANGES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED = /\b(wrapped|staked|staking)\b/i;

export const isPreToken = (p: P): boolean => p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
export const isRankable = (p: P): boolean =>
  isPreToken(p) && !EXCLUDED.has(p.category ?? '') && !VERSIONED.test(p.name) &&
  !WRAPPED.test(p.name) && !EXCHANGES.some((e) => p.name.startsWith(e));

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));
const r4 = (n: number): number => Math.round(n * 1e4) / 1e4;
function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
}
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (!listedAt) return null;
  const d = Math.floor((Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${listedAt}T00:00:00Z`)) / 86_400_000);
  return Number.isFinite(d) ? Math.max(0, d) : null;
}

/** Category multiples calibrated from live-token peers inside the snapshot. */
export function calibrate(snap: Snapshot): { global: number; peers: number; byCat: Map<string, { mult: number; n: number; raw: number }> } {
  const ratios = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snap.protocols) {
    if (isPreToken(p) || !p.mcap_usd || p.tvl_usd < 20_000_000) continue;
    const ratio = clamp(p.mcap_usd / p.tvl_usd, 0.005, 3);
    all.push(ratio);
    const cat = p.category ?? 'Other';
    if (!ratios.has(cat)) ratios.set(cat, []);
    ratios.get(cat)!.push(ratio);
  }
  const global = median(all);
  const byCat = new Map<string, { mult: number; n: number; raw: number }>();
  for (const [cat, xs] of ratios) {
    const raw = median(xs);
    // Shrink thin categories toward the global median: weight n/(n+6), and
    // cap at 0.75x so one hot category cannot swallow the board.
    const shrunk = (xs.length * raw + 6 * global) / (xs.length + 6);
    byCat.set(cat, { mult: clamp(shrunk, 0.03, 0.75), n: xs.length, raw });
  }
  return { global, peers: all.length, byCat };
}

export interface Row {
  rank: number; slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; change_7d: number | null; age_days: number | null; watchlist: boolean;
  implied_value_usd: number; multiple: number; growth_mult: number; maturity_mult: number;
  breadth_mult: number; scale_mult: number; signal: number; grade: string;
  ev_per_1k_usd: number; farm_steps: string[];
}

function signalScore(p: P, age: number | null, watch: boolean): number {
  const size = clamp((Math.log10(Math.max(p.tvl_usd, 1)) - 6.7) / 2.8, 0, 1) * 34;
  const aged = clamp((age ?? 540) / 1095, 0, 1) * 24;
  const mom = clamp(((p.change_7d ?? 0) + 15) / 45, 0, 1) * 18;
  const breadth = clamp((p.chains.length - 1) / 5, 0, 1) * 10;
  return Math.round(clamp(size + aged + mom + breadth + (watch ? 14 : 0), 1, 99));
}
const gradeOf = (s: number): string => (s >= 72 ? 'A' : s >= 58 ? 'B' : s >= 44 ? 'C' : 'D');

/** Capital a farm position should carry, from TVL and model EV density. */
export function capitalFor(tvl: number): number {
  if (tvl >= 1_000_000_000) return 500;
  if (tvl >= 200_000_000) return 250;
  if (tvl >= 50_000_000) return 150;
  if (tvl >= 15_000_000) return 100;
  return 50;
}

/** The category's core qualifying action, with capital and chain filled in. */
export function coreAction(p: P, cap: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase(); const n = p.name;
  if (c.includes('curator') || c.includes('allocator') || c.includes('asset management'))
    return `Deposit $${cap} of USDC into a ${n} vault on ${chain} and keep the vault shares in the same wallet`;
  if (c.includes('lend') || c.includes('cdp')) return `Supply $${cap} of USDC to ${n} on ${chain}, then borrow a small amount against it and repay half`;
  if (c.includes('dex') || c.includes('liquidity') || c.includes('farm')) return `Add $${cap} of liquidity to ${n}'s deepest pool on ${chain} and keep the LP position open`;
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('options')) return `Deposit $${cap} of USDC margin on ${n}, open one small delta-neutral hedge and close it after a week`;
  if (c.includes('prediction')) return `Fund $${cap} on ${n} and hold positions in at least three separate markets`;
  if (c.includes('rwa')) return `Buy $${cap} of ${n}'s yield asset on ${chain} and hold it in your own wallet, not on an exchange`;
  if (c.includes('basis')) return `Deposit $${cap} into ${n}'s basis vault on ${chain} and leave the hedged position running`;
  if (c.includes('stable')) return `Mint $${cap} of the stable asset through ${n} on ${chain} and put half into its savings or pool product`;
  if (c.includes('yield')) return `Deposit $${cap} into ${n}'s main yield vault on ${chain} and keep the receipt token unstaked in-wallet`;
  if (c.includes('restak') || c.includes('staking')) return `Stake $${cap} of the staking asset through ${n} and keep the receipt token in the same wallet`;
  if (c.includes('insurance')) return `Buy $${cap} of cover through ${n} on ${chain} and keep the policy active to expiry`;
  if (c.includes('payment')) return `Route $${cap} of real payments through ${n} on ${chain} across at least five separate days`;
  if (c.includes('chain')) return `Bridge $${cap} onto ${n}, then use two native apps there so the wallet has real on-chain history`;
  if (c.includes('privacy')) return `Deposit $${cap} into ${n} on ${chain} and make three shielded transfers over separate weeks`;
  return `Deposit $${cap} of USDC into ${n} on ${chain} and keep the position open in the same wallet`;
}

/** Six concrete farm steps: action, cost and time on every line. */
export function farmSteps(p: P, age: number | null): string[] {
  const chain = p.chains[0] ?? 'its main chain';
  const cap = capitalFor(p.tvl_usd);
  const hold = age === null ? 45 : age < 180 ? 60 : age < 365 ? 45 : 30;
  const gas = chain === 'Ethereum' ? '$6-15' : '$0.50-3';
  const second = p.chains[1];
  return [
    `Open a fresh wallet used only for farming, fund it from an exchange withdrawal, and keep the seed offline. Cost: ${gas} gas. Time: 5 minutes.`,
    `${coreAction(p, cap, chain)}. Cost: $${cap} capital plus ${gas} gas. Time: 15 minutes to set up.`,
    second
      ? `Repeat a smaller $${Math.max(25, cap / 2)} position on ${second} so the wallet qualifies on two chains, not one. Cost: ${gas} gas. Time: 10 minutes.`
      : `Add one more product surface on ${chain} (a second pool, vault or market) so activity is not single-action. Cost: ${gas} gas. Time: 10 minutes.`,
    `Do one qualifying action every week - deposit, borrow, swap, vote or rebalance - and never round-trip the full amount same-day. Cost: about $2 gas a week. Time: 10 minutes a week.`,
    `Hold the core position at least ${hold} days across multiple snapshots; top up rather than withdraw if TVL dips. Cost: $${cap} stays deployed. Time: ${hold} days.`,
    `Track the protocol's own points page weekly, claim only from links it publishes, and log wallet, dates and tx hashes. Cost: free, never pay to claim. Time: 5 minutes a week.`,
  ];
}

export interface Radar {
  as_of: string; floor_usd: number; model_version: string; global_multiple: number;
  live_peers: number; watchlist_size: number; universe: number;
  categories: { name: string; mult: number; peers: number }[];
  live: { name: string; category: string | null; tvl: number; mcap: number; ch: number | null }[];
  rows: Row[];
}

export function buildRadar(snap: Snapshot): Radar {
  const watch = new Set(snap.watchlist);
  const { global, peers, byCat } = calibrate(snap);
  const scored = snap.protocols.filter(isRankable).map((p) => {
    const age = ageDays(snap.as_of, p.listed_at);
    const mult = byCat.get(p.category ?? 'Other')?.mult ?? clamp(global, 0.03, 0.9);
    const growth = p.change_7d === null ? 0.98 : 1 + (clamp(p.change_7d, -50, 80) / 100) * 0.35;
    const maturity = 0.72 + 0.33 * (Math.min(age ?? 540, 1095) / 1095);
    const breadth = 1 + Math.min(Math.max(p.chains.length - 1, 0), 5) * 0.02;
    const scale = p.tvl_usd > 1e8 ? 1 / (1 + 0.14 * Math.log10(p.tvl_usd / 1e8)) : 1;
    const implied = Math.max(10_000, Math.round(p.tvl_usd * mult * growth * maturity * breadth * scale));
    const signal = signalScore(p, age, watch.has(p.slug));
    const ev = Math.round(implied * 0.08 * (1000 / Math.max(p.tvl_usd, 1_000_000)) * 0.5 * 100) / 100;
    return { p, age, mult, growth, maturity, breadth, scale, implied, signal, ev };
  });
  scored.sort((a, b) => b.implied - a.implied || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : 1));
  const rows: Row[] = scored.map((s, i) => ({
    rank: i + 1, slug: s.p.slug, name: s.p.name, category: s.p.category, chains: s.p.chains,
    tvl_usd: s.p.tvl_usd, change_7d: s.p.change_7d, age_days: s.age, watchlist: watch.has(s.p.slug),
    implied_value_usd: s.implied, multiple: r4(s.mult), growth_mult: r4(s.growth),
    maturity_mult: r4(s.maturity), breadth_mult: r4(s.breadth), scale_mult: r4(s.scale),
    signal: s.signal, grade: gradeOf(s.signal), ev_per_1k_usd: s.ev,
    farm_steps: farmSteps(s.p, s.age),
  }));
  const cats = [...byCat.entries()]
    .filter(([name]) => rows.some((r) => r.category === name))
    .map(([name, v]) => ({ name, mult: r4(v.mult), peers: v.n }))
    .sort((a, b) => b.mult - a.mult);
  const live = snap.protocols
    .filter((p) => !isPreToken(p) && p.mcap_usd && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0)).slice(0, 18)
    .map((p) => ({ name: p.name, category: p.category, tvl: p.tvl_usd, mcap: p.mcap_usd!, ch: p.change_7d }));
  return {
    as_of: snap.as_of, floor_usd: snap.floor_usd, model_version: MODEL_VERSION,
    global_multiple: r4(global), live_peers: peers, watchlist_size: snap.watchlist.length,
    universe: snap.protocols.length, categories: cats, live, rows,
  };
}

/** Gate self-check: returns the first problem, or null when the board is valid. */
export function boardIssue(rows: Row[], snap: Snapshot): string | null {
  if (rows.length < 100 || rows.length > 4000) return `rows=${rows.length}`;
  const slugs = new Set(rows.map((r) => r.slug));
  if (slugs.size !== rows.length) return 'duplicate slug';
  for (const s of snap.watchlist) if (!slugs.has(s)) return `watchlist missing ${s}`;
  const known = new Set(snap.protocols.map((p) => p.slug));
  for (const r of rows) {
    if (!known.has(r.slug) || !r.name || r.implied_value_usd <= 0) return `bad row ${r.slug}`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `farm steps ${r.slug}`;
    for (const s of r.farm_steps) if (s.trim().length < 20 || s.trim().length > 600) return `step length ${r.slug}`;
  }
  const byRank = [...rows].sort((a, b) => a.rank - b.rank);
  for (let i = 0; i < byRank.length; i++) {
    if (byRank[i]!.rank !== i + 1) return 'ranks not 1..N';
    if (i > 0 && byRank[i]!.implied_value_usd > byRank[i - 1]!.implied_value_usd) return 'value rises with rank';
  }
  return null;
}

/** Compact data.js for the dashboard: array rows keep the dossier text whole. */
export function dataScript(r: Radar): string {
  const catIdx = new Map<string, number>();
  const catNames: string[] = [];
  for (const row of r.rows) {
    const c = row.category ?? 'Other';
    if (!catIdx.has(c)) { catIdx.set(c, catNames.length); catNames.push(c); }
  }
  const data = {
    asOf: r.as_of, floor: r.floor_usd, version: r.model_version,
    globalMult: r.global_multiple, peers: r.live_peers,
    watchN: r.watchlist_size, universe: r.universe,
    cats: r.categories.map((c) => [c.name, c.mult, c.peers]),
    catNames,
    live: r.live.map((l) => [l.name, l.category ?? 'Other', l.tvl, l.mcap, l.ch]),
    rows: r.rows.map((x) => [
      x.rank, x.name, x.slug, catIdx.get(x.category ?? 'Other'), x.chains.join(','),
      x.tvl_usd, x.change_7d, x.age_days, x.implied_value_usd, x.multiple,
      x.growth_mult, x.maturity_mult, x.breadth_mult, x.scale_mult,
      x.signal, x.watchlist ? 1 : 0, x.ev_per_1k_usd,
    ]),
  };
  return `window.RADAR=${JSON.stringify(data)};\n`;
}

export function parseSnapshot(text: string): Snapshot {
  const o = JSON.parse(text) as Snapshot;
  if (!o || !Array.isArray(o.protocols) || !Array.isArray(o.watchlist)) throw new Error('snapshot shape');
  return o;
}
