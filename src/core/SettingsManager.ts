import type { StorageAdapter } from './SaveManager';

export interface GameSettings {
  fontSize: 'small' | 'medium' | 'large' | 'xlarge';
  textSpeed: 'instant' | 'normal' | 'slow';
  motion: boolean;
  sound: boolean;
  theme: 'night' | 'day';
}

export const DEFAULT_SETTINGS: GameSettings = {
  fontSize: 'medium',
  textSpeed: 'normal',
  motion: true,
  sound: false,
  theme: 'night',
};

type SettingsListener = (settings: GameSettings) => void;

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
      return { ...DEFAULT_SETTINGS, ...parsed };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  get(): GameSettings {
    return { ...this.settings };
  }

  update(patch: Partial<GameSettings>): GameSettings {
    this.settings = { ...this.settings, ...patch };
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
