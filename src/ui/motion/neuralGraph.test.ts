import { describe, expect, it } from 'vitest';
import {
  generateNeurons,
  hemispherePath,
  insideEllipse,
  mulberry,
  wireSynapses,
  type Ellipse,
} from './neuralGraph.ts';
import { lerpRgb, paletteFor, STATE_PALETTES } from './palette.ts';

const LEFT: Ellipse = { cx: 400, cy: 500, rx: 200, ry: 270 };
const RIGHT: Ellipse = { cx: 600, cy: 500, rx: 200, ry: 270 };
const CORE = { x: 500, y: 500 };

describe('neural graph geometry', () => {
  it('seeded random is deterministic and in [0, 1)', () => {
    expect(mulberry('a')).toBe(mulberry('a'));
    expect(mulberry('a')).not.toBe(mulberry('b'));
    for (let i = 0; i < 200; i += 1) {
      const v = mulberry(`s${i}`);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('hemisphere path is a closed SVG path', () => {
    const path = hemispherePath(LEFT, 'left', 32);

    expect(path.startsWith('M')).toBe(true);
    expect(path.endsWith('Z')).toBe(true);
    expect(path.split('L')).toHaveLength(32);
  });

  it('places the requested neurons inside the hemisphere, deterministically', () => {
    const a = generateNeurons(30, LEFT, 'left', mulberry);
    const b = generateNeurons(30, LEFT, 'left', mulberry);

    expect(a).toHaveLength(30);
    expect(a).toEqual(b);
    expect(a.every((n) => insideEllipse(LEFT, n.x, n.y))).toBe(true);
  });

  it('wires unique synapses with no self-loops, pointing toward the core', () => {
    const neurons = [
      ...generateNeurons(25, LEFT, 'left', mulberry),
      ...generateNeurons(25, RIGHT, 'right', mulberry, 25),
    ];
    const snapshot = structuredClone(neurons);
    const synapses = wireSynapses(neurons, CORE, 3, 4, mulberry);
    const byId = new Map(neurons.map((n) => [n.id, n] as const));
    const keys = synapses.map((s) => [s.from, s.to].toSorted((x, y) => x - y).join(':'));

    expect(new Set(keys).size).toBe(synapses.length);
    expect(synapses.every((s) => s.from !== s.to)).toBe(true);
    expect(synapses.filter((s) => s.bridge)).toHaveLength(4);
    for (const s of synapses) {
      const from = byId.get(s.from)!;
      const to = byId.get(s.to)!;
      expect(Math.hypot(from.x - 500, from.y - 500)).toBeGreaterThanOrEqual(
        Math.hypot(to.x - 500, to.y - 500),
      );
    }
    expect(neurons).toEqual(snapshot);
  });
});

describe('scene palette', () => {
  it('lerps colors and clamps t', () => {
    expect(lerpRgb([0, 0, 0], [100, 200, 50], 0.5)).toEqual([50, 100, 25]);
    expect(lerpRgb([0, 0, 0], [100, 200, 50], 2)).toEqual([100, 200, 50]);
  });

  it('uses the muted palette only while a session is live', () => {
    expect(paletteFor('listening', true)).toBe(STATE_PALETTES.muted);
    expect(paletteFor('idle', true)).toBe(STATE_PALETTES.idle);
  });
});
