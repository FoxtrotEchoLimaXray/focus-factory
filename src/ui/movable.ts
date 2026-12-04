/**
 * Draggable floating panels (wide screens only). Positions are a per-device
 * layout preference, so they live in their own localStorage key rather than
 * in the game save.
 */

export interface Pos {
  x: number;
  y: number;
}

export const PANELS_KEY = 'focus-factory:panels';
export const WIDE_QUERY = '(min-width: 900px)';
const RESET_EVENT = 'focus-factory:reset-panels';
/** How much of a panel must stay inside the window so it can be grabbed again. */
const MARGIN = 8;

/** Keep a panel of `size` fully inside the viewport (or pinned top-left if it's bigger). */
export function clampPosition(
  pos: Pos,
  size: { w: number; h: number },
  viewport: { w: number; h: number },
): Pos {
  const maxX = Math.max(MARGIN, viewport.w - size.w - MARGIN);
  const maxY = Math.max(MARGIN, viewport.h - size.h - MARGIN);
  return {
    x: Math.round(Math.min(maxX, Math.max(MARGIN, pos.x))),
    y: Math.round(Math.min(maxY, Math.max(MARGIN, pos.y))),
  };
}

/** Parse stored positions, ignoring anything malformed. */
export function parsePositions(raw: string | null): Record<string, Pos> {
  if (!raw) return {};
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return {};
    const out: Record<string, Pos> = {};
    for (const [id, p] of Object.entries(data)) {
      if (Number.isFinite(p?.x) && Number.isFinite(p?.y)) out[id] = { x: p.x, y: p.y };
    }
    return out;
  } catch {
    return {};
  }
}

function readAll(): Record<string, Pos> {
  try {
    return parsePositions(localStorage.getItem(PANELS_KEY));
  } catch {
    return {};
  }
}

function save(id: string, pos: Pos): void {
  try {
    localStorage.setItem(PANELS_KEY, JSON.stringify({ ...readAll(), [id]: pos }));
  } catch {
    // storage unavailable: positions just won't persist
  }
}

export function resetPanelPositions(): void {
  try {
    localStorage.removeItem(PANELS_KEY);
  } catch {
    // ignore
  }
  window.dispatchEvent(new Event(RESET_EVENT));
}

/** Pointer-downs on these never start a drag. */
const INTERACTIVE = 'button, input, select, textarea, a, label, summary';

/**
 * Svelte action: `use:movable={'timer'}`. Drag by the panel's <header>
 * (or the whole panel if it has none). Inline positions only apply on wide
 * screens; narrow screens keep the CSS layout.
 */
export function movable(node: HTMLElement, id: string) {
  const wide = matchMedia(WIDE_QUERY);
  const handle = node.querySelector<HTMLElement>(':scope > header') ?? node;
  let drag: { dx: number; dy: number; pointer: number } | null = null;

  const viewport = () => ({ w: window.innerWidth, h: window.innerHeight });
  const size = () => ({ w: node.offsetWidth, h: node.offsetHeight });

  function place(pos: Pos) {
    const p = clampPosition(pos, size(), viewport());
    Object.assign(node.style, {
      left: `${p.x}px`,
      top: `${p.y}px`,
      right: 'auto',
      bottom: 'auto',
      transform: 'none',
    });
    return p;
  }

  function clear() {
    for (const k of ['left', 'top', 'right', 'bottom', 'transform'] as const) node.style[k] = '';
  }

  /** Apply the saved position, or the CSS default if there is none. */
  function apply() {
    const saved = readAll()[id];
    clear();
    handle.classList.toggle('ff-drag-handle', wide.matches);
    if (wide.matches && saved) place(saved);
  }

  function onDown(e: PointerEvent) {
    if (!wide.matches || e.button !== 0) return;
    if ((e.target as Element).closest(INTERACTIVE)) return;
    const r = node.getBoundingClientRect();
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, pointer: e.pointerId };
    handle.setPointerCapture(e.pointerId);
    node.classList.add('ff-dragging');
    e.preventDefault();
  }

  function onMove(e: PointerEvent) {
    if (drag?.pointer !== e.pointerId) return;
    place({ x: e.clientX - drag.dx, y: e.clientY - drag.dy });
  }

  function onUp(e: PointerEvent) {
    if (drag?.pointer !== e.pointerId) return;
    const r = node.getBoundingClientRect();
    save(id, { x: r.left, y: r.top });
    drag = null;
    node.classList.remove('ff-dragging');
  }

  /** On window resize, keep a moved panel on screen (without saving the nudge). */
  function onResize() {
    const saved = readAll()[id];
    if (wide.matches && saved) place(saved);
  }

  handle.addEventListener('pointerdown', onDown);
  handle.addEventListener('pointermove', onMove);
  handle.addEventListener('pointerup', onUp);
  handle.addEventListener('pointercancel', onUp);
  window.addEventListener('resize', onResize);
  window.addEventListener(RESET_EVENT, apply);
  wide.addEventListener('change', apply);
  apply();

  return {
    destroy() {
      handle.removeEventListener('pointerdown', onDown);
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      window.removeEventListener('resize', onResize);
      window.removeEventListener(RESET_EVENT, apply);
      wide.removeEventListener('change', apply);
    },
  };
}
