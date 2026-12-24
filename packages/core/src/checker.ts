import { formatNumber, getGameConfig, numberToIndex } from './games.js';
import { sortAndDeduplicateDraws } from './stats.js';
import type { BetCheckSummary, BetRecentHit, Draw, GameId, SavedBet } from './types.js';

/**
 * Checks a bet against the entire draw history using an O(1) Uint8Array membership mask.
 * Correctly counts Lotomania's 0-hit prize tier as a winning tier.
 */
export function checkBetAgainstHistory(
  game: GameId,
  betNumbers: number[],
  allDraws: Draw[],
  recentLimit = 30,
): BetCheckSummary {
  const cfg = getGameConfig(game);
  const draws = sortAndDeduplicateDraws(allDraws);
  const validBet = Array.from(
    new Set(betNumbers.filter((n) => Number.isInteger(n) && n >= cfg.minNumber && n <= cfg.maxNumber)),
  ).sort((a, b) => a - b);

  const mask = new Uint8Array(cfg.numberCount);
  for (const n of validBet) {
    mask[numberToIndex(game, n)] = 1;
  }

  const prizeSet = new Set(cfg.prizeHits);
  const isCompleteBet = validBet.length >= cfg.minBetSize && validBet.length <= cfg.maxBetSize;
  const tierCounts: Record<number, number> = {};
  for (const h of cfg.prizeHits) {
    tierCounts[h] = 0;
  }

  let bestHitCount = 0;
  let latestHitCount: number | null = null;
  const recentHits: BetRecentHit[] = [];

  for (let i = draws.length - 1; i >= 0; i--) {
    const draw = draws[i]!;
    const matched: number[] = [];
    for (const num of draw.numbers) {
      if (mask[numberToIndex(game, num)] === 1) {
        matched.push(num);
      }
    }
    const hits = matched.length;
    if (i === draws.length - 1) {
      latestHitCount = hits;
    }
    if (hits > bestHitCount) {
      bestHitCount = hits;
    }
    if (prizeSet.has(hits) && (hits !== 0 || isCompleteBet)) {
      tierCounts[hits] = (tierCounts[hits] ?? 0) + 1;
    }
    if (recentHits.length < recentLimit) {
      recentHits.push({
        concurso: draw.concurso,
        date: draw.date,
        hits,
        matched,
      });
    }
  }

  return {
    betNumbers: validBet,
    isCompleteBet,
    totalDrawsChecked: draws.length,
    latestHitCount,
    bestHitCount,
    tierCounts,
    recentHits,
  };
}

/**
 * Parses CSV lines containing either plain numbers ("01,02,...") or labeled bets ("Aposta1,01,02,...").
 * Supports comma, semicolon, tab, or whitespace separators.
 */
export function parseBetsCsv(
  game: GameId,
  csvText: string,
  options?: { strictBetSize?: boolean },
): Array<{ name: string; numbers: number[] }> {
  const cfg = getGameConfig(game);
  const minRequired = options?.strictBetSize ? cfg.minBetSize : Math.min(5, cfg.minBetSize);
  const lines = csvText.split(/\r?\n/);
  const parsed: Array<{ name: string; numbers: number[] }> = [];

  let autoIdx = 1;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const parts = line.split(/[;,\t]+/).map((p) => p.trim()).filter(Boolean);
    if (parts.length === 0) continue;

    // Skip obvious CSV header rows
    const first = parts[0]!;
    if (parts.length >= 2 && !/^\d+$/.test(first) && !/^\d+$/.test(parts[1] ?? '')) {
      continue;
    }

    let name: string;
    let numTokens: string[];
    if (!/^\d+$/.test(first)) {
      name = first;
      numTokens = parts.slice(1);
    } else {
      name = `Aposta ${autoIdx}`;
      numTokens = parts;
    }

    const validNums = Array.from(
      new Set(
        numTokens
          .map((t) => Number.parseInt(t, 10))
          .filter((n) => Number.isInteger(n) && n >= cfg.minNumber && n <= cfg.maxNumber),
      ),
    ).sort((a, b) => a - b);

    if (validNums.length >= minRequired && validNums.length <= cfg.maxBetSize) {
      parsed.push({ name, numbers: validNums });
      autoIdx++;
    }
  }

  return parsed;
}

export function parseNumberInput(game: GameId, input: string): number[] {
  const cfg = getGameConfig(game);
  const tokens = input.split(/[\s,;\t|\-/]+/).filter(Boolean);
  const nums = new Set<number>();
  for (const tok of tokens) {
    if (!/^\d+$/.test(tok)) continue;
    const n = Number.parseInt(tok, 10);
    if (Number.isInteger(n) && n >= cfg.minNumber && n <= cfg.maxNumber) {
      nums.add(n);
    }
  }
  return Array.from(nums).sort((a, b) => a - b);
}

export function exportBetsCsv(bets: SavedBet[]): string {
  const rows = bets.map((b) => {
    const cleaned = b.name.replace(/[,;\r\n]+/g, ' ').trim() || 'Aposta';
    // Neutralize spreadsheet formula injection (CSV injection)
    const safeName = /^[=+\-@\t\r]/.test(cleaned) ? `'${cleaned}` : cleaned;
    return [safeName, ...b.numbers.map(formatNumber)].join(',');
  });
  return rows.join('\n');
}
