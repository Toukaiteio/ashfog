/**
 * 轻量行内标记解析器（纯逻辑，零 DOM 依赖）。
 *
 * 语法（必须在 i18n 插值之后再解析）：
 * - [[显示文本|type:id]]  → 带词条 ID 的语义实体（是否可交互由渲染层查词条注册表决定）
 * - [[显示文本|type]]     → 仅高亮样式
 *
 * 支持类型 EntityType：
 * - 'loc'  地点
 * - 'npc'  人物
 * - 'goal' 目标 / 关键线索
 * - 'term' 魔法 / 世界观概念
 * - 'item' 物品
 */

export type EntityType = 'loc' | 'npc' | 'goal' | 'term' | 'item';

export const ENTITY_TYPES: readonly EntityType[] = ['loc', 'npc', 'goal', 'term', 'item'];

export function isEntityType(value: string): value is EntityType {
  return (ENTITY_TYPES as readonly string[]).includes(value);
}

export interface TextToken {
  kind: 'text';
  text: string;
}

export interface EntityToken {
  kind: 'entity';
  /** 展示给玩家的纯文本（不含任何标记符号） */
  text: string;
  type: EntityType;
  /** 词条 ID，形如 'loc:oran_city'；[[文本|type]] 形式无 id */
  entityId?: string;
}

export type RichTextToken = TextToken | EntityToken;

/**
 * 解析带标记字符串为 Token 流。
 * - 连续的普通文字合并为单个 text Token
 * - 非法类型（如 [[foo|bar]]）不识别为标记，原样保留为普通文本，绝不静默丢字
 * - 未闭合的 [[ 视为普通文字保留，保证任何输入下拼接 tokens 的 text 都不会泄漏错误吞字
 */
export function parseRichText(input: string): RichTextToken[] {
  const tokens: RichTextToken[] = [];
  let plainStart = 0;
  let i = 0;
  const len = input.length;

  const pushText = (from: number, to: number): void => {
    if (to <= from) return;
    const text = input.slice(from, to);
    const last = tokens[tokens.length - 1];
    if (last && last.kind === 'text') last.text += text;
    else tokens.push({ kind: 'text', text });
  };

  while (i < len) {
    if (input[i] === '[' && input[i + 1] === '[') {
      const closeIdx = input.indexOf(']]', i + 2);
      if (closeIdx !== -1) {
        const inner = input.slice(i + 2, closeIdx);
        const pipe = inner.lastIndexOf('|');
        if (pipe > 0 && pipe < inner.length - 1) {
          const label = inner.slice(0, pipe).trim();
          const spec = inner.slice(pipe + 1).trim();
          // 防止 label 内含嵌套 [[ 或 spec 内有多余的 |
          if (label && !inner.includes('[[') && !spec.includes('|')) {
            const colon = spec.indexOf(':');
            const typePart = colon === -1 ? spec : spec.slice(0, colon);
            const idPart = colon === -1 ? undefined : spec.slice(colon + 1);
            // [[文本|type:id]] 要求 id 部分非空、不含空格/冒号/竖线，且 entityId 完整保存为 'type:id'
            const idValid =
              idPart === undefined ||
              (idPart.length > 0 && !/[\s:]/.test(idPart) && idPart !== '');
            if (isEntityType(typePart) && idValid) {
              pushText(plainStart, i);
              const entity: EntityToken = {
                kind: 'entity',
                text: label,
                type: typePart,
              };
              if (idPart !== undefined) entity.entityId = spec;
              tokens.push(entity);
              i = closeIdx + 2;
              plainStart = i;
              continue;
            }
          }
        }
      }
      // 不是合法标记：只跳过当前 '[' 继续向后扫描，保留原文
      i += 1;
      continue;
    }
    i++;
  }

  pushText(plainStart, len);
  return tokens;
}

/** 拼接 Token 的可见纯文本（等同于去掉全部合法标记后的原文，不含 [[ | ]] 等符号） */
export function tokensToPlainText(tokens: readonly RichTextToken[]): string {
  return tokens.map((t) => t.text).join('');
}

/** 便捷方法：把带标记字符串转为纯文本 */
export function richTextToPlain(input: string): string {
  return tokensToPlainText(parseRichText(input));
}

/** Token 流的总可见字符数（按 Unicode 码点计，兼容 emoji 之外的扩展字符） */
export function countVisibleChars(tokens: readonly RichTextToken[]): number {
  return tokens.reduce((sum, t) => sum + t.text.length, 0);
}

/**
 * 按「总可见字符数」将 Token 流截断到前 visibleCount 个字符。
 * 落在 entity Token 内部时，保留原 Token 的 type / entityId，只截断其 text，
 * 打字机可直接据此渲染带样式的 <span>，绝不暴露 [[ | ]]。
 */
export function sliceTokensByVisibleCount(
  tokens: readonly RichTextToken[],
  visibleCount: number,
): RichTextToken[] {
  const target = Math.max(0, Math.floor(visibleCount));
  const out: RichTextToken[] = [];
  let remaining = target;

  for (const token of tokens) {
    if (remaining <= 0) break;
    const charCount = token.text.length;
    if (charCount <= remaining) {
      out.push({ ...token } as RichTextToken);
      remaining -= charCount;
    } else {
      const partial = token.text.slice(0, remaining);
      if (partial) out.push({ ...token, text: partial } as RichTextToken);
      remaining = 0;
    }
  }
  return out;
}
