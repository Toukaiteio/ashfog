import { describe, expect, it } from 'vitest';
import { UNIFIED_WORLD_NODES } from '../src/content/exploreMaps/maps/unifiedWorld';
import {
  brewReadings, circuitReadings, createPractice, PracticeSchema, practiceStep, surveyCandidates, surveyReadings,
} from '../src/core/systems/practice';

type Circuit = Parameters<typeof circuitReadings>[0];

// Orient selected tiles by their visible ports only (north 1, east 2, south 4, west 8).
function align(p: Circuit, sequence: [number, number][]) {
  let result: ReturnType<typeof practiceStep> = 'changed';
  for (const [i, ports] of sequence) {
    for (let n = 0; n < 3 && circuitReadings(p).cells[i].ports !== ports; n++) {
      result = practiceStep(p, `turn:${i}`);
      if (result === 'solved') return result;
      expect(result).toBe('changed');
    }
    expect(circuitReadings(p).cells[i].ports).toBe(ports);
  }
  return result;
}

describe('地点实践', () => {
  it('题目可存取、撤销、重来；无效输入不改变题目，慢速完成单独结算', () => {
    for (const kind of ['brew', 'relay', 'tower', 'survey'] as const) {
      const p = createPractice(kind, 'rooftop_observe', 3);
      const start = structuredClone(p);
      expect(practiceStep(p, 'undo')).toBe('invalid');
      expect(practiceStep(p, 'turn:-1')).toBe('invalid');
      expect(practiceStep(p, 'site:home')).toBe('invalid');
      expect(p).toEqual(start);
      if (p.kind !== 'survey') expect(surveyCandidates(p)).toEqual([]);
      let move: string;
      if (p.kind === 'survey') {
        const { sites, conflicts } = surveyReadings(p);
        move = `site:${sites[conflicts.findIndex(n => n >= 0)].id}`;
      } else if (p.kind === 'brew') move = 'fire';
      else move = `turn:${circuitReadings(p).cells.findIndex(c => c.terminal < 0)}`;
      expect(practiceStep(p, move)).toBe('changed');
      const restored = PracticeSchema.parse(JSON.parse(JSON.stringify(p)));
      expect(restored).toEqual(p);
      expect(practiceStep(restored, 'undo')).toBe('changed');
      expect(restored).toEqual(start);
      expect(practiceStep(p, 'retry')).toBe('changed');
      expect(p).toEqual(start);
      expect(practiceStep(p, 'assist')).toBe('assisted');
      expect(PracticeSchema.safeParse({ ...p, variant: -1 }).success).toBe(false);
    }
  });

  it('同一株药草按不同火候下锅，全部配方均可手工达到两个目标', () => {
    for (let v = 0; v < 32; v++) {
      const p = createPractice('brew', 'mix', v);
      if (p.kind !== 'brew') throw new Error('brew');
      const { cuts, goal } = brewReadings(p);
      const discount = cuts.reduce((a, b) => a + b, 0) - goal.strength;
      const tune = (target: number) => {
        let result: ReturnType<typeof practiceStep> = 'changed';
        for (let i = 0; p.mix.heat !== target && i < 8; i++) {
          result = practiceStep(p, p.mix.heat < target && p.mix.heat <= 3 ? 'fire' : 'stir');
        }
        expect(p.mix.heat).toBe(target);
        return result;
      };
      let done: ReturnType<typeof practiceStep> = 'changed';
      for (const [i, peak] of cuts.entries()) {
        tune(i === 0 ? peak - discount : peak);
        done = practiceStep(p, 'add');
      }
      if (p.mix.heat !== goal.heat) done = tune(goal.heat);
      expect(done).toBe('solved');
      expect(p.mix.strength).toBe(goal.strength);
    }
  });

  it('电路从断开开始，端点不能转，灯座可通过三块弯片接通', () => {
    for (const kind of ['relay', 'tower'] as const) {
      for (let v = 0; v < 16; v++) {
        const p = createPractice(kind, 'x', v);
        if (p.kind !== 'relay' && p.kind !== 'tower') throw new Error(kind);
        const { cells, outputs, solved } = circuitReadings(p);
        expect(solved).toBe(false);
        expect(outputs.every(lit => !lit)).toBe(true);
        expect(practiceStep(p, `turn:${cells.findIndex(c => c.terminal === 0)}`)).toBe('invalid');
        if (kind === 'relay' && v === 0) expect(align(p, [[1, 6], [2, 12], [4, 9]])).toBe('solved');
      }
    }
  });

  it('塔的三条支路全亮仍可能过载，改走轻载支路才通关', () => {
    const p = createPractice('tower', 'x', 0);
    if (p.kind !== 'tower') throw new Error('tower');
    const heavy = align(p, [[5, 7], [6, 12], [8, 6], [9, 13], [10, 5], [11, 3], [12, 10], [13, 9], [14, 5], [19, 9], [15, 3]]);
    expect(heavy).toBe('changed');
    expect(circuitReadings(p)).toMatchObject({ outputs: [true, true, true], overloaded: true, solved: false });
    expect(align(p, [[1, 6], [2, 10], [3, 12], [6, 9], [8, 3]])).toBe('solved');
  });

  it('两处观测台的每组记录都能唯一定位，选错只排除该地点', () => {
    for (const origin of ['rooftop', 'bleachers']) {
      for (let v = 0; v < 24; v++) {
        const p = createPractice('survey', `${origin}_observe`, v);
        if (p.kind !== 'survey') throw new Error('survey');
        const { sites, clues, origin: actual } = surveyReadings(p);
        expect(actual.id).toBe(origin);
        expect(surveyCandidates(p)).toEqual(sites.map(s => s.id));
        expect(sites.every(s => UNIFIED_WORLD_NODES.some(n => n.id === s.id))).toBe(true);
        const matching = (skip = -1) => sites.filter(s => clues.every(({ axis, greater, ref }, i) =>
          i === skip || (greater ? s[axis] > ref[axis] : s[axis] < ref[axis])));
        const answer = matching();
        expect(answer).toHaveLength(1);
        for (let i = 0; i < clues.length; i++) expect(matching(i).length).toBeGreaterThan(1);
        const miss = sites.find(s => s !== answer[0])!.id;
        expect(practiceStep(p, `site:${miss}`)).toBe('changed');
        expect(surveyCandidates(p)).not.toContain(miss);
        expect(practiceStep(p, `site:${miss}`)).toBe('invalid');
        expect(practiceStep(p, `site:${answer[0].id}`)).toBe('solved');
      }
    }
  });
});
