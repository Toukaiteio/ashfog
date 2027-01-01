import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import {
  GameEngine,
  MemoryStorageAdapter,
  SaveManager,
  countVisibleChars,
  parseRichText,
  richTextToPlain,
  sliceTokensByVisibleCount,
  tokensToPlainText,
} from '../src/core';
import type { EntityToken } from '../src/core';
import { resolveGlossaryNpcRuntime } from '../src/core/glossary';

describe('RichText 标记解析器', () => {
  it('解析 [[文本|type:id]] 与 [[文本|type]]，纯文本拼接与原句一字不差', () => {
    const input = '这里是[[白杨镇|loc:poplar_town]]，我想去[[奥兰市|loc:oran_city]]，头顶的[[魔石灯|term]]亮着。';
    const tokens = parseRichText(input);
    expect(tokens).toEqual([
      { kind: 'text', text: '这里是' },
      { kind: 'entity', text: '白杨镇', type: 'loc', entityId: 'loc:poplar_town' },
      { kind: 'text', text: '，我想去' },
      { kind: 'entity', text: '奥兰市', type: 'loc', entityId: 'loc:oran_city' },
      { kind: 'text', text: '，头顶的' },
      { kind: 'entity', text: '魔石灯', type: 'term' },
      { kind: 'text', text: '亮着。' },
    ]);
    expect(tokensToPlainText(tokens)).toBe('这里是白杨镇，我想去奥兰市，头顶的魔石灯亮着。');
    expect(countVisibleChars(tokens)).toBe('这里是白杨镇，我想去奥兰市，头顶的魔石灯亮着。'.length);
  });

  it('支持全部 5 种 EntityType，未闭合或非法类型的括号原样保留为普通文本', () => {
    const input = '[[A|loc:x]][[B|npc:y]][[C|goal:z]][[D|term:q]][[E|item:w]]';
    const tokens = parseRichText(input).filter((t) => t.kind === 'entity');
    expect(tokens.map((t) => t.type)).toEqual(['loc', 'npc', 'goal', 'term', 'item']);

    const invalid = '这有 [[未闭合标记 和 [[错类型|foo]] 和 [[空ID|loc:]]，保留原文。';
    expect(richTextToPlain(invalid)).toBe(invalid);
  });

  it('sliceTokensByVisibleCount 在 entity 内部截断时不产生任何标记字符，总可见字符严格等于指定进度', () => {
    const raw = '「你好，我是[[诺亚|npc:noah]]，来自[[奥兰市|loc:oran_city]]。」';
    const tokens = parseRichText(raw);
    const total = countVisibleChars(tokens);
    for (let n = 0; n <= total; n++) {
      const sliced = sliceTokensByVisibleCount(tokens, n);
      expect(countVisibleChars(sliced)).toBe(n);
      expect(tokensToPlainText(sliced).includes('[[')).toBe(false);
      expect(tokensToPlainText(sliced).includes(']]')).toBe(false);
      expect(tokensToPlainText(sliced).includes('|')).toBe(false);
      expect(tokensToPlainText(sliced)).toBe(richTextToPlain(raw).slice(0, n));
    }

    // 落在诺亚内部时保留 entity 类型与词条 id
    const mid = sliceTokensByVisibleCount(tokens, 7); // 「你好，我是（6字）+ 诺（1字）= 7
    const noahPart = mid.find((t) => t.kind === 'entity') as EntityToken | undefined;
    expect(noahPart).toMatchObject({ kind: 'entity', text: '诺', type: 'npc', entityId: 'npc:noah' });
  });

  it('i18n 先完成 {playerName} 插值再解析：LogEntry.text 不含标记，richText 保留标记供打字机使用', () => {
    const reg = createContentRegistry('zh-CN');
    const engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
    engine.setAutoSave(false);
    engine.start();
    engine.dispatch({ type: 'NEW_GAME', seed: 42 });

    const log = engine.store.getState().log;
    const departureP3 = log.find((l) => l.key === 'prologue.node.prologue_departure.p3')!;
    expect(departureP3.text).toBe('出门后，我坐上马车前往魔力列车站。这里是白杨镇，一个再普通不过的小镇。家里虽然说不上富足，但也能够吃饱穿暖。我在镇上的魔法学院努力学了几年，终于考上了大城市里的大学。收到录取通知那天，父母既松了一口气，也由衷地为我感到高兴。');
    expect(departureP3.richText).toContain('[[白杨镇|loc:poplar_town]]');
    expect(departureP3.text).not.toContain('[[');

    // 验证含 {playerName} 与自定义标记的插值先后顺序
    reg.registerLocale('zh-CN', { 'test.rich': '你好，[[{playerName}|npc:noah]]！' }, 'test');
    const entry = engine.appendLog('test.rich', 'narrative', { playerName: '阿岚' });
    expect(entry.text).toBe('你好，阿岚！');
    expect(entry.richText).toBe('你好，[[阿岚|npc:noah]]！');
  });
});

describe('词条注册表与动态联动', () => {
  it('包含返乡篇人物的词条全部注册，基础描述与阶段文案完整无缺失', () => {
    const reg = createContentRegistry('zh-CN');
    const expectedIds = [
      'loc:poplar_town', 'loc:oran_city', 'term:mana_card', 'npc:noah',
      'term:magic_tower', 'term:ashfog', 'loc:dorm_area', 'loc:central_plaza',
      'item:oran_ticket', 'item:warm_bread', 'item:ember_stone', 'item:moss_water', 'item:rations',
      'item:noah_shampoo',
      'term:ash_erosion', 'term:lamp_shelter', 'term:locker_307',
      'npc:horl', 'npc:vera', 'npc:lina',
      'npc:ailin', 'term:extra_consumption', 'term:magic_support', 'term:maid_noah',
      'npc:mira', 'npc:rowan', 'npc:mother', 'npc:father', 'npc:selma',
    ];
    expect(reg.glossary.all().length).toBe(expectedIds.length);
    for (const id of expectedIds) {
      const entry = reg.glossary.get(id);
      expect(entry.type).not.toBe('goal');
      expect(reg.t(entry.titleKey)).not.toContain('[missing:');
      expect(reg.t(entry.baseDescriptionKey)).not.toContain('[missing:');
      for (const st of entry.stages ?? []) {
        expect(reg.t(st.textKey)).not.toContain('[missing:');
      }
    }
    expect(reg.glossary.get('npc:noah').linkedNpcId).toBe('noah');
  });

  it('linkedNpcId 实时读取 StateStore 中诺亚的状态与关系阶段', () => {
    const reg = createContentRegistry('zh-CN');
    const engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
    engine.setAutoSave(false);
    engine.start();
    engine.dispatch({ type: 'NEW_GAME', seed: 1 });
    const entry = reg.glossary.get('npc:noah');

    // 未结识、正常状态
    let info = resolveGlossaryNpcRuntime(entry, engine.store.getState(), reg.npcs.get('noah'));
    expect(info).toMatchObject({ status: 'normal', isCompanion: false, statusKey: 'npc.status.normal' });

    // 失联
    engine.effects.dispatch([
      { type: 'setNpcMet', npcId: 'noah', met: true },
      { type: 'setNpcStatus', npcId: 'noah', status: 'missing' },
    ]);
    info = resolveGlossaryNpcRuntime(entry, engine.store.getState(), reg.npcs.get('noah'));
    expect(info).toMatchObject({
      status: 'missing',
      statusKey: 'npc.status.missing',
      relationshipKey: 'npc.relationship.acquaintance',
    });

    // 同行
    engine.effects.dispatch([
      { type: 'setNpcStatus', npcId: 'noah', status: 'normal' },
      { type: 'setNpcCompanion', npcId: 'noah', isCompanion: true },
    ]);
    info = resolveGlossaryNpcRuntime(entry, engine.store.getState(), reg.npcs.get('noah'));
    expect(info).toMatchObject({ isCompanion: true, statusKey: 'npc.status.companion' });
  });

  it('未注册词条与纯高亮 [[文本|type]] 在解析层与注册表中区分正确', () => {
    const reg = createContentRegistry('zh-CN');
    const tokens = parseRichText('[[未知词|loc:not_registered]]和[[魔石灯|term]]');
    const t1 = tokens[0] as EntityToken;
    const t2 = tokens[1] as EntityToken;
    expect(t1.entityId).toBe('loc:not_registered');
    expect(reg.glossary.has(t1.entityId!)).toBe(false);
    expect(t2.entityId).toBeUndefined();
  });
});
