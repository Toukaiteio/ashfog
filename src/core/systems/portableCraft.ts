import type { GameEngine } from '../GameEngine';
import type { Effect } from '../types';
import type { CraftRecipeDef } from './config';
import { CRAFT_RECIPES, ARCHETYPE_SPELLS, type ArchetypeSpellDef } from './config';
import { roundTo } from '../numeric';

/** 营养状态派生 */
export type NutritionTier = 'deficient' | 'normal' | 'steady';

export function nutritionTier(nutrition: number): NutritionTier {
  if (nutrition < 40) return 'deficient';
  if (nutrition >= 75) return 'steady';
  return 'normal';
}

/** 休息恢复倍率（营养联动） */
export function restRecoveryMultiplier(nutrition: number): number {
  const tier = nutritionTier(nutrition);
  if (tier === 'deficient') return 0.7; // -30%
  if (tier === 'steady') return 1.15;   // +15%
  return 1.0;
}

/** 随身整备引擎（纯随身，不绑宿舍；所有工具/配方随角色走） */
export class PortableCraftEngine {
  constructor(private readonly engine: GameEngine) {}

  recipesForTab(tab: CraftRecipeDef['tab']): CraftRecipeDef[] {
    const s = this.engine.store.getState();
    return CRAFT_RECIPES.filter((r) => r.tab === tab).filter((r) => !r.unlockFlag || s.player.flags[r.unlockFlag]);
  }

  /** 配方是否可执行（解锁状态/材料/工具/耐久上限） */
  canCraft(recipe: CraftRecipeDef): { ok: boolean; reason?: string } {
    const s = this.engine.store.getState();
    if (recipe.unlockFlag && !s.player.flags[recipe.unlockFlag]) {
      return { ok: false, reason: 'locked' };
    }
    if (recipe.portableToolReq) {
      const reqs = Array.isArray(recipe.portableToolReq) ? recipe.portableToolReq : [recipe.portableToolReq];
      if (!reqs.some((t) => (s.inventory[t] ?? 0) > 0)) {
        return { ok: false, reason: 'tool' };
      }
    }
    for (const input of recipe.inputs) {
      if ((s.inventory[input.itemId] ?? 0) < input.count) return { ok: false, reason: 'material' };
    }
    if (recipe.repairSlot) {
      const eq = s.equipment?.[recipe.repairSlot];
      if (!eq) return { ok: false, reason: 'empty_slot' };
      if (eq.durability >= eq.maxDurability) return { ok: false, reason: 'max' };
      if (recipe.repairSlot === 'outerwear' && recipe.repairDurability && eq.durability + recipe.repairDurability <= 25) {
        // 允许（可能跨过 25 恢复护雾）
      }
    }
    return { ok: true };
  }

  /** 执行配方：返回效果列表与结算提示 */
  craft(recipeId: string): { ok: boolean; coatRestored?: boolean; effects: Effect[] } {
    const recipe = CRAFT_RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return { ok: false, effects: [] };
    const gate = this.canCraft(recipe);
    if (!gate.ok) return { ok: false, effects: [] };
    const s = this.engine.store.getState();

    const effects: Effect[] = [];
    for (const input of recipe.inputs) effects.push({ type: 'removeItem', itemId: input.itemId, count: input.count });
    for (const output of recipe.outputs) effects.push({ type: 'addItem', itemId: output.itemId, count: output.count });
    effects.push({ type: 'advanceTime', minutes: this.effectiveTimeCost(recipe) });

    let coatRestored = false;
    if (recipe.repairSlot && recipe.repairDurability) {
      const eq = s.equipment?.[recipe.repairSlot];
      if (eq) {
        const before = eq.durability;
        const after = Math.min(eq.maxDurability, before + recipe.repairDurability);
        effects.push({ type: 'setEquipmentDurability', slot: recipe.repairSlot, durability: after });
        // 外套从破损（<=25）修回完好（>25）时亮雾青提示
        if (recipe.repairSlot === 'outerwear' && before <= 25 && after > 25) coatRestored = true;
      }
    }

    // 拆解巧手：部分拆解额外产出一件轻材料
    if (recipe.tab === 'disassemble' && (s.playerTraits ?? []).includes('dismantle_craft') && this.engine.rng.next() < 0.6) {
      effects.push({ type: 'addItem', itemId: 'mat_tape', count: 1 });
    }
    this.engine.effects.dispatch(effects);
    this.engine.bus.emit('CRAFT_COMPLETED', { recipeId, coatRestored });
    return { ok: true, coatRestored, effects };
  }

  /** 计算考虑随身特质后的实际耗时 */
  effectiveTimeCost(recipe: CraftRecipeDef): number {
    const s = this.engine.store.getState();
    let mins = recipe.timeCostMins;
    if (recipe.tab === 'disassemble' && (s.playerTraits ?? []).includes('dismantle_craft')) {
      mins = Math.max(3, Math.round(mins * 0.6));
    }
    if (s.archetypeSlots?.passive === 'field_salvage' && recipe.tab !== 'alchemy') {
      mins = Math.max(3, Math.round(mins * 0.85));
    }
    return mins;
  }

  /** 拆解减重收益显示（拆前总重 → 拆后产物总重，消除浮点尾数） */
  disassembleWeightDelta(recipe: CraftRecipeDef): { before: number; after: number } | null {
    if (recipe.tab !== 'disassemble') return null;
    const reg = this.engine.reg;
    const before = recipe.inputs.reduce((sum, i) => sum + (reg.items.tryGet(i.itemId)?.weight ?? 0) * i.count, 0);
    const after = recipe.outputs.reduce((sum, i) => sum + (reg.items.tryGet(i.itemId)?.weight ?? 0) * i.count, 0);
    return {
      before: roundTo(before, 2),
      after: roundTo(after, 2),
    };
  }

  /** 装备术式到槽位（2 主动 + 1 被动） */
  equipSpell(spellId: string, slot: 'active0' | 'active1' | 'passive'): boolean {
    const s = this.engine.store.getState();
    const def: ArchetypeSpellDef | null = ARCHETYPE_SPELLS.find((d) => d.id === spellId) ?? null;
    if (!def) return false;
    if (def.unlockFlag && !s.player.flags[def.unlockFlag]) return false;
    this.engine.store.mutate((st) => {
      if (!st.archetypeSlots) st.archetypeSlots = { actives: ['micro_bolt', ''], passive: '' };
      if (slot === 'passive') {
        st.archetypeSlots.passive = def.kind === 'passive' ? spellId : st.archetypeSlots.passive;
      } else if (def.kind === 'active') {
        const idx = slot === 'active0' ? 0 : 1;
        const other = slot === 'active0' ? 1 : 0;
        // 同一术式不能重复装配
        if (st.archetypeSlots.actives[other] === spellId) st.archetypeSlots.actives[other] = '';
        st.archetypeSlots.actives[idx] = spellId;
      }
    });
    return true;
  }

  equippedSpells(): { actives: string[]; passive: string } {
    const s = this.engine.store.getState();
    return {
      actives: (s.archetypeSlots?.actives ?? ['micro_bolt', '']).filter(Boolean),
      passive: s.archetypeSlots?.passive ?? '',
    };
  }
}


