/**
 * Pure geometry for the neuro-brain scene: hemisphere outlines, neuron
 * placement and synapse wiring. Deterministic (seeded), no React or DOM.
 */

export type Hemisphere = 'left' | 'right';

export interface Ellipse {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
}

export interface Neuron {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly hemisphere: Hemisphere;
  /** 0..1 seeded phase so neurons don't pulse in lockstep. */
  readonly phase: number;
}

/** A synapse, oriented from the outer neuron (`from`) to the one nearer the core (`to`). */
export interface Synapse {
  readonly from: number;
  readonly to: number;
  readonly phase: number;
  readonly bridge: boolean;
}

export type Random = (seed: string) => number;

/** Seeded uniform random in [0, 1), compatible with Remotion's `random()`. */
export function mulberry(seed: string): number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i += 1) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let t = (h += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * Closed SVG path of one hemisphere: an ellipse with a gentle gyri wobble,
 * flattened on the inner side to leave the longitudinal fissure.
 */
export function hemispherePath(e: Ellipse, side: Hemisphere, samples = 96, wobble = 0.035): string {
  const inward = side === 'left' ? 1 : -1;
  const points: string[] = [];
  for (let i = 0; i < samples; i += 1) {
    const theta = (i / samples) * Math.PI * 2;
    const ripple = 1 + wobble * Math.sin(theta * 9) + wobble * 0.5 * Math.sin(theta * 17 + 1.3);
    let x = Math.cos(theta) * e.rx * ripple;
    const y = Math.sin(theta) * e.ry * ripple;
    // Flatten the side that faces the other hemisphere.
    if (Math.sign(x) === inward) {
      x *= 0.72;
    }
    points.push(`${(e.cx + x).toFixed(2)},${(e.cy + y).toFixed(2)}`);
  }
  return `M${points.join('L')}Z`;
}

/** True when (x, y) lies inside the ellipse scaled by `margin` (<1 keeps a border). */
export function insideEllipse(e: Ellipse, x: number, y: number, margin = 1): boolean {
  const dx = (x - e.cx) / (e.rx * margin);
  const dy = (y - e.cy) / (e.ry * margin);
  return dx * dx + dy * dy <= 1;
}

/** Places `count` neurons inside a hemisphere using seeded rejection sampling. */
export function generateNeurons(
  count: number,
  e: Ellipse,
  hemisphere: Hemisphere,
  rand: Random,
  firstId = 0,
): Neuron[] {
  const neurons: Neuron[] = [];
  let attempt = 0;
  while (neurons.length < count && attempt < count * 50) {
    const x = e.cx + (rand(`${hemisphere}-x-${attempt}`) * 2 - 1) * e.rx;
    const y = e.cy + (rand(`${hemisphere}-y-${attempt}`) * 2 - 1) * e.ry;
    attempt += 1;
    if (insideEllipse(e, x, y, 0.82)) {
      neurons.push({
        id: firstId + neurons.length,
        x,
        y,
        hemisphere,
        phase: rand(`${hemisphere}-phase-${neurons.length}`),
      });
    }
  }
  return neurons;
}

const distance = (a: Neuron, b: Neuron): number => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Connects each neuron to its `k` nearest neighbours in the same hemisphere,
 * plus `bridges` links across the fissure (the corpus callosum).
 * Every synapse points toward the core so pulses can flow in or out.
 */
export function wireSynapses(
  neurons: readonly Neuron[],
  core: { readonly x: number; readonly y: number },
  k: number,
  bridges: number,
  rand: Random,
): Synapse[] {
  const byId = new Map(neurons.map((n) => [n.id, n] as const));
  const seen = new Set<string>();
  const synapses: Synapse[] = [];
  const coreDistance = (n: Neuron) => Math.hypot(n.x - core.x, n.y - core.y);

  const link = (a: Neuron, b: Neuron, bridge: boolean) => {
    if (a.id === b.id) {
      return;
    }
    const key = a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    const [from, to] = coreDistance(a) >= coreDistance(b) ? [a, b] : [b, a];
    synapses.push({ from: from.id, to: to.id, phase: rand(`syn-${key}`), bridge });
  };

  const groups = Object.groupBy(neurons, (n) => n.hemisphere);
  for (const group of [groups.left ?? [], groups.right ?? []]) {
    for (const neuron of group) {
      const nearest = group
        .filter((other) => other.id !== neuron.id)
        .toSorted((a, b) => distance(neuron, a) - distance(neuron, b))
        .slice(0, k);
      for (const other of nearest) {
        link(neuron, other, false);
      }
    }
  }

  // Bridges: pair the neurons closest to the fissure on each side.
  const byFissure = (group: readonly Neuron[]) =>
    group.toSorted((a, b) => Math.abs(a.x - core.x) - Math.abs(b.x - core.x)).slice(0, bridges);
  const leftEdge = byFissure(groups.left ?? []);
  const rightEdge = byFissure(groups.right ?? []).toSorted((a, b) => a.y - b.y);
  leftEdge
    .toSorted((a, b) => a.y - b.y)
    .forEach((left, i) => {
      const right = rightEdge[i];
      if (right && byId.has(right.id)) {
        link(left, right, true);
      }
    });

  return synapses;
}

/**
 * Wavy "gyri" lines across a hemisphere (to be clipped by its outline).
 * Each line is an SVG path with a seeded wave so the folds look organic.
 */
export function gyriPaths(e: Ellipse, lines: number, side: Hemisphere, rand: Random): string[] {
  const paths: string[] = [];
  for (let l = 0; l < lines; l += 1) {
    const y0 = e.cy - e.ry * 0.8 + ((e.ry * 1.6) / (lines - 1)) * l;
    const amp = 8 + rand(`${side}-gyri-amp-${l}`) * 10;
    const freq = 2.5 + rand(`${side}-gyri-freq-${l}`) * 2;
    const shift = rand(`${side}-gyri-shift-${l}`) * Math.PI * 2;
    const points: string[] = [];
    const steps = 40;
    for (let s = 0; s <= steps; s += 1) {
      const u = s / steps;
      const x = e.cx - e.rx + u * e.rx * 2;
      const y = y0 + Math.sin(u * Math.PI * freq + shift) * amp;
      points.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    paths.push(`M${points.join('L')}`);
  }
  return paths;
}
