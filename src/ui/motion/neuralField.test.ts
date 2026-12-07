import { describe, expect, it } from 'vitest';
import { mulberry } from './neuralGraph.ts';
import { axonControl, generateField, quadPoint } from './neuralField.ts';

describe('neural field', () => {
  it('is deterministic and stays in normalized space', () => {
    const a = generateField(mulberry);

    expect(generateField(mulberry)).toEqual(a);
    expect(a.cells.length).toBe(58);
    expect(a.cells.every((c) => c.x >= 0 && c.x <= 1 && c.y >= 0 && c.y <= 1)).toBe(true);
  });

  it('keeps foreground cells out of the centre', () => {
    const near = generateField(mulberry).cells.filter((c) => c.depth > 0);
    const inside = near.filter((c) => ((c.x - 0.5) / 0.26) ** 2 + ((c.y - 0.5) / 0.36) ** 2 < 1);

    expect(inside).toHaveLength(0);
  });

  it('wires unique axons only within a depth layer', () => {
    const field = generateField(mulberry);
    const byId = new Map(field.cells.map((c) => [c.id, c] as const));
    const keys = field.axons.map((a) => [a.from, a.to].toSorted((x, y) => x - y).join(':'));

    expect(field.axons.length).toBeGreaterThan(20);
    expect(new Set(keys).size).toBe(field.axons.length);
    expect(field.axons.every((a) => byId.get(a.from)!.depth === byId.get(a.to)!.depth)).toBe(true);
  });

  it('quadratic Bézier hits both ends and bends toward the control point', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 100, y: 0 };
    const c = axonControl(a, b, 1);

    expect(quadPoint(a, c, b, 0)).toEqual(a);
    expect(quadPoint(a, c, b, 1)).toEqual(b);
    expect(quadPoint(a, c, b, 0.5).y).toBeGreaterThan(0);
  });
});
