import './ui/styles/index.css';
import { createContentRegistry } from './content';
import {
  GameEngine,
  LocalStorageAdapter,
  SaveManager,
  SettingsManager,
} from './core';
import { App } from './ui/App';
import { primeRefreshRateDetection } from './ui/LogRenderer';
import { SoundManager } from './core/audio/SoundManager';

const storage = new LocalStorageAdapter('ashfog');
const reg = createContentRegistry('zh-CN');
const saves = new SaveManager(storage, reg);
const settings = new SettingsManager(storage);
const soundManager = new SoundManager({
  storage: globalThis.localStorage,
  createAudio: (src) => new Audio(src),
});
const sound = soundManager.asLegacySoundPlayer();

const engine = new GameEngine(reg, saves);
engine.start();
soundManager.bindBus(engine.bus);

const root = document.getElementById('app');
if (!root) throw new Error('找不到挂载点 #app');

const app = new App(root, engine, settings, sound, soundManager, storage);
app.mount();
primeRefreshRateDetection();

// 暴露调试句柄，方便开发期在控制台验证 EventBus / Command / 存档
Object.assign(window, { __ASHFOG__: { engine, app, settings, soundManager } });
