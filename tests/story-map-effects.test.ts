import { beforeAll, describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import type { EventNode, LogEntry } from '../src/core/types';
import { richTextToPlain } from '../src/core/text/richTextParser';
import { StoryMapEffects, storySceneLog } from '../src/ui/StoryMapEffects';
import { STORY_MAP_TEXT_CUES } from '../src/content/exploreMaps/worldGraph';

let disaster: EventNode;
let chat: EventNode;
let text: (key: string) => string;
beforeAll(() => {
  const reg = createContentRegistry('zh-CN');
  disaster = reg.nodes.get('prologue_day2_disaster');
  chat = reg.nodes.get('prologue_dorm_chat');
  text = (key) => richTextToPlain(reg.t(key));
});

describe('跟随正文词句的地图定位', () => {
  it.each([...STORY_MAP_TEXT_CUES])('%s 读到完整关键词才定位一次', (key, cue) => {
    const effects = new StoryMapEffects();
    const log = entry(key);
    const threshold = log.text.indexOf(cue.afterText) + cue.afterText.length;
    expect(log.text).toContain(cue.afterText);
    expect(effects.revealFocus('run', chat, log, 0, 'typing')).toBeNull();
    expect(effects.revealFocus('run', chat, log, threshold - 1, 'typing')).toBeNull();
    expect(effects.revealFocus('run', chat, log, threshold, 'typing')).toEqual(cue);
    expect(effects.revealFocus('run', chat, log, log.text.length, 'complete')).toBeNull();
  });

  it('点击诺亚的家乡选项只排入对白，不再立即发出镜头效果', () => {
    const choice = chat.choices.find(c => c.id === 'dorm_chat_town')!;
    expect(choice.effects.some(e => e.type === 'peekMap')).toBe(false);
    expect(choice.effects.some(e => e.type === 'emitLog' && e.keys?.includes('prologue.node.prologue_dorm_chat.log_town_2'))).toBe(true);
  });

  it('补全文字可以触发；已读部分恢复后不重播，尚未读到的地名继续触发', () => {
    const key = 'prologue.node.prologue_dorm_chat.log_town_2';
    const cue = STORY_MAP_TEXT_CUES.get(key)!;
    const log = entry(key);
    const threshold = log.text.indexOf(cue.afterText) + cue.afterText.length;
    const effects = new StoryMapEffects();
    expect(effects.revealFocus('run', chat, log, threshold - 1, 'restore')).toBeNull();
    expect(effects.revealFocus('run', chat, log, log.text.length, 'complete')).toEqual(cue);
    effects.reset();
    expect(effects.revealFocus('run', chat, log, threshold, 'restore')).toBeNull();
    expect(effects.revealFocus('run', chat, log, log.text.length, 'typing')).toBeNull();
  });

  it('重复同一句对白按本次日志去重，换节点或新游戏不沿用上次的触发记录', () => {
    const log = entry('ai_campus.lamp_mark');
    const effects = new StoryMapEffects();
    expect(effects.revealFocus('run', chat, log, log.text.length, 'complete')).toBeTruthy();
    expect(effects.revealFocus('run', chat, { ...log, id: 'again' }, log.text.length, 'complete')).toBeTruthy();
    expect(effects.revealFocus('new-run', chat, log, log.text.length, 'complete')).toBeTruthy();
    effects.presentation('new-run', disaster, 'eruption');
    expect(effects.revealFocus('new-run', chat, log, log.text.length, 'complete')).toBeTruthy();
  });

  it('读档按本屏首段恢复选项对白，不回到节点开场，也不丢弃后续结算', () => {
    const opening = chat.textKeys.map(entry);
    const dialogue = [1, 2, 3, 4].map(i => entry(`prologue.node.prologue_dorm_chat.log_town_${i}`));
    const all = [...opening, ...dialogue];
    expect(storySceneLog(chat, all, dialogue[0].id)).toEqual(dialogue);
    expect(storySceneLog(chat, all, 'old-missing-id')).toEqual(opening);
  });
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
