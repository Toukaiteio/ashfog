import type { BadgeView, Effect, ToneColor } from './types';
import type { ContentRegistry } from './Registry';
import { encounterById } from './systems/regionalEncounters';

/**
 * 从选项效果声明中自动推导提示徽章（纯预览，不执行副作用、不推进 RNG）。
 * 例如 modifyStat(corruption, +8) -> [侵蚀 +8] danger；
 *      addTag(cracked_lamp) -> [刻印：裂纹提灯] arcane。
 */
export function deriveEffectBadges(effects: readonly Effect[], reg: ContentRegistry): BadgeView[] {
  const badges: BadgeView[] = [];
  const expanded: Effect[] = [];
  for (const e of effects) {
    if (e.type === 'regionalEncounter' && e.action === 'resolve') {
      const option = encounterById(e.id)?.options.find(o => o.id === e.optionId);
      if (option) {
        expanded.push(...(option.costs ?? []));
        if (option.minutes) expanded.push({ type: 'advanceTime', minutes: option.minutes });
        expanded.push(...(option.rewards ?? []));
        if (option.experience) badges.push({ text: reg.t('ai_encounters.experience', { count: option.experience }), tone: 'safe' });
      }
      continue;
    }
    if (e.type === 'useItem') {
      const item = reg.items.tryGet(e.itemId);
      if (item?.useEffects) {
        for (const sub of item.useEffects) {
          if (sub.type === 'removeItem' && sub.itemId === e.itemId) continue;
          expanded.push(sub);
        }
        continue;
      }
    }
    if (e.type === 'removeNpcPermanently') continue; // 后果由 warningKey 警告标签提示，不额外堆叠标签
    expanded.push(e);
  }
  for (const e of expanded) {
    if (e.type === 'modifyStat') {
      const def = reg.stats.tryGet(e.target);
      const name = def ? reg.t(def.nameKey) : e.target;
      const delta = e.set !== undefined ? e.set - (def?.initial ?? 0) : (e.delta ?? 0);
      if (e.set !== undefined) continue; // set 类不在标签里显示固定增减，避免误导
      if (delta === 0) continue;
      const tone: ToneColor = def
        ? delta > 0
          ? def.polarity === 'positive'
            ? 'safe'
            : 'danger'
          : def.polarity === 'positive'
            ? 'warn'
            : 'safe'
        : 'neutral';
      badges.push({
        text:
          delta > 0
            ? reg.t('ui.badge.stat_up', { name, delta })
            : reg.t('ui.badge.stat_down', { name, delta }),
        tone,
      });
    } else if (e.type === 'addItem') {
      const item = reg.items.tryGet(e.itemId);
      badges.push({
        text: reg.t('ui.badge.item_add', { name: item ? reg.t(item.nameKey) : e.itemId, count: e.count ?? 1 }),
        tone: 'safe',
      });
    } else if (e.type === 'removeItem') {
      const item = reg.items.tryGet(e.itemId);
      badges.push({
        text: reg.t('ui.badge.item_remove', { name: item ? reg.t(item.nameKey) : e.itemId, count: e.count ?? 1 }),
        tone: 'warn',
      });
    } else if (e.type === 'addTag') {
      const tag = reg.tags.tryGet(e.tagId);
      badges.push({
        text: reg.t('ui.badge.tag_add', { name: tag ? reg.t(tag.nameKey) : e.tagId }),
        tone: tag?.tone ?? 'arcane',
      });
    } else if (e.type === 'advanceTime') {
      badges.push({ text: reg.t('ui.badge.time', { minutes: e.minutes }), tone: 'neutral' });
    }
  }
  return badges;
}
