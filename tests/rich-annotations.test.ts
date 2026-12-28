import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager, richTextToPlain } from '../src/core';
import { renderInlineRichHtml } from '../src/ui/richInlineHtml';

function makeEngine() {
  const reg = createContentRegistry('zh-CN');
  const engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 21 });
  return { engine, reg };
}

describe('日志 / 叙述文本特殊名自动标注', () => {
  it('appendLog 自动把普通文本里的特殊名写入 richText，同时 text 保持纯文本', () => {
    const { engine } = makeEngine();
    engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'dorm_hall' }]);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hall_talk_horl' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'horl_intro_ask_name' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'horl_intro_bye' });
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'horl_ask_fog_lamp' })).toBe(true);

    const s = engine.store.getState();
    const hallP1 = s.log.find((l) => l.key === 'explore.node.dorm_hall.p1')!;
    expect(hallP1.text).not.toContain('[[');
    expect(hallP1.richText).toContain('[[宿舍楼大厅|loc]]');
    expect(hallP1.richText).toContain('[[魔石灯|term]]');

    const farewell = s.log.find((l) => l.key === 'npc.story.hall_horl_bye_1')!;
    expect(farewell.richText).toContain('[[霍尔|npc:horl]]');

    const fog = s.log.find((l) => l.key === 'npc.story.hall_horl_fog_1')!;
    expect(fog.richText).toContain('[[中心魔力塔|term:magic_tower]]');
    expect(fog.richText).toContain('[[灰雾|term:ashfog]]');
    expect(fog.text).toBe(richTextToPlain(fog.richText!));

    const lamp = s.log.find((l) => l.key === 'npc.story.hall_horl_fog_2')!;
    expect(lamp.richText).toContain('[[魔石灯|term]]');
    expect(lamp.richText).toContain('[[魔石碎屑|item]]');
    expect(lamp.text).not.toContain('[[');
  });

  it('无标记的普通文本也能通过 renderInlineRichHtml 自动标注，并保留未注册词条降级高亮', () => {
    const { reg } = makeEngine();
    expect(reg.glossary.ids()).toEqual(expect.arrayContaining(['npc:horl', 'npc:vera', 'npc:lina']));
    const html = renderInlineRichHtml(reg, '霍尔老师站在中心魔力塔下，旁边是薇拉老师和莉娜。');
    expect(html).toContain('class="rt-entity rt-npc is-interactive" data-entity-type="npc" data-entity-id="npc:horl"');
    expect(html).toContain('data-entity-id="term:magic_tower"');
    expect(html).toContain('data-entity-id="npc:vera"');
    expect(html).toContain('data-entity-id="npc:lina"');
    expect(html).not.toContain('[[');
  });
});

describe('地点选项的相关人物标注', () => {
  it('宿舍楼大厅 / 宿舍房间的 NPC 相关选项带有效 npcId 或 npcIds', () => {
    const { reg } = makeEngine();
    const hallChoices = reg.nodes.get('dorm_hall').choices;
    const expectIds: Record<string, string[]> = {
      horl_ask_fog_lamp: ['horl'],
      horl_fuel_lamp: ['horl'],
      horl_learn_bolt: ['horl'],
      horl_learn_scout: ['horl'],
      vera_check_noah: ['vera', 'noah'],
      vera_deliver_cure: ['vera', 'noah'],
      vera_basic_heal: ['vera'],
      lina_ask_campus: ['lina'],
      lina_open_barter: ['lina'],
      hall_ask_noah_estranged: ['noah', 'horl', 'lina'],
    };
    for (const [choiceId, ids] of Object.entries(expectIds)) {
      const choice = hallChoices.find((c) => c.id === choiceId);
      expect(choice, choiceId).toBeTruthy();
      const actual = [choice!.npcId, ...(choice!.npcIds ?? [])].filter(Boolean) as string[];
      expect(actual, choiceId).toEqual(ids);
      for (const id of actual) {
        expect(reg.npcs.tryGet(id), `${choiceId} -> ${id}`).toBeTruthy();
      }
    }

    const hubChoices = reg.nodes.get('dorm_hub').choices;
    for (const choiceId of ['hub_care_noah', 'hub_give_gift', 'hub_deep_talk']) {
      const choice = hubChoices.find((c) => c.id === choiceId);
      expect(choice?.npcId, choiceId).toBe('noah');
    }
    const hallBack = hallChoices.find((c) => c.id === 'hall_back_to_room');
    expect(hallBack?.npcId).toBeUndefined();
  });
});
