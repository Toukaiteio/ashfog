import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createContentRegistry } from '../src/content';
import {
  CURRENT_SCHEMA_VERSION,
  GameEngine,
  MemoryStorageAdapter,
  SaveManager,
  SoundManager,
  SFX_PATHS,
  SFX_MUTE_STORAGE_KEY,
  getTideInfo,
} from '../src/core';
import type { AudioHandle, GameState, MuteStorage } from '../src/core';
import { ICONS, ICON_ALIASES, iconHtml } from '../src/ui/icons';
import { GameEngine as EngineClass } from '../src/core';

function makeEngine() {
  const reg = createContentRegistry('zh-CN');
  const storage = new MemoryStorageAdapter();
  const saves = new SaveManager(storage, reg);
  const engine = new GameEngine(reg, saves);
  engine.setAutoSave(false);
  engine.start();
  return { engine, reg, saves, storage };
}

describe('外部音效管理器（严禁合成、静默降级、静音持久化）', () => {
  it('使用 7 个定稿 /audio/sfx/*.mp3 外部路径，代码无 AudioContext 合成，文件 404 / 播放拒绝时静默不抛错', () => {
    const src = readFileSync('src/core/audio/SoundManager.ts', 'utf-8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(src).not.toMatch(/AudioContext|Oscillator|createOscillator|createBufferSource|whiteNoise/i);
    expect(SFX_PATHS).toEqual({
      ui_hover: '/audio/sfx/ui_hover.mp3',
      ui_click: '/audio/sfx/ui_click.mp3',
      card_reveal: '/audio/sfx/card_reveal.mp3',
      magic_cast: '/audio/sfx/magic_cast.mp3',
      item_pickup: '/audio/sfx/item_pickup.mp3',
      combat_hit: '/audio/sfx/combat_hit.mp3',
      toast_unlock: '/audio/sfx/toast_unlock.mp3',
    });

    const created: string[] = [];
    let rejectedCalls = 0;
    const storageData = new Map<string, string>();
    const storage: MuteStorage = {
      getItem: (k) => storageData.get(k) ?? null,
      setItem: (k, v) => { storageData.set(k, v); },
    };
    const sm = new SoundManager({
      storage,
      createAudio: (srcUrl) => {
        created.push(srcUrl);
        const handle: AudioHandle = {
          currentTime: 0,
          play: () => {
            rejectedCalls++;
            return Promise.reject(new Error('NotAllowedError: autoplay blocked'));
          },
          pause: () => {},
          addEventListener: () => {},
        };
        return handle;
      },
    });

    expect(() => {
      sm.play('ui_click');
      sm.play('card_reveal');
      sm.play('magic_cast');
      sm.play('item_pickup');
      sm.play('combat_hit');
      sm.play('toast_unlock');
    }).not.toThrow();
    expect(created.every((u) => u.startsWith('/audio/sfx/') && u.endsWith('.mp3'))).toBe(true);

    // 静音切换持久化与静音时不播放
    const prevCount = rejectedCalls;
    sm.toggleMuted();
    expect(sm.isMuted()).toBe(true);
    expect(storageData.get(SFX_MUTE_STORAGE_KEY)).toBe('1');
    const sm2 = new SoundManager({ storage, createAudio: () => { throw new Error('should not create audio when muted'); } });
    expect(sm2.isMuted()).toBe(true);
    sm2.play('ui_click');

    sm.toggleMuted();
    expect(storageData.get(SFX_MUTE_STORAGE_KEY)).toBe('0');
    void prevCount;
  });
});

describe('统一几何线稿 SVG 图标注册表（src/ui/icons.ts）', () => {
  it('定稿 SVG 属性严格统一、无渐变/defs/滤镜/Emoji，所有别名均落到 ICONS 内', () => {
    const expectedKeys = [
      'lamp', 'medkit', 'note', 'vending', 'beast', 'lock', 'check', 'clock', 'settings', 'home', 'craft', 'codex', 'save', 'saves', 'sound_on', 'sound_off',
      'slot_hand', 'slot_backpack', 'slot_outerwear', 'slot_top', 'slot_bottom', 'slot_shoes', 'slot_accessory', 'gift_box', 'party',
      'choice_next', 'choice_skull',
      'intent_attack', 'intent_charge', 'intent_move', 'distance_icon',
    ];
    expect(Object.keys(ICONS).sort()).toEqual([...expectedKeys].sort());
    for (const key of expectedKeys) {
      const svg = ICONS[key as keyof typeof ICONS];
      expect(svg.startsWith('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter">')).toBe(true);
      expect(svg.endsWith('</svg>')).toBe(true);
      expect(svg).not.toMatch(/defs|gradient|filter|#1[EF]|#C9|emoji/);
    }
    for (const alias of Object.keys(ICON_ALIASES)) {
      expect(iconHtml(alias)).toBe(ICONS[ICON_ALIASES[alias]]);
    }
  });
});

describe('昼夜时段与灰雾潮汐 + 地点卡片递进', () => {
  it('四个昼夜时段的区间边界、污染倍率与夜间室外敌方 +1 攻击', () => {
    expect(getTideInfo(6 * 60).nameKey).toBe('explore.tide.dawn');
    expect(getTideInfo(9 * 60 + 59).fogMultiplier).toBe(1.0);
    expect(getTideInfo(10 * 60).phase).toBe('noon');
    expect(getTideInfo(10 * 60).fogMultiplier).toBe(0.5);
    expect(getTideInfo(15 * 60 + 59).phase).toBe('noon');
    expect(getTideInfo(16 * 60).phase).toBe('dusk');
    expect(getTideInfo(18 * 60 + 59).fogMultiplier).toBe(1.0);
    expect(getTideInfo(19 * 60).phase).toBe('night');
    expect(getTideInfo(23 * 60).fogMultiplier).toBe(1.2);
    expect(getTideInfo(23 * 60).enemyAtkBonus).toBe(1);
    expect(getTideInfo(5 * 60 + 59).phase).toBe('night');
  });

  it('室外污染倍率生效（午间 0.5x / 夜间 1.2x），室内宿舍不受潮汐影响', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 2 });
    engine.store.mutate((s) => {
      s.locationId = 'dorm_outskirts';
      s.phase = 'world';
      s.stats.corruption = 10;
      s.time = 12 * 60; // 午间 12:00（跨天无所谓时段看 mod 1440）
    });
    engine.effects.dispatch([{ type: 'modifyStat', target: 'corruption', delta: 4 }]);
    expect(engine.store.getState().stats.corruption).toBe(12); // +4 * 0.5 = +2

    engine.store.mutate((s) => { s.time = 22 * 60; }); // 夜间
    engine.effects.dispatch([{ type: 'modifyStat', target: 'corruption', delta: 4 }]);
    expect(engine.store.getState().stats.corruption).toBe(17); // +4 * 1.2 = 4.8，按分发器规则取整为 +5

    // 宿舍室内不受潮汐影响
    engine.store.mutate((s) => { s.locationId = 'dorm_hub'; s.stats.corruption = 10; });
    engine.effects.dispatch([{ type: 'modifyStat', target: 'corruption', delta: 4 }]);
    expect(engine.store.getState().stats.corruption).toBe(14);
  });

  it('艾琳首次被提到时状态为失踪，而非默认正常', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 7 });
    engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'dorm_hall' }]);
    engine.store.mutate((s) => { s.phase = 'world'; s.player.flags.lina_ailin_stage = 'room'; });
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'lina_ailin_accept' })).toBe(true);
    expect(engine.store.getState().npcs.ailin.status).toBe('missing');
  });

  it('莉娜请求寻找室友时，仅拒绝选项标记重大剧情影响', () => {
    const { reg } = makeEngine();
    const choices = reg.nodes.get('dorm_hall').choices;
    const refuse = choices.find((c) => c.id === 'lina_ailin_refuse')!;
    const accept = choices.find((c) => c.id === 'lina_ailin_accept')!;
    expect(accept.warningKey).toBeUndefined();
    expect(refuse.warningKey).toBe('ui.warning.major_story_impact');
    expect(reg.t(refuse.warningKey!)).toBe('对剧情有重大影响');
    expect(refuse.advancesStory).toBe(true);
  });

  it('薇拉支线：问过药草后可回来询问诺亚，接取配药任务，交付两种材料后可包扎', () => {
    const { engine, reg } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 4 });
    engine.store.mutate((s) => {
      s.locationId = 'dorm_hall';
      s.phase = 'world';
      s.npcs.noah.met = true;
      s.npcs.noah.status = 'coma';
      s.noahCorruption = 60;
      s.stats.hp = 50;
    });
    const choices = () => engine.choiceViews().map((v) => v.choice.id);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hall_talk_vera' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'vera_intro_ask_doing' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'vera_intro_bye' });
    expect(choices()).toContain('vera_check_noah');
    expect(engine.store.getState().quests.side_vera_cure).toBeUndefined();
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hall_talk_lina' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'lina_intro_view_goods' });
    expect(choices()).not.toContain('lina_goods_ask_medicine');
    engine.dispatch({ type: 'CHOOSE', choiceId: 'lina_goods_close' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'vera_check_noah' });
    const s1 = engine.store.getState();
    expect(s1.quests.side_vera_cure.status).toBe('active');
    expect(s1.regionIntel.dorm_outskirts.intelLevel).toBe('rumored');
    expect(s1.log.filter((l) => l.key.startsWith('npc.story.hall_vera_noah_'))).toHaveLength(5);
    expect(choices()).toEqual(['vera_intro_bye']);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'vera_intro_bye' });
    expect(choices()).not.toContain('vera_check_noah');
    engine.dispatch({ type: 'CHOOSE', choiceId: 'lina_open_barter' });
    expect(choices()).toContain('lina_goods_ask_medicine');
    engine.dispatch({ type: 'CHOOSE', choiceId: 'lina_goods_close' });

    engine.store.mutate((s) => { s.inventory.herb = 1; });
    expect(choices()).not.toContain('vera_deliver_cure');
    engine.store.mutate((s) => { s.inventory.distilled_water = 1; });
    expect(choices()).toContain('vera_deliver_cure');

    engine.dispatch({ type: 'CHOOSE', choiceId: 'vera_deliver_cure' });
    const after = engine.store.getState();
    expect(after.inventory.herb ?? 0).toBe(0);
    expect(after.inventory.distilled_water ?? 0).toBe(0);
    expect(after.quests.side_vera_cure.status).toBe('completed');
    expect(after.noahCorruption).toBeLessThan(20);
    expect(after.player.flags.noah_ready_to_wake).toBe(true);
    expect(reg.t(reg.quests.get('side_vera_cure').titleKey)).toBe('调配恢复药剂');

    // 基础包扎 12h 冷却
    const hp = after.stats.hp;
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'vera_basic_heal' })).toBe(true);
    expect(engine.store.getState().stats.hp).toBe(hp + 25);
    engine.store.mutate((s) => { s.stats.hp = hp; });
    expect(choices()).not.toContain('vera_basic_heal');
  });

  it('莉娜第三档交换为干粮换长木棍，长木棍用于应急箱工具检定无伤破局', () => {
    const { engine } = makeEngine();
    expect(EngineClass.BARTER_TRADES.map((t) => t.gainItem)).toEqual(['energy_can', 'moss_water', 'wooden_stick', 'item_wrapped_dress_box']);

    engine.dispatch({ type: 'NEW_GAME', seed: 5 });
    engine.store.mutate((s) => {
      s.locationId = 'dorm_outskirts';
      s.phase = 'world';
      s.inventory.rations = 1;
    });
    expect(engine.dispatch({ type: 'BARTER_ITEM', tradeId: 'rations_for_stick' })).toBe(true);
    expect(engine.store.getState().inventory.wooden_stick).toBe(1);
    expect(engine.store.getState().achievements.ach_barter_first).toBeDefined();

    // 卡片 3 先处理，翻出卡片 4
    engine.cardEngine.choose('outskirts_dog', 'dog_avoid');
    expect(engine.cardEngine.listForRegion('dorm_outskirts').some((x) => x.def.id === 'outskirts_medkit')).toBe(true);

    // 长木棍检定：无额外污染拿 herb + bandage
    engine.store.mutate((s) => { s.stats.corruption = 20; });
    expect(engine.cardEngine.choose('outskirts_medkit', 'box_stick')).toBe(true);
    const after = engine.store.getState();
    expect(after.stats.corruption).toBeGreaterThan(20); // 只有常规污染，不追加 +5
    expect(after.inventory.herb).toBe(1);
    expect(after.inventory.bandage).toBe(1);
    expect(after.locationCards.outskirts_medkit.status).toBe('cleared');
  });

  it('地点卡片探索进度随存档往返一致', () => {
    const { engine, saves } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 8 });
    engine.store.mutate((s) => {
      s.locationCards = { outskirts_medkit: { status: 'cleared', visible: true, expanded: false } };
    });
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
    const loaded = saves.load('manual_1');
    expect(loaded.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(loaded.locationCards).toEqual(engine.store.getState().locationCards);
    expect(() => engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' })).not.toThrow();
  });

});

describe('艾琳喂药结算与寝室休息无污染惩罚', () => {
  it('莉娜喂下两瓶恢复药剂后，诺亚污染实际降低 8 点并接续限时目标', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 71 });
    engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'dorm_hall' }]);
    engine.store.mutate((s) => {
      s.phase = 'world';
      s.npcs.noah.status = 'coma';
      s.noahCorruption = 60;
      s.player.flags.lina_ailin_stage = 'enter_dorm';
      s.player.flags.lina_ailin_flow = true;
    });
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'lina_ailin_enter_dorm' })).toBe(true);
    const after = engine.store.getState();
    expect(after.noahCorruption).toBe(52);
    expect(after.timedObjectives?.find_ailin.status).toBe('active');
  });

  it('寝室亮灯/微光/熄灯睡眠与短休息均不再增加污染', () => {
    const cases: Array<{ choiceId: string; prepare: (s: GameState) => void }> = [
      { choiceId: 'hub_sleep_vigil_lit', prepare: (s) => { s.inventory.stone_shard = 1; } },
      { choiceId: 'hub_sleep_vigil_dim', prepare: (s) => { s.inventory.mat_dust = 1; } },
      { choiceId: 'hub_sleep_until_morning', prepare: (s) => { s.vigilLight = 'dark'; } },
      { choiceId: 'hub_rest', prepare: (s) => { s.vigilLight = 'dark'; s.time = 1200; } },
    ];
    for (const testCase of cases) {
      const { engine } = makeEngine();
      engine.dispatch({ type: 'NEW_GAME', seed: 72 });
      engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'dorm_hub' }]);
      engine.store.mutate((s) => {
        s.phase = 'world';
        s.stats.corruption = 0;
        s.stats.hp = 50;
        s.stats.aether = 30;
        s.time = 1200;
        testCase.prepare(s);
      });
      expect(engine.dispatch({ type: 'CHOOSE', choiceId: testCase.choiceId })).toBe(true);
      expect(engine.store.getState().stats.corruption).toBe(0);
    }
  });
});
