import '../../src/ui/styles/index.css';
import { createContentRegistry } from '../../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager, SettingsManager } from '../../src/core';
import { NullSoundPlayer } from '../../src/core/SettingsManager';
import { createLockedHudMap } from '../../src/core/defaults';
import { App } from '../../src/ui/App';

// 用独立内存存档验证真实 UI，避免覆盖正常游戏进度。
const reg = createContentRegistry('zh-CN');
const params = new URLSearchParams(location.search);
const storage = new MemoryStorageAdapter();
const saves = new SaveManager(storage, reg);
const settings = new SettingsManager(storage);
settings.update({ textSpeed: params.get('speed') === 'normal' ? 'normal' : 'instant', motion: params.get('motion') !== 'off', sound: false });
const engine = new GameEngine(reg, saves);
engine.setAutoSave(false);
engine.start();
new App(document.getElementById('app')!, engine, settings, new NullSoundPlayer()).mount();
engine.dispatch({ type: 'NEW_GAME', seed: 33 });

function reloadSave(): void {
  saves.save('manual_1', engine.store.getState());
  engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
}

function showScene(scene: string): void {
  const prologue = scene === 'morning' || scene === 'eruption';
  const nodeId = scene === 'morning' ? 'prologue_day2_morning'
    : scene === 'eruption' ? 'prologue_day2_disaster' : 'dorm_hall';
  engine.store.mutate((s) => {
    s.phase = prologue ? 'prologue' : 'world';
    s.locationId = nodeId;
    s.player.flags.prologue_completed = !prologue;
    s.player.flags.campus_restored = scene === 'restored';
    s.visitedNodes = ['prologue_dorm_meet', 'dorm_hub'];
    delete s.pendingChoiceText;
    s.npcs.noah.met = true;
    s.npcs.noah.status = prologue ? 'normal' : 'coma';
    s.noahCorruption = 40;
    s.time = prologue ? 1950 : 4 * 1440 + 12 * 60;
    s.unlockedHud = prologue ? { ...createLockedHudMap(), map: true }
      : Object.fromEntries(Object.keys(createLockedHudMap()).map((key) => [key, true])) as typeof s.unlockedHud;
    s.dormLampFuelHours = 24;
  });
  engine.effects.dispatch([{ type: 'gotoNode', nodeId }]);
  if (scene !== 'eruption') reloadSave();
}

document.querySelectorAll<HTMLButtonElement>('[data-scene]').forEach((button) => {
  button.addEventListener('click', () => showScene(button.dataset.scene!));
});
document.getElementById('review-reload')!.addEventListener('click', reloadSave);
document.getElementById('review-load')!.addEventListener('click', () => engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' }));
const initialScene = params.get('scene') ?? 'morning';
if (initialScene === 'eruption') showScene('morning');
showScene(initialScene);
