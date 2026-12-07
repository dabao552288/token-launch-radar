// Token Launch Radar dashboard — static, no network, no framework.
// Data arrives as window.RADAR from data.js (written by main.ts from the
// sealed snapshot). Farm plans are regenerated here with the same category
// templates lib/model.ts writes into board.json, so page and board agree.
// Deep links: #detail=<slug> opens a protocol, #cat=<category>,
// #watch=1, #grade=A, #q=<text> preset the filter (used for screenshots).
'use strict';
const D = window.RADAR;
const $ = (s, el) => (el || document).querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = (n) => n >= 1e9 ? '$' + (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? '$' + (n / 1e6).toFixed(1) + 'M'
  : n >= 1e3 ? '$' + (n / 1e3).toFixed(1) + 'K' : '$' + Math.round(n);
const pct = (n) => n === null ? '<span class="dim">n/r</span>'
  : '<span class="' + (n >= 0 ? 'up' : 'down') + '">' + (n >= 0 ? '+' : '') + n.toFixed(1) + '%</span>';
const ageTxt = (d) => d === null ? 'unknown' : d >= 365 ? (d / 365).toFixed(1) + 'y' : Math.round(d / 30.4) + 'mo';
const gradeOf = (s) => s >= 72 ? 'A' : s >= 58 ? 'B' : s >= 44 ? 'C' : 'D';

// Row tuple: rank,name,slug,catIdx,chains,tvl,ch7,age,implied,mult,growth,maturity,breadth,scale,signal,watch,ev
const rows = D.rows.map((r) => ({
  rank: r[0], name: r[1], slug: r[2], cat: D.catNames[r[3]], chains: r[4] ? r[4].split(',') : [],
  tvl: r[5], ch: r[6], age: r[7], implied: r[8], mult: r[9], growth: r[10], maturity: r[11],
  breadth: r[12], scale: r[13], signal: r[14], watch: !!r[15], ev: r[16],
}));
const bySlug = new Map(rows.map((r) => [r.slug, r]));
const totalImplied = rows.reduce((a, r) => a + r.implied, 0);
const watchRows = rows.filter((r) => r.watch);
const maxImplied = rows[0].implied;

const state = { q: '', cat: '', chain: '', grade: '', watch: false, early: false, sort: 'rank', page: 0, detail: null };
const PAGE = 22;

function applyHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get('cat')) state.cat = h.get('cat');
  if (h.get('chain')) state.chain = h.get('chain');
  if (h.get('grade')) state.grade = h.get('grade');
  if (h.get('q')) state.q = h.get('q');
  if (h.get('watch')) state.watch = true;
  if (h.get('early')) state.early = true;
  if (h.get('sort')) state.sort = h.get('sort');
  if (h.get('detail')) state.detail = h.get('detail');
}

function filtered() {
  let out = rows.filter((r) =>
    (!state.q || (r.name + ' ' + r.cat + ' ' + r.chains.join(' ')).toLowerCase().includes(state.q.toLowerCase())) &&
    (!state.cat || r.cat === state.cat) &&
    (!state.chain || r.chains.includes(state.chain)) &&
    (!state.grade || gradeOf(r.signal) === state.grade) &&
    (!state.watch || r.watch) && (!state.early || !r.watch));
  const key = { rank: (a, b) => a.rank - b.rank, implied: (a, b) => b.implied - a.implied,
    tvl: (a, b) => b.tvl - a.tvl, ch: (a, b) => (b.ch ?? -999) - (a.ch ?? -999),
    signal: (a, b) => b.signal - a.signal, ev: (a, b) => b.ev - a.ev,
    age: (a, b) => (b.age ?? -1) - (a.age ?? -1) }[state.sort];
  return out.sort(key);
}

// ---- farm plan (mirrors lib/model.ts farmSteps) ----
const capitalFor = (tvl) => tvl >= 1e9 ? 500 : tvl >= 2e8 ? 250 : tvl >= 5e7 ? 150 : tvl >= 1.5e7 ? 100 : 50;
function coreAction(r, cap, chain) {
  const c = r.cat.toLowerCase(), n = r.name;
  if (/curator|allocator|asset management/.test(c)) return `Deposit $${cap} of USDC into a ${n} vault on ${chain} and keep the vault shares in the same wallet`;
  if (/lend|cdp/.test(c)) return `Supply $${cap} of USDC to ${n} on ${chain}, then borrow a small amount against it and repay half`;
  if (/dex|liquidity|farm/.test(c)) return `Add $${cap} of liquidity to ${n}'s deepest pool on ${chain} and keep the LP position open`;
  if (/derivative|perpetual|options/.test(c)) return `Deposit $${cap} of USDC margin on ${n}, open one small delta-neutral hedge and close it after a week`;
  if (/prediction/.test(c)) return `Fund $${cap} on ${n} and hold positions in at least three separate markets`;
  if (/rwa/.test(c)) return `Buy $${cap} of ${n}'s yield asset on ${chain} and hold it in your own wallet, not on an exchange`;
  if (/basis/.test(c)) return `Deposit $${cap} into ${n}'s basis vault on ${chain} and leave the hedged position running`;
  if (/stable/.test(c)) return `Mint $${cap} of the stable asset through ${n} on ${chain} and put half into its savings or pool product`;
  if (/yield/.test(c)) return `Deposit $${cap} into ${n}'s main yield vault on ${chain} and keep the receipt token unstaked in-wallet`;
  if (/restak|staking/.test(c)) return `Stake $${cap} of the staking asset through ${n} and keep the receipt token in the same wallet`;
  if (/insurance/.test(c)) return `Buy $${cap} of cover through ${n} on ${chain} and keep the policy active to expiry`;
  if (/payment/.test(c)) return `Route $${cap} of real payments through ${n} on ${chain} across at least five separate days`;
  if (/chain/.test(c)) return `Bridge $${cap} onto ${n}, then use two native apps there so the wallet has real on-chain history`;
  if (/privacy/.test(c)) return `Deposit $${cap} into ${n} on ${chain} and make three shielded transfers over separate weeks`;
  return `Deposit $${cap} of USDC into ${n} on ${chain} and keep the position open in the same wallet`;
}
function farmPlan(r) {
  const chain = r.chains[0] || 'its main chain', cap = capitalFor(r.tvl);
  const hold = r.age === null ? 45 : r.age < 180 ? 60 : r.age < 365 ? 45 : 30;
  const gas = chain === 'Ethereum' ? '$6-15' : '$0.50-3';
  const second = r.chains[1];
  return [
    ['Open a fresh wallet used only for farming, fund it from an exchange withdrawal, and keep the seed offline.', gas + ' gas', '5 min'],
    [coreAction(r, cap, chain) + '.', '$' + cap + ' + ' + gas + ' gas', '15 min setup'],
    second
      ? [`Repeat a smaller $${Math.max(25, cap / 2)} position on ${second} so the wallet qualifies on two chains, not one.`, gas + ' gas', '10 min']
      : [`Add one more product surface on ${chain} (a second pool, vault or market) so activity is not single-action.`, gas + ' gas', '10 min'],
    ['Do one qualifying action every week - deposit, borrow, swap, vote or rebalance - and never round-trip the full amount same-day.', '~$2 gas/week', '10 min/week'],
    [`Hold the core position at least ${hold} days across multiple snapshots; top up rather than withdraw if TVL dips.`, '$' + cap + ' deployed', hold + ' days'],
    ["Track the protocol's own points page weekly, claim only from links it publishes, and log wallet, dates and tx hashes.", 'free - never pay to claim', '5 min/week'],
  ];
}

// ---- render ----
function kpis() {
  const early = rows.length - watchRows.length;
  const topEv = [...rows].sort((a, b) => b.ev - a.ev)[0];
  const items = [
    ['Pre-token tracked', rows.length, 'of ' + D.universe + ' in snapshot', 'lime'],
    ['House watchlist', watchRows.length + ' / ' + D.watchN, 'all covered, ranked in place', ''],
    ['Early radar', early, 'below floor or parent-linked', 'cyan'],
    ['Σ implied value', usd(totalImplied), 'if every token launched today', 'lime'],
    ['Calibration', D.globalMult.toFixed(2) + '×', 'median mcap/TVL, ' + D.peers + ' live peers', 'amber'],
    ['Best EV / $1k', '$' + topEv.ev.toFixed(0), esc(topEv.name) + ' · model estimate', 'cyan'],
  ];
  return '<section class="kpis">' + items.map(([k, v, d, c]) =>
    `<div class="kpi"><div class="k">${k}</div><div class="v ${c}">${v}</div><div class="d">${d}</div></div>`).join('') + '</section>';
}

function controls(shown) {
  const cats = [...new Set(rows.map((r) => r.cat))].sort();
  const chains = [...new Set(rows.flatMap((r) => r.chains))].sort();
  const opt = (v, cur, label) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(label || v)}</option>`;
  return `<section class="controls">
    <input type="search" id="q" placeholder="Search protocol, category, chain…" value="${esc(state.q)}">
    <select id="cat">${opt('', state.cat, 'All categories')}${cats.map((c) => opt(c, state.cat)).join('')}</select>
    <select id="chain">${opt('', state.chain, 'All chains')}${chains.map((c) => opt(c, state.chain)).join('')}</select>
    <select id="grade">${opt('', state.grade, 'Any signal')}${['A', 'B', 'C', 'D'].map((g) => opt(g, state.grade, 'Signal ' + g)).join('')}</select>
    <button class="chip${state.watch ? ' on' : ''}" id="watchChip">Watchlist only</button>
    <button class="chip${state.early ? ' on' : ''}" id="earlyChip">Early radar</button>
    <span class="showing">Showing <b>${shown}</b> of ${rows.length} protocols</span>
  </section>`;
}

function board(list) {
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  state.page = Math.min(state.page, pages - 1);
  const pageRows = list.slice(state.page * PAGE, state.page * PAGE + PAGE);
  const th = (key, label, cls) => `<th data-sort="${key}" class="${cls || ''}${state.sort === key ? ' sorted' : ''}">${label}${state.sort === key ? ' ▾' : ''}</th>`;
  const body = pageRows.map((r) => `<tr data-slug="${esc(r.slug)}" class="${r.rank <= 3 ? 'top3' : ''}${state.detail === r.slug ? ' sel' : ''}">
    <td class="l rank">#${r.rank}</td>
    <td class="l"><span class="pname">${esc(r.name)}</span>${r.watch ? '<span class="tag watch">WATCHLIST</span>' : '<span class="tag early">EARLY</span>'}
      <div class="pcat">${esc(r.cat)} · ${esc(r.chains.slice(0, 3).join(' · '))}${r.chains.length > 3 ? ' +' + (r.chains.length - 3) : ''}</div></td>
    <td class="num">${usd(r.tvl)}</td>
    <td class="num">${pct(r.ch)}</td>
    <td class="num dim">${ageTxt(r.age)}</td>
    <td class="num">${r.mult.toFixed(2)}×</td>
    <td class="num"><b>${usd(r.implied)}</b><div class="valbar"><i style="width:${Math.max(2, r.implied / maxImplied * 100)}%"></i></div></td>
    <td class="num ev">$${r.ev >= 100 ? Math.round(r.ev) : r.ev.toFixed(1)}</td>
    <td><span class="sig ${gradeOf(r.signal)}">${r.signal}</span></td></tr>`).join('');
  return `<div class="board"><table><thead><tr>
    ${th('rank', 'Rank', 'l')}<th class="l">Protocol · category · chains</th>
    ${th('tvl', 'TVL')}${th('ch', '7d')}${th('age', 'No-token age')}<th>Multiple</th>
    ${th('implied', 'Implied value')}${th('ev', 'EV/$1k')}${th('signal', 'Signal')}
    </tr></thead><tbody>${body || '<tr><td class="l" colspan="9">No protocol matches this filter.</td></tr>'}</tbody></table>
    <div class="pager"><button id="prev" ${state.page === 0 ? 'disabled' : ''}>← Prev</button>
    <span>Page ${state.page + 1} / ${pages}</span>
    <button id="next" ${state.page >= pages - 1 ? 'disabled' : ''}>Next →</button>
    <span class="dim">Click a row for the value build-up and farm plan. EV/$1k = model airdrop value per $1,000 farmed.</span></div></div>`;
}

function rail() {
  const maxMult = Math.max(...D.cats.map((c) => c[1]));
  const mults = D.cats.slice(0, 9).map(([name, m, n]) => `<div class="mrow"><span>${esc(name)}</span>
    <span class="bar"><i style="width:${m / maxMult * 100}%"></i></span>
    <span class="mv">${m.toFixed(2)}× <span class="mp">n=${n}</span></span></div>`).join('');
  const live = D.live.slice(0, 8).map(([name, cat, tvl, mcap]) => `<div class="lrow">
    <span>${esc(name)} <span class="dim">${esc(cat)}</span></span>
    <span class="lm">${usd(mcap)} mcap</span><span class="lm">${(mcap / tvl).toFixed(2)}× TVL</span></div>`).join('');
  return `<aside class="rail">
    <div class="card"><h3>Value model · <b>${esc(D.version)}</b></h3><div class="formula">
      implied = <b>TVL</b> × <span class="hl">category multiple</span><br>
      &nbsp;&nbsp;× growth(7d, damped) × maturity(age)<br>
      &nbsp;&nbsp;× chain breadth × scale discount<br>
      <span class="dim">Multiple = median mcap/TVL of live-token peers in this snapshot, shrunk to the global ${D.globalMult.toFixed(2)}× by sample size. No name is special-cased.</span></div></div>
    <div class="card"><h3>Category multiples · <b>live-peer calibrated</b></h3>${mults}</div>
    <div class="card"><h3>Already trading · <b>set aside, never ranked</b></h3>${live}
      <p class="note" style="margin-top:8px">Live tokens calibrate the model; only protocols that <b>record no token</b> in DefiLlama are ranked. That record is not proof none exists.</p></div>
  </aside>`;
}

function drawer(r) {
  const steps = farmPlan(r).map(([text, cost, time], i) => `<div class="step"><span class="n">${i + 1}</span>
    <div><p>${esc(text)}</p><div class="meta"><span>Cost <b>${esc(cost)}</b></span><span>Time <b>${esc(time)}</b></span></div></div></div>`).join('');
  const w = (label, mult, note) => {
    const dev = (mult - 1) * 100, width = Math.min(100, Math.abs(dev) * 2.2);
    return `<div class="wrow"><span>${label} <span class="dim">${note}</span></span>
      <span class="bar"><i class="${dev < 0 ? 'neg' : ''}" style="width:${Math.max(3, width)}%"></i></span>
      <span class="wv">×${mult.toFixed(3)}</span></div>`;
  };
  return `<div class="scrim" id="scrim"></div><aside class="drawer">
    <div class="dhead"><span class="drank">#${r.rank}</span><div>
      <div class="dname">${esc(r.name)}${r.watch ? '<span class="tag watch">WATCHLIST</span>' : '<span class="tag early">EARLY RADAR</span>'}</div>
      <div class="dmeta">${esc(r.cat)} · ${esc(r.chains.join(' · '))} · records no token in DefiLlama</div></div>
      <button class="close" id="closeDrawer">✕</button></div>
    <div class="biglab">Implied token value if launched at snapshot figures</div>
    <div class="bigval">${usd(r.implied)}</div>
    <div class="dim num">${r.implied.toLocaleString('en-US')} USD · ${(r.implied / r.tvl).toFixed(3)}× TVL after all adjustments</div>
    <div class="dgrid">
      <div class="dstat"><div class="k">TVL</div><div class="v">${usd(r.tvl)}</div></div>
      <div class="dstat"><div class="k">7d change</div><div class="v">${r.ch === null ? 'n/r' : (r.ch >= 0 ? '+' : '') + r.ch.toFixed(1) + '%'}</div></div>
      <div class="dstat"><div class="k">No-token age</div><div class="v">${ageTxt(r.age)}</div></div>
      <div class="dstat"><div class="k">Signal</div><div class="v">${r.signal} · ${gradeOf(r.signal)}</div></div>
      <div class="dstat"><div class="k">Category mult</div><div class="v">${r.mult.toFixed(2)}×</div></div>
      <div class="dstat"><div class="k">EV per $1k</div><div class="v" style="color:var(--violet)">$${r.ev.toFixed(1)}</div></div>
      <div class="dstat"><div class="k">Farm capital</div><div class="v">$${capitalFor(r.tvl)}</div></div>
      <div class="dstat"><div class="k">Chains</div><div class="v">${r.chains.length}</div></div>
    </div>
    <div class="dsec">Value build-up · <b>every factor from the snapshot</b></div>
    <div class="wrow"><span>TVL base</span><span class="bar"><i style="width:100%"></i></span><span class="wv">${usd(r.tvl)}</span></div>
    <div class="wrow"><span>Category multiple <span class="dim">${esc(r.cat)}</span></span><span class="bar"><i style="width:${Math.min(100, r.mult * 110)}%"></i></span><span class="wv">×${r.mult.toFixed(3)}</span></div>
    ${w('Growth', r.growth, r.ch === null ? '7d unreported' : '7d ' + r.ch.toFixed(1) + '%, damped')}
    ${w('Maturity', r.maturity, ageTxt(r.age) + ' with no token')}
    ${w('Chain breadth', r.breadth, r.chains.length + ' chains')}
    ${w('Scale discount', r.scale, 'capture per TVL dollar')}
    <div class="dsec">Farm plan · <b>$${capitalFor(r.tvl)} position, costed step by step</b></div>
    ${steps}
    <div class="dsec">Read before farming</div>
    <div class="risk">Implied value is this radar's model claim, not a promise a token launches. EV assumes 8% of value reaches farmers pro-rata, halved for dilution. Curator and vault TVL can leave fast; keep the position sized so a total loss is acceptable, and never pay anyone to claim.</div>
  </aside>`;
}

function render() {
  const list = filtered();
  $('#app').innerHTML = `
    <header><div class="logo"><i></i></div><div>
      <h1>TOKEN LAUNCH <span>RADAR</span></h1>
      <div class="sub">Pre-token protocols ranked by implied token value · farm plan on every row</div></div>
      <div class="hright">Sealed snapshot <b>${esc(D.asOf)}</b> · DefiLlama /protocols<br>
      Watchlist floor <b>${usd(D.floor)}</b> TVL · model <b>${esc(D.version)}</b></div></header>
    ${kpis()}${controls(list.length)}
    <main>${board(list)}${rail()}</main>
    <footer>Universe: every snapshot protocol that records no token and is not a wrapped, staked or bridged product, a CEX, or a versioned pool — the ${D.watchN} house-watchlist protocols plus ${rows.length - D.watchN} early ones below the floor or parent-linked. Protocols whose token already trades calibrate the category multiples and are never ranked. Implied value is this entry's claim from snapshot figures (TVL, 7d growth, no-token age, chains); it does not predict whether or when a token is issued.</footer>
    ${state.detail && bySlug.has(state.detail) ? drawer(bySlug.get(state.detail)) : ''}`;
  bind();
}

function bind() {
  const on = (id, ev, fn) => { const el = $(id); if (el) el.addEventListener(ev, fn); };
  on('#q', 'input', (e) => { state.q = e.target.value; state.page = 0; render(); const q = $('#q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); });
  on('#cat', 'change', (e) => { state.cat = e.target.value; state.page = 0; render(); });
  on('#chain', 'change', (e) => { state.chain = e.target.value; state.page = 0; render(); });
  on('#grade', 'change', (e) => { state.grade = e.target.value; state.page = 0; render(); });
  on('#watchChip', 'click', () => { state.watch = !state.watch; if (state.watch) state.early = false; state.page = 0; render(); });
  on('#earlyChip', 'click', () => { state.early = !state.early; if (state.early) state.watch = false; state.page = 0; render(); });
  on('#prev', 'click', () => { state.page--; render(); });
  on('#next', 'click', () => { state.page++; render(); });
  document.querySelectorAll('th[data-sort]').forEach((th) => th.addEventListener('click', () => { state.sort = th.dataset.sort; state.page = 0; render(); }));
  document.querySelectorAll('tbody tr[data-slug]').forEach((tr) => tr.addEventListener('click', () => { state.detail = tr.dataset.slug; render(); }));
  on('#closeDrawer', 'click', () => { state.detail = null; render(); });
  on('#scrim', 'click', () => { state.detail = null; render(); });
}

applyHash();
render();
