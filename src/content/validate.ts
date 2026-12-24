import type { ContentRegistry } from '../core/Registry';
import type { Condition, Effect } from '../core/types';

/**
 * 内容引用完整性检查：在启动/自检阶段一次性捕获“引用了不存在的 ID 或漏写 i18n key”的错误，
 * 确保改一处不牵连全局，错误暴露在启动期而不是运行期。
 */
export function validateContentIntegrity(reg: ContentRegistry, locale = 'zh-CN'): void {
  const errors: string[] = [];
  const dict = (reg as unknown as { locales: Record<string, Record<string, string>> }).locales[locale] ?? {};
  const hasKey = (key: string) => typeof dict[key] === 'string' && dict[key].length > 0;

  for (const s of reg.stats.all()) {
    if (!hasKey(s.nameKey)) errors.push(`属性 ${s.id} 缺少文案 ${s.nameKey}`);
    if (!hasKey(s.descKey)) errors.push(`属性 ${s.id} 缺少文案 ${s.descKey}`);
  }
  for (const item of reg.items.all()) {
    if (!hasKey(item.nameKey)) errors.push(`道具 ${item.id} 缺少文案 ${item.nameKey}`);
    if (!hasKey(item.descKey)) errors.push(`道具 ${item.id} 缺少文案 ${item.descKey}`);
    if (item.kindKey && !hasKey(item.kindKey)) errors.push(`道具 ${item.id} 缺少分类文案 ${item.kindKey}`);
    item.useEffects?.forEach((e, idx) => {
      if (e.type === 'modifyStat' && !reg.stats.has(e.target)) errors.push(`道具 ${item.id} 使用效果引用未知属性 ${e.target}`);
      if ((e.type === 'addItem' || e.type === 'removeItem') && !reg.items.has(e.itemId)) errors.push(`道具 ${item.id} 使用效果引用未知道具 ${e.itemId}`);
      if (e.type === 'emitLog' && !hasKey(e.key)) errors.push(`道具 ${item.id} 使用效果缺少日志文案 ${e.key}`);
      void idx;
    });
  }
  for (const tag of reg.tags.all()) {
    if (!hasKey(tag.nameKey)) errors.push(`词条 ${tag.id} 缺少文案 ${tag.nameKey}`);
    if (!hasKey(tag.descKey)) errors.push(`词条 ${tag.id} 缺少文案 ${tag.descKey}`);
  }

  const checkCond = (cond: Condition, where: string): void => {
    if ('all' in cond) cond.all.forEach((c) => checkCond(c, where));
    if ('any' in cond) cond.any.forEach((c) => checkCond(c, where));
    if ('not' in cond) checkCond(cond.not, where);
    if ('stat' in cond && !reg.stats.has(cond.stat)) errors.push(`${where} 条件引用未知属性 ${cond.stat}`);
    if ('hasTag' in cond && !reg.tags.has(cond.hasTag)) errors.push(`${where} 条件引用未知词条 ${cond.hasTag}`);
    if ('hasItem' in cond && !reg.items.has(cond.hasItem)) errors.push(`${where} 条件引用未知道具 ${cond.hasItem}`);
  };

  const checkEffect = (eff: Effect, where: string): void => {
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
    if (eff.type === 'emitLog' && !hasKey(eff.key)) {
      errors.push(`${where} 日志缺少文案 ${eff.key}`);
    }
  };

  if (!reg.nodes.has(reg.startNodeId)) errors.push(`起始节点不存在：${reg.startNodeId}`);

  for (const node of reg.nodes.all()) {
    if (!hasKey(node.titleKey)) errors.push(`节点 ${node.id} 缺少标题 ${node.titleKey}`);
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
        if (ex.targetNodeId && !reg.nodes.has(ex.targetNodeId)) errors.push(`节点 ${node.id} 出口目标节点不存在 ${ex.targetNodeId}`);
      }
    }
    for (const k of node.textKeys) if (!hasKey(k)) errors.push(`节点 ${node.id} 缺少正文 ${k}`);
    for (const ct of node.conditionalText ?? []) {
      if (!hasKey(ct.key)) errors.push(`节点 ${node.id} 条件正文缺少 ${ct.key}`);
      checkCond(ct.condition, `${node.id}.conditionalText`);
    }
    const choiceIds = new Set<string>();
    for (const c of node.choices) {
      if (choiceIds.has(c.id)) errors.push(`节点 ${node.id} 存在重复选项 id ${c.id}`);
      choiceIds.add(c.id);
      if (!hasKey(c.labelKey)) errors.push(`节点 ${node.id} 选项缺少文案 ${c.labelKey}`);
      if (c.condition) checkCond(c.condition, `${node.id}.${c.id}`);
      c.effects.forEach((e) => checkEffect(e, `${node.id}.${c.id}`));
    }
  }

  for (const tr of reg.triggers.all()) {
    if (tr.condition) checkCond(tr.condition, tr.id);
    tr.effects.forEach((e) => checkEffect(e, tr.id));
  }

  if (errors.length > 0) {
    throw new Error(`[ContentValidation] 内容校验失败：\n${errors.join('\n')}`);
  }
}
