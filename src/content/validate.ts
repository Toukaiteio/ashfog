import type { ContentRegistry } from '../core/Registry';
import type { Condition, Effect } from '../core/types';
import { richTextToPlain } from '../core/text/richTextParser';
import { CRAFT_RECIPES } from '../core/systems/config';
import { ARCHETYPE_SPELLS, canonicalSpellId } from '../core/systems/config';
import { CAMPUS_WORKS } from '../core/systems/campus';
import { FESTIVALS, FESTIVAL_DATE_NPCS, FESTIVAL_INVITE_NODES, FESTIVAL_LOCATION_GATES } from '../core/systems/festivals';
import { STORY_MAP_TEXT_CUES, WORLD_MAP_NODES } from './exploreMaps/worldGraph';
import { REGIONAL_ENCOUNTERS } from './encounters/definitions';
import { ROAD_SITES } from './roads/definitions';
import { SHOPS } from './economy/shops';
import { ConditionSchema, EffectSchema } from '../core/schemas';

/**
 * 内容引用完整性检查：在启动/自检阶段一次性捕获“引用了不存在的 ID 或漏写 i18n key”的错误，
 * 确保改一处不牵连全局，错误暴露在启动期而不是运行期。
 */
export function validateContentIntegrity(reg: ContentRegistry, locale = 'zh-CN'): void {
  const errors: string[] = [];
  const hasKey = (key: string) => {
    const value = reg.i18n.get(locale, key);
    return typeof value === 'string' && value.length > 0;
  };

  for (const site of ROAD_SITES) {
    if (!reg.nodes.has(site.id)) errors.push(`道路引用未知地点 ${site.id}`);
    if (site.guardian && !reg.enemies.has(site.guardian)) errors.push(`道路引用未知魔物 ${site.guardian}`);
    if (!WORLD_MAP_NODES.some(n => n.nodeId === site.id)) errors.push(`道路缺少地图节点 ${site.id}`);
    for (const key of [`ai_roads.place.${site.id}`, `ai_roads.node.${site.id}`, `ai_roads.sign.${site.id}`]) {
      if (!hasKey(key)) errors.push(`道路缺少文案 ${key}`);
    }
  }

  // 节日正文由运行时按节日与人物组合，需显式校验这些动态文案。
  const festivalKeys = ['festival.today', 'festival.date_end.friend', 'festival.date_end.partner'];
  for (const f of FESTIVALS) {
    festivalKeys.push(...['name', 'desc', 'celebrate'].map(key => `festival.${f.id}.${key}`));
    if (f.dateMinutes) festivalKeys.push(`festival.${f.id}.date_open`, ...FESTIVAL_DATE_NPCS.map(id => `festival.${f.id}.${id}`));
  }
  for (const id of FESTIVAL_INVITE_NODES) {
    festivalKeys.push(`festival.place.${id}`);
    if (!reg.nodes.has(id)) errors.push(`节日引用未知活动地点 ${id}`);
  }
  for (const key of festivalKeys) if (!hasKey(key)) errors.push(`节日缺少文案 ${key}`);
  for (const id of Object.keys(FESTIVAL_LOCATION_GATES)) {
    if (!reg.nodes.has(id)) errors.push(`节日景象引用未知地点 ${id}`);
    for (const f of FESTIVALS) if (!hasKey(`festival_places.${f.id}.${id}`)) errors.push(`节日景象缺少文案 festival_places.${f.id}.${id}`);
  }

  for (const scene of reg.cgScenes.all()) {
    const keys = [scene.titleKey, scene.subtitleKey, scene.altKey];
    for (const line of scene.dialogue) keys.push(line.speakerKey, line.textKey);
    for (const key of keys) if (!hasKey(key)) errors.push(`CG ${scene.id} 缺少文案 ${key}`);
  }
  const checkCg = (effect: Effect, where: string) => {
    if (effect.type === 'showCg' && !reg.cgScenes.has(effect.cgId)) {
      errors.push(`${where} 效果引用未注册 CG ${effect.cgId}`);
    }
  };

  const checkCond = (cond: Condition, where: string): void => {
    if ('all' in cond) cond.all.forEach((c) => checkCond(c, where));
    if ('any' in cond) cond.any.forEach((c) => checkCond(c, where));
    if ('not' in cond) checkCond(cond.not, where);
    if ('stat' in cond && !reg.stats.has(cond.stat)) errors.push(`${where} 条件引用未知属性 ${cond.stat}`);
    if ('hasTag' in cond && !reg.tags.has(cond.hasTag)) errors.push(`${where} 条件引用未知词条 ${cond.hasTag}`);
    if ('hasItem' in cond && !reg.items.has(cond.hasItem)) errors.push(`${where} 条件引用未知道具 ${cond.hasItem}`);
    if ('hasEquipped' in cond && !reg.items.has(cond.hasEquipped)) errors.push(`${where} 条件引用未知道具 ${cond.hasEquipped}`);
    if ('timedObjective' in cond && !reg.timedObjectives.has(cond.timedObjective)) errors.push(`${where} 条件引用未注册限时目标 ${cond.timedObjective}`);
    if ('npcAffection' in cond && !reg.npcs.has(cond.npcAffection)) errors.push(`${where} 条件引用未知 NPC ${cond.npcAffection}`);
    if ('npcAttitude' in cond && !reg.npcs.has(cond.npcAttitude)) errors.push(`${where} 条件引用未知 NPC ${cond.npcAttitude}`);
    if ('npcRomanceable' in cond && !reg.npcs.has(cond.npcRomanceable)) errors.push(`${where} 条件引用未知 NPC ${cond.npcRomanceable}`);
    if ('npcMet' in cond && !reg.npcs.has(cond.npcMet)) errors.push(`${where} 条件引用未知 NPC ${cond.npcMet}`);
    if ('festivalActivity' in cond && cond.festivalActivity.npcId && !reg.npcs.has(cond.festivalActivity.npcId)) errors.push(`${where} 节日条件引用未知 NPC ${cond.festivalActivity.npcId}`);
    if ('regionalEncounter' in cond && !REGIONAL_ENCOUNTERS.some(e => e.id === cond.regionalEncounter.id)) errors.push(`${where} 引用未知地区偶遇 ${cond.regionalEncounter.id}`);
    if ('canBeginPartnership' in cond && !reg.npcs.has(cond.canBeginPartnership)) errors.push(`${where} 条件引用未知 NPC ${cond.canBeginPartnership}`);
    if ('partner' in cond && !reg.npcs.has(cond.partner)) errors.push(`${where} 条件引用未知 NPC ${cond.partner}`);
    if ('npcStatus' in cond && !reg.npcs.has(cond.npcStatus)) errors.push(`${where} 条件引用未知 NPC ${cond.npcStatus}`);
    if ('npcAtLocation' in cond && !reg.npcs.has(cond.npcAtLocation)) errors.push(`${where} 条件引用未知 NPC ${cond.npcAtLocation}`);
    if ('npcRemoved' in cond && !reg.npcs.has(cond.npcRemoved)) errors.push(`${where} 条件引用未知 NPC ${cond.npcRemoved}`);
    if ('isCompanion' in cond && !reg.npcs.has(cond.isCompanion)) errors.push(`${where} 条件引用未知 NPC ${cond.isCompanion}`);
    if ('knowsSpell' in cond && !ARCHETYPE_SPELLS.some(spell => spell.id === canonicalSpellId(cond.knowsSpell))) errors.push(`${where} 条件引用未知法术 ${cond.knowsSpell}`);
    if ('questStatus' in cond && !reg.quests.has(cond.questStatus.questId)) errors.push(`${where} 条件引用未注册任务 ${cond.questStatus.questId}`);
  };

  const checkLog = (eff: Extract<Effect, { type: 'emitLog' }>, where: string): void => {
    const keys = [...(eff.keys ?? []), ...(eff.key ? [eff.key] : [])];
    for (const entry of eff.conditionalKeys ?? []) {
      keys.push(entry.key);
      if (entry.condition) checkCond(entry.condition, `${where} 条件日志`);
    }
    if (keys.length === 0) errors.push(`${where} 日志缺少文案`);
    for (const key of keys) if (!hasKey(key)) errors.push(`${where} 日志缺少文案 ${key}`);
  };

  for (const shop of SHOPS) {
    if (!reg.nodes.has(shop.nodeId)) errors.push(`商店引用未知地点 ${shop.nodeId}`);
    if (!hasKey(shop.titleKey)) errors.push(`商店缺少文案 ${shop.titleKey}`);
    checkCond(shop.condition, `商店 ${shop.id}`);
    const ids = new Set<string>();
    for (const offer of shop.offers) {
      if (!reg.items.has(offer.itemId)) errors.push(`商品引用未知道具 ${offer.itemId}`);
      if (!Number.isSafeInteger(offer.price) || offer.price <= 0) errors.push(`商品价格无效 ${shop.id}.${offer.id}`);
      if (ids.has(offer.id)) errors.push(`商品 ID 重复 ${shop.id}.${offer.id}`);
      ids.add(offer.id);
    }
  }

  for (const s of reg.stats.all()) {
    if (!hasKey(s.nameKey)) errors.push(`属性 ${s.id} 缺少文案 ${s.nameKey}`);
    if (!hasKey(s.descKey)) errors.push(`属性 ${s.id} 缺少文案 ${s.descKey}`);
  }
  for (const item of reg.items.all()) {
    if (!hasKey(item.nameKey)) errors.push(`道具 ${item.id} 缺少文案 ${item.nameKey}`);
    if (!hasKey(item.descKey)) errors.push(`道具 ${item.id} 缺少文案 ${item.descKey}`);
    if (item.kindKey && !hasKey(item.kindKey)) errors.push(`道具 ${item.id} 缺少分类文案 ${item.kindKey}`);
    item.useEffects?.forEach((e, idx) => {
      checkCg(e, `道具 ${item.id} 使用`);
      if (e.type === 'modifyStat' && !reg.stats.has(e.target)) errors.push(`道具 ${item.id} 使用效果引用未知属性 ${e.target}`);
      if ((e.type === 'addItem' || e.type === 'removeItem') && !reg.items.has(e.itemId)) errors.push(`道具 ${item.id} 使用效果引用未知道具 ${e.itemId}`);
      if (e.type === 'emitLog') checkLog(e, `道具 ${item.id} 使用效果`);
      void idx;
    });
  }
  for (const enemy of reg.enemies.all()) {
    if (!hasKey(enemy.nameKey)) errors.push(`敌人 ${enemy.id} 缺少名称文案 ${enemy.nameKey}`);
    for (const tk of enemy.traitKeys) if (!hasKey(tk)) errors.push(`敌人 ${enemy.id} 特性缺少文案 ${tk}`);
    if (enemy.lootItemId && !reg.items.has(enemy.lootItemId)) errors.push(`敌人 ${enemy.id} 战利品引用未知道具 ${enemy.lootItemId}`);
  }
  for (const item of reg.items.all()) {
    if (item.inspectAction) {
      if (!hasKey(item.inspectAction.labelKey)) errors.push(`道具 ${item.id} 检视按钮缺少文案 ${item.inspectAction.labelKey}`);
      if (item.inspectAction.logKey && !hasKey(item.inspectAction.logKey)) errors.push(`道具 ${item.id} 检视日志缺少文案 ${item.inspectAction.logKey}`);
      item.inspectAction.effects?.forEach((e) => {
        checkCg(e, `道具 ${item.id} 检视`);
        if (e.type === 'unlockAchievement' && !reg.achievements.has(e.id)) errors.push(`道具 ${item.id} 检视效果引用未知成就 ${e.id}`);
      });
    }
  }
  for (const tag of reg.tags.all()) {
    if (!hasKey(tag.nameKey)) errors.push(`词条 ${tag.id} 缺少文案 ${tag.nameKey}`);
    if (!hasKey(tag.descKey)) errors.push(`词条 ${tag.id} 缺少文案 ${tag.descKey}`);
  }
  for (const g of reg.glossary.all()) {
    if (!hasKey(g.titleKey)) errors.push(`词条目 ${g.id} 缺少标题文案 ${g.titleKey}`);
    if (!hasKey(g.baseDescriptionKey)) errors.push(`词条目 ${g.id} 缺少基础描述文案 ${g.baseDescriptionKey}`);
    for (const st of g.stages ?? []) {
      if (!hasKey(st.textKey)) errors.push(`词条目 ${g.id} 阶段 ${st.id} 缺少文案 ${st.textKey}`);
    }
    if (g.linkedNpcId && !reg.npcs.has(g.linkedNpcId)) errors.push(`词条目 ${g.id} 关联未知 NPC ${g.linkedNpcId}`);
    if (g.linkedItemId && !reg.items.has(g.linkedItemId)) errors.push(`词条目 ${g.id} 关联未知道具 ${g.linkedItemId}`);
  }
  for (const t of ['loc', 'npc', 'goal', 'term', 'item']) {
    if (!hasKey(`glossary.type.${t}`)) errors.push(`缺少词条类型标签 glossary.type.${t}`);
  }

  for (const npc of reg.npcs.all()) {
    if (!npc.name.trim()) errors.push(`NPC ${npc.id} 缺少名字`);
    if (!hasKey(npc.descriptionKey)) errors.push(`NPC ${npc.id} 缺少描述文案 ${npc.descriptionKey}`);
  }

  const checkEffect = (eff: Effect, where: string): void => {
    if (eff.type === 'roadActivity' && !ROAD_SITES.some(site => site.id === eff.siteId)) errors.push(`${where} 引用未知道路地点 ${eff.siteId}`);
    if (eff.type === 'startFestivalActivity' && eff.kind === 'date'
      && (!eff.npcId || !(FESTIVAL_DATE_NPCS as readonly string[]).includes(eff.npcId))) errors.push(`${where} 节日约会缺少有效角色`);
    checkCg(eff, where);
    if (eff.type === 'modifyStat' && !reg.stats.has(eff.target)) {
      errors.push(`${where} 效果引用未知属性 ${eff.target}`);
    }
    if ((eff.type === 'addItem' || eff.type === 'removeItem') && !reg.items.has(eff.itemId)) {
      errors.push(`${where} 效果引用未知道具 ${eff.itemId}`);
    }
    if ((eff.type === 'addTag' || eff.type === 'removeTag') && !reg.tags.has(eff.tagId)) {
      errors.push(`${where} 效果引用未知词条 ${eff.tagId}`);
    }
    if (eff.type === 'gotoNode' && !reg.nodes.has(eff.nodeId)) {
      errors.push(`${where} 效果跳转未知节点 ${eff.nodeId}`);
    }
    if (eff.type === 'emitLog') {
      checkLog(eff, where);
    }
    if (eff.type === 'setObjective' && !hasKey(eff.textKey)) {
      errors.push(`${where} 目标文案不存在：${eff.textKey}`);
    }
    if ((eff.type === 'unlockGlossary' || eff.type === 'unlockGlossaryStage') && !reg.glossary.has(eff.entryId)) {
      errors.push(`${where} 图鉴效果引用未注册词条 ${eff.entryId}`);
    }
    if (eff.type === 'unlockGlossaryStage') {
      const g = reg.glossary.get(eff.entryId);
      if (!(g.stages ?? []).some((st) => st.id === eff.stageId)) {
        errors.push(`${where} 图鉴效果引用未知阶段 ${eff.entryId}#${eff.stageId}`);
      }
    }
    if (eff.type === 'useItem' && !reg.items.has(eff.itemId)) {
      errors.push(`${where} 效果使用未知道具 ${eff.itemId}`);
    }
    if (eff.type === 'unlockHudModules' && eff.modules.length === 0) {
      errors.push(`${where} unlockHudModules 模块列表为空`);
    }
    if (eff.type === 'attitudeCounter') {
      if (!reg.npcs.has(eff.npcId)) errors.push(`${where} 态度计数效果引用未知 NPC ${eff.npcId}`);
      for (const k of eff.unlockLogKeys ?? []) {
        if (!hasKey(k)) errors.push(`${where} 态度计数解锁日志缺少文案 ${k}`);
      }
    }
    if (
      (eff.type === 'modifyNpcAffection' ||
        eff.type === 'modifyNpcAttitude' ||
        eff.type === 'beginPartnership' ||
        eff.type === 'exposePartnership' ||
        eff.type === 'unlockNpcCap' ||
        eff.type === 'setNpcMet' ||
        eff.type === 'setNpcStatus' ||
        eff.type === 'setNpcCompanion' ||
        eff.type === 'removeNpcPermanently') &&
      !reg.npcs.has(eff.npcId)
    ) {
      errors.push(`${where} 效果引用未知 NPC ${eff.npcId}`);
    }
    if (eff.type === 'equipItem' && !reg.items.has(eff.itemId)) errors.push(`${where} 效果引用未知道具 ${eff.itemId}`);
    if ((eff.type === 'addBuff' || eff.type === 'removeBuff') && !reg.buffs.has(eff.buffId)) {
      errors.push(`${where} 效果引用未注册 Buff ${eff.buffId}`);
    }
    if (eff.type === 'unlockAchievement' && !reg.achievements.has(eff.id)) {
      errors.push(`${where} 效果引用未注册成就 ${eff.id}`);
    }
    if (eff.type === 'unlockRecipe' && !CRAFT_RECIPES.some((r) => r.id === eff.recipeId)) {
      errors.push(`${where} 效果引用未注册配方 ${eff.recipeId}`);
    }
    if ((eff.type === 'acceptQuest' || eff.type === 'completeQuest' || eff.type === 'failQuest') && !reg.quests.has(eff.questId)) {
      errors.push(`${where} 效果引用未注册任务 ${eff.questId}`);
    }
    if (eff.type === 'startCombat' && !reg.enemies.has(eff.enemyId)) {
      errors.push(`${where} 战斗效果引用未注册敌人 ${eff.enemyId}`);
    }
    if ((eff.type === 'autoEquipItem' || eff.type === 'removeItemEverywhere') && !reg.items.has(eff.itemId)) {
      errors.push(`${where} 效果引用未知道具 ${eff.itemId}`);
    }
    if ((eff.type === 'startTimedObjective' || eff.type === 'completeTimedObjective') && !reg.timedObjectives.has(eff.objectiveId)) {
      errors.push(`${where} 效果引用未注册限时目标 ${eff.objectiveId}`);
    }
  };

  const encounterIds = new Set<string>();
  for (const encounter of REGIONAL_ENCOUNTERS) {
    if (encounterIds.has(encounter.id)) errors.push(`地区偶遇 ID 重复 ${encounter.id}`);
    encounterIds.add(encounter.id);
    for (const nodeId of encounter.nodes) if (!reg.nodes.has(nodeId)) errors.push(`地区偶遇 ${encounter.id} 引用未知地点 ${nodeId}`);
    for (const field of ['title', 'action', 'intro', ...encounter.options.flatMap(o => [`${o.id}.label`, `${o.id}.result`])]) {
      const key = `ai_encounters.${encounter.id}.${field}`;
      if (!hasKey(key)) errors.push(`地区偶遇缺少文案 ${key}`);
    }
    if (encounter.condition) {
      ConditionSchema.parse(encounter.condition);
      checkCond(encounter.condition, `地区偶遇 ${encounter.id}`);
    }
    if (encounter.npcId && !reg.npcs.has(encounter.npcId)) errors.push(`地区偶遇 ${encounter.id} 引用未知 NPC ${encounter.npcId}`);
    const follow = encounter.follows && REGIONAL_ENCOUNTERS.find(e => e.id === encounter.follows!.id);
    if (encounter.follows && !follow?.options.some(o => o.id === encounter.follows!.optionId)) errors.push(`地区偶遇 ${encounter.id} 引用未知后续条件`);
    if (!encounter.options.some(o => o.id === 'leave' && o.minutes === 0 && !o.costs?.length)) errors.push(`地区偶遇 ${encounter.id} 缺少免费离开选项`);
    for (const option of encounter.options) {
      if (option.condition) { ConditionSchema.parse(option.condition); checkCond(option.condition, encounter.id); }
      for (const effect of [...(option.costs ?? []), ...(option.rewards ?? [])]) {
        EffectSchema.parse(effect); checkEffect(effect, `地区偶遇 ${encounter.id}.${option.id}`);
      }
    }
  }

  if (!reg.nodes.has(reg.startNodeId)) errors.push(`起始节点不存在：${reg.startNodeId}`);

  const mapIds = new Set(WORLD_MAP_NODES.map((point) => point.id));
  for (const point of WORLD_MAP_NODES) {
    if (point.group === 'town' || point.group === 'transit' || point.id === 'dorm_304') continue;
    if (!reg.nodes.tryGet(point.nodeId)?.choices.length) errors.push(`地图地点 ${point.id} 没有可用行动定义`);
  }
  for (const [mapId, flag] of CAMPUS_WORKS) {
    const point = WORLD_MAP_NODES.find(p => p.id === mapId);
    const node = point && reg.nodes.tryGet(point.nodeId);
    if (!node?.choices.some(c => c.effects.some(e => e.type === 'setFlag' && e.key === flag && e.value === true))) {
      errors.push(`校园修复 ${mapId} 缺少设置 ${flag} 的行动`);
    }
  }
  for (const [key, cue] of STORY_MAP_TEXT_CUES) {
    if (!hasKey(key)) errors.push(`剧情地图触发缺少文案 ${key}`);
    else if (!richTextToPlain(reg.t(key)).includes(cue.afterText)) errors.push(`剧情地图触发文字不在正文 ${key} 中`);
    if (!mapIds.has(cue.nodeId)) errors.push(`剧情地图触发 ${key} 引用未知地点 ${cue.nodeId}`);
    if (cue.landmark) {
      if (!hasKey(cue.landmark.labelKey)) errors.push(`剧情地图标注缺少文案 ${cue.landmark.labelKey}`);
      if (cue.landmark.nodeId !== cue.nodeId) errors.push(`剧情地图标注 ${key} 与镜头目标不一致`);
    }
  }

  for (const node of reg.nodes.all()) {
    if (!hasKey(node.titleKey)) errors.push(`节点 ${node.id} 缺少标题 ${node.titleKey}`);
    if (node.mapScene && !hasKey(node.mapScene.titleKey)) errors.push(`节点 ${node.id} 地图替代场景缺少文案 ${node.mapScene.titleKey}`);
    if (node.world) {
      const w = node.world;
      if (!hasKey(w.locationKey)) errors.push(`节点 ${node.id} 缺少地点名 ${w.locationKey}`);
      for (const tag of [...w.env, ...w.intel]) {
        if (!hasKey(tag.labelKey)) errors.push(`节点 ${node.id} 情报缺少文案 ${tag.labelKey}`);
        if (tag.keyKey && !hasKey(tag.keyKey)) errors.push(`节点 ${node.id} 情报缺少键名 ${tag.keyKey}`);
        if (tag.valueKey && !hasKey(tag.valueKey)) errors.push(`节点 ${node.id} 情报缺少键值 ${tag.valueKey}`);
        if (tag.cardLabelKey && !hasKey(tag.cardLabelKey)) errors.push(`节点 ${node.id} 指标卡缺少短标签 ${tag.cardLabelKey}`);
        if (tag.cardValueKey && !hasKey(tag.cardValueKey)) errors.push(`节点 ${node.id} 指标卡缺少短数值 ${tag.cardValueKey}`);
      }
      for (const ok of w.objectives) if (!hasKey(ok)) errors.push(`节点 ${node.id} 目标缺少文案 ${ok}`);
      for (const ex of w.exits) {
        if (!hasKey(ex.labelKey)) errors.push(`节点 ${node.id} 出口缺少文案 ${ex.labelKey}`);
        if (ex.statusKey && !hasKey(ex.statusKey)) errors.push(`节点 ${node.id} 出口缺少状态文案 ${ex.statusKey}`);
        if (ex.lockedLabelKey && !hasKey(ex.lockedLabelKey)) errors.push(`节点 ${node.id} 出口缺少锁定文案 ${ex.lockedLabelKey}`);
        if (ex.onEnterEventId && ex.targetNodeId && !reg.nodes.has(ex.targetNodeId)) {
          errors.push(`节点 ${node.id} 出口地图事件 ${ex.onEnterEventId} 目标节点不存在 ${ex.targetNodeId}`);
        }
        if (ex.richLabelKey) {
          if (!hasKey(ex.richLabelKey)) errors.push(`节点 ${node.id} 出口缺少富文本标签 ${ex.richLabelKey}`);
          else if (richTextToPlain(reg.t(ex.richLabelKey)) !== reg.t(ex.labelKey)) {
            errors.push(`节点 ${node.id} 出口富文本标签去标记后与原标签不一致：${ex.richLabelKey}`);
          }
        }
        if (ex.targetNodeId && !reg.nodes.has(ex.targetNodeId)) errors.push(`节点 ${node.id} 出口目标节点不存在 ${ex.targetNodeId}`);
        if (ex.placeholderKey && !hasKey(ex.placeholderKey)) errors.push(`节点 ${node.id} 出口缺少占位文案 ${ex.placeholderKey}`);
      }
    }
    for (const k of node.textKeys) if (!hasKey(k)) errors.push(`节点 ${node.id} 缺少正文 ${k}`);
    for (const ct of node.conditionalText ?? []) {
      if (!hasKey(ct.key)) errors.push(`节点 ${node.id} 条件正文缺少 ${ct.key}`);
      checkCond(ct.condition, `${node.id}.conditionalText`);
    }
    for (const tv of node.textVariants ?? []) {
      for (const k of tv.textKeys) if (!hasKey(k)) errors.push(`节点 ${node.id} 分支正文缺少 ${k}`);
      checkCond(tv.condition, `${node.id}.textVariants`);
    }
    if (node.mapEffectTrigger) {
      const bodyKeys = new Set([...node.textKeys, ...(node.textVariants ?? []).flatMap((v) => v.textKeys)]);
      if (!node.mapEffect || node.mapEffect === 'none') errors.push(`节点 ${node.id} 地图文字触发缺少效果`);
      for (const key of node.mapEffectTrigger.textKeys) {
        if (!bodyKeys.has(key)) errors.push(`节点 ${node.id} 地图触发引用非正文 ${key}`);
        else if (!richTextToPlain(reg.t(key)).includes(node.mapEffectTrigger.afterText)) {
          errors.push(`节点 ${node.id} 地图触发文字不在正文 ${key} 中`);
        }
      }
    }
    node.onEnterEffects?.forEach((e) => checkEffect(e, `${node.id}.onEnter`));
    const textEffectIds = new Set<string>();
    for (const cue of node.textEffects ?? []) {
      if (textEffectIds.has(cue.id)) errors.push(`节点 ${node.id} 正文效果 ID 重复 ${cue.id}`);
      textEffectIds.add(cue.id);
      if (!node.textKeys.includes(cue.textKey) || !hasKey(cue.textKey) || !richTextToPlain(reg.t(cue.textKey)).includes(cue.afterText)) {
        errors.push(`节点 ${node.id} 正文效果触发文字无效 ${cue.id}`);
      }
      cue.effects.forEach(e => checkEffect(e, `${node.id}.textEffects.${cue.id}`));
    }
    if (node.guidanceKey && !hasKey(node.guidanceKey)) errors.push(`节点 ${node.id} 缺少引导提示文案 ${node.guidanceKey}`);
    if (node.guidanceMobileKey && !hasKey(node.guidanceMobileKey)) errors.push(`节点 ${node.id} 缺少移动端引导提示文案 ${node.guidanceMobileKey}`);
    if (node.naming) {
      if (!hasKey(node.naming.placeholderKey)) errors.push(`节点 ${node.id} 命名输入缺少占位文案 ${node.naming.placeholderKey}`);
      if (!hasKey(node.naming.confirmKey)) errors.push(`节点 ${node.id} 命名输入缺少确认文案 ${node.naming.confirmKey}`);
      if (!reg.nodes.has(node.naming.nextNodeId)) errors.push(`节点 ${node.id} 命名交互跳转未知节点 ${node.naming.nextNodeId}`);
    }
    const choiceIds = new Set<string>();
    for (const c of node.choices) {
      for (const npcId of [...(c.npcId ? [c.npcId] : []), ...(c.npcIds ?? [])]) {
        if (!reg.npcs.has(npcId)) errors.push(`节点 ${node.id} 选项 ${c.id} 引用未知 NPC ${npcId}`);
      }
      if (choiceIds.has(c.id)) errors.push(`节点 ${node.id} 存在重复选项 id ${c.id}`);
      choiceIds.add(c.id);
      if (!hasKey(c.labelKey)) errors.push(`节点 ${node.id} 选项缺少文案 ${c.labelKey}`);
      if (c.spellId && !ARCHETYPE_SPELLS.some(spell => spell.id === canonicalSpellId(c.spellId!))) errors.push(`节点 ${node.id} 选项引用未知法术 ${c.spellId}`);
      if (c.warningKey && !hasKey(c.warningKey)) errors.push(`节点 ${node.id} 选项缺少警告文案 ${c.warningKey}`);
      if (c.condition) checkCond(c.condition, `${node.id}.${c.id}`);
      if (c.visibleWhen) checkCond(c.visibleWhen, `${node.id}.${c.id}.visibleWhen`);
      if (c.mapAction) {
        if (!mapIds.has(c.mapAction.nodeId)) errors.push(`选项 ${c.id} 引用未知地图地点 ${c.mapAction.nodeId}`);
        if (!hasKey(c.mapAction.labelKey)) errors.push(`选项 ${c.id} 缺少地图文案 ${c.mapAction.labelKey}`);
        if (c.mapAction.condition) checkCond(c.mapAction.condition, `${node.id}.${c.id}.mapAction`);
      }
      c.effects.forEach((e) => checkEffect(e, `${node.id}.${c.id}`));
      c.afterTextEffects?.forEach((e) => checkEffect(e, `${node.id}.${c.id}.afterTextEffects`));
      for (const ce of c.conditionalEffects ?? []) {
        checkCond(ce.condition, `${node.id}.${c.id}.conditionalEffects`);
        ce.effects.forEach((e) => checkEffect(e, `${node.id}.${c.id}.conditionalEffects`));
      }
    }
  }

  for (const tr of reg.triggers.all()) {
    if (tr.condition) checkCond(tr.condition, tr.id);
    tr.effects.forEach((e) => checkEffect(e, tr.id));
  }

  for (const ach of reg.achievements.all()) {
    if (!hasKey(ach.titleKey)) errors.push(`成就 ${ach.id} 缺少标题文案 ${ach.titleKey}`);
    if (!hasKey(ach.descriptionKey)) errors.push(`成就 ${ach.id} 缺少描述文案 ${ach.descriptionKey}`);
  }

  for (const pool of reg.scavengePools.all()) {
    for (const entry of pool.entries) {
      if (!reg.items.has(entry.itemId)) errors.push(`搜刮池 ${pool.id} 引用未知道具 ${entry.itemId}`);
      if (entry.npcId && !reg.npcs.has(entry.npcId)) errors.push(`搜刮池 ${pool.id} 引用未知 NPC ${entry.npcId}`);
      if (entry.condition) checkCond(entry.condition, `${pool.id}.${entry.itemId}`);
    }
  }

  for (const b of reg.buffs.all()) {
    if (!hasKey(b.nameKey)) errors.push(`Buff ${b.id} 缺少名称文案 ${b.nameKey}`);
    if (!hasKey(b.descKey)) errors.push(`Buff ${b.id} 缺少描述文案 ${b.descKey}`);
    if (!reg.glossary.has(b.glossaryId)) errors.push(`Buff ${b.id} 关联的词条 ${b.glossaryId} 不存在`);
  }

  for (const q of reg.quests.all()) {
    if (!hasKey(q.titleKey)) errors.push(`任务 ${q.id} 缺少标题文案 ${q.titleKey}`);
    if (!hasKey(q.descriptionKey)) errors.push(`任务 ${q.id} 缺少描述文案 ${q.descriptionKey}`);
    if (q.giverNpcId && !reg.npcs.has(q.giverNpcId)) errors.push(`任务 ${q.id} 发布者 NPC 不存在 ${q.giverNpcId}`);
    const stageIds = new Set<string>();
    for (const stage of q.stages ?? []) {
      if (!hasKey(stage.titleKey)) errors.push(`任务 ${q.id} 阶段缺少文案 ${stage.titleKey}`);
      if (stageIds.has(stage.id)) errors.push(`任务 ${q.id} 阶段 ID 重复 ${stage.id}`);
      stageIds.add(stage.id);
    }
  }

  for (const obj of reg.timedObjectives.all()) {
    if (!hasKey(obj.titleKey)) errors.push(`限时目标 ${obj.id} 缺少标题文案 ${obj.titleKey}`);
    if (obj.durationMinutes <= 0) errors.push(`限时目标 ${obj.id} 时长必须为正数`);
    if (obj.guaranteeLeadMinutes !== undefined && obj.guaranteeLeadMinutes > obj.durationMinutes) {
      errors.push(`限时目标 ${obj.id} 保底提前时间不能大于总时长`);
    }
    obj.guaranteeEffects?.forEach((e) => checkEffect(e, `${obj.id}.guarantee`));
    obj.completeEffects?.forEach((e) => checkEffect(e, `${obj.id}.complete`));
  }

  if (errors.length > 0) {
    throw new Error(`[ContentValidation] 内容校验失败：\n${errors.join('\n')}`);
  }
}
