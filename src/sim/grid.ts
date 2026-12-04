/** Grid model for the factory floor. Pure data + math, no rendering. */

export interface GridSize {
  cols: number;
  rows: number;
}

export interface Cell {
  col: number;
  row: number;
}

export const DEFAULT_GRID: GridSize = { cols: 20, rows: 14 };

/** A rectangle of tiles. */
export interface Rect {
  col: number;
  row: number;
  cols: number;
  rows: number;
}

export function inRect(r: Rect, cell: Cell): boolean {
  return (
    cell.col >= r.col && cell.row >= r.row && cell.col < r.col + r.cols && cell.row < r.row + r.rows
  );
}

/** Grow a rectangle by `n` tiles on every side, clamped to the grid. */
export function growRect(r: Rect, grid: GridSize, n = 1): Rect {
  const col = Math.max(0, r.col - n);
  const row = Math.max(0, r.row - n);
  return {
    col,
    row,
    cols: Math.min(grid.cols, r.col + r.cols + n) - col,
    rows: Math.min(grid.rows, r.row + r.rows + n) - row,
  };
}

export function sameRect(a: Rect, b: Rect): boolean {
  return a.col === b.col && a.row === b.row && a.cols === b.cols && a.rows === b.rows;
}

export function isInside(grid: GridSize, cell: Cell): boolean {
  return cell.col >= 0 && cell.row >= 0 && cell.col < grid.cols && cell.row < grid.rows;
}

/**
 * Largest integer tile size (in px) that fits the whole grid in the given
 * viewport with `padding` px on every side. Integer sizes keep pixel art crisp.
 */
export function fitTileSize(grid: GridSize, width: number, height: number, padding = 16): number {
  const w = Math.floor((width - padding * 2) / grid.cols);
  const h = Math.floor((height - padding * 2) / grid.rows);
  return Math.max(1, Math.min(w, h));
}
