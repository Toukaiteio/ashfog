import type { ContentRegistry } from '../core/Registry';
import type { GameState } from '../core/types';
import { festivalLocationScene } from '../core/systems/festivals';
import { escapeHtml } from './Modals';

/** 地点节日气氛由当前日期和区域驱雾状态派生，不向历史日志重复追加。 */
export function renderFestivalSceneHtml(reg: ContentRegistry, state: GameState): string {
  const scene = festivalLocationScene(state, reg);
  if (!scene) return '';
  const title = reg.t('festival.location_scene', { name: reg.t(`festival.${scene.festivalId}.name`) });
  return `<div class="festival-scene-head">${escapeHtml(title)}</div>
    <p>${escapeHtml(reg.t(scene.key))}</p>`;
}
