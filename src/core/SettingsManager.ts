import type { StorageAdapter } from './SaveManager';

export interface GameSettings {
  fontSize: 'small' | 'medium' | 'large' | 'xlarge';
  textSpeed: 'instant' | 'normal' | 'slow';
  motion: boolean;
  sound: boolean;
  bgmVolume: number;
  sfxVolume: number;
  theme: 'night' | 'day';
  mobileHudCollapsed: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  fontSize: 'medium',
  textSpeed: 'normal',
  motion: true,
  sound: false,
  bgmVolume: 60,
  sfxVolume: 80,
  theme: 'night',
  mobileHudCollapsed: false,
};

type SettingsListener = (settings: GameSettings) => void;

/** 兼容旧版设置按钮将布尔值存成字符串的情况。 */
function booleanSetting(value: unknown, fallback: boolean): boolean {
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  return fallback;
}

export class SettingsManager {
  private settings: GameSettings;
  private listeners = new Set<SettingsListener>();
  private readonly key = 'settings:global';

  constructor(private readonly storage: StorageAdapter) {
    this.settings = this.loadInitial();
  }

  private loadInitial(): GameSettings {
    try {
      const raw = this.storage.getItem(this.key);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw) as Partial<GameSettings>;
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        motion: booleanSetting(parsed.motion, DEFAULT_SETTINGS.motion),
        sound: booleanSetting(parsed.sound, DEFAULT_SETTINGS.sound),
        mobileHudCollapsed: booleanSetting(parsed.mobileHudCollapsed, DEFAULT_SETTINGS.mobileHudCollapsed),
      };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  get(): GameSettings {
    return { ...this.settings };
  }

  update(patch: Partial<GameSettings>): GameSettings {
    const next = { ...this.settings, ...patch };
    next.bgmVolume = Math.max(0, Math.min(100, Math.round(Number(next.bgmVolume) || 0)));
    next.sfxVolume = Math.max(0, Math.min(100, Math.round(Number(next.sfxVolume) || 0)));
    this.settings = next;
    this.storage.setItem(this.key, JSON.stringify(this.settings));
    for (const fn of [...this.listeners]) fn(this.get());
    return this.get();
  }

  subscribe(listener: SettingsListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

/** 音效占位接口：预留音效引擎挂载点（WebAudio / Howler 等），默认实现静默。 */
export interface SoundPlayer {
  play(cue: 'ui.click' | 'ui.confirm' | 'ui.danger' | 'ui.relic'): void;
}

export class NullSoundPlayer implements SoundPlayer {
  play(_cue: 'ui.click' | 'ui.confirm' | 'ui.danger' | 'ui.relic'): void {
    // 预留占位：未来接入音频资源后在此实现
  }
}
