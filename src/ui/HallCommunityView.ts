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

/** 顶部现状条（流亡石室展示） */
export function hallStatusLine(engine: GameEngine): string {
  const s = engine.store.getState();
  const step = s.evacStep ?? 0;
  if (s.locationId === 'exile_drain_room') {
    return '这里目前的灰雾还算稀薄，预计还能停留几天';
  }
  if (step >= 1 && step <= 7) {
    const fever = step === 1 && !s.player.flags.evac_omen_2_dealt;
    if (fever) return '楼里还留着 34 个人 · 有人突然开始发烧，二楼东侧拉起来隔离带';
    return `楼里还留着 ${step >= 4 ? 31 : 34} 个人 · ${step >= 3 ? '今晚之前全体从后门出发，各回屋收拾东西' : '公告栏前聚了不少人，都在看撤离路线'}`;
  }
  const day = Math.floor(s.time / 1440) + 1;
  if (day <= 3) {
    return '楼里还留着 34 个人 · 水房现在改成了限时放水';
  }
  return '楼里还留着 31 个人 · 刚才阵眼晃了一下，楼道里的灯暗了一半';
}

/**
 * 流亡石室 守夜与照护面板（宿舍房间与宿舍楼大厅不显示任何额外组件）
 */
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

  /** 仅在流亡石室展示；宿舍房间与宿舍楼大厅只保留正文与选项 */
  shouldShow(): boolean {
    const s = this.engine.store.getState();
    if (s.phase !== 'world' || s.combat) return false;
    if (s.exploreDeckV2 && s.exploreDeckV2.mode === 'region') return false;
    return s.locationId === 'exile_drain_room';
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
    const loc = s.locationId;
    const step = s.evacStep ?? 0;
    const sig = JSON.stringify([
      loc,
      step,
      s.time,
      s.evacBriefDone,
      s.player.flags.evac_brief_acked,
      s.player.flags.exile_anchor_lit,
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

    const isExile = loc === 'exile_drain_room';
    const parts: string[] = [];

    if (isExile) {
      parts.push(`<div class="hc-status-bar is-exile">${escapeHtml(hallStatusLine(this.engine))}</div>`);
    }

    // 流亡期据点入口
    if (isExile) {
      const anchorOn = Boolean(s.player.flags.exile_anchor_lit);
      parts.push(`<div class="hc-exile-block">
        <div class="hc-exile-desc">便携式微型锚灯：${anchorOn ? '已由微光校准，正在撑开低雾死角' : '尚未校准'}</div>
        <div class="hc-evac-banner-actions">
          <button type="button" class="hc-btn is-safe" data-hc-act="go_drain_survey">沿低雾死角出门探索</button>
          <button type="button" class="hc-btn" data-hc-act="open_craft">制作</button>
          <button type="button" class="hc-btn" data-hc-act="try_find_allies">外出寻找失散的老师和同学</button>
        </div>
      </div>`);
      parts.push(this.vigilHtml());
      parts.push(this.noahCareHtml());
    }

    this.root.innerHTML = parts.join('');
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
          ${(s.noahCorruption ?? 0) >= 75 ? `<button type="button" class="hc-btn is-warm" data-care="urgent_fever">处理高热</button>` : ''}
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
        if (kind === 'urgent_fever') {
          this.openUrgentFeverModal();
        } else if (kind === 'gift_trinket') {
          const item = ['souvenir_mint', 'souvenir_bookmark', 'souvenir_badge'].find((t) => (this.engine.store.getState().inventory[t] ?? 0) > 0)!;
          careNoahAction(this.engine, 'gift_trinket', item);
        } else {
          careNoahAction(this.engine, kind as 'wipe' | 'feed_warm' | 'daily_chat' | 'daily_walk');
        }
        this.lastSig = '';
        this.render();
      });
    });
    root.querySelectorAll<HTMLButtonElement>('[data-hc-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.hcAct!;
        if (act === 'open_craft') openPortableCraftModal(this.host, this.engine);
        else if (act === 'go_drain_survey') {
          this.engine.store.mutate((st) => {
            if (st.exploreDeckV2 && st.exploreDeckV2.regionId === 'drain_stone_room') st.exploreDeckV2 = null;
          });
          this.engine.deckEngineV2.enterRegion('drain_stone_room');
        } else if (act === 'try_find_allies') {
          this.engine.deckEngineV2.enterRegion('drain_stone_room');
        }
        this.lastSig = '';
        this.render();
      });
    });
  }

  private openUrgentFeverModal(): void {
    this.engine.deckEngineV2.openFootholdDeck();
    this.engine.store.mutate((st) => {
      if (st.exploreDeckV2) {
        st.exploreDeckV2.queue = [];
        st.exploreDeckV2.total = 1;
        st.exploreDeckV2.done = 0;
        st.exploreDeckV2.currentCardId = 'foothold_noah_critical';
        st.exploreDeckV2.resultText = null;
      }
    });
    this.lastSig = '';
    this.render();
  }
}
