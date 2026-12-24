import { formatNumber, getGameConfig, getGridNumbers, type GameId } from '@loterias/core';
import type { ReactNode } from 'react';

export interface GridCellState {
  value: number;
  label: string;
  meta?: string;
  heat?: number; // 0..1 intensity
  heatColor?: 'accent' | 'hot' | 'cold' | 'delay';
  selected?: boolean;
  locked?: boolean;
  excluded?: boolean;
  badge?: ReactNode;
}

interface LotteryGridProps {
  game: GameId;
  cells: Map<number, GridCellState>;
  onSelect: (num: number) => void;
  ariaLabel?: string;
}

function getHeatBackground(heat?: number, color: GridCellState['heatColor'] = 'accent'): string | undefined {
  if (heat === undefined || !Number.isFinite(heat)) return undefined;
  const alpha = Math.max(0.06, Math.min(0.78, heat * 0.72 + 0.06));
  switch (color) {
    case 'hot':
      return `rgba(239, 68, 68, ${alpha.toFixed(2)})`;
    case 'cold':
      return `rgba(56, 189, 248, ${alpha.toFixed(2)})`;
    case 'delay':
      return `rgba(245, 158, 11, ${alpha.toFixed(2)})`;
    case 'accent':
    default:
      return `color-mix(in srgb, var(--accent) ${Math.round(alpha * 100)}%, var(--bg))`;
  }
}

export function LotteryGrid({ game, cells, onSelect, ariaLabel }: LotteryGridProps) {
  const numbers = getGridNumbers(game);
  const gridClass =
    getGameConfig(game).gridCols === 5
      ? 'lottery-grid lottery-grid-5'
      : 'lottery-grid lottery-grid-10';

  return (
    <div className={gridClass} role="group" aria-label={ariaLabel}>
      {numbers.map((num) => {
        const cell = cells.get(num);
        const bg = getHeatBackground(cell?.heat, cell?.heatColor);
        const classNames = ['grid-cell'];
        if (cell?.selected) classNames.push('selected');
        if (cell?.locked) classNames.push('locked');
        if (cell?.excluded) classNames.push('excluded');
        if ((cell?.heat ?? 0) >= 0.58 && !cell?.excluded) classNames.push('high-heat');

        return (
          <button
            key={num}
            type="button"
            className={classNames.join(' ')}
            style={bg ? { background: bg } : undefined}
            onClick={() => onSelect(num)}
            aria-pressed={Boolean(cell?.selected || cell?.locked)}
          >
            <span className="grid-cell-num">{cell?.label ?? formatNumber(num)}</span>
            {cell?.meta !== undefined && <span className="grid-cell-meta">{cell.meta}</span>}
          </button>
        );
      })}
    </div>
  );
}
