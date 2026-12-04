/** Grid model for the factory floor. Pure data + math, no rendering. */

export interface GridSize {
  cols: number;
  rows: number;
}

export interface Cell {
  col: number;
  row: number;
}

export const DEFAULT_GRID: GridSize = { cols: 16, rows: 12 };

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
