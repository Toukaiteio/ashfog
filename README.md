# 灰雾纪元 ASHFOG

纯文字开放世界 RPG —— 可扩展核心框架 + 主页面 + 序章导入流程。

技术栈：Vite + TypeScript（零 UI 框架纯 DOM 表现层）+ Zod 严格校验 + Vitest。

## 运行

```bash
npm install
npm run dev      # 本地开发
npm test         # 15 项核心/端到端/约束自检
npm run build    # tsc --noEmit + 生产构建
```

## 剧情管理

- [剧情情绪曲线](docs/story-emotion-curve.html)：在浏览器中打开，查看主线、关系分支、地区偶遇和节日的情绪走向；绘图库首次加载需要联网。
- [评分与节奏评估](docs/STORY_EMOTION_REVIEW.md)、[评分数据](docs/story-emotion-data.json)：剧情修改后人工重评，再运行 `npm run docs:emotion` 校验正文定位并同步报告与曲线。更新工具需要 Python 3 和 Node.js。
- [当前主线设计](docs/MAIN_STORY.md)。
- [污染机制说明](docs/CORRUPTION_REVIEW.md)：环境暴露、身体症状、庇护恢复、存档兼容与旧探索卡清理范围。
- [道路探索设计与实现](docs/ROAD_EXPLORATION.md)：固定道路地点、分段寻路、魔物、回收与修灯、动作进度及存档恢复。

## 三层边界

- `src/core/`：纯 TS 逻辑层（不引用 `ui/`、`content/`，不接触 DOM）。`GameEngine` 组装 `EventBus`、`CommandBus`、`StateStore`、`EffectDispatcher`、`TriggerSystem`、`SaveManager`、`SettingsManager`、`RNG`。
- `src/content/`：纯数据层。启动时通过 `import.meta.glob(..., { eager: true })` **自动发现并注册** `stats/ items/ tags/ prologue/ nodes/ triggers/ locales/`，并经 Zod + `validateContentIntegrity()` 双重校验。
- `src/ui/`：表现层。只调用 `engine.dispatch(Command)`，只订阅 `StateStore` / `EventBus` 渲染。`LogRenderer` 监听 `TEXT_RENDER_REQUEST` 做打字机与补全；监听 `FEEDBACK_SHAKE / FEEDBACK_FLASH / FEEDBACK_POP` 做纯色微反馈。

## 如何扩展（只改/加一个文件）

1. **新增异世界事件节点**
   - 新建 `src/content/nodes/my_event.ts`（`export default EventNode`），用 `gotoNode` 效果与其他节点互相链接。
   - 在 `src/content/locales/zh-CN.json` 添加 `titleKey` / `textKeys` / `labelKey` 对应文本。
   - 无需改注册表、无需改核心代码。
2. **新增一种资源 / 道具**
   - 新建 `src/content/items/silver_powder.ts`（`ItemDef`），在 `zh-CN.json` 写名字与描述。
   - 需要作为初始物资：在 `src/content/config/initialLoadout.ts` 加一行 `silver_powder: 1`。
   - 之后任意条件 `{ hasItem: 'silver_powder', count: 2 }` 与效果 `{ type: 'addItem', itemId: 'silver_powder', count: 1 }` 即刻可用，行囊栏自动渲染。
3. **新增一种触发词条（Tag）或被动机制**
   - 词条本身：新建 `src/content/tags/ash_touched.ts`（`TagDef`）+ `zh-CN.json` 文案。
   - 词条被动（如“每当推进时间扣血”或“生命低于 30 自动触发”）：在 `src/content/triggers/ash_touched_tick.ts` 新建 `TriggerDef`（声明 `on` 事件、`condition`、`effects`、`once`）。完全由事件总线与触发器驱动，不改 `GameEngine`。
4. **新增核心属性**
   - 新建 `src/content/stats/sanity.ts`（`StatDef`，含 `min/max/initial/polarity/order`），侧边栏、效果求值、存档自动支持。

## 快捷键

- `1`–`9`：选择对应序号选项（打字中也会先补全当前段再执行）
- `Space` / `Enter`：打字中立即补全当前段及队列；点击日志区同样补全
- `Esc`：取消未完成的耗时选项，或关闭当前弹窗
