import type { ContentRegistry } from '../core/Registry';
import type { RichTextToken } from '../core/text/richTextParser';
import { annotateRichTokens } from '../core/text/richAnnotations';
import { parseRichText } from '../core/text/richTextParser';
import { escapeHtml } from './Modals';

export function isRichTokenInteractive(
  reg: ContentRegistry,
  token: RichTextToken,
): boolean {
  return token.kind === 'entity' && !!token.entityId && reg.glossary.has(token.entityId);
}

/** 将带标记的富文本渲染为内联 span HTML（未注册词条自动降级为纯高亮；可关闭交互下划线） */
export function renderInlineRichHtml(
  reg: ContentRegistry,
  richText: string,
  interactiveEnabled = true,
): string {
  return annotateRichTokens(reg, parseRichText(richText))
    .map((t) => {
      if (t.kind === 'text') return escapeHtml(t.text);
      const interactive = interactiveEnabled && isRichTokenInteractive(reg, t);
      const cls = `rt-entity rt-${t.type}${interactive ? ' is-interactive' : ''}`;
      const idAttr = t.entityId ? ` data-entity-id="${escapeHtml(t.entityId)}"` : '';
      const tabAttr = interactive ? ' tabindex="0"' : '';
      return `<span class="${cls}" data-entity-type="${t.type}"${idAttr}${tabAttr}>${escapeHtml(t.text)}</span>`;
    })
    .join('');
}
