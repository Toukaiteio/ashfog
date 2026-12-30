import { z } from 'zod';
import { UNIFIED_WORLD_NODES } from '../../content/exploreMaps/maps/unifiedWorld';

const HISTORY = 96;
const common = {
  choiceId: z.string().min(1),
  variant: z.number().int().min(0).max(0xffffffff),
};
const Mixture = z.object({
  heat: z.number().int().min(0).max(5),
  strength: z.number().int().min(0).max(13),
  added: z.number().int().min(0).max(3),
});
const PracticeData = z.discriminatedUnion('kind', [
  z.object({ ...common, kind: z.literal('brew'), mix: Mixture, undo: z.array(Mixture).max(HISTORY) }),
  z.object({
    ...common, kind: z.enum(['relay', 'tower']),
    turns: z.array(z.number().int().min(0).max(3)).max(20),
    undo: z.array(z.number().int().min(0).max(19)).max(HISTORY),
  }),
  z.object({ ...common, kind: z.literal('survey'), undo: z.array(z.string()).max(5) }),
]);
export type PracticeState = z.infer<typeof PracticeData>;
export type PracticeKind = PracticeState['kind'];
type Brew = Extract<PracticeState, { kind: 'brew' }>;
type Circuit = Extract<PracticeState, { kind: 'relay' | 'tower' }>;
type Survey = Extract<PracticeState, { kind: 'survey' }>;

// The same choice and attempt always regenerate the same problem, including after a save/load.
function seedOf(p: Pick<PracticeState, 'variant' | 'choiceId'>): number {
  let n = 17;
  for (const ch of p.choiceId) n = Math.imul(n, 31) + ch.charCodeAt(0);
  return (n + Math.imul(p.variant, 2654435761)) >>> 0;
}

// Each portion is one part of the same herb. The peak also identifies the cut: leaf 3, stem 5.
const CUTS = [[3, 5], [5, 3], [3, 5, 3], [5, 3, 5]];
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

export function brewReadings(p: Brew) {
  const seed = seedOf(p);
  const cuts = CUTS[p.variant % CUTS.length];
  const peak = cuts[p.mix.added];
  const { heat, strength, added } = p.mix;
  // +2 and -1 let the player reach every heat before each cut. Taking up to two
  // points off the peak of the first cut suffices for every generated target.
  const goal = { heat: 1 + ((seed >>> 8) % 4), strength: sum(cuts) - seed % 3 };
  const yields = [1, 2, 3, 4, 5].map(h => peak ? peak - Math.abs(peak - h) : 0);
  const shortfall = goal.strength - (strength + sum(cuts.slice(added)));
  const actions = [
    { input: 'add', next: peak && heat > 0 ? { heat: heat - 1, strength: strength + yields[heat - 1], added: added + 1 } : null },
    { input: 'fire', next: heat <= 3 ? { ...p.mix, heat: heat + 2 } : null },
    { input: 'stir', next: heat > 0 ? { ...p.mix, heat: heat - 1 } : null },
    { input: 'water', next: heat >= 2 && strength > 0 ? { ...p.mix, heat: heat - 2, strength: strength - 1 } : null },
  ];
  return { cuts, goal, yields, shortfall, actions };
}

interface Layout {
  width: number;
  rows: number;
  // First run starts at the source; each subsequent run branches off an existing run.
  runs: number[][];
  bypass?: number[];
}
const ring = { width: 5, bypass: [6, 11, 12, 13, 8] };
const LAMPS: Layout[] = [
  { width: 3, rows: 3, runs: [[3, 4, 1, 2, 5]] },
  { width: 3, rows: 3, runs: [[6, 3, 0, 1, 4, 5, 8]] },
  { width: 4, rows: 3, runs: [[4, 5, 1, 2, 6, 7], [5, 9, 10, 11]] },
  { ...ring, rows: 3, runs: [[5, 6, 1, 2, 3, 8, 9, 4], [9, 14]] },
];
const TOWERS: Layout[] = [
  { ...ring, rows: 4, runs: [[16, 15, 10, 5, 0], [5, 6, 1, 2, 3, 8, 9, 4], [9, 14, 19, 18]] },
  { width: 5, rows: 4, runs: [[16, 15, 10, 5, 6, 11, 12, 13, 8, 9, 14, 19, 18], [6, 1, 2], [8, 3, 4]], bypass: [6, 7, 8] },
];
function layoutOf(p: Pick<Circuit, 'kind' | 'variant'>): Layout {
  const layouts = p.kind === 'tower' ? TOWERS : LAMPS;
  return layouts[p.variant % layouts.length];
}

// Bits clockwise from north. Only reciprocal ports conduct, never across a row boundary.
const rotate = (ports: number) => ((ports << 1) & 15) | (ports >> 3);
function port(from: number, to: number, width: number): number {
  const delta = to - from;
  return delta === -width ? 1 : delta === 1 ? 2 : delta === width ? 4 : 8;
}

export function circuitReadings(p: Circuit) {
  const { width, rows, runs, bypass } = layoutOf(p);
  const orientation = seedOf(p);
  const slot = (i: number) => {
    const x = i % width, y = Math.floor(i / width);
    return (orientation & 32 ? rows - 1 - y : y) * width + (orientation & 64 ? width - 1 - x : x);
  };
  const routes = runs.map(run => run.map(slot));
  const alternate = bypass?.map(slot);
  const [source, first] = routes[0];
  const terminals = [source, ...routes.map(run => run[run.length - 1])];
  const masks = Array<number>(width * rows).fill(0);
  for (const route of routes) {
    for (let j = 1; j < route.length; j++) {
      const a = route[j - 1], b = route[j];
      masks[a] |= port(a, b, width);
      masks[b] |= port(b, a, width);
    }
  }
  // A second fully connected route is possible, but its heavy tile exceeds the safe load.
  const limit = alternate ? masks.filter(Boolean).length - terminals.length : null;
  if (alternate) {
    for (let j = 1; j < alternate.length - 1; j++) {
      const i = alternate[j];
      masks[i] = port(i, alternate[j - 1], width) | port(i, alternate[j + 1], width);
    }
  }
  const heavy = alternate?.[Math.floor(alternate.length / 2)];
  let seed = orientation;
  const cells = masks.map((mask, i) => {
    const terminal = terminals.indexOf(i);
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    let ports = mask || (seed & 256 ? 3 : 5);
    if (terminal === -1) {
      for (let n = seed >>> 30; n > 0; n--) ports = rotate(ports);
      if (i === first) {
        const inlet = port(first, source, width);
        while (ports & inlet) ports = rotate(ports);
      }
      for (let n = p.turns[i] & 3; n > 0; n--) ports = rotate(ports);
    }
    return { ports, terminal, cost: terminal >= 0 ? 0 : i === heavy ? 4 : 1, lit: i === source, open: 0 };
  });
  const connected = [source];
  let load = 0;
  for (const i of connected) {
    const cell = cells[i];
    load += cell.cost;
    const neighbors = [i - width, i % width === width - 1 ? -1 : i + 1, i + width, i % width === 0 ? -1 : i - 1];
    neighbors.forEach((j, d) => {
      if (!(cell.ports & (1 << d))) return;
      const next = cells[j];
      if (!next || !(next.ports & (1 << ((d + 2) % 4)))) cell.open |= 1 << d;
      else if (!next.lit) {
        next.lit = true;
        connected.push(j);
      }
    });
  }
  const outputs = terminals.slice(1).map(i => cells[i].lit);
  const overloaded = limit !== null && load > limit;
  return { width, cells, outputs, load, limit, overloaded, solved: !overloaded && outputs.every(Boolean) };
}

const SIGHTINGS = [
  ['campus_shop', 'teaching_corridor', 'clinic_wing', 'sports_field', 'shed_yard', 'magic_tower'],
  ['main_boulevard', 'canteen', 'campus_fountain', 'lecture_hall', 'dorm_outskirts', 'back_lot'],
  ['campus_fountain', 'central_plaza', 'magic_tower', 'clinic_wing', 'back_lot', 'lecture_hall'],
  ['campus_shop', 'canteen', 'sports_field', 'shed_yard', 'dorm_outskirts', 'teaching_corridor'],
];
const locations = new Map(UNIFIED_WORLD_NODES.map(node => [node.id, node]));
function surveySites(p: Survey) {
  const origin = locations.get(/bleacher|stand/i.test(p.choiceId) ? 'bleachers' : 'rooftop')!;
  const ids = SIGHTINGS[p.variant % SIGHTINGS.length];
  const sites = ids.map(id => {
    const node = locations.get(id)!;
    const east = (node.x - origin.x) / 10, north = (origin.y - node.y) / 10;
    return { id, label: node.label, east, north, range: Math.round(Math.hypot(east, north)) };
  });
  return { origin, sites };
}

export function surveyCandidates(p: PracticeState): string[] {
  return p.kind === 'survey' ? surveySites(p).sites.map(site => site.id).filter(id => !p.undo.includes(id)) : [];
}

type Site = ReturnType<typeof surveySites>['sites'][number];
type Clue = { axis: 'east' | 'north' | 'range'; greater: boolean; ref: Site; matches: number };
const single = (bits: number) => bits !== 0 && (bits & (bits - 1)) === 0;

export function surveyReadings(p: Survey) {
  const { origin, sites } = surveySites(p);
  // Each bit is one real map point. Keep only intersections with one solution and
  // no redundant observation, using exactly the readings shown on the sighting scale.
  const rules: Clue[] = [];
  for (const ref of sites) {
    for (const axis of ['east', 'north', 'range'] as const) {
      for (const greater of [false, true]) {
        let matches = 0;
        sites.forEach((s, i) => {
          if (greater ? s[axis] > ref[axis] : s[axis] < ref[axis]) matches |= 1 << i;
        });
        if (matches && !single(matches)) rules.push({ axis, greater, ref, matches });
      }
    }
  }
  const pairs: Clue[][] = [], triples: Clue[][] = [];
  for (let i = 0; i < rules.length; i++) {
    const a = rules[i];
    for (let j = i + 1; j < rules.length; j++) {
      const b = rules[j], both = a.matches & b.matches;
      if (!both) continue;
      if (single(both)) {
        if (a.axis !== b.axis) pairs.push([a, b]);
      } else if (p.variant % 2) {
        for (let k = j + 1; k < rules.length; k++) {
          const c = rules[k];
          if (single(both & c.matches) && !single(a.matches & c.matches) && !single(b.matches & c.matches)) {
            triples.push([a, b, c]);
          }
        }
      }
    }
  }
  const choices = triples.length ? triples : pairs;
  const clues = choices[seedOf(p) % choices.length];
  const conflicts = sites.map((_, i) => clues.findIndex(clue => !(clue.matches & (1 << i))));
  return { origin, sites, clues, conflicts };
}

export const PracticeSchema = PracticeData.refine(p => {
  // Zod also runs refinements on numbers already flagged as fractional/out of range.
  if (p.variant !== (p.variant >>> 0)) return false;
  if (p.kind === 'brew') {
    const cuts = CUTS[p.variant % CUTS.length];
    return [p.mix, ...p.undo].every(m => m.added <= cuts.length && m.strength <= sum(cuts.slice(0, m.added)));
  }
  if (p.kind === 'survey') {
    const { sites, conflicts } = surveyReadings(p);
    return new Set(p.undo).size === p.undo.length && p.undo.every(id => conflicts[sites.findIndex(s => s.id === id)] >= 0);
  }
  const { cells } = circuitReadings(p);
  return p.turns.length === cells.length && p.undo.every(i => cells[i]?.terminal === -1);
});

export function createPractice(kind: PracticeKind, choiceId: string, variant: number): PracticeState {
  const args = { choiceId, variant: variant >>> 0 };
  if (kind === 'brew') {
    const heat = 1 + (seedOf(args) >>> 5) % 3;
    return { ...args, kind, mix: { heat, strength: 0, added: 0 }, undo: [] };
  }
  if (kind === 'survey') return { ...args, kind, undo: [] };
  const { width, rows } = layoutOf({ kind, variant: args.variant });
  return { ...args, kind, turns: Array<number>(width * rows).fill(0), undo: [] };
}

function remember<T>(history: T[], entry: T): void {
  if (history.length === HISTORY) history.shift();
  history.push(entry);
}

export function practiceStep(p: PracticeState, input: string): 'changed' | 'solved' | 'assisted' | 'invalid' {
  if (input === 'assist') return 'assisted';
  if (input === 'retry') {
    Object.assign(p, createPractice(p.kind, p.choiceId, p.variant));
    return 'changed';
  }
  if (input === 'undo') {
    if (!p.undo.length) return 'invalid';
    if (p.kind === 'brew') p.mix = p.undo.pop()!;
    else if (p.kind === 'survey') p.undo.pop();
    else {
      const i = p.undo.pop()!;
      p.turns[i] = (p.turns[i] + 3) % 4;
    }
    return 'changed';
  }
  if (p.kind === 'brew') {
    const { actions, cuts, goal, shortfall } = brewReadings(p);
    const next = actions.find(a => a.input === input)?.next;
    if (!next || shortfall > 0) return 'invalid';
    remember(p.undo, p.mix);
    p.mix = next;
    return next.added === cuts.length && next.strength === goal.strength && next.heat === goal.heat ? 'solved' : 'changed';
  }
  if (p.kind === 'survey') {
    const { sites, conflicts } = surveyReadings(p);
    const i = sites.findIndex(s => input === `site:${s.id}`);
    if (i < 0 || p.undo.includes(sites[i].id)) return 'invalid';
    if (conflicts[i] < 0) return 'solved';
    p.undo.push(sites[i].id);
    return 'changed';
  }
  const i = circuitReadings(p).cells.findIndex((cell, j) => cell.terminal === -1 && input === `turn:${j}`);
  if (i < 0) return 'invalid';
  remember(p.undo, i);
  p.turns[i] = (p.turns[i] + 1) % 4;
  return circuitReadings(p).solved ? 'solved' : 'changed';
}
