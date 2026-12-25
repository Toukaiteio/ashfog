import type { SettingsManager, GameSettings } from '../core/SettingsManager';
import type { SaveManager } from '../core/SaveManager';
import { ALL_SLOTS, AUTO_SLOT } from '../core/SaveManager';
import type { ContentRegistry } from '../core/Registry';
import type { GameEngine } from '../core/GameEngine';

export interface ModalHost {
  openModal(build: (body: HTMLElement, close: () => void) => void): void;
  closeModal(): void;
  notify(text: string, isError?: boolean): void;
  openCodex?(entryId?: string): void;
}

/**
 * 存档管理与系统设置弹窗：与纸墨主页面共享同一套 Token，纯文字链接 + 墨色实底选中块。
 */
export function openSavesModal(
  host: ModalHost,
  engine: GameEngine,
  saves: SaveManager,
  reg: ContentRegistry,
  inGame: boolean,
): void {
  host.openModal((body, close) => {
    const build = () => {
      body.innerHTML = '';
      const head = document.createElement('div');
      head.className = 'modal-head';
      head.innerHTML = `<h2>${escapeHtml(reg.t('ui.saves.title'))}</h2>`;
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'link-btn';
      closeBtn.textContent = reg.t('ui.menu.close');
      closeBtn.addEventListener('click', close);
      head.appendChild(closeBtn);
      body.appendChild(head);

      const list = document.createElement('div');
      list.className = 'slot-list';
      const slots = saves.list();

      for (const slotId of ALL_SLOTS) {
        const info = slots.find((s) => s.slotId === slotId)!;
        const card = document.createElement('div');
        card.className = 'slot-row';
        card.dataset.slot = slotId;

        const title =
          slotId === AUTO_SLOT
            ? reg.t('ui.saves.auto_slot')
            : reg.t('ui.saves.manual_slot', { n: slotId.split('_')[1] });
        let meta = reg.t('ui.saves.empty');
        if (info.exists) {
          if (info.error) {
            meta = reg.t('ui.saves.corrupt', { err: info.error });
          } else {
            const t = new Date(info.savedAt ?? Date.now()).toLocaleString('zh-CN', { hour12: false });
            meta = `${t} · ${reg.t('ui.hud.time', formatTime(info.summary?.time ?? 0))}`;
          }
        }

        const infoWrap = document.createElement('div');
        infoWrap.className = 'slot-info';
        infoWrap.innerHTML = `<span class="slot-name">${escapeHtml(title)}</span><span class="slot-meta">${escapeHtml(meta)}</span>`;
        card.appendChild(infoWrap);

        const actions = document.createElement('div');
        actions.className = 'slot-actions';

        const addBtn = (label: string, fn: () => void, cls = 'link-btn', disabled = false) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = cls;
          b.textContent = label;
          b.disabled = disabled;
          b.addEventListener('click', fn);
          actions.appendChild(b);
          return b;
        };

        if (inGame) {
          addBtn(reg.t('ui.saves.save_to'), () => {
            engine.dispatch({ type: 'SAVE_SLOT', slotId });
            host.notify(reg.t('ui.saves.saved_ok', { slot: title }));
            build();
          });
        }

        addBtn(reg.t('ui.saves.load'), () => {
          try {
            engine.dispatch({ type: 'LOAD_SLOT', slotId });
            close();
          } catch (err) {
            host.notify(reg.t('ui.saves.error', { msg: (err as Error).message }), true);
          }
        }, 'link-btn', !info.exists || !!info.error);

        addBtn(reg.t('ui.saves.delete'), () => {
          if (!globalThis.confirm(reg.t('ui.saves.confirm_delete'))) return;
          engine.dispatch({ type: 'DELETE_SAVE', slotId });
          host.notify(reg.t('ui.saves.deleted_ok', { slot: title }));
          build();
        }, 'link-btn danger-link', !info.exists);

        addBtn(reg.t('ui.saves.export'), () => {
          try {
            showIoEditor(slotId, 'export', saves.exportSlot(slotId, 'json'), (text) => {
              engine.dispatch({ type: 'IMPORT_SAVE', raw: text, slotId, format: 'auto' });
            });
          } catch (err) {
            host.notify(reg.t('ui.saves.error', { msg: (err as Error).message }), true);
          }
        }, 'link-btn', !info.exists || !!info.error);

        addBtn(reg.t('ui.saves.import'), () => {
          showIoEditor(slotId, 'import', '', (text) => {
            try {
              engine.dispatch({ type: 'IMPORT_SAVE', raw: text, slotId, format: 'auto' });
              close();
            } catch (err) {
              host.notify(reg.t('ui.saves.error', { msg: (err as Error).message }), true);
            }
          });
        });

        card.appendChild(actions);
        list.appendChild(card);
      }

      body.appendChild(list);

      const ioWrap = document.createElement('div');
      ioWrap.className = 'io-wrap';
      body.appendChild(ioWrap);

      function showIoEditor(slotId: string, mode: 'export' | 'import', initial: string, onConfirm: (text: string) => void) {
        ioWrap.innerHTML = '';
        const title = document.createElement('p');
        title.className = 'io-title';
        title.textContent = mode === 'export' ? reg.t('ui.saves.export_title') : reg.t('ui.saves.import_title');
        ioWrap.appendChild(title);

        const area = document.createElement('textarea');
        area.className = 'io-area';
        area.value = initial;
        area.placeholder = reg.t('ui.saves.import_placeholder');
        ioWrap.appendChild(area);

        const btnRow = document.createElement('div');
        btnRow.className = 'slot-actions';
        btnRow.style.marginTop = '10px';

        if (mode === 'export') {
          const b64 = document.createElement('button');
          b64.type = 'button';
          b64.className = 'link-btn';
          b64.textContent = reg.t('ui.saves.export_base64');
          b64.addEventListener('click', () => {
            try {
              area.value = saves.exportSlot(slotId, 'base64');
              area.select();
            } catch (err) {
              host.notify(reg.t('ui.saves.error', { msg: (err as Error).message }), true);
            }
          });
          btnRow.appendChild(b64);
          area.readOnly = true;
          area.select();
        } else {
          const ok = document.createElement('button');
          ok.type = 'button';
          ok.className = 'solid-btn';
          ok.textContent = reg.t('ui.menu.confirm');
          ok.addEventListener('click', () => onConfirm(area.value));
          btnRow.appendChild(ok);
          area.focus();
        }

        ioWrap.appendChild(btnRow);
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
    const render = () => {
      const cur = settings.get();
      body.innerHTML = '';
      const head = document.createElement('div');
      head.className = 'modal-head';
      head.innerHTML = `<h2>${escapeHtml(reg.t('ui.settings.title'))}</h2>`;
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'link-btn';
      closeBtn.textContent = reg.t('ui.menu.close');
      closeBtn.addEventListener('click', close);
      head.appendChild(closeBtn);
      body.appendChild(head);

      const row = (label: string, key: keyof GameSettings, opts: Array<[string, string]>) => {
        const div = document.createElement('div');
        div.className = 'setting-row';
        const lab = document.createElement('div');
        lab.className = 'setting-label';
        lab.textContent = label;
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
            settings.update({ [key]: val } as Partial<GameSettings>);
            render();
          });
          seg.appendChild(b);
        }
        div.appendChild(lab);
        div.appendChild(seg);
        body.appendChild(div);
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
      row(reg.t('ui.settings.theme'), 'theme', [['night', reg.t('ui.settings.theme_night')]]);
    };
    render();
  });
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
