// Pure geometry: no DOM and no Obsidian, so it can be tested on its own.

export interface Layout {
  /** Diameter of one item. */
  item: number;
  /** Distance from the centre of the menu to the centre of an item. */
  ring: number;
  /** Radius of the centre button. */
  hub: number;
  /** Radius of the whole menu. */
  outer: number;
  x: number;
  y: number;
}

const GAP = 4;
const PAD = 6;
const MARGIN = 8;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** Size the menu for `count` items and move its centre so that all of it fits in the window. */
export function layout(count: number, size: number, x: number, y: number, width: number, height: number): Layout {
  const spread = count > 1 ? (size + GAP) / 2 / Math.sin(Math.PI / count) : 0;
  const ring = Math.max(spread, size * 1.3);
  const outer = ring + size / 2 + PAD;
  const scale = Math.min(1, Math.max(0.2, (Math.min(width, height) / 2 - MARGIN) / outer));
  const o = outer * scale;
  return {
    item: size * scale,
    ring: ring * scale,
    hub: Math.min(size * 0.45, ring - size / 2 - GAP) * scale,
    outer: o,
    x: clamp(x, o + MARGIN, Math.max(o + MARGIN, width - o - MARGIN)),
    y: clamp(y, o + MARGIN, Math.max(o + MARGIN, height - o - MARGIN)),
  };
}

/** Centre of item `i`, relative to the centre of the menu. Item 0 is at the top, then clockwise. */
export function itemOffset(i: number, count: number, ring: number): [number, number] {
  const a = (i / count) * 2 * Math.PI;
  return [Math.sin(a) * ring, -Math.cos(a) * ring];
}

export const HUB = -1;
export const OUTSIDE = -2;
export const NOTHING = -3;

/** What is at (dx, dy) from the centre: an item index, HUB, or OUTSIDE. Uses the angle, not the drawn shape. */
export function hit(dx: number, dy: number, count: number, l: Layout): number {
  const d = Math.hypot(dx, dy);
  if (d > l.outer) return OUTSIDE;
  if (d <= l.hub + GAP || !count) return HUB;
  const turn = Math.atan2(dx, -dy) / (2 * Math.PI);
  return (Math.round(turn * count) + count) % count;
}
