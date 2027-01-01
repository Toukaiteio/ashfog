import type { ContentRegistry } from '../core/Registry';
import type { LogEntry } from '../core/types';

// 旧稿与手写剧情共用命名空间，只标识具体支线。新稿由 ai_ 文件名前缀标识。
const legacyDraftKeys = new Set([
  'npc.hall.lina.log_away_caring',
  'npc.hall.lina.log_passing_care_1',
  'npc.hall.lina.log_passing_care_2',
  'npc.hall.lina.log_chat_snacks_completed',
  'npc.hall.lina.log_share_route_completed',
  'npc.story.hall_lina_ask_completed',
]);

export function isGeneratedStory(key: string): boolean {
  return key.startsWith('ai_') || key.startsWith('npc.ailin_care.') || legacyDraftKeys.has(key)
    || key.startsWith('expansion.node.') || key.startsWith('expansion.care.')
    || key.startsWith('explore.node.region_ops.') && key.endsWith('_log');
}

export function isPreviewSceneKey(key?: string): boolean {
  return !!key && (key.startsWith('ai_ailin.') || key.startsWith('ailin_wake.') || key.startsWith('ai_campus.') || key.startsWith('ai_homecoming.') || key.startsWith('ai_encounters.') || key.startsWith('ai_main.'));
}

/** 结算消息可以跟在正文后面，但读档不应只剩下结算。 */
export function previewSceneLog(log: readonly LogEntry[]): readonly LogEntry[] | null {
  let end = log.length - 1;
  while (end >= 0 && log[end].style !== 'narrative') end--;
  const key = log[end]?.key;
  if (!key || !isPreviewSceneKey(key)) return null;
  const prefix = `${key.split('.')[0]}.`;
  let start = end;
  while (start > 0 && log[start - 1].key.startsWith(prefix)) start--;
  return log.slice(start);
}

/** 标记跟随正文进出阅读区，而不是按是否已过序章判断。 */
export class AiStoryNotice {
  constructor(private readonly reg: ContentRegistry) {}

  decorate(el: HTMLElement, entry: LogEntry): void {
    if (entry.style !== 'narrative' || !isGeneratedStory(entry.key)) return;
    el.classList.add('is-ai-story');
    const note = document.createElement('span');
    note.className = 'ai-story-notice';
    note.setAttribute('role', 'note');
    note.textContent = this.reg.t('ui.ai_story.generated');
    el.prepend(note);
  }
}
