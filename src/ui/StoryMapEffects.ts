import type { EventNode, LogEntry, StoryReadingProgress } from '../core/types';
import type { WorldMapEffect, WorldMapTextCue } from '../core/systems/worldMapTypes';
import { STORY_MAP_TEXT_CUES } from '../content/exploreMaps/worldGraph';
import type { TextPresentationMode } from './LogRenderer';

/** 保留本次进入的整段正文，不按日志条数截掉触发段；同场景重入取最后一次开场。 */
export function storySceneLog(node: EventNode, log: readonly LogEntry[], startEntryId?: string): LogEntry[] {
  const savedStart = startEntryId ? log.findIndex((entry) => entry.id === startEntryId) : -1;
  if (savedStart >= 0) return log.slice(savedStart);
  const keys = new Set([...node.textKeys, ...(node.textVariants ?? []).flatMap((v) => v.textKeys)]);
  const openers = new Set([node.textKeys[0], ...(node.textVariants ?? []).map((v) => v.textKeys[0])]);
  let start = log.length - 1;
  while (start > 0 && !openers.has(log[start].key)) start--;
  return log.slice(start).filter((entry) => keys.has(entry.key));
}

/** 只记录本次阅读的表现进度，不改动剧情标记、时间或存档里的世界状态。 */
export class StoryMapEffects {
  private scene = '';
  private triggered = false;
  private animateIntro = false;
  private readonly focusedEntries = new Set<string>();

  reset(): void {
    this.scene = '';
    this.triggered = false;
    this.animateIntro = false;
    this.focusedEntries.clear();
  }

  private syncScene(runId: string, node: EventNode): void {
    const scene = `${runId}:${node.id}`;
    if (this.scene === scene) return;
    this.reset();
    this.scene = scene;
  }

  restore(runId: string, node: EventNode, progress: StoryReadingProgress): void {
    this.reset();
    this.syncScene(runId, node);
    this.triggered = progress.nodeId === node.id && progress.mapEffectTriggered;
  }

  presentation(runId: string, node: EventNode, effect: WorldMapEffect): { effect: WorldMapEffect; animateIntro: boolean } {
    this.syncScene(runId, node);
    if (!node.mapEffectTrigger) return { effect, animateIntro: true };
    return { effect: this.triggered ? effect : 'none', animateIntro: this.animateIntro };
  }

  reveal(runId: string, node: EventNode, entry: LogEntry, visibleCount: number, mode: TextPresentationMode): boolean {
    this.syncScene(runId, node);
    const cue = node.mapEffectTrigger;
    if (this.triggered || !cue?.textKeys.includes(entry.key)) return false;
    const index = entry.text.indexOf(cue.afterText);
    if (index < 0 || visibleCount < index + cue.afterText.length) return false;
    this.triggered = true;
    // 历史正文只恢复已有雾态；新正文逐字播放、瞬间显示或手动补全都可启动一次扩散。
    this.animateIntro = mode !== 'restore';
    return true;
  }

  revealFocus(runId: string, node: EventNode, entry: LogEntry, visibleCount: number, mode: TextPresentationMode): WorldMapTextCue | null {
    this.syncScene(runId, node);
    const cue = STORY_MAP_TEXT_CUES.get(entry.key);
    if (!cue || this.focusedEntries.has(entry.id)) return null;
    const index = entry.text.indexOf(cue.afterText);
    if (index < 0 || visibleCount < index + cue.afterText.length) return null;
    this.focusedEntries.add(entry.id);
    // 已读段落及半句恢复仅消费触发点；读档后尚未显示的词句仍会正常播放一次。
    return mode === 'restore' ? null : cue;
  }
}
