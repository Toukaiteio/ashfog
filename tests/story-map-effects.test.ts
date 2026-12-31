import { beforeAll, describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import type { EventNode, LogEntry } from '../src/core/types';
import { richTextToPlain } from '../src/core/text/richTextParser';
import { StoryMapEffects, storySceneLog } from '../src/ui/StoryMapEffects';

let disaster: EventNode;
let text: (key: string) => string;
beforeAll(() => {
  const reg = createContentRegistry('zh-CN');
  disaster = reg.nodes.get('prologue_day2_disaster');
  text = (key) => richTextToPlain(reg.t(key));
});

function entry(key: string): LogEntry {
  return { id: key, seq: 1, key, text: text(key), at: 0, style: 'narrative' };
}

describe('跟随实际正文进度的地图演出', () => {
  it('节点进入、提前入队和塔变红都不会剧透扩散', () => {
    const effects = new StoryMapEffects();
    expect(effects.presentation('run', disaster, 'eruption').effect).toBe('none');
    for (const key of disaster.textKeys.slice(0, 8)) {
      const log = entry(key);
      expect(effects.reveal('run', disaster, log, log.text.length, 'typing')).toBe(false);
    }
    expect(effects.presentation('run', disaster, 'eruption').effect).toBe('none');
  });

  it.each(['a2', 'b2'])('分支 %s 实际显示到雾气二字后触发一次，后续刷新不重播', (suffix) => {
    const effects = new StoryMapEffects();
    const log = entry(`prologue.node.prologue_day2_disaster.${suffix}`);
    const threshold = log.text.indexOf('雾气') + 2;
    expect(threshold).toBeGreaterThan(2);
    expect(effects.reveal('run', disaster, log, threshold - 1, 'typing')).toBe(false);
    expect(effects.presentation('run', disaster, 'eruption').effect).toBe('none');
    expect(effects.reveal('run', disaster, log, threshold, 'typing')).toBe(true);
    expect(effects.presentation('run', disaster, 'eruption')).toEqual({ effect: 'eruption', animateIntro: true });
    expect(effects.reveal('run', disaster, log, log.text.length, 'typing')).toBe(false);
  });

  it('跳过或瞬间显示新正文仍会触发，恢复历史正文只还原已有雾态', () => {
    const log = entry('prologue.node.prologue_day2_disaster.a2');
    for (const mode of ['complete', 'restore'] as const) {
      const effects = new StoryMapEffects();
      expect(effects.reveal('run', disaster, log, log.text.length, mode)).toBe(true);
      expect(effects.presentation('run', disaster, 'eruption')).toEqual({ effect: 'eruption', animateIntro: mode === 'complete' });
    }
  });

  it('离开、开始新游戏或重新进入同一节点都会清除上次阅读进度', () => {
    const effects = new StoryMapEffects();
    const log = entry('prologue.node.prologue_day2_disaster.a2');
    effects.reveal('run', disaster, log, log.text.length, 'typing');
    expect(effects.presentation('new-run', disaster, 'eruption').effect).toBe('none');
    effects.reveal('new-run', disaster, log, log.text.length, 'typing');
    const next = { ...disaster, id: 'awaken_corridor', mapEffectTrigger: undefined };
    expect(effects.presentation('new-run', next, 'ashfog').effect).toBe('ashfog');
    expect(effects.presentation('new-run', disaster, 'eruption').effect).toBe('none');
    effects.reveal('new-run', disaster, log, log.text.length, 'typing');
    effects.reset();
    expect(effects.presentation('new-run', disaster, 'eruption').effect).toBe('none');
  });

  it.each(['a2', 'b2'])('分支 %s 在触发前后保存，都可恢复播放门槛', (suffix) => {
    const effects = new StoryMapEffects();
    const log = entry(`prologue.node.prologue_day2_disaster.${suffix}`);
    const threshold = log.text.indexOf('雾气') + 2;
    const before = { nodeId: disaster.id, entryId: log.id, visibleChars: threshold - 1, mapEffectTriggered: false };
    effects.restore('run', disaster, before);
    effects.reveal('run', disaster, log, before.visibleChars, 'restore');
    expect(effects.presentation('run', disaster, 'eruption').effect).toBe('none');
    expect(effects.reveal('run', disaster, log, threshold, 'typing')).toBe(true);
    effects.restore('run', disaster, { ...before, visibleChars: threshold, mapEffectTriggered: true });
    expect(effects.presentation('run', disaster, 'eruption')).toEqual({ effect: 'eruption', animateIntro: false });
    expect(effects.reveal('run', disaster, log, log.text.length, 'typing')).toBe(false);
  });

  it('恢复整段正文不截掉讲演铺垫，并且同场景重入只恢复最后一次', () => {
    const body = disaster.textKeys.map((key, index) => ({ ...entry(key), id: `first-${index}` }));
    expect(storySceneLog(disaster, body)).toHaveLength(disaster.textKeys.length);
    const again = body.map((entry, index) => ({ ...entry, id: `second-${index}` }));
    expect(storySceneLog(disaster, [...body, ...again])).toEqual(again);
  });
});
