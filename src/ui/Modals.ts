import type { SettingsManager, GameSettings } from '../core/SettingsManager';
import type { SaveManager } from '../core/SaveManager';
import { ALL_SLOTS, AUTO_SLOT } from '../core/SaveManager';
import type { ContentRegistry } from '../core/Registry';
import type { GameEngine } from '../core/GameEngine';
import { CHOICE_NEXT_SHARDS_SVG } from './icons';

export interface ModalHost {
  openModal(build: (body: HTMLElement, close: () => void) => void): void;
  closeModal(): void;
  notify(text: string, isError?: boolean): void;
  openCodex?(entryId?: string): void;
}

function buildModalHead(title: string, closeLabel: string, close: () => void): HTMLElement {
  const head = document.createElement('div');
  head.className = 'modal-head';

  const h2 = document.createElement('h2');
  h2.textContent = title;
  head.appendChild(h2);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'modal-close-btn';
  closeBtn.setAttribute('aria-label', closeLabel);
  closeBtn.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square"><path d="M6 6l12 12M18 6L6 18"/></svg>`;
  closeBtn.addEventListener('click', close);
  head.appendChild(closeBtn);

  return head;
}

/**
 * 存档管理弹窗：与图鉴/主菜单/剧情选项共享同一套冷雾实底面板语言
 * （#1B1F24 实底、单菱形标题分割线、反色选中槽位、底部单主按钮带 1:1 碎裂小方片）。
 */
export function openSavesModal(
  host: ModalHost,
  engine: GameEngine,
  saves: SaveManager,
  reg: ContentRegistry,
  inGame: boolean,
): void {
  host.openModal((body, close) => {
    body.classList.add('is-saves-modal');

    let selectedSlot: string = (() => {
      const initial = saves.list();
      const firstValid = initial.find((s) => s.exists && !s.error);
      return firstValid?.slotId ?? ALL_SLOTS[0];
    })();
    let activeIo: { mode: 'export' | 'import'; slotId: string; initial: string } | null = null;

    const build = () => {
      body.innerHTML = '';
      body.appendChild(buildModalHead(reg.t('ui.saves.title'), reg.t('ui.menu.close'), close));

      const slots = saves.list();
      if (!ALL_SLOTS.includes(selectedSlot as (typeof ALL_SLOTS)[number])) {
        selectedSlot = ALL_SLOTS[0];
      }

      const list = document.createElement('div');
      list.className = 'slot-list';
      list.setAttribute('role', 'listbox');

      for (const slotId of ALL_SLOTS) {
        const info = slots.find((s) => s.slotId === slotId)!;
        const isAuto = slotId === AUTO_SLOT;
        const slotNum = isAuto ? 'AUTO' : String(slotId.split('_')[1] ?? '').padStart(2, '0');
        const hasValidSave = info.exists && !info.error;
        const isSelected = slotId === selectedSlot;

        const row = document.createElement('button');
        row.type = 'button';
        row.className =
          'slot-row' +
          (info.exists ? ' is-filled' : ' is-empty') +
          (isSelected ? ' is-selected' : '') +
          (info.incompatible || info.error ? ' is-incompatible' : '');
        row.dataset.slot = slotId;
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', String(isSelected));

        const title = isAuto
          ? reg.t('ui.saves.auto_slot')
          : reg.t('ui.saves.manual_slot', { n: slotId.split('_')[1] });

        let rightText = reg.t('ui.saves.empty');
        if (info.exists) {
          if (info.incompatible) {
            rightText = reg.t('ui.save.err_incompatible');
          } else if (info.error) {
            rightText = reg.t('ui.saves.corrupt', { err: info.error });
          } else {
            rightText = reg.t('ui.hud.time', formatTime(info.summary?.time ?? 0));
          }
        }

        const idxEl = document.createElement('span');
        idxEl.className = 'slot-index';
        idxEl.textContent = slotNum;
        row.appendChild(idxEl);

        const mainWrap = document.createElement('span');
        mainWrap.className = 'slot-main';

        const nameEl = document.createElement('span');
        nameEl.className = 'slot-name';
        nameEl.textContent = title;
        mainWrap.appendChild(nameEl);

        if (hasValidSave && info.savedAt != null) {
          const savedEl = document.createElement('span');
          savedEl.className = 'slot-saved-at';
          savedEl.textContent = formatSavedAt(info.savedAt);
          mainWrap.appendChild(savedEl);
        }

        row.appendChild(mainWrap);

        const rightEl = document.createElement('span');
        rightEl.className = 'slot-right';
        rightEl.textContent = rightText;
        row.appendChild(rightEl);

        row.addEventListener('click', () => {
          if (selectedSlot === slotId) return;
          selectedSlot = slotId;
          activeIo = null;
          build();
        });

        row.addEventListener('dblclick', () => {
          if (!hasValidSave) return;
          try {
            engine.dispatch({ type: 'LOAD_SLOT', slotId });
            close();
          } catch (err) {
            host.notify(reg.t('ui.saves.error', { msg: (err as Error).message }), true);
          }
        });

        list.appendChild(row);
      }

      body.appendChild(list);

      // 底部操作栏：只针对当前选中槽位显示有效操作
      const curInfo = slots.find((s) => s.slotId === selectedSlot)!;
      const curIsAuto = selectedSlot === AUTO_SLOT;
      const curTitle = curIsAuto
        ? reg.t('ui.saves.auto_slot')
        : reg.t('ui.saves.manual_slot', { n: selectedSlot.split('_')[1] });
      const curValid = curInfo.exists && !curInfo.error;

      const footer = document.createElement('div');
      footer.className = 'save-footer';

      if (curInfo.incompatible || curInfo.error) {
        const meta = document.createElement('div');
        meta.className = 'save-footer-meta is-error';
        meta.textContent = curInfo.incompatible
          ? reg.t('ui.save.err_incompatible')
          : reg.t('ui.saves.corrupt', { err: curInfo.error ?? '' });
        footer.appendChild(meta);
      }

      const actionBar = document.createElement('div');
      actionBar.className = 'save-footer-actions';

      const addLink = (label: string, fn: () => void, cls = 'link-btn') => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = cls;
        b.textContent = label;
        b.addEventListener('click', fn);
        actionBar.appendChild(b);
      };

      const addPrimary = (label: string, fn: () => void) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'modal-primary-btn';
        b.innerHTML = `<span class="modal-primary-shards" aria-hidden="true">${CHOICE_NEXT_SHARDS_SVG}</span><span class="modal-primary-label">${escapeHtml(label)}</span>`;
        b.addEventListener('click', fn);
        actionBar.appendChild(b);
      };

      const openImport = () => {
        activeIo = { mode: 'import', slotId: selectedSlot, initial: '' };
        build();
      };

      const doSave = () => {
        engine.dispatch({ type: 'SAVE_SLOT', slotId: selectedSlot });
        host.notify(reg.t('ui.saves.saved_ok', { slot: curTitle }));
        activeIo = null;
        build();
      };

      const doLoad = () => {
        try {
          engine.dispatch({ type: 'LOAD_SLOT', slotId: selectedSlot });
          close();
        } catch (err) {
          host.notify(reg.t('ui.saves.error', { msg: (err as Error).message }), true);
        }
      };

      if (curValid) {
        if (inGame) addLink(reg.t('ui.saves.save_to'), doSave);
        addLink(reg.t('ui.saves.export'), () => {
          try {
            activeIo = { mode: 'export', slotId: selectedSlot, initial: saves.exportSlot(selectedSlot, 'json') };
            build();
          } catch (err) {
            host.notify(reg.t('ui.saves.error', { msg: (err as Error).message }), true);
          }
        });
        addLink(reg.t('ui.saves.import'), openImport);
        addLink(
          reg.t('ui.saves.delete'),
          () => {
            if (!globalThis.confirm(reg.t('ui.saves.confirm_delete'))) return;
            engine.dispatch({ type: 'DELETE_SAVE', slotId: selectedSlot });
            host.notify(reg.t('ui.saves.deleted_ok', { slot: curTitle }));
            activeIo = null;
            build();
          },
          'link-btn danger-link',
        );
        addPrimary(reg.t('ui.saves.load'), doLoad);
      } else if (curInfo.exists) {
        // 损坏/不兼容存档
        addLink(
          reg.t('ui.saves.delete'),
          () => {
            if (!globalThis.confirm(reg.t('ui.saves.confirm_delete'))) return;
            engine.dispatch({ type: 'DELETE_SAVE', slotId: selectedSlot });
            host.notify(reg.t('ui.saves.deleted_ok', { slot: curTitle }));
            activeIo = null;
            build();
          },
          'link-btn danger-link',
        );
        if (inGame) {
          addLink(reg.t('ui.saves.import'), openImport);
          addPrimary(reg.t('ui.saves.save_to'), doSave);
        } else {
          addPrimary(reg.t('ui.saves.import'), openImport);
        }
      } else {
        // 空存档位
        if (inGame) {
          addLink(reg.t('ui.saves.import'), openImport);
          addPrimary(reg.t('ui.saves.save_to'), doSave);
        } else {
          addPrimary(reg.t('ui.saves.import'), openImport);
        }
      }

      footer.appendChild(actionBar);
      body.appendChild(footer);

      if (activeIo) {
        const io = activeIo;
        const ioWrap = document.createElement('div');
        ioWrap.className = 'io-wrap';

        const ioHead = document.createElement('div');
        ioHead.className = 'io-head';
        const titleEl = document.createElement('span');
        titleEl.className = 'io-title';
        titleEl.textContent = io.mode === 'export' ? reg.t('ui.saves.export_title') : reg.t('ui.saves.import_title');
        ioHead.appendChild(titleEl);

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'link-btn';
        cancelBtn.textContent = reg.t('ui.menu.close');
        cancelBtn.addEventListener('click', () => {
          activeIo = null;
          build();
        });
        ioHead.appendChild(cancelBtn);
        ioWrap.appendChild(ioHead);

        const area = document.createElement('textarea');
        area.className = 'io-area';
        area.value = io.initial;
        area.placeholder = reg.t('ui.saves.import_placeholder');
        ioWrap.appendChild(area);

        const btnRow = document.createElement('div');
        btnRow.className = 'io-actions';

        if (io.mode === 'export') {
          const b64 = document.createElement('button');
          b64.type = 'button';
          b64.className = 'link-btn';
          b64.textContent = reg.t('ui.saves.export_base64');
          b64.addEventListener('click', () => {
            try {
              area.value = saves.exportSlot(io.slotId, 'base64');
              area.select();
            } catch (err) {
              host.notify(reg.t('ui.saves.error', { msg: (err as Error).message }), true);
            }
          });
          btnRow.appendChild(b64);
          area.readOnly = true;
          queueMicrotask(() => area.select());
        } else {
          const ok = document.createElement('button');
          ok.type = 'button';
          ok.className = 'solid-btn';
          ok.textContent = reg.t('ui.menu.confirm');
          ok.addEventListener('click', () => {
            try {
              engine.dispatch({ type: 'IMPORT_SAVE', raw: area.value, slotId: io.slotId, format: 'auto' });
              close();
            } catch (err) {
              host.notify(reg.t('ui.saves.error', { msg: (err as Error).message }), true);
            }
          });
          btnRow.appendChild(ok);
          queueMicrotask(() => area.focus());
        }

        ioWrap.appendChild(btnRow);
        body.appendChild(ioWrap);
      }
    };

    build();
  });
}

export function openSettingsModal(
  host: ModalHost,
  settings: SettingsManager,
  reg: ContentRegistry,
): void {
  host.openModal((body, close) => {
    body.classList.add('is-settings-modal');
    const render = () => {
      const cur = settings.get();
      body.innerHTML = '';
      body.appendChild(buildModalHead(reg.t('ui.settings.title'), reg.t('ui.menu.close'), close));

      const list = document.createElement('div');
      list.className = 'settings-list';

      const row = (label: string, key: keyof GameSettings, opts: Array<[string, string]>) => {
        const div = document.createElement('div');
        div.className = 'setting-row';
        const lab = document.createElement('div');
        lab.className = 'setting-label';
        lab.textContent = label;
        div.appendChild(lab);

        if (opts.length === 1) {
          const staticVal = document.createElement('span');
          staticVal.className = 'setting-static-val';
          staticVal.textContent = opts[0][1];
          div.appendChild(staticVal);
        } else {
          const seg = document.createElement('div');
          seg.className = 'setting-seg';
          for (const [val, text] of opts) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'seg-btn' + (String(cur[key]) === val ? ' active' : '');
            b.textContent = text;
            b.dataset.settingKey = key;
            b.dataset.settingVal = val;
            b.addEventListener('click', () => {
              const value = key === 'motion' || key === 'sound' ? val === 'true' : val;
              settings.update({ [key]: value } as Partial<GameSettings>);
              render();
            });
            seg.appendChild(b);
          }
          div.appendChild(seg);
        }
        list.appendChild(div);
      };

      const sliderRow = (label: string, key: 'bgmVolume' | 'sfxVolume') => {
        const div = document.createElement('div');
        div.className = 'setting-row';
        const lab = document.createElement('div');
        lab.className = 'setting-label';
        lab.textContent = label;

        const wrap = document.createElement('div');
        wrap.className = 'setting-slider-wrap';

        const track = document.createElement('div');
        track.className = 'setting-slider-track';

        const fill = document.createElement('div');
        fill.className = 'setting-slider-fill';
        fill.style.width = `${cur[key]}%`;
        track.appendChild(fill);

        const input = document.createElement('input');
        input.type = 'range';
        input.min = '0';
        input.max = '100';
        input.step = '5';
        input.value = String(cur[key]);
        input.className = 'setting-slider';
        input.dataset.settingKey = key;

        const val = document.createElement('span');
        val.className = 'setting-slider-val';
        val.textContent = `${cur[key]}%`;

        input.addEventListener('input', () => {
          const n = Math.max(0, Math.min(100, Math.round(Number(input.value) || 0)));
          fill.style.width = `${n}%`;
          val.textContent = `${n}%`;
          settings.update({ [key]: n } as Partial<GameSettings>);
        });

        track.appendChild(input);
        wrap.appendChild(track);
        wrap.appendChild(val);
        div.appendChild(lab);
        div.appendChild(wrap);
        list.appendChild(div);
      };

      row(reg.t('ui.settings.font_size'), 'fontSize', [
        ['small', reg.t('ui.settings.font_small')],
        ['medium', reg.t('ui.settings.font_medium')],
        ['large', reg.t('ui.settings.font_large')],
        ['xlarge', reg.t('ui.settings.font_xlarge')],
      ]);
      row(reg.t('ui.settings.text_speed'), 'textSpeed', [
        ['instant', reg.t('ui.settings.speed_instant')],
        ['normal', reg.t('ui.settings.speed_normal')],
        ['slow', reg.t('ui.settings.speed_slow')],
      ]);
      row(reg.t('ui.settings.motion'), 'motion', [
        ['true', reg.t('ui.settings.on')],
        ['false', reg.t('ui.settings.off')],
      ]);
      row(reg.t('ui.settings.sound'), 'sound', [
        ['true', reg.t('ui.settings.on')],
        ['false', reg.t('ui.settings.off')],
      ]);
      sliderRow(reg.t('ui.settings.bgm_volume'), 'bgmVolume');
      sliderRow(reg.t('ui.settings.sfx_volume'), 'sfxVolume');
      row(reg.t('ui.settings.theme'), 'theme', [['night', reg.t('ui.settings.theme_night')]]);

      body.appendChild(list);
    };
    render();
  });
}

function formatSavedAt(ts: number): string {
  const d = new Date(ts);
  const nowYear = new Date().getFullYear();
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const base = `${mo}/${da} ${hh}:${mm}`;
  return y !== nowYear ? `${y}/${base}` : base;
}

function formatTime(totalMinutes: number): { day: number; hh: string; mm: string } {
  const day = Math.floor(totalMinutes / 1440) + 1;
  const rem = totalMinutes % 1440;
  const hh = String(Math.floor(rem / 60)).padStart(2, '0');
  const mm = String(rem % 60).padStart(2, '0');
  return { day, hh, mm };
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export { formatTime };
