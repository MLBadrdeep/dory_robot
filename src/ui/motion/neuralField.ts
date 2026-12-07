/**
 * Pure geometry for the background "neural tissue": neuron cells (soma +
 * branching dendrites) on three depth layers, wired by curved axons.
 * Coordinates are normalized (0..1) so the field scales to any viewport.
 */
import type { Random } from './neuralGraph.ts';

export type Depth = 0 | 1 | 2;

export interface Dendrite {
  readonly angle: number;
  readonly length: number; // in soma radii
  readonly bend: number; // -1..1
  readonly fork: boolean;
}

export interface Cell {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly depth: Depth;
  readonly radius: number; // px at 1080p height
  readonly phase: number;
  readonly dendrites: readonly Dendrite[];
}

export interface Axon {
  readonly from: number;
  readonly to: number;
  readonly curve: number; // perpendicular control offset, -1..1
  readonly phase: number;
}

export interface Field {
  readonly cells: readonly Cell[];
  readonly axons: readonly Axon[];
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

const LAYERS: readonly { readonly depth: Depth; readonly count: number; readonly r: readonly [number, number] }[] = [
  { depth: 0, count: 26, r: [2.5, 5] },
  { depth: 1, count: 22, r: [5, 9] },
  { depth: 2, count: 10, r: [10, 16] },
];

/** Keeps the centre (where the brain sits) clear of big foreground cells. */
function inCentre(x: number, y: number): boolean {
  const dx = (x - 0.5) / 0.26;
  const dy = (y - 0.5) / 0.36;
  return dx * dx + dy * dy < 1;
}

export function generateField(rand: Random): Field {
  const cells: Cell[] = [];
  for (const layer of LAYERS) {
    let attempt = 0;
    let placed = 0;
    while (placed < layer.count && attempt < layer.count * 40) {
      const key = `cell-${layer.depth}-${attempt}`;
      attempt += 1;
      const x = 0.02 + rand(`${key}-x`) * 0.96;
      const y = 0.03 + rand(`${key}-y`) * 0.94;
      if (layer.depth > 0 && inCentre(x, y)) {
        continue;
      }
      const branches = 4 + Math.floor(rand(`${key}-n`) * 4);
      const dendrites: Dendrite[] = Array.from({ length: branches }, (_, b) => ({
        angle: (b / branches) * Math.PI * 2 + (rand(`${key}-a${b}`) - 0.5) * 0.9,
        length: 2.6 + rand(`${key}-l${b}`) * 4.2,
        bend: rand(`${key}-b${b}`) * 2 - 1,
        fork: rand(`${key}-f${b}`) > 0.45,
      }));
      cells.push({
        id: cells.length,
        x,
        y,
        depth: layer.depth,
        radius: layer.r[0] + rand(`${key}-r`) * (layer.r[1] - layer.r[0]),
        phase: rand(`${key}-p`),
        dendrites,
      });
      placed += 1;
    }
  }

  // Axons: each cell links to its 2 nearest neighbours on the same depth layer.
  const seen = new Set<string>();
  const axons: Axon[] = [];
  const byDepth = Object.groupBy(cells, (c) => String(c.depth));
  for (const group of Object.values(byDepth)) {
    for (const cell of group ?? []) {
      const nearest = (group ?? [])
        .filter((o) => o.id !== cell.id)
        .toSorted((a, b) => Math.hypot(a.x - cell.x, a.y - cell.y) - Math.hypot(b.x - cell.x, b.y - cell.y))
        .slice(0, 2)
        .filter((o) => Math.hypot(o.x - cell.x, o.y - cell.y) < 0.32);
      for (const other of nearest) {
        const key = cell.id < other.id ? `${cell.id}:${other.id}` : `${other.id}:${cell.id}`;
        if (!seen.has(key)) {
          seen.add(key);
          axons.push({
            from: cell.id,
            to: other.id,
            curve: rand(`axon-${key}-c`) * 2 - 1,
            phase: rand(`axon-${key}-p`),
          });
        }
      }
    }
  }
  return { cells, axons };
}

/** Control point for a curved axon between two points. */
export function axonControl(a: Point, b: Point, curve: number): Point {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return { x: mx - dy * 0.3 * curve, y: my + dx * 0.3 * curve };
}

/** Point at `t` (0..1) on a quadratic Bézier curve. */
export function quadPoint(p0: Point, c: Point, p1: Point, t: number): Point {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * c.x + t * t * p1.x,
    y: u * u * p0.y + 2 * u * t * c.y + t * t * p1.y,
  };
}
