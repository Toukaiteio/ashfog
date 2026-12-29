/**
 * 外部音效管理器（严格使用 HTMLAudioElement 播放外部音频文件）。
 * - 严禁 Web Audio API（不使用 AudioContext / Oscillator / 白噪声合成）
 * - 音频文件统一来自 public/audio/sfx/（构建后对应 /audio/sfx/）
 * - 缺文件 404、解码失败、浏览器自动播放策略拦截一律静默吞掉，不抛异常、不阻塞游戏交互
 * - 静音状态通过注入的 Storage 持久化（由 main.ts 在浏览器环境注入 localStorage 与 Audio 工厂）
 */

export type SoundSlot =
  | 'ui_hover'
  | 'ui_click'
  | 'card_reveal'
  | 'magic_cast'
  | 'item_pickup'
  | 'combat_hit'
  | 'toast_unlock';

/** 集中管理音频路径与后缀，后续替换扩展名只需改此处 */
export const SFX_EXT = '.mp3';
export const SFX_PATHS: Record<SoundSlot, string> = {
  ui_hover: `/audio/sfx/ui_hover${SFX_EXT}`,
  ui_click: `/audio/sfx/ui_click${SFX_EXT}`,
  card_reveal: `/audio/sfx/card_reveal${SFX_EXT}`,
  magic_cast: `/audio/sfx/magic_cast${SFX_EXT}`,
  item_pickup: `/audio/sfx/item_pickup${SFX_EXT}`,
  combat_hit: `/audio/sfx/combat_hit${SFX_EXT}`,
  toast_unlock: `/audio/sfx/toast_unlock${SFX_EXT}`,
};

export interface AudioHandle {
  currentTime: number;
  preload?: string;
  volume?: number;
  play(): Promise<void> | void;
  pause(): void;
  addEventListener(type: string, listener: () => void, options?: unknown): void;
}

export type AudioFactory = (src: string) => AudioHandle;

export interface MuteStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const SFX_MUTE_STORAGE_KEY = 'ashfog:sfx_muted';
const MIN_INTERVAL_MS = 80;

export class SoundManager {
  private muted = false;
  private bgmVolume = 0.6;
  private sfxVolume = 0.8;
  private lastPlayedAt: Record<string, number> = {};
  private readonly pool: Partial<Record<SoundSlot, AudioHandle>> = {};
  private combatPlaybackActive = false;
  private readonly pendingCombatRewards = new Set<'item_pickup' | 'toast_unlock'>();

  constructor(
    private readonly deps?: {
      storage?: MuteStorage;
      createAudio?: AudioFactory;
    },
  ) {
    try {
      this.muted = deps?.storage?.getItem(SFX_MUTE_STORAGE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      this.deps?.storage?.setItem(SFX_MUTE_STORAGE_KEY, muted ? '1' : '0');
    } catch {
      // storage 不可用时仅保留内存状态
    }
    if (muted) this.stopAll();
  }

  toggleMuted(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  getBgmVolume(): number {
    return Math.round(this.bgmVolume * 100);
  }

  setBgmVolume(percent: number): void {
    const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
    this.bgmVolume = clamped / 100;
  }

  getSfxVolume(): number {
    return Math.round(this.sfxVolume * 100);
  }

  setSfxVolume(percent: number): void {
    const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
    this.sfxVolume = clamped / 100;
    for (const a of Object.values(this.pool)) {
      if (a) a.volume = this.sfxVolume;
    }
  }

  /** 播放指定槽位的外部音频；任何环境异常均静默降级 */
  play(slot: SoundSlot): void {
    if (this.muted || this.sfxVolume <= 0) return;
    try {
      const url = SFX_PATHS[slot];
      if (!url || !this.deps?.createAudio) return;
      const now = Date.now();
      if (now - (this.lastPlayedAt[slot] ?? 0) < MIN_INTERVAL_MS) return;
      this.lastPlayedAt[slot] = now;

      let audio = this.pool[slot];
      if (!audio) {
        audio = this.deps.createAudio(url);
        audio.preload = 'auto';
        audio.addEventListener('error', () => {}, { passive: true });
        this.pool[slot] = audio;
      }
      audio.volume = this.sfxVolume;
      audio.currentTime = 0;
      const p = audio.play();
      if (p && typeof (p as Promise<void>).catch === 'function') (p as Promise<void>).catch(() => {});
    } catch {
      // 静默降级：绝不向游戏主流程抛出
    }
  }

  private stopAll(): void {
    for (const a of Object.values(this.pool)) {
      try {
        a?.pause();
      } catch {
        // ignore
      }
    }
  }

  asLegacySoundPlayer(): { play(cue: 'ui.click' | 'ui.confirm' | 'ui.danger' | 'ui.relic'): void } {
    return {
      play: (cue) => {
        if (cue === 'ui.click') this.play('ui_click');
        else if (cue === 'ui.confirm') this.play('item_pickup');
        else this.play('combat_hit');
      },
    };
  }

  private rewardSound(slot: 'item_pickup' | 'toast_unlock'): void {
    if (this.combatPlaybackActive) this.pendingCombatRewards.add(slot);
    else this.play(slot);
  }

  private setCombatPlaybackActive(active: boolean, cancelled = false): void {
    if (cancelled) this.pendingCombatRewards.clear();
    if (this.combatPlaybackActive === active) return;
    this.combatPlaybackActive = active;
    if (active) return;

    // 取消/离开战斗时停止命中与施法尾音，不保留可在标题页重播的战斗音效。
    for (const slot of ['combat_hit', 'magic_cast'] as const) {
      try {
        const audio = this.pool[slot];
        audio?.pause();
        if (audio) audio.currentTime = 0;
      } catch {
        // 与普通播放一致，音频环境异常不影响流程
      }
    }
    const rewards = [...this.pendingCombatRewards];
    this.pendingCombatRewards.clear();
    for (const slot of rewards) this.play(slot);
  }

  bindBus(bus: import('../EventBus').EventBus): void {
    bus.on('COMBAT_PLAYBACK_CHANGED', ({ active, cancelled }) => this.setCombatPlaybackActive(active, cancelled));
    bus.on('COMBAT_PLAYBACK_CUE', ({ sounds }) => {
      if (!this.combatPlaybackActive) return;
      for (const slot of new Set(sounds)) this.play(slot);
    });
    bus.on('ACHIEVEMENT_UNLOCKED', () => this.rewardSound('toast_unlock'));
    bus.on('CODEX_UPDATED', () => this.rewardSound('toast_unlock'));
    bus.on('RECIPE_UNLOCKED', () => this.rewardSound('toast_unlock'));
    bus.on('ITEM_ADDED', () => this.rewardSound('item_pickup'));
    bus.on('CARD_REVEALED', () => this.play('card_reveal'));
    bus.on('CARD_TOGGLED', () => this.play('card_reveal'));
    bus.on('MAGIC_CAST', () => {
      if (!this.combatPlaybackActive) this.play('magic_cast');
    });
    bus.on('COMBAT_TURN', (payload) => {
      if (this.combatPlaybackActive) return;
      const lines = payload?.log ?? [];
      if (lines.some((l) => typeof l === 'string' && /伤害|砸|炸开/.test(l))) this.play('combat_hit');
    });
    bus.on('COMBAT_FEEDBACK', (payload) => {
      if (!this.combatPlaybackActive && payload?.sound) this.play(payload.sound);
    });
  }
}
