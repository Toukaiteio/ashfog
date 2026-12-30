import type { GameEngine } from '../core/GameEngine';
import { refreshNpcDynamic } from '../core/systems/npcEco';
import {
  canAffordVigil,
  VIGIL_OPTIONS,
  careNoahAction,
  type VigilMode,
} from '../core/systems/evacAndFoothold';
import type { ModalHost } from './Modals';
import { escapeHtml } from './Modals';
import { openPortableCraftModal } from './PortableCraftModal';

/** 地点指引不再由旧撤离进度或倒计时决定。 */
export function hallStatusLine(engine: GameEngine): string {
  const s = engine.store.getState();
  if (s.locationId === 'exile_drain_room') return engine.reg.t('expansion.exile.map_hint');
  const flags = s.player.flags;
  if (flags.campus_frost && !flags.campus_restored && !flags.exile_started) {
    return engine.reg.t('expansion.hall.frost_hint');
  }
  return engine.reg.t('expansion.guidance');
}

/** 仅保留旧驻地存档的守夜和照护。正常石室调查使用地点自己的选项。 */
export class HallCommunityView {
  private root: HTMLElement | null = null;
  private lastSig = '';

  constructor(private readonly engine: GameEngine, private readonly host: ModalHost) {}

  mount(): void {
    if (this.root?.isConnected) return;
    const el = document.createElement('div');
    el.id = 'hall-community';
    el.className = 'hc-panel';
    el.hidden = true;
    const title = document.getElementById('scene-title');
    if (title?.parentElement) {
      title.insertAdjacentElement('afterend', el);
    } else {
      document.querySelector('.center-inner')?.prepend(el);
    }
    this.root = el;
    this.lastSig = '';
  }

  unmount(): void {
    this.root?.remove();
    this.root = null;
    this.lastSig = '';
  }

  shouldShow(): boolean {
    const s = this.engine.store.getState();
    return s.phase === 'world' && !s.combat && !s.exploreDeckV2 && !s.pendingChoiceText &&
      s.locationId === 'exile_drain_room' && s.player.flags.evac_run_done === true;
  }

  render(): void {
    if (!this.root) return;
    if (!this.shouldShow()) {
      if (!this.root.hidden) this.root.hidden = true;
      if (this.root.innerHTML !== '') this.root.innerHTML = '';
      this.lastSig = '';
      return;
    }
    this.root.hidden = false;
    refreshNpcDynamic(this.engine);
    const s = this.engine.store.getState();
    const sig = JSON.stringify([
      s.time,
      s.npcs.noah?.status,
      s.npcs.noah?.permanentlyRemoved,
      s.player.flags.noah_permanently_removed,
      s.noahCorruption,
      s.npcs.noah?.attitude,
      s.npcs.noah?.attitudeStage,
      s.vigilLight,
      s.inventory.stone_shard,
      s.inventory.mat_dust,
      s.inventory.moss_water,
      s.inventory.clean_water,
      s.inventory.warm_milk,
      s.inventory.souvenir_bookmark,
      s.inventory.souvenir_mint,
      s.inventory.souvenir_badge,
      (s.playerTraits ?? []).join(','),
    ]);
    if (sig === this.lastSig) return;
    this.lastSig = sig;

    this.root.innerHTML = `
      <div class="hc-status-bar">${escapeHtml(hallStatusLine(this.engine))}</div>
      <div class="hc-care-actions">
        <button type="button" class="hc-btn is-safe" data-hc-act="back_boiler">返回供暖炉房</button>
        <button type="button" class="hc-btn" data-hc-act="open_craft">制作</button>
      </div>
      ${this.vigilHtml()}
      ${this.noahCareHtml()}`;
    this.bind();
  }

  private vigilHtml(): string {
    const s = this.engine.store.getState();
    const cur = s.vigilLight ?? 'lit';
    const opts = VIGIL_OPTIONS.map((o) => {
      const affordable = canAffordVigil(this.engine, o.mode);
      return `<button type="button" class="hc-vigil-opt${cur === o.mode ? ' is-active' : ''}" data-vigil-sleep="${o.mode}" ${affordable ? '' : 'disabled'}>
        <span class="hc-vigil-name">${o.label}</span>
        <span class="hc-vigil-cost">${escapeHtml(o.costText)}</span>
        <span class="hc-vigil-desc">${escapeHtml(o.desc)}</span>
      </button>`;
    }).join('');
    return `<div class="hc-vigil-block">
      <div class="hc-sub-head"><span>守夜</span></div>
      <div class="hc-vigil-grid">${opts}</div>
    </div>`;
  }

  private noahCareHtml(): string {
    const s = this.engine.store.getState();
    const noah = s.npcs.noah;
    if (!noah || noah.permanentlyRemoved || s.player.flags.noah_permanently_removed) return '';
    if (noah.status !== 'normal' && noah.status !== 'coma') return '';
    const day = Math.floor(s.time / 1440) + 1;
    const coma = noah.status === 'coma';
    if (coma) {
      const urgent = (s.noahCorruption ?? 0) >= 75 ? `<span class="hc-tag is-danger">污染 ${Math.round(s.noahCorruption)}</span>` : '';
      const canWipe = (s.inventory.moss_water ?? 0) > 0 || (s.inventory.clean_water ?? 0) > 0 || (s.playerTraits ?? []).includes('water_saver');
      return `<div class="hc-care-block">
        <div class="hc-sub-head"><span>照护诺亚</span><span class="hc-care-tags">${urgent}</span></div>
        <div class="hc-care-actions">
          <button type="button" class="hc-btn" data-care="wipe" ${canWipe ? '' : 'disabled'}>擦拭降温</button>
          <button type="button" class="hc-btn" data-care="feed_warm" ${(s.inventory.warm_milk ?? 0) > 0 ? '' : 'disabled'}>喂温热牛奶</button>
        </div>
      </div>`;
    }
    const hasTrinket = ['souvenir_bookmark', 'souvenir_mint', 'souvenir_badge'].some((t) => (s.inventory[t] ?? 0) > 0);
    const stageOk = noah.attitudeStage !== 'friend' || (noah.attitude ?? 0) >= 40;
    return `<div class="hc-care-block">
      <div class="hc-sub-head"><span>和诺亚待一会儿</span></div>
      <div class="hc-care-actions">
        <button type="button" class="hc-btn" data-care="daily_chat" ${s.player.flags[`noah_daily_chat_${day}`] ? 'disabled' : ''}>坐下聊聊</button>
        <button type="button" class="hc-btn" data-care="daily_walk" ${!stageOk || s.player.flags[`noah_daily_walk_${day}`] ? 'disabled' : ''}>陪他到走廊透口气</button>
        ${hasTrinket ? `<button type="button" class="hc-btn" data-care="gift_trinket">把翻到的小物件送给诺亚</button>` : ''}
      </div>
    </div>`;
  }

  private bind(): void {
    const root = this.root;
    if (!root) return;
    root.querySelectorAll<HTMLButtonElement>('[data-vigil-sleep]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.vigilSleep as VigilMode;
        this.engine.dispatch({ type: 'SLEEP_VIGIL', mode });
        this.lastSig = '';
        this.render();
      });
    });
    root.querySelectorAll<HTMLButtonElement>('[data-care]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kind = btn.dataset.care!;
        if (kind === 'gift_trinket') {
          const item = ['souvenir_mint', 'souvenir_bookmark', 'souvenir_badge'].find((t) => (this.engine.store.getState().inventory[t] ?? 0) > 0)!;
          careNoahAction(this.engine, 'gift_trinket', item);
        } else {
          careNoahAction(this.engine, kind as 'wipe' | 'feed_warm' | 'daily_chat' | 'daily_walk');
        }
        this.lastSig = '';
        this.render();
      });
    });
    root.querySelector('[data-hc-act="open_craft"]')?.addEventListener('click', () => {
      openPortableCraftModal(this.host, this.engine);
    });
    root.querySelector('[data-hc-act="back_boiler"]')?.addEventListener('click', () => {
      this.engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: 'region_boiler_room' });
    });
  }
}
