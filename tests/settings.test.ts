import { describe, expect, it } from 'vitest';
import { MemoryStorageAdapter } from '../src/core/SaveManager';
import { SettingsManager } from '../src/core/SettingsManager';

describe('界面动效设置', () => {
  it('兼容旧设置中的字符串 false，防止重开页面后动画重新开启', () => {
    const storage = new MemoryStorageAdapter();
    storage.setItem('settings:global', JSON.stringify({ motion: 'false', sound: 'false' }));
    const settings = new SettingsManager(storage);
    expect(settings.get()).toMatchObject({ motion: false, sound: false });
    settings.update({ textSpeed: 'instant' });
    expect(JSON.parse(storage.getItem('settings:global')!)).toMatchObject({ motion: false, sound: false });
  });

  it('通知订阅者并持久保存布尔开关，其他设置更新不改变开关', () => {
    const storage = new MemoryStorageAdapter();
    const settings = new SettingsManager(storage);
    const values: boolean[] = [];
    settings.subscribe(next => values.push(next.motion));
    settings.update({ motion: false });
    settings.update({ fontSize: 'large' });
    expect(values).toEqual([false, false]);
    expect(new SettingsManager(storage).get().motion).toBe(false);
    settings.update({ motion: true });
    expect(values).toEqual([false, false, true]);
  });
});
