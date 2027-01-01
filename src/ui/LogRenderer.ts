import type { LogEntry, StoryReadingProgress } from '../core/types';
import type { RichTextToken } from '../core/text/richTextParser';
import {
  countVisibleChars,
  parseRichText,
  sliceTokensByVisibleCount,
} from '../core/text/richTextParser';

/** 由上层注入：判定 entity Token 是否可交互（即词条已注册） */
export interface RichTokenRenderContext {
  isInteractive: (token: Extract<RichTextToken, { kind: 'entity' }>) => boolean;
  /** 旧存档等未写入 richText 的日志在渲染时按注册表补全特殊名标注 */
  annotateTokens?: (tokens: RichTextToken[]) => RichTextToken[];
}

interface RenderItem {
  entry: LogEntry;
  el: HTMLElement;
  mounted: boolean;
  done: boolean;
  tokens: RichTextToken[];
  plainText: string;
  visibleTotal: number;
  restored: boolean;
  resumeChars: number;
}

export type TextPresentationMode = 'typing' | 'complete' | 'restore';

interface Step {
  chars: number;
  delayMs: number;
}

type TypingSpeed = 'normal' | 'slow';


let detectedFrameMs = 1000 / 60;
let probeStarted = false;

/** 页面启动后后台静默测量屏幕刷新周期（不阻塞任何 UI），供打字机第一字起就对齐真实屏幕刷新节拍 */
export function primeRefreshRateDetection(): void {
  if (probeStarted || typeof requestAnimationFrame !== 'function') return;
  probeStarted = true;
  const samples: number[] = [];
  let last = 0;
  const tick = (now: number) => {
    if (last > 0) {
      const dt = now - last;
      // 连续稳定帧之间间隔一致：过滤掉嵌套 rAF 或后台切回产生的异常短间隔
      if (dt >= 5 && dt <= 50) samples.push(dt);
    }
    last = now;
    if (samples.length >= 24) {
      detectedFrameMs = measureFrameBudget(samples);
      return;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** 目标单字间隔（ms）：60Hz 屏量化为 1 帧（16.67ms），120Hz 屏量化为 2 帧（16.67ms），144Hz 屏量化为 3 帧（20.8ms） */
const TARGET_CHAR_MS: Record<TypingSpeed, number> = {
  normal: 20,
  slow: 38,
};

/** 标点停顿以「额外帧数」计，保证停顿后的恢复点也严格落在屏幕刷新帧上（不产生拍频） */
const SENTENCE_EXTRA_FRAMES = 4; // 句末停 4 帧（短暂呼吸）

/** 段与段之间的换气间隔（ms）：保留清晰的段间停顿 */
const PARA_GAP_MS: Record<TypingSpeed, number> = {
  normal: 160,
  slow: 230,
};

/** 跨场景历史归档上限：仅在存档加载/回放路径生效，当前场景段落永不裁切 */
const SCENE_HISTORY_KEEP = 10;

const PUNCT_SENTENCE = new Set(['。', '！', '？', '!', '?']);
// 段内逗号、顿号、冒号、分号全部零额外停顿（流式匀速出字，绝不隔几个字卡一下）；只有句末标点保留停顿
const PUNCT_HOLD = new Set(['…', '—']);
const TRAILING_CLOSERS = new Set(['」', '』', '"', '”', '）', ')']);

/**
 * 测量屏幕真实刷新周期（ms）：取若干帧间隔的中位数，消除首次加载抖动。
 * 打字机所有步进间隔都取 frameMs 的整数倍，确保每次出字都严格落在屏幕刷新节拍上，
 * 从根上消除「间隔 20ms 但屏幕 16.7ms 刷新」导致的隔几个字就卡一下/跳两个字的拍频现象。
 */
export function measureFrameBudget(samples?: number[]): number {
  if (samples && samples.length >= 4) {
    const valid = samples.filter((v) => v >= 4 && v <= 50);
    if (valid.length >= 4) {
      // 按 0.5ms 桶聚合取出现频率最高的桶（众数桶），不受偶发重复回调或掉帧尖峰影响
      const buckets = new Map<number, number>();
      for (const v of valid) {
        const b = Math.round(v * 2) / 2;
        buckets.set(b, (buckets.get(b) ?? 0) + 1);
      }
      let bestBucket = 1000 / 60;
      let bestCount = -1;
      for (const [b, count] of buckets) {
        if (count > bestCount || (count === bestCount && b > bestBucket)) {
          bestCount = count;
          bestBucket = b;
        }
      }
      // 取该桶附近样本均值作为精确帧周期
      const near = valid.filter((v) => Math.abs(v - bestBucket) <= 0.6);
      const avg = near.reduce((a, b) => a + b, 0) / near.length;
      // 对齐到标准刷新周期档位（60Hz / 120Hz / 144Hz 等），防止细微误差累积成拍频
      const standardRates = [1000 / 144, 1000 / 120, 1000 / 90, 1000 / 75, 1000 / 60, 1000 / 30];
      for (const std of standardRates) {
        if (Math.abs(avg - std) < std * 0.06) return std;
      }
      return avg;
    }
  }
  return 1000 / 60;
}

/**
 * 预计算逐字步进计划（入参必须是已去掉标记的纯可见文本）：
 * - frameMs 为屏幕帧周期（默认 16.667ms），单字间隔严格量化为 frameMs 的整数倍（普通字每字间隔恒定，绝不忽快忽慢）
 * - 顿号、冒号零额外停顿；逗号/分号只多 1 帧；句号/问号/叹号停顿放在后引号之后，只停整帧整数倍
 * - 成对「——」「……」作为一个整体同时出现
 */
export function buildTypePlan(text: string, speed: TypingSpeed, frameMs = 1000 / 60): Step[] {
  const steps: Step[] = [];
  const frame = Math.max(6, frameMs);
  const targetCharMs = TARGET_CHAR_MS[speed];
  // 计算 1 个字占几帧：四舍五入到最近的整数帧（60Hz -> 1 帧，120Hz -> 2 帧，144Hz -> 3 帧）
  const charFrames = Math.max(1, Math.round(targetCharMs / frame));
  const charMs = charFrames * frame;

  const displayUnits: number[] = []; // 每个显示单元出多少个字符
  const pauseAfterUnitFrames: number[] = []; // 该显示单元之后额外等待几帧

  const len = text.length;
  let k = 0;
  while (k < len) {
    const c = text[k];
    if (PUNCT_HOLD.has(c) && text[k + 1] === c) {
      let end = k + 2;
      while (end < len && TRAILING_CLOSERS.has(text[end])) end++;
      displayUnits.push(end - k);
      pauseAfterUnitFrames.push(SENTENCE_EXTRA_FRAMES);
      k = end;
      continue;
    }

    let end = k + 1;
    let extraFrames = 0;
    if (PUNCT_SENTENCE.has(c)) {
      while (end < len && TRAILING_CLOSERS.has(text[end])) end++;
      extraFrames = SENTENCE_EXTRA_FRAMES;
    }
    displayUnits.push(end - k);
    pauseAfterUnitFrames.push(extraFrames);
    k = end;
  }

  // 首字无需久等：固定 1 帧内出第一个字；后续每一步的间隔 = charMs + 上一步的额外停顿帧
  let prevExtraFrames = 0;
  for (let u = 0; u < displayUnits.length; u++) {
    const delayMs = u === 0 ? charMs : charMs + prevExtraFrames * frame;
    steps.push({ chars: displayUnits[u], delayMs });
    prevExtraFrames = pauseAfterUnitFrames[u];
  }

  // 把实际使用的帧周期挂到数组非索引属性上不方便，直接返回标准数组（调用方使用 steps[i].delayMs）
  return steps;
}

/**
 * 日志与打字机渲染器（纯表现层，支持 RichText Token 打字）：
 * - 基于解析后的 Token[] 按总可见字符数推进；进度落在 entity 内部时只截断该 Token 的文本填进固定 <span>，
 *   全程不会输出 [[、|、]] 等任何标记符号
 * - 每个 Token 对应固定 DOM 节点槽位（只改 textContent、不重建节点），打字途中悬停已打出的词条不会断 hover
 * - rAF 时间轴驱动；不播放段落位移动画、锁定段落占位高度；Space / Enter / 点击非词条区补全
 */
export class LogRenderer {
  private renderedSeq = 0;
  private queue: RenderItem[] = [];
  private pushScheduled = false;
  private rafId: number | null = null;

  private speed: 'instant' | 'normal' | 'slow' = 'normal';
  private notifiedBatch = true;

  private active: RenderItem | null = null;
  private steps: Step[] = [];
  private stepIndex = 0;
  private cursor = 0;
  /** 当前段落从第 1 个字开始累计的真实时间轴位置（ms） */
  private activeTimeMs = 0;
  private lastLoopAt = 0;
  private frameMs = detectedFrameMs;
  /** 增量渲染游标：当前已写到第几个 Token、该 Token 内已写多少字符（打字中避免遍历全量 Token 与 sliceTokens） */
  /** 缓存的可视滚动容器（避免每帧 getComputedStyle） */
  private cachedScroller: HTMLElement | null = null;
  private lastScrollCheckAt = 0;
  private nextStepAtMs = 0;
  private paraGapUntil = 0;
  private paused = false;
  private pausedAtMs = 0;

  private readonly onContainerClick = (ev: MouseEvent): void => {
    if (consumeEntityClickSuppression(ev)) return;
    this.completeAll();
  };

  constructor(
    private readonly container: HTMLElement,
    private readonly callbacks?: {
      onSettled?: () => void;
      onEntryStart?: () => void;
      /** 仅在正文真正显示后通知；预挂载占位和测量高度不触发。 */
      onEntryProgress?: (entry: LogEntry, visibleCount: number, mode: TextPresentationMode) => void;
      decorateEntry?: (el: HTMLElement, entry: LogEntry) => void;
      onScroll?: () => void;
    },
    private readonly richContext?: RichTokenRenderContext,
  ) {
    this.container.addEventListener('click', this.onContainerClick);
  }

  dispose(): void {
    this.clearScheduler();
    this.queue = [];
    this.active = null;
    this.container.removeEventListener('click', this.onContainerClick);
  }

  configure(opts: { speed: 'instant' | 'normal' | 'slow'; motion: boolean }): void {
    const prevSpeed = this.speed;
    this.speed = opts.speed;

    if (this.active && prevSpeed !== this.speed) {
      if (this.speed === 'instant') {
        this.completeAll();
      } else {
        const rest = this.active.plainText.slice(this.cursor);
        this.steps = buildTypePlan(rest, this.speed, this.frameMs);
        this.stepIndex = 0;
        this.paraGapUntil = 0;
        this.activeTimeMs = 0;
        this.nextStepAtMs = this.steps[0]?.delayMs ?? 0;
      }
    }
  }

  get activeKey(): string | undefined {
    return this.active?.entry.key;
  }

  readingStartId(): string | undefined {
    return this.queue[0]?.entry.id;
  }

  readingProgress(): Pick<StoryReadingProgress, 'entryId' | 'visibleChars'> | undefined {
    const item = this.active ?? this.queue.find((entry) => !entry.done) ?? this.queue.at(-1);
    if (!item) return undefined;
    return {
      entryId: item.entry.id,
      visibleChars: item.done ? item.visibleTotal : item === this.active ? this.cursor : item.resumeChars,
    };
  }

  /** 已读部分直接恢复，当前段从保存的字继续，未读段落仍能首次触发演出。 */
  restoreReading(log: readonly LogEntry[], progress?: StoryReadingProgress): void {
    this.clearScheduler();
    this.container.innerHTML = '';
    this.queue = [];
    this.active = null;
    this.paraGapUntil = 0;
    this.paused = false;
    this.notifiedBatch = false;
    this.renderedSeq = log.at(-1)?.seq ?? 0;
    const found = progress ? log.findIndex((entry) => entry.id === progress.entryId) : -1;
    const cursorIndex = found >= 0 ? found : 0;
    for (const [index, entry] of log.entries()) {
      const item = this.createItem(entry, false);
      this.queue.push(item);
      const count = index < cursorIndex ? item.visibleTotal
        : index === cursorIndex && found >= 0 ? Math.min(progress!.visibleChars, item.visibleTotal) : 0;
      if (count >= item.visibleTotal) {
        item.restored = true;
        this.mountFull(item);
      } else if (index === cursorIndex) {
        item.resumeChars = count;
        this.mountPlaceholder(item);
        this.paintTokens(item, count);
        if (count > 0) this.callbacks?.onEntryProgress?.(entry, count, 'restore');
      }
    }
    this.ensureLookahead();
    this.resetScrollToTop();
    if (this.speed === 'instant') this.completeAll();
    else if (this.isTyping()) this.scheduleLoop();
    else this.notifySettled();
  }

  reset(log: readonly LogEntry[], replay = false, historyKeep = SCENE_HISTORY_KEEP): void {
    this.clearScheduler();
    this.container.innerHTML = '';
    this.queue = [];
    this.active = null;
    this.paraGapUntil = 0;
    this.notifiedBatch = false;

    if (!replay || log.length === 0) {
      // 只归档跨场景历史，当前场景正文完整保留在滚动区内可随时回看
      const initial = log.slice(-historyKeep);
      for (const entry of initial) {
        const item = this.createItem(entry, true, true);
        this.queue.push(item);
        this.mountFull(item);
      }
      this.renderedSeq = log[log.length - 1]?.seq ?? 0;
      this.resetScrollToTop();
      this.notifySettled();
      return;
    }

    const replayEntries = log.slice(-8);
    this.renderedSeq = replayEntries[replayEntries.length - 1]?.seq ?? 0;
    for (const entry of replayEntries) {
      this.queue.push(this.createItem(entry, false, true));
    }
    this.ensureLookahead();
    this.notifiedBatch = false;
    this.scheduleLoop();
  }

  push(entry: LogEntry): void {
    if (entry.seq <= this.renderedSeq) return;
    this.renderedSeq = entry.seq;

    const item = this.createItem(entry, false);
    this.queue.push(item);

    if (this.speed === 'instant') {
      this.notifiedBatch = false;
      for (const it of this.queue) {
        if (!it.done) this.mountFull(it);
      }
      this.active = null;
      this.scrollToEndIfOverflow();
      this.scheduleInstantSettle();
      return;
    }

    this.ensureLookahead();
    this.notifiedBatch = false;

    if (!this.pushScheduled) {
      this.pushScheduled = true;
      queueMicrotask(() => {
        this.pushScheduled = false;
        if (this.speed === 'instant') this.completeAll();
      });
    }
    this.scheduleLoop();
  }

  /**
   * 进入新节点前调用：清空上一场景的全部正文（150ms 干脆淡出由外层场景切换衔接），
   * 滚动复位到顶部，保证玩家始终从新场景标题与第一段开始阅读。
   */
  prepareNewNode(): void {
    this.clearScheduler();
    for (const it of this.queue) it.el.remove();
    this.queue = [];
    this.active = null;
    this.paraGapUntil = 0;
    this.resetScrollToTop();
  }

  completeAll(): void {
    this.paused = false;
    this.clearScheduler();
    this.pushScheduled = false;
    for (const it of this.queue) {
      if (!it.done) this.mountFull(it);
    }
    this.active = null;
    this.paraGapUntil = 0;
    this.scrollToEndIfOverflow();
    this.notifySettled();
  }

  isTyping(): boolean {
    return this.active !== null || this.queue.some((it) => !it.done);
  }

  /** 黑幕等转场期间暂停打字推进；已推送的条目保留在队列中，恢复后继续逐字显示 */
  pause(): void {
    if (this.paused) return;
    this.paused = true;
    this.pausedAtMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.clearScheduler();
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this.paraGapUntil > 0) this.paraGapUntil += Math.max(0, now - this.pausedAtMs);
    this.lastLoopAt = 0;
    if (this.speed === 'instant') {
      this.completeAll();
      return;
    }
    if (this.isTyping() || this.paraGapUntil > 0) this.scheduleLoop();
    else this.notifySettled();
  }

  /* ================= 内部实现 ================= */

  private scheduleInstantSettle(): void {
    if (this.pushScheduled) return;
    this.pushScheduled = true;
    queueMicrotask(() => {
      this.pushScheduled = false;
      this.scrollToEndIfOverflow();
      if (!this.isTyping()) this.notifySettled();
    });
  }

  private scheduleLoop(): void {
    if (this.rafId !== null) return;
    this.rafId = requestAnimationFrame((now) => {
      this.rafId = null;
      this.loop(now);
    });
  }

  private loop(now: number): void {
    if (this.paused) return;
    if (this.speed === 'instant') {
      this.completeAll();
      return;
    }

    if (this.paraGapUntil > 0) {
      if (now < this.paraGapUntil) {
        this.lastLoopAt = now;
        this.scheduleLoop();
        return;
      }
      this.paraGapUntil = 0;
      // 段落换气刚结束时，以当前帧时间作为新段起点，避免补吐
      this.lastLoopAt = now;
    }

    if (!this.active) {
      const next = this.queue.find((it) => !it.done);
      if (!next) {
        this.lastLoopAt = now;
        this.notifySettled();
        return;
      }
      this.beginItem(next, now);
      this.lastLoopAt = now;
      this.scheduleLoop();
      return;
    }

    const item = this.active!;
    // 用本帧真实经过时间累加（限制最大单帧补偿 80ms，短暂掉帧后平滑追回不猛吐）
    const dt = Math.max(0, Math.min(80, now - (this.lastLoopAt || now)));
    this.lastLoopAt = now;
    this.activeTimeMs += dt;

    let advanced = false;
    while (this.stepIndex < this.steps.length && this.activeTimeMs >= this.nextStepAtMs - 0.5) {
      this.cursor = Math.min(item.visibleTotal, this.cursor + this.steps[this.stepIndex].chars);
      this.stepIndex++;
      advanced = true;
      if (this.stepIndex < this.steps.length) {
        this.nextStepAtMs += this.steps[this.stepIndex].delayMs;
      }
    }

    if (advanced) {
      // 纯增量字符追加：打字中途只改当前末尾文本节点内容，不做全量 slice/遍历，不触发重排
      this.appendTokensTo(item, this.cursor);
      this.callbacks?.onEntryProgress?.(item.entry, this.cursor, item.restored ? 'restore' : 'typing');
      // 视口跟随降频到每 120ms 检查一次，避免每帧读写 DOM 布局（layout thrashing）
      if (now - this.lastScrollCheckAt > 120) {
        this.lastScrollCheckAt = now;
        this.keepActiveVisible();
      }
    }

    if (this.cursor >= item.visibleTotal) {
      item.done = true;
      item.el.classList.remove('is-typing');
      this.active = null;
      this.ensureLookahead();
      this.paraGapUntil = now + PARA_GAP_MS[this.speed];
    }

    this.scheduleLoop();
  }

  private beginItem(item: RenderItem, _now: number): void {
    this.active = item;
    if (!item.mounted) {
      this.mountPlaceholder(item);
    }
    this.paintTokens(item, item.resumeChars);
    item.el.classList.add('is-typing');
    this.cursor = item.resumeChars;
    this.callbacks?.onEntryStart?.();
    this.keepActiveVisible(true);
    this.lastScrollCheckAt = performance.now();
    this.cachedScroller = null;

    this.frameMs = detectedFrameMs;
    this.steps = buildTypePlan(item.plainText.slice(this.cursor), this.speed as TypingSpeed, this.frameMs);
    this.stepIndex = 0;
    this.activeTimeMs = 0;
    this.nextStepAtMs = this.steps[0]?.delayMs ?? this.frameMs;
  }

  /** 预挂载「当前段 + 下一段」占位，使段切换时只是往已有占位里填字，高度零突变 */
  private ensureLookahead(): void {
    let pendingSeen = 0;
    for (const item of this.queue) {
      if (item.done) continue;
      if (!item.mounted) this.mountPlaceholder(item);
      pendingSeen++;
      if (pendingSeen >= 2) break;
    }
  }

  private mountPlaceholder(item: RenderItem): void {
    if (!item.el.parentNode) this.container.appendChild(item.el);
    item.mounted = true;
    this.paintTokens(item, item.visibleTotal);
    const h = item.el.getBoundingClientRect().height;
    this.paintTokens(item, 0);
    if (h > 0) item.el.style.minHeight = `${Math.ceil(h)}px`;
  }

  private mountFull(item: RenderItem): void {
    if (!item.el.parentNode) this.container.appendChild(item.el);
    item.mounted = true;
    item.done = true;
    item.el.classList.remove('is-typing');
    item.el.style.minHeight = '';
    this.paintTokens(item, item.visibleTotal);
    this.callbacks?.onEntryProgress?.(item.entry, item.visibleTotal, item.restored ? 'restore' : 'complete');
  }

  /**
   * 将进度前 visibleCount 个可见字符写入预分配的 Token DOM 槽位（只更新内容，不替换节点）。
   */
  private paintTokens(item: RenderItem, visibleCount: number): void {
    const body = bodyOf(item.el);
    const sliced = sliceTokensByVisibleCount(item.tokens, visibleCount);
    // 确保 DOM 槽位与 tokens 一一对应（首次挂载时创建）
    if (body.childNodes.length !== item.tokens.length) {
      body.textContent = '';
      for (const token of item.tokens) {
        body.appendChild(this.createTokenNode(token));
      }
    }

    for (let i = 0; i < item.tokens.length; i++) {
      const node = body.childNodes[i];
      const slice = sliced[i];
      const text = slice ? slice.text : '';
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.textContent !== text) node.textContent = text;
      } else if (node instanceof HTMLElement) {
        if (node.textContent !== text) node.textContent = text;
      }
    }
  }

  /**
   * 增量追加可见字符：只找到 cursor 当前所在的唯一 Token 槽位并写入它的文本，
   * 若前进跨入了下一个 Token 槽位则把后续空槽位也补齐；不修改前面已写好的任何节点。
   * 不在打字热路径做任何 getBoundingClientRect / getComputedStyle 读取。
   */
  private appendTokensTo(item: RenderItem, visibleCount: number): void {
    const body = bodyOf(item.el);
    if (body.childNodes.length !== item.tokens.length) {
      this.paintTokens(item, visibleCount);
      return;
    }

    let rem = visibleCount;
    let lastTouched = 0;
    for (let i = 0; i < item.tokens.length && rem > 0; i++) {
      const node = body.childNodes[i];
      const tokenText = item.tokens[i].text;
      const targetLen = Math.min(rem, tokenText.length);
      rem -= targetLen;
      lastTouched = i;
      if (targetLen === tokenText.length) {
        // 完整填满当前 Token 槽位
        if (node.textContent !== tokenText) node.textContent = tokenText;
      } else {
        const partial = tokenText.slice(0, targetLen);
        if (node.textContent !== partial) node.textContent = partial;
      }
      // 后面的槽位保持空字符串（初始即为空，无需反复写）
      if (targetLen < tokenText.length) {
        // 当前槽位尚未满，后续槽位确保为空（仅当它们之前意外有内容时才写）
        for (let j = i + 1; j < item.tokens.length; j++) {
          const restNode = body.childNodes[j];
          if (restNode.textContent !== '') restNode.textContent = '';
        }
        break;
      }
    }
    if (rem > 0 || visibleCount >= item.visibleTotal) {
      // 已全部写完，确保所有槽位都是完整文本（处理从后往前状态恢复的场景）
      for (let j = lastTouched; j < item.tokens.length; j++) {
        const node = body.childNodes[j];
        const full = item.tokens[j].text;
        if (node.textContent !== full) node.textContent = full;
      }
    }
  }

  private createTokenNode(token: RichTextToken): Node {
    if (token.kind === 'text') {
      return document.createTextNode(token.text);
    }
    const span = document.createElement('span');
    span.className = `rt-entity rt-${token.type}`;
    span.dataset.entityType = token.type;
    if (token.entityId) span.dataset.entityId = token.entityId;
    const interactive = !!token.entityId && (this.richContext?.isInteractive(token) ?? false);
    span.classList.toggle('is-interactive', interactive);
    if (interactive) span.setAttribute('tabindex', '0');
    span.textContent = token.text;
    return span;
  }

  private createItem(entry: LogEntry, done: boolean, restored = false): RenderItem {
    const raw = entry.richText ?? entry.text;
    const parsed = parseRichText(raw);
    const tokens = this.richContext?.annotateTokens ? this.richContext.annotateTokens(parsed) : parsed;
    const plainText = tokens.map((t) => t.text).join('');
    return {
      entry,
      el: this.createElement(entry),
      mounted: false,
      done,
      tokens,
      plainText,
      visibleTotal: countVisibleChars(tokens),
      restored,
      resumeChars: 0,
    };
  }

  /** 当前场景段落完整保留（可随时回看），不做任何条数裁切 */
  private keepActiveVisible(alignTop = false): void {
    const item = this.active;
    if (!item) return;
    const scroller = this.resolveScroller();
    if (!scroller) return;

    const scRect = scroller.getBoundingClientRect();
    const elRect = item.el.getBoundingClientRect();
    const margin = 24;
    if (alignTop && elRect.top < scRect.top) {
      scroller.scrollTop = Math.max(0, scroller.scrollTop + (elRect.top - scRect.top) - margin);
    } else if (elRect.bottom > scRect.bottom - margin) {
      scroller.scrollTop += elRect.bottom - (scRect.bottom - margin);
    }
    this.callbacks?.onScroll?.();
  }

  /**
   * 克制滚底：仅当内容真正超出视口、且底部（选项衔接区）未完全展示时才滚动，
   * 且只滚到「刚好露出底部」；一屏能装下的节点全程保持页面静止。
   */
  private scrollToEndIfOverflow(): void {
    const scroller = this.resolveScroller();
    if (!scroller) return;
    const distance = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    if (distance > 4) scroller.scrollTop = scroller.scrollHeight;
    this.callbacks?.onScroll?.();
  }

  /** 新场景切入：滚动容器复位到顶部，从场景标题与第一段开始阅读 */
  private resetScrollToTop(): void {
    const scroller = this.resolveScroller();
    if (scroller) scroller.scrollTop = 0;
    this.callbacks?.onScroll?.();
  }

  private resolveScroller(): HTMLElement | null {
    if (this.cachedScroller && this.cachedScroller.isConnected) return this.cachedScroller;
    let scroller: HTMLElement | null = null;
    const ownOverflow = getComputedStyle(this.container).overflowY;
    if (ownOverflow === 'auto' || ownOverflow === 'scroll') scroller = this.container;

    if (!scroller) {
      let parent = this.container.parentElement;
      while (parent) {
        const s = getComputedStyle(parent).overflowY;
        if (s === 'auto' || s === 'scroll') {
          scroller = parent;
          break;
        }
        parent = parent.parentElement;
      }
    }
    this.cachedScroller = scroller;
    return scroller;
  }

  private createElement(entry: LogEntry): HTMLElement {
    const el = document.createElement('div');
    el.className = `log-entry style-${entry.style}${entry.beatStart ? ' is-beat-start' : ''}`;
    el.dataset.logKey = entry.key;
    el.dataset.logSeq = String(entry.seq);
    this.callbacks?.decorateEntry?.(el, entry);
    const span = document.createElement('span');
    span.className = 'log-body';
    el.appendChild(span);
    return el;
  }

  private clearScheduler(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private notifySettled(): void {
    if (this.notifiedBatch) return;
    this.notifiedBatch = true;
    this.callbacks?.onSettled?.();
  }
}

function bodyOf(el: HTMLElement): HTMLElement {
  return (el.querySelector('.log-body') as HTMLElement) ?? el;
}

/**
 * 长按详情卡触发后的合成 click 拦截标记：
 * 长按成功时调用 suppressNextEntityClick()，随后浏览器派发的 click（含点击日志区补全打字机）会被忽略一次。
 */
let suppressNextClick = false;

export function suppressNextEntityClick(): void {
  suppressNextClick = true;
  setTimeout(() => {
    suppressNextClick = false;
  }, 700);
}

function consumeEntityClickSuppression(ev: MouseEvent): boolean {
  const target = ev.target as HTMLElement | null;
  if (suppressNextClick) {
    suppressNextClick = false;
    ev.preventDefault();
    return true;
  }
  // 点击可交互词条本身不触发「点击日志区补全打字机」（词条有自己的单击固定详情卡逻辑）
  if (target?.closest('.rt-entity.is-interactive')) {
    return true;
  }
  return false;
}
