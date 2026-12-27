import type { ContentRegistry } from '../../core/Registry';
import type { StorageAdapter } from '../../core/SaveManager';
import type { CgSceneDef } from '../../core/types';
import { escapeHtml } from '../Modals';

/** 全局收藏独立于周目存档；本地存储不可用时仍可在本次会话中回看。 */
export class CgGalleryStore {
  private readonly key = 'cg:unlocked';
  private readonly unlocked = new Set<string>();

  constructor(private readonly storage: StorageAdapter) {
    try {
      const ids: unknown = JSON.parse(storage.getItem(this.key) ?? '[]');
      if (Array.isArray(ids)) {
        for (const id of ids) if (typeof id === 'string') this.unlocked.add(id);
      }
    } catch {
      // 损坏的收藏记录按空列表处理。
    }
  }

  isUnlocked(id: string): boolean {
    return this.unlocked.has(id);
  }

  unlock(id: string): void {
    if (this.isUnlocked(id)) return;
    this.unlocked.add(id);
    try {
      this.storage.setItem(this.key, JSON.stringify([...this.unlocked]));
    } catch (err) {
      console.warn('[CG] 无法保存回忆走廊的收录进度', err);
    }
  }
}

/** 大块斜向小正方形碎片场，用于页面留白与播放画面的纹理衬底。 */
const CG_SHARD_FIELD_SVG = `<svg viewBox="0 0 240 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
  <rect x="32" y="142" width="8" height="8" transform="rotate(45 36 146)" fill="currentColor" fill-opacity="0.16"/>
  <rect x="45" y="125" width="14" height="14" transform="rotate(45 52 132)" fill="currentColor" fill-opacity="0.24"/>
  <rect x="41" y="109" width="6" height="6" transform="rotate(45 44 112)" fill="currentColor" fill-opacity="0.13"/>
  <rect x="60" y="106" width="20" height="20" transform="rotate(45 70 116)" fill="currentColor" fill-opacity="0.32"/>
  <rect x="87.5" y="127.5" width="9" height="9" transform="rotate(45 92 132)" fill="currentColor" fill-opacity="0.20"/>
  <rect x="80" y="90" width="12" height="12" transform="rotate(45 86 96)" fill="currentColor" fill-opacity="0.28"/>
  <rect x="97" y="99" width="26" height="26" transform="rotate(45 110 112)" fill="currentColor" fill-opacity="0.44"/>
  <rect x="126" y="80" width="16" height="16" transform="rotate(45 134 88)" fill="currentColor" fill-opacity="0.38"/>
  <rect x="116" y="70" width="8" height="8" transform="rotate(45 120 74)" fill="currentColor" fill-opacity="0.22"/>
  <rect x="138" y="52" width="24" height="24" transform="rotate(45 150 64)" fill="currentColor" fill-opacity="0.50"/>
  <rect x="166" y="72" width="12" height="12" transform="rotate(45 172 78)" fill="currentColor" fill-opacity="0.34"/>
  <rect x="159" y="41" width="10" height="10" transform="rotate(45 164 46)" fill="currentColor" fill-opacity="0.32"/>
  <rect x="179" y="35" width="18" height="18" transform="rotate(45 188 44)" fill="currentColor" fill-opacity="0.54"/>
  <rect x="200.5" y="56.5" width="7" height="7" transform="rotate(45 204 60)" fill="currentColor" fill-opacity="0.26"/>
  <rect x="209.5" y="23.5" width="9" height="9" transform="rotate(45 214 28)" fill="currentColor" fill-opacity="0.40"/>
  <rect x="137" y="33" width="6" height="6" transform="rotate(45 140 36)" fill="currentColor" fill-opacity="0.20"/>
  <rect x="184" y="96" width="8" height="8" transform="rotate(45 188 100)" fill="currentColor" fill-opacity="0.22"/>
  <rect x="200" y="110" width="12" height="12" transform="rotate(45 206 116)" fill="currentColor" fill-opacity="0.26"/>
  <rect x="181" y="137" width="6" height="6" transform="rotate(45 184 140)" fill="currentColor" fill-opacity="0.15"/>
  <rect x="67" y="147" width="10" height="10" transform="rotate(45 72 152)" fill="currentColor" fill-opacity="0.20"/>
  <rect x="99.5" y="147.5" width="5" height="5" transform="rotate(45 102 150)" fill="currentColor" fill-opacity="0.13"/>
  <rect x="131" y="129" width="14" height="14" transform="rotate(45 138 136)" fill="currentColor" fill-opacity="0.24"/>
  <rect x="154.5" y="148.5" width="7" height="7" transform="rotate(45 158 152)" fill="currentColor" fill-opacity="0.15"/>
  <rect x="107.5" y="65.5" width="5" height="5" transform="rotate(45 110 68)" fill="currentColor" fill-opacity="0.16"/>
  <rect x="63.5" y="81.5" width="5" height="5" transform="rotate(45 66 84)" fill="currentColor" fill-opacity="0.18"/>
  <rect x="80" y="54" width="8" height="8" transform="rotate(45 84 58)" fill="currentColor" fill-opacity="0.22"/>
  <rect x="56" y="50" width="4" height="4" transform="rotate(45 58 52)" fill="currentColor" fill-opacity="0.12"/>
  <rect x="149" y="107" width="6" height="6" transform="rotate(45 152 110)" fill="currentColor" fill-opacity="0.20"/>
  <rect x="23.5" y="119.5" width="5" height="5" transform="rotate(45 26 122)" fill="currentColor" fill-opacity="0.12"/>
  <rect x="223.5" y="69.5" width="5" height="5" transform="rotate(45 226 72)" fill="currentColor" fill-opacity="0.18"/>
  <rect x="114" y="24" width="4" height="4" transform="rotate(45 116 26)" fill="currentColor" fill-opacity="0.12"/>
  <rect x="158" y="168" width="4" height="4" transform="rotate(45 160 170)" fill="currentColor" fill-opacity="0.12"/>
  <rect x="28" y="70" width="4" height="4" transform="rotate(45 30 72)" fill="currentColor" fill-opacity="0.10"/>
  <rect x="197.5" y="145.5" width="5" height="5" transform="rotate(45 200 148)" fill="currentColor" fill-opacity="0.14"/>
  <rect x="69.5" y="23.5" width="5" height="5" transform="rotate(45 72 26)" fill="currentColor" fill-opacity="0.12"/>
  <rect x="127" y="157" width="6" height="6" transform="rotate(45 130 160)" fill="currentColor" fill-opacity="0.16"/>
</svg>`;

/** 紧凑菱形碎片纹章，用于锁定缩略图与显影确认页。 */
const CG_SHARD_CREST_SVG = `<svg viewBox="0 0 96 96" aria-hidden="true" focusable="false">
  <rect x="39" y="39" width="18" height="18" transform="rotate(45 48 48)" fill="currentColor" fill-opacity="0.34"/>
  <rect x="43" y="17" width="10" height="10" transform="rotate(45 48 22)" fill="currentColor" fill-opacity="0.26"/>
  <rect x="44" y="68" width="8" height="8" transform="rotate(45 48 72)" fill="currentColor" fill-opacity="0.20"/>
  <rect x="16" y="42" width="12" height="12" transform="rotate(45 22 48)" fill="currentColor" fill-opacity="0.24"/>
  <rect x="69.5" y="43.5" width="9" height="9" transform="rotate(45 74 48)" fill="currentColor" fill-opacity="0.22"/>
  <rect x="29" y="29" width="6" height="6" transform="rotate(45 32 32)" fill="currentColor" fill-opacity="0.18"/>
  <rect x="61.5" y="29.5" width="5" height="5" transform="rotate(45 64 32)" fill="currentColor" fill-opacity="0.16"/>
  <rect x="29.5" y="61.5" width="5" height="5" transform="rotate(45 32 64)" fill="currentColor" fill-opacity="0.14"/>
  <rect x="61" y="61" width="6" height="6" transform="rotate(45 64 64)" fill="currentColor" fill-opacity="0.18"/>
  <rect x="46" y="6" width="4" height="4" transform="rotate(45 48 8)" fill="currentColor" fill-opacity="0.12"/>
  <rect x="46" y="86" width="4" height="4" transform="rotate(45 48 88)" fill="currentColor" fill-opacity="0.10"/>
  <rect x="6" y="46" width="4" height="4" transform="rotate(45 8 48)" fill="currentColor" fill-opacity="0.10"/>
  <rect x="86" y="46" width="4" height="4" transform="rotate(45 88 48)" fill="currentColor" fill-opacity="0.12"/>
  <rect x="16.5" y="16.5" width="3" height="3" transform="rotate(45 18 18)" fill="currentColor" fill-opacity="0.10"/>
  <rect x="76.5" y="16.5" width="3" height="3" transform="rotate(45 78 18)" fill="currentColor" fill-opacity="0.08"/>
  <rect x="76.5" y="76.5" width="3" height="3" transform="rotate(45 78 78)" fill="currentColor" fill-opacity="0.10"/>
  <rect x="16.5" y="76.5" width="3" height="3" transform="rotate(45 18 78)" fill="currentColor" fill-opacity="0.08"/>
</svg>`;

export class CgDirector {
  private readonly page = document.createElement('main');
  private readonly pending: CgSceneDef[] = [];
  private returnToGallery = false;
  private loadToken = 0;

  constructor(
    private readonly reg: ContentRegistry,
    private readonly gallery: CgGalleryStore,
    private readonly waitingForText: () => boolean,
  ) {
    this.page.className = 'cg-scene-page';
    this.page.tabIndex = -1;
    this.page.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.repeat && ['Enter', ' ', 'Escape'].includes(event.key)) {
        event.preventDefault();
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        this.back();
      }
    });
  }

  get isOpen(): boolean {
    return this.page.isConnected;
  }

  request(id: string): void {
    const scene = this.reg.cgScenes.tryGet(id);
    if (!scene) {
      console.warn(`[CG] 未注册的片段：${id}`);
      return;
    }
    this.pending.push(scene);
    // 同一批效果可能还会追加正文，等本次剧情派发完，再判断是否需要等打字机。
    queueMicrotask(() => this.resume());
  }

  resume(): void {
    if (!this.pending.length || this.isOpen || this.waitingForText()) return;
    void this.launch(this.pending.shift()!, false);
  }

  close(): void {
    this.loadToken++;
    this.pending.length = 0;
    this.returnToGallery = false;
    this.page.replaceChildren();
    this.page.remove();
  }

  private back(): void {
    this.loadToken++;
    if (this.returnToGallery) this.openGallery();
    else if (this.pending.length) void this.launch(this.pending.shift()!, false);
    else this.close();
  }

  private show(view: 'gallery' | 'cue' | 'playback', title: string, html: string): void {
    this.page.dataset.view = view;
    this.page.setAttribute('aria-label', title);
    this.page.innerHTML = html;
    if (!this.page.isConnected) document.body.appendChild(this.page);
    this.page.focus({ preventScroll: true });
  }

  private text(key: string): string {
    return escapeHtml(this.reg.t(key));
  }

  openGallery(): void {
    this.returnToGallery = false;
    const scenes = this.reg.cgScenes.all();
    const cards = scenes.map((scene) => {
      const unlocked = this.gallery.isUnlocked(scene.id);
      const title = this.text(scene.titleKey);
      const action = this.text(unlocked ? 'ui.cg.gallery.view' : 'ui.cg.gallery.locked');
      return `
        <button type="button" class="cg-gallery-card ${unlocked ? 'is-unlocked' : 'is-locked'}"
          data-cg-open="${escapeHtml(scene.id)}" ${unlocked ? '' : 'disabled'}
          aria-label="${title} · ${action}">
          <span class="cg-gallery-thumb">
            ${unlocked
              ? `<img src="${escapeHtml(scene.imageSrc)}" alt="${this.text(scene.altKey)}" loading="lazy" draggable="false" />`
              : `<span class="cg-sealed" aria-hidden="true"><span class="cg-sealed-shards">${CG_SHARD_CREST_SVG}</span></span>`}
          </span>
          <span class="cg-gallery-body">
            <strong>${title}</strong>
            <span class="cg-gallery-action" aria-hidden="true">${unlocked ? action : ''}</span>
          </span>
        </button>`;
    }).join('');
    this.show('gallery', this.reg.t('ui.menu.cg_gallery'), `
      <section class="cg-gallery-page">
        <span class="cg-gallery-shards" aria-hidden="true">${CG_SHARD_FIELD_SVG}</span>
        <header class="cg-page-head">
          <h1>${this.text('ui.menu.cg_gallery')}</h1>
          <div class="cg-head-actions">
            <button type="button" class="cg-back-btn" data-cg-close>${this.text('ui.cg.close')}</button>
          </div>
        </header>
        ${scenes.length > 0 ? `<div class="cg-gallery-grid">${cards}</div>` : `<p class="cg-gallery-empty">${this.text('ui.cg.gallery.empty')}</p>`}
      </section>`);

    const close = this.page.querySelector<HTMLButtonElement>('[data-cg-close]')!;
    close.onclick = () => this.back();
    close.focus({ preventScroll: true });
    this.page.querySelectorAll<HTMLButtonElement>('[data-cg-open]:enabled').forEach((button) => {
      button.onclick = () => void this.launch(this.reg.cgScenes.get(button.dataset.cgOpen!), true);
    });
  }

  private async launch(scene: CgSceneDef, returnToGallery = false): Promise<void> {
    const token = ++this.loadToken;
    this.returnToGallery = returnToGallery;
    const art = new Image();
    art.alt = this.reg.t(scene.altKey);
    art.draggable = false;
    art.src = scene.imageSrc;
    try {
      await art.decode();
    } catch {
      if (token !== this.loadToken) return;
      console.warn(`[CG] 图片加载失败：${scene.imageSrc}`);
      if (returnToGallery) return;
      if (this.pending.length) void this.launch(this.pending.shift()!, false);
      else this.close();
      return;
    }
    if (token !== this.loadToken) return;
    this.play(scene, art);
  }

  private play(scene: CgSceneDef, art: HTMLImageElement): void {
    this.show('playback', this.reg.t(scene.titleKey), `
      <section class="cg-stage">
        <span class="cg-stage-shards" aria-hidden="true">${CG_SHARD_FIELD_SVG}</span>
        <button type="button" class="cg-art" tabindex="-1"></button>
        <div class="cg-stage-tools">
          <button type="button" data-cg-hide>${this.text('ui.cg.playback.hide')}</button>
          <button type="button" data-cg-close>${this.text('ui.cg.close')}</button>
        </div>
        <div class="cg-dialogue">
          <div class="cg-line" aria-live="polite" aria-atomic="true">
            <div class="cg-speaker-band" data-cg-speaker-band></div>
            <div class="cg-line-stage" data-cg-line-stage></div>
          </div>
          <div class="cg-dialogue-foot">
            <button type="button" class="cg-next-btn" data-cg-next>
              <span class="cg-next-label"></span>
              <span class="cg-next-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><g class="cg-sq cg-sq-1"><rect x="1.9" y="5.9" width="2.2" height="2.2" transform="rotate(45 3 7)"/></g><g class="cg-sq cg-sq-1b"><rect x="1.9" y="15.9" width="2.2" height="2.2" transform="rotate(45 3 17)"/></g><g class="cg-sq cg-sq-2"><rect x="6.4" y="10.4" width="3.2" height="3.2" transform="rotate(45 8 12)"/></g><g class="cg-sq cg-sq-3"><rect x="10.9" y="4.9" width="4.2" height="4.2" transform="rotate(45 13 7)"/></g><g class="cg-sq cg-sq-3b"><rect x="10.9" y="14.9" width="4.2" height="4.2" transform="rotate(45 13 17)"/></g><g class="cg-sq cg-sq-4"><rect x="15.7" y="9.7" width="4.6" height="4.6" transform="rotate(45 18 12)"/></g></svg></span>
            </button>
          </div>
        </div>
      </section>`);
    const stage = this.page.querySelector<HTMLElement>('.cg-stage')!;
    const image = stage.querySelector<HTMLButtonElement>('.cg-art')!;
    const dialogue = stage.querySelector<HTMLElement>('.cg-dialogue')!;
    const speakerBand = dialogue.querySelector<HTMLElement>('[data-cg-speaker-band]')!;
    const lineStage = dialogue.querySelector<HTMLElement>('[data-cg-line-stage]')!;
    const next = stage.querySelector<HTMLButtonElement>('[data-cg-next]')!;
    image.appendChild(art);
    this.gallery.unlock(scene.id);

    const buildSpeakerHtml = (speakerRaw: string): string =>
      speakerRaw
        ? `<span class="cg-speaker-rule" aria-hidden="true"></span>
           <span class="cg-speaker-diamond" aria-hidden="true"></span>
           <strong id="cg-dialogue-speaker">${escapeHtml(speakerRaw)}</strong>
           <span class="cg-speaker-diamond" aria-hidden="true"></span>
           <span class="cg-speaker-rule" aria-hidden="true"></span>`
        : `<span class="cg-speaker-rule" aria-hidden="true"></span>
           <span class="cg-speaker-diamond" aria-hidden="true"></span>
           <span class="cg-speaker-rule" aria-hidden="true"></span>`;

    const motionReduced = (): boolean =>
      document.documentElement.dataset.motion === 'off' ||
      (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);

    // 整段只挂载一次插画；同说话人保持铭牌稳定，换句使用双层重叠交叉淡入淡出，无瞬黑闪烁或跳高。
    let index = 0;
    let lastSpeaker: string | null = null;
    let speakerTimer: number | null = null;
    const renderLine = (animate: boolean) => {
      const line = scene.dialogue[index];
      const last = index === scene.dialogue.length - 1;
      const speakerRaw = this.reg.t(line.speakerKey).trim();
      const useAnim = animate && !motionReduced();

      if (speakerRaw !== lastSpeaker) {
        if (speakerTimer !== null) {
          window.clearTimeout(speakerTimer);
          speakerTimer = null;
        }
        speakerBand.classList.toggle('is-narration', !speakerRaw);
        speakerBand.setAttribute('aria-hidden', String(!speakerRaw));
        const applySpeaker = () => {
          speakerTimer = null;
          speakerBand.innerHTML = buildSpeakerHtml(speakerRaw);
          speakerBand.classList.remove('is-changing');
        };
        if (useAnim && lastSpeaker !== null) {
          speakerBand.classList.add('is-changing');
          speakerTimer = window.setTimeout(() => {
            if (!speakerBand.isConnected) return;
            applySpeaker();
          }, 140);
        } else {
          applySpeaker();
        }
        lastSpeaker = speakerRaw;
      }

      // 清理之前未完成的离场层，避免连点叠加残留
      lineStage.querySelectorAll('.cg-line-text.is-leaving').forEach((el) => el.remove());

      const prevText = lineStage.querySelector<HTMLElement>('.cg-line-text');
      if (prevText && useAnim) {
        prevText.classList.add('is-leaving');
        prevText.setAttribute('aria-hidden', 'true');
        window.setTimeout(() => prevText.remove(), 220);
      } else if (prevText) {
        prevText.remove();
      }

      const nextText = document.createElement('p');
      nextText.className = 'cg-line-text';
      nextText.innerHTML = this.text(line.textKey);
      if (useAnim) {
        nextText.classList.add('is-entering');
        lineStage.appendChild(nextText);
        void nextText.offsetWidth;
        requestAnimationFrame(() => {
          nextText.classList.remove('is-entering');
        });
      } else {
        lineStage.appendChild(nextText);
      }

      next.querySelector('.cg-next-label')!.textContent = this.reg.t(last ? 'ui.cg.playback.finish' : 'ui.cg.playback.next');
      image.setAttribute('aria-label', next.textContent!.trim());
    };
    const advance = () => {
      if (++index < scene.dialogue.length) renderLine(true);
      else this.back();
    };
    stage.querySelector('[data-cg-close]')!.addEventListener('click', () => this.back());
    stage.querySelector('[data-cg-hide]')!.addEventListener('click', () => {
      stage.classList.add('is-clean');
      image.setAttribute('aria-label', this.reg.t('ui.cg.playback.restore'));
      image.focus({ preventScroll: true });
    });
    image.onclick = () => {
      if (!stage.classList.contains('is-clean')) {
        advance();
        return;
      }
      stage.classList.remove('is-clean');
      image.setAttribute('aria-label', next.textContent!);
      next.focus({ preventScroll: true });
    };
    next.onclick = advance;
    dialogue.addEventListener('click', (event) => {
      if ((event.target as HTMLElement).closest('button')) return;
      advance();
    });
    renderLine(false);
    next.focus({ preventScroll: true });
  }
}
