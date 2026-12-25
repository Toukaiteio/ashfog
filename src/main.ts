import './ui/styles.css';
import './ui/gameHud.css';
import './ui/mobile.css';
import { createContentRegistry } from './content';
import {
  GameEngine,
  LocalStorageAdapter,
  NullSoundPlayer,
  SaveManager,
  SettingsManager,
} from './core';
import { App } from './ui/App';
import { primeRefreshRateDetection } from './ui/LogRenderer';

const storage = new LocalStorageAdapter('ashfog');
const reg = createContentRegistry('zh-CN');
const saves = new SaveManager(storage, reg);
const settings = new SettingsManager(storage);
const sound = new NullSoundPlayer();

const engine = new GameEngine(reg, saves);
engine.start();

const root = document.getElementById('app');
if (!root) throw new Error('找不到挂载点 #app');

const app = new App(root, engine, settings, sound);
app.mount();
primeRefreshRateDetection();

// 暴露调试句柄，方便开发期在控制台验证 EventBus / Command / 存档
Object.assign(window, { __ASHFOG__: { engine, app, settings } });
