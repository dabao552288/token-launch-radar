# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/dabao552288/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/dabao552288/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar for make.fun's [“Build the best token launch radar”](https://make.fun/bounty/token-radar-01) bounty ($1,325 in USDC).

It reads the sealed DefiLlama snapshot and ranks **every** protocol that records no token and is not a wrapped, staked or bridged product, a CEX, or a versioned pool — the 40 house-watchlist protocols plus the early ones below the $50M floor or parent-linked (198 rows on this snapshot, none cherry-picked). Protocols whose token already trades are never ranked; they calibrate the model.

## The model (radar-2)

```
implied = TVL × category multiple × growth × maturity × chain breadth × scale discount
```

- **Category multiple** — median market-cap/TVL of live-token peers in the same category *inside this snapshot*, shrunk toward the global median by sample size, clamped to 0.03–0.75×.
- **Growth** — 7-day TVL change, clamped to −50%…+80% and damped (×0.35); unreported growth takes a small discount.
- **Maturity** — 0.72→1.05 as time running with no token goes 0→3 years.
- **Chain breadth** — +2% per extra chain, capped at +10%.
- **Scale discount** — above $100M TVL, a token captures less of each TVL dollar: `1 / (1 + 0.14·log10(TVL/$100M))`.

Each row also carries a 0–100 **signal** score (size, no-token age, momentum, breadth, watchlist), an **EV per $1k farmed** estimate (8% of implied value to farmers, pro-rata, halved for dilution), and a six-step **farm plan** with the action, cost and time on every step, specialised by category and chain.

Implied value is this entry's model claim from snapshot figures. It does not predict whether or when a token is issued, and “records no token” is DefiLlama's record, not proof none exists.

## Run it

Node 22+, standard library only, no network:

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

Writes `out/board.json` (198 ranked rows with farm plans), `out/data.js`, copies `dashboard/` and `screenshots/`, and writes `out/dossier.json` with the vendored make.fun library. Open `out/dashboard/index.html` in a browser — the page is fully static (board, filters, sorting, per-protocol detail drawer).

## Layout

- `main.ts` — entrypoint: snapshot in, board + dashboard + dossier out
- `lib/model.ts` — universe rule, peer calibration, valuation, signal, EV, farm plans
- `dashboard/` — `index.html`, `app.css`, `app.js` (dark terminal UI, no framework)
- `vendor/makefun-board.ts` — make.fun's dossier library, unmodified
- `screenshots/` — board, detail and filtered views

MIT licensed.
