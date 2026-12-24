# Loterias Caixa Analytics

Offline-first **TypeScript PWA** embedded in an **Electron** desktop app for analyzing historical **Lotofácil**, **Lotomania**, and **Mega-Sena** draws directly from Caixa Econômica Federal's live JSON API.

> **Statistical notice:** Fair lottery draws are independent and uniformly distributed. All scoring models and bet generators in this app are exploratory statistical tools benchmarked against a uniform random baseline — no algorithm predicts future draws.

## Architecture

This repository is an `npm workspaces` monorepo:

- **`packages/core` (`@loterias/core`)** — Zero-dependency TypeScript analytics engine shared by the browser PWA, Web Worker, Node, and Electron:
  - Declarative game configs for **Lotofácil** (1–25, 15 drawn, 5×5 grid), **Lotomania** (00–99, 20 drawn, 10×10 grid with `00` bottom-right and 0-hit prize tier), and **Mega-Sena** (01–60, 6 drawn, 6×10 grid, Quadra/Quina/Sena).
  - Resilient Caixa JSON API client with bounded concurrency, retry/backoff, and strict deduplication by `concurso`.
  - Statistical analyzer: frequencies vs. theoretical expectation, Pearson χ² uniformity test, current/mean/max delays (*atrasos*), odd/even, sum, frame/center (*moldura/miolo*), repeats, consecutive runs, top pairs, and 1st-order Markov transitions.
  - 4 pluggable scoring models (**Ensemble**, **Recent Frequency EWMA**, **Overdue / Gap**, **Markov / Co-occurrence**), constrained smart bet generator, and strict zero-leakage walk-forward backtester.
  - Fast `Uint8Array` bet checker + CSV parser/exporter.
- **`apps/web` (`@loterias/web`)** — Installable React + Vite + `vite-plugin-pwa` Progressive Web App:
  - Client-side **IndexedDB** storage (`idb`) with JSON snapshot backup/restore.
  - Off-main-thread **Web Worker** for statistics, scoring, bet generation, and backtesting.
  - **PT-BR** default UI with instant **PT-BR / EN** toggle and **Dark / Light** theme.
  - 7 views: **Dashboard**, **Statistics Explorer**, **Prizes** (average, median, min/max & evolution per hit tier), **Likelihood & Bet Generator**, **Bet Checker & Saved Games**, **History & Prizes**, and **Guide & Science** (didactic docs + full searchable glossary, paired with hover tooltips across every screen).
- **`apps/desktop` (`@loterias/desktop`)** — Hardened Electron wrapper embedding the built PWA via a custom privileged `app://` protocol (ensuring IndexedDB and Web Workers work reliably offline) plus allowlisted `net.fetch` IPC and native file dialogs.
- **`archive/`** — Original 2018–2020 Python prototype (`lotomania.py`, `lotofacil_2020.ipynb`, `lotofacil_todos_sorteios.xlsb`).

## Prerequisites

- **Node.js** `>= 20`
- **npm** `>= 10`

## Commands

```bash
# Install all workspace dependencies
npm install

# Run web PWA in development (http://localhost:5173)
npm run dev:web

# Run Electron desktop app with live Vite dev server
npm run dev:desktop

# Run core unit tests (Vitest)
npm test

# Type-check all workspaces
npm run typecheck

# Build @loterias/core, @loterias/web (PWA), and @loterias/desktop
npm run build

# Package desktop installers (AppImage/deb/nsis/dmg depending on OS)
npm run package:desktop
```

## License

MIT
