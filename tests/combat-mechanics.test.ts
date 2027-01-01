import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';

function makeEngine() {
  const reg = createContentRegistry('zh-CN');
  const engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 33 });
  return { engine, reg };
}

/** 默认正午室外开局，保持在拉开距离以便安全施法 */
function startCombat(engine: GameEngine, timeMinutes = 12 * 60, locationId = 'dorm_outskirts') {
  engine.store.mutate((s) => {
    s.phase = 'world'; s.player.flags.prologue_completed = true;
    s.locationId = locationId;
    s.time = timeMinutes;
    s.learnedSpells = ['glimmer_bolt'];
    s.stats.aether = 80;
  });
  engine.effects.dispatch([{ type: 'startCombat', enemyId: 'feral_dog' }]);
  return engine.store.getState().combat!;
}

function keepFar(engine: GameEngine): void {
  engine.store.mutate((s) => {
    if (s.combat) s.combat.distance = 'far';
  });
}

describe('五大战斗机制', () => {
  it('开局公开意图 + 两档距离：拉开时近战意图为逼近，逼近后贴身', () => {
    const { engine } = makeEngine();
    const c = startCombat(engine);
    expect(c.distance).toBe('far');
    // 拉开状态：近战敌人第一回合意图必为低伏逼近
    expect(c.intent?.kind).toBe('approach');
    expect(c.maxPoise).toBe(2);
    expect(c.poise).toBe(2);
    expect(c.fogCounterMax).toBe(4);

    // 走一回合：敌方逼近 -> 贴身
    engine.dispatch({ type: 'COMBAT_ACTION', action: 'defend' });
    const c2 = engine.store.getState().combat!;
    expect(c2.distance).toBe('close');
    expect(c2.poise).toBe(2); // 格挡只在攻击意图下削减破绽
  });

  it.each([
    { locationId: 'dorm_outskirts', hour: 12, bonus: 0 },
    { locationId: 'dorm_outskirts', hour: 22, bonus: 1 },
    { locationId: 'dorm_hub', hour: 22, bonus: 0 },
  ])('$locationId $hour 时：普通攻击和蓄力的预告与实际扣血一致，夜间加成只计一次', ({ locationId, hour, bonus }) => {
    const { engine } = makeEngine();
    engine.store.mutate((s) => { s.locationId = locationId; s.time = hour * 60; });
    engine.rng.next = () => 0; // 贴身首回合必为普攻，第二回合固定掷出蓄力
    engine.combat.start('feral_dog', 0, { distance: 'close' });
    const { maxAtk } = engine.store.getState().combat!;
    for (const [kind, damage] of [['attack', maxAtk + bonus], ['charge', maxAtk * 2 + bonus]] as const) {
      const before = engine.store.getState();
      const hp = before.stats.hp;
      expect(before.combat!.intent).toMatchObject({ kind, damage });
      expect(engine.dispatch({ type: 'COMBAT_ACTION', action: 'attack' })).toBe(true);
      expect(hp - engine.store.getState().stats.hp).toBe(damage);
    }
  });

  it.each([
    { locationId: 'dorm_outskirts', hour: 12, rounds: 4, amount: 0.85 },
    { locationId: 'dorm_outskirts', hour: 22, rounds: 3, amount: 2.04 },
    { locationId: 'dorm_hub', hour: 12, rounds: 4, amount: 0 },
    { locationId: 'dorm_hub', hour: 22, rounds: 4, amount: 0 },
  ])('$locationId $hour 时：连续两轮环境雾蚀按基础 2 点只乘一次时段，战报与实际净增一致', ({ locationId, hour, rounds, amount }) => {
    const { engine, reg } = makeEngine();
    const c = startCombat(engine, hour * 60, locationId);
    expect(c.fogCounterMax).toBe(rounds);
    engine.store.mutate((s) => {
      s.combat!.corruptionOnHit = 0; // 首回合只逼近，后续攻击不附带污染
      s.stats.corruption = 10;
      delete s.equipment.outerwear;
      // 保留小数，避免整数取整掩盖正午重复乘 0.5 的错误。
      s.equipment.accessory = { itemId: 'lina_braided_bracelet', durability: 100, maxDurability: 100 };
    });
    for (let turn = 1; turn <= rounds * 2; turn++) {
      expect(engine.dispatch({ type: 'COMBAT_ACTION', action: 'defend' })).toBe(true);
      const s = engine.store.getState();
      expect(s.combat!.fogCounter).toBe(amount === 0 ? 0 : turn % rounds);
      expect(s.stats.corruption).toBeCloseTo(10 + Math.floor(turn / rounds) * amount, 4);
    }
    const line = reg.t('explore.combat.log_fog_press', { value: amount });
    expect(engine.store.getState().combat!.log.filter((l) => l === line)).toHaveLength(amount === 0 ? 0 : 2);
  });

  it('拉开施法安全：重置雾蚀计数 + 削减破绽；两发打空破绽进入失衡', () => {
    const { engine } = makeEngine();
    startCombat(engine);
    // 提高敌人血量避免两发法术直接击杀
    engine.store.mutate((st) => {
      if (st.combat) {
        st.combat.maxHp = 60;
        st.combat.hp = 60;
      }
    });
    const hpBefore = engine.store.getState().stats.hp;
    expect(engine.dispatch({ type: 'COMBAT_ACTION', action: 'spell', spellId: 'glimmer_bolt' })).toBe(true);
    let s = engine.store.getState();
    expect(s.stats.hp).toBe(hpBefore); // 拉开施法无反击
    // 驱雾在施法瞬间重置为 0，回合推进的雾蚀计时又 +1（正午阈值 4）
    expect(s.combat!.fogCounter).toBe(1);
    expect(s.combat!.poise).toBe(1); // 克制法术破绽 -1

    // 第二发施法后破绽归零进入失衡
    keepFar(engine);
    engine.dispatch({ type: 'COMBAT_ACTION', action: 'spell', spellId: 'glimmer_bolt' });
    const after = engine.store.getState().combat!;
    expect(after.poise).toBe(0);
    expect(after.staggered).toBe(true);
    expect(after.intent?.kind).toBe('staggered');
    // 施法失衡发生在回合中段：敌人本回合已跳过，回合末即标记已消耗
    expect(after.staggerConsumed).toBe(true);
  });

  it('贴身施法触发 50% 反击打断：主法术伤害不结算、玩家受反击', () => {
    const { engine } = makeEngine();
    startCombat(engine);
    // 第一回合让敌人逼近
    engine.dispatch({ type: 'COMBAT_ACTION', action: 'defend' });
    expect(engine.store.getState().combat!.distance).toBe('close');
    const hpBefore = engine.store.getState().stats.hp;
    const enemyHpBefore = engine.store.getState().combat!.hp;
    const aetherBefore = engine.store.getState().stats.aether;
    engine.dispatch({ type: 'COMBAT_ACTION', action: 'spell', spellId: 'glimmer_bolt' });
    const s = engine.store.getState();
    expect(s.stats.aether).toBeCloseTo(aetherBefore - 7.52, 4); // 初始熟练度 60，耗魔减少 6%
    expect(hpBefore - s.stats.hp).toBeGreaterThan(0); // 受到 50% 反击
    expect(s.combat!.hp).toBe(enemyHpBefore); // 主法术伤害未结算（被打断）
    expect(s.spellMastery?.micro_bolt).toBe(60);
  });

  it('长木棍贴身平A附带击退推回拉开', () => {
    const { engine } = makeEngine();
    startCombat(engine);
    // 走到贴身
    engine.dispatch({ type: 'COMBAT_ACTION', action: 'defend' });
    expect(engine.store.getState().combat!.distance).toBe('close');
    // 装备长木棍
    engine.store.mutate((s) => { s.inventory.wooden_stick = 1; });
    engine.effects.dispatch([
      { type: 'unequipItem', slot: 'hand' },
      { type: 'equipItem', itemId: 'wooden_stick' },
    ]);
    expect(engine.store.getState().equipment.hand?.itemId).toBe('wooden_stick');
    expect(engine.dispatch({ type: 'COMBAT_ACTION', action: 'attack' })).toBe(true);
    expect(engine.store.getState().combat!.distance).toBe('far');
  });

  it('失衡持续一整个敌方回合：期间 100% 无损撤退', () => {
    const { engine } = makeEngine();
    startCombat(engine);
    // 提高敌人血量避免两发法术直接击杀
    engine.store.mutate((st) => {
      if (st.combat) {
        st.combat.maxHp = 60;
        st.combat.hp = 60;
      }
    });
    // 两发克制法术打空 2 格破绽（每回合保持拉开距离以便安全施法）
    for (let i = 0; i < 2; i++) {
      keepFar(engine);
      engine.dispatch({ type: 'COMBAT_ACTION', action: 'spell', spellId: 'glimmer_bolt' });
    }
    const after = engine.store.getState().combat!;
    expect(after.staggered).toBe(true);
    expect(after.intent?.kind).toBe('staggered');

    // 失衡回合尝试撤退：必成功且不扣饱食与水分
    const hunger = engine.store.getState().stats.hunger;
    const thirst = engine.store.getState().stats.thirst;
    expect(engine.dispatch({ type: 'COMBAT_ACTION', action: 'retreat' })).toBe(true);
    const s = engine.store.getState();
    expect(s.combat).toBeNull();
    expect(s.stats.hunger).toBe(hunger);
    expect(s.stats.thirst).toBe(thirst);
  });

  it('失衡敌人跳过行动回合，之后恢复满破绽并可继续战斗', () => {
    const { engine } = makeEngine();
    startCombat(engine);
    // 攻击意图下格挡架开最后 1 格破绽
    engine.store.mutate((s) => {
      const c = s.combat!;
      c.poise = 1;
      c.distance = 'close';
      c.intent = { kind: 'attack', label: '扑咬', damage: 7, corruption: 2 };
    });
    engine.dispatch({ type: 'COMBAT_ACTION', action: 'defend' });
    let c2 = engine.store.getState().combat!;
    // 格挡架开破绽的同一回合：敌人跳过行动，回合末标记失衡已消耗
    expect(c2.poise).toBe(0);
    expect(c2.staggered).toBe(true);
    expect(c2.staggerConsumed).toBe(true);

    // 下一个敌方回合结束后恢复满破绽
    engine.dispatch({ type: 'COMBAT_ACTION', action: 'defend' });
    const c3 = engine.store.getState().combat!;
    expect(c3.staggered).toBe(false);
    expect(c3.poise).toBe(c3.maxPoise);
  });

  it('外套完好吸收 50% 战斗污染并扣耐久；破损外套全额承伤', () => {
    const { engine, reg } = makeEngine();
    startCombat(engine);
    // 完好外套：敌人攻击意图附带 4 点污染
    engine.store.mutate((s) => {
      s.equipment.outerwear = { itemId: 'equip_uniform_coat', durability: 60, maxDurability: 60 };
      s.stats.corruption = 0;
      s.combat!.distance = 'close';
      s.combat!.intent = { kind: 'attack', label: '扑咬', damage: 7, corruption: 4 };
      s.combat!.fogCounter = 0;
      s.combat!.poise = s.combat!.maxPoise;
    });
    const coatBefore = engine.store.getState().equipment.outerwear!.durability;
    engine.dispatch({ type: 'COMBAT_ACTION', action: 'defend' });
    let s = engine.store.getState();
    // 伤口接触不受午间低雾减免：4点先被外套挡一半，再减去10%护雾。
    expect(s.stats.corruption).toBe(1.8);
    expect(s.combat!.log).toContain(reg.t('explore.combat.log_corruption', { value: 1.8 }));
    expect(s.equipment.outerwear!.durability).toBe(coatBefore - 3);

    // 不同耐久上限使用同一25%判定：20/60仍完好，战斗吸收与面板抗雾一致。
    engine.store.mutate(st => {
      st.stats.corruption = 0;
      st.equipment.outerwear = { itemId: 'equip_uniform_coat', durability: 20, maxDurability: 60 };
      st.combat!.intent = { kind: 'attack', label: '扑咬', damage: 7, corruption: 4 };
      st.combat!.fogCounter = 0;
      st.combat!.poise = st.combat!.maxPoise;
    });
    engine.dispatch({ type: 'COMBAT_ACTION', action: 'defend' });
    expect(engine.store.getState().stats.corruption).toBe(1.8);
    expect(engine.store.getState().equipment.outerwear!.durability).toBe(17);

    // 15/60刚好达到破损阈值：无法吸收且抗雾失效，伤口接触全额+4。
    engine.store.mutate((st) => {
      st.stats.corruption = 0;
      st.equipment.outerwear = { itemId: 'equip_uniform_coat', durability: 15, maxDurability: 60 };
      const cc = st.combat!;
      cc.intent = { kind: 'attack', label: '扑咬', damage: 7, corruption: 4 };
      cc.fogCounter = 0; // 避免回合末环境雾蚀叠加干扰断言
      cc.poise = cc.maxPoise; // 保持满破绽，避免格挡架开破绽触发失衡干扰断言
    });
    const coatBefore2 = engine.store.getState().equipment.outerwear!.durability;
    engine.dispatch({ type: 'COMBAT_ACTION', action: 'defend' });
    s = engine.store.getState();
    expect(s.stats.corruption).toBe(4);
    expect(s.combat!.log).toContain(reg.t('explore.combat.log_corruption', { value: 4 }));
    expect(s.equipment.outerwear!.durability).toBe(coatBefore2);
  });

  it('护幕把受击污染降至 0.5，外套完全吸收后只保留护幕自身的净化，不报污染增加', () => {
    const { engine } = makeEngine();
    startCombat(engine);
    engine.store.mutate((s) => {
      s.player.flags.spell_radiant_ward = true;
      s.archetypeSlots.actives = ['radiant_ward', ''];
      s.equipment.outerwear = { itemId: 'equip_uniform_coat', durability: 60, maxDurability: 60 };
      s.stats.corruption = 10.2;
      s.combat!.intent = { kind: 'attack', label: '扑咬', damage: 7, corruption: 2 };
    });
    expect(engine.dispatch({ type: 'COMBAT_ACTION', action: 'spell', spellId: 'radiant_ward' })).toBe(true);
    const s = engine.store.getState();
    expect(s.stats.corruption).toBe(8.2);
    expect(s.equipment.outerwear!.durability).toBe(57);
    expect(s.combat!.log.some((line) => line.includes('污染 +'))).toBe(false);
  });

  it('受击到达污染上限时仅报告实际净增，同回合环境雾蚀不报 +0', () => {
    const { engine, reg } = makeEngine();
    startCombat(engine);
    engine.store.mutate((s) => {
      s.stats.corruption = 99.8;
      s.combat!.intent = { kind: 'attack', label: '扑咬', damage: 7, corruption: 4 };
      s.combat!.fogCounter = s.combat!.fogCounterMax - 1;
    });
    engine.dispatch({ type: 'COMBAT_ACTION', action: 'defend' });
    const s = engine.store.getState();
    expect(s.stats.corruption).toBe(100);
    expect(s.combat!.fogCounter).toBe(0);
    expect(s.combat!.log.filter((line) => line.includes('污染 +'))).toEqual([
      reg.t('explore.combat.log_corruption', { value: 0.2 }),
    ]);
  });

  it('诺亚同行激活援护：魔力分流 / 牵制干扰与 3 回合冷却；掩护计入 noahCoopSurviveCount', () => {
    const { engine } = makeEngine();
    const c = startCombat(engine);
    engine.effects.dispatch([
      { type: 'setNpcMet', npcId: 'noah', met: true },
      { type: 'setNpcStatus', npcId: 'noah', status: 'normal' },
      { type: 'setNpcCompanion', npcId: 'noah', isCompanion: true },
    ]);
    engine.store.mutate((s) => {
      s.combat!.noahSupportCooldown = 0;
      s.stats.aether = 20;
    });

    // 魔力分流
    expect(engine.dispatch({ type: 'COMBAT_SUPPORT', kind: 'mana' })).toBe(true);
    expect(engine.store.getState().stats.aether).toBe(30);
    expect(engine.store.getState().combat!.noahSupportCooldown).toBe(3);

    // 冷却中不可再援护
    expect(engine.dispatch({ type: 'COMBAT_SUPPORT', kind: 'distract' })).toBe(false);

    // 冷却走完后牵制干扰削减破绽
    engine.store.mutate((s) => {
      s.combat!.noahSupportCooldown = 0;
    });
    expect(engine.dispatch({ type: 'COMBAT_SUPPORT', kind: 'distract' })).toBe(true);
    expect(engine.store.getState().combat!.poise).toBe(c.poise - 1);

    // 掩护后撤退：计入合作计数
    engine.store.mutate((s) => {
      const cc = s.combat!;
      cc.noahCovered = true;
      cc.staggered = true;
    });
    engine.dispatch({ type: 'COMBAT_ACTION', action: 'retreat' });
    expect(engine.store.getState().noahCoopSurviveCount).toBe(1);
  });

  it('诺亚态度朋友之上以上触发被动减伤（每场 1 次）', () => {
    const { engine } = makeEngine();
    startCombat(engine);
    engine.effects.dispatch([
      { type: 'setNpcMet', npcId: 'noah', met: true },
      { type: 'setNpcStatus', npcId: 'noah', status: 'normal' },
      { type: 'setNpcCompanion', npcId: 'noah', isCompanion: true },
      { type: 'modifyNpcAffection', npcId: 'noah', delta: 65 },
      { type: 'unlockNpcCap', npcId: 'noah', capId: 'cap_friend_60' },
    ]);
    expect(engine.store.getState().npcs.noah.attitudeStage).toBe('above_friend');
    engine.store.mutate((s) => {
      const c = s.combat!;
      c.distance = 'close';
      c.intent = { kind: 'charge', label: '狂暴猛扑', damage: 14, corruption: 4, chargeTurns: 1 };
      c.chargeProgress = 0;
      s.stats.hp = 25; // 低于 30% 触发被动
    });
    const hpBefore = engine.store.getState().stats.hp;
    engine.dispatch({ type: 'COMBAT_ACTION', action: 'defend' });
    const s = engine.store.getState();
    // 14 伤 → 格挡减半 7 → 诺亚被动再减半 3~4
    const taken = hpBefore - s.stats.hp;
    expect(taken).toBeGreaterThan(0);
    expect(taken).toBeLessThanOrEqual(4);
    expect(engine.store.getState().combat!.noahPassiveUsed).toBe(true);
  });

  it('蓄力意图：蓄满释放重击；微光冲击命中蓄力中的敌人直接打断', () => {
    const { engine } = makeEngine();
    startCombat(engine);
    engine.store.mutate((s) => {
      const c = s.combat!;
      c.distance = 'close';
      c.intent = { kind: 'charge', label: '狂暴猛扑', damage: 14, corruption: 4, chargeTurns: 1 };
      c.chargeProgress = 0;
    });
    // 敌方蓄力回合结束：释放重击
    const hpBefore = engine.store.getState().stats.hp;
    engine.dispatch({ type: 'COMBAT_ACTION', action: 'defend' });
    expect(hpBefore - engine.store.getState().stats.hp).toBeGreaterThan(0);

    // 打断：敌人蓄力中（2 回合蓄力、已推进 1 格）施法直接清空进度
    keepFar(engine);
    engine.store.mutate((s) => {
      const c = s.combat!;
      c.intent = { kind: 'charge', label: '狂暴猛扑', damage: 14, corruption: 4, chargeTurns: 2 };
      c.chargeProgress = 1;
      s.stats.aether = 40;
    });
    engine.dispatch({ type: 'COMBAT_ACTION', action: 'spell', spellId: 'glimmer_bolt' });
    // 打断后敌人意图不再是蓄力（被清空重掷）
    const c2 = engine.store.getState().combat!;
    expect(c2.intent?.kind).not.toBe('charge');
    expect(c2.chargeProgress).toBe(0);
  });
});
