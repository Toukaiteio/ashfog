import type { ContentRegistry } from '../Registry';
import {
  parseRichText,
  tokensToPlainText,
  type EntityType,
  type RichTextToken,
} from './richTextParser';

interface HighlightSpec {
  text: string;
  type: EntityType;
  entityId?: string;
}

/**
 * 额外常见特殊名（词条表 / 物品表 / NPC 名称之外的剧情专名、地点与物品）。
 * 词条表、物品名、NPC 名会自动收录；这里只补充尚未注册为词条的专名。
 */
const EXTRA_HIGHLIGHTS: ReadonlyArray<readonly [string, EntityType, string?]> = [
  ['中心魔力塔', 'term', 'term:magic_tower'],
  ['奥兰大学', 'loc'],
  ['宿舍楼大厅', 'loc'],
  ['宿舍楼外围', 'loc'],
  ['教学楼走廊', 'loc'],
  ['宿舍楼', 'loc'],
  ['教学楼', 'loc'],
  ['小卖部', 'loc'],
  ['校医室', 'loc'],
  ['商业街', 'loc'],
  ['魔石灯', 'term'],
  ['结界火', 'term'],
  ['魔法崩坏', 'term'],
  ['魔力回路', 'term'],
  ['魔法阵', 'term'],
  ['净化草', 'item'],
  ['恢复药剂', 'item'],
  ['医用蒸馏水', 'item'],
  ['纯净魔力结晶', 'item'],
  ['魔石碎屑', 'item'],
  ['提包', 'item'],
  ['应急绷带', 'item'],
  ['包铁短杖', 'item'],
];

const dictCache = new WeakMap<ContentRegistry, { map: Map<string, HighlightSpec>; keys: string[] }>();
// 亲属称呼会指向不同人物，不能把「诺亚的妈妈」自动连到主角的母亲。
const COMMON_KINSHIP_NAMES = new Set(['妈妈', '爸爸', '母亲', '父亲']);

function buildDictionary(reg: ContentRegistry): { map: Map<string, HighlightSpec>; keys: string[] } {
  const cached = dictCache.get(reg);
  if (cached) return cached;

  const map = new Map<string, HighlightSpec>();
  const add = (text: string, type: EntityType, entityId?: string) => {
    const key = text.trim();
    if (!key) return;
    if (type === 'npc' && COMMON_KINSHIP_NAMES.has(key)) return;
    const existing = map.get(key);
    if (existing) {
      // 已有条目缺少词条关联时，用更具体的带词条 ID 规格补全
      if (!existing.entityId && entityId) map.set(key, { text: key, type, entityId });
      return;
    }
    map.set(key, entityId ? { text: key, type, entityId } : { text: key, type });
  };

  for (const entry of reg.glossary.all()) {
    const title = reg.t(entry.titleKey);
    if (!title || title.includes('[missing:')) continue;
    add(title, entry.type, entry.id);
  }
  for (const def of reg.npcs.all()) {
    const id = `npc:${def.id}`;
    const entityId = reg.glossary.has(id) ? id : undefined;
    add(def.name, 'npc', entityId);
    const alias = def.name.replace(/老师$/, '');
    if (alias && alias !== def.name) add(alias, 'npc', entityId);
  }
  for (const def of reg.items.all()) {
    const name = reg.t(def.nameKey);
    if (!name || name.includes('[missing:')) continue;
    const id = `item:${def.id}`;
    const entityId = reg.glossary.has(id) ? id : undefined;
    add(name, 'item', entityId);
  }
  for (const [text, type, entityId] of EXTRA_HIGHLIGHTS) {
    add(text, type, entityId);
  }

  const keys = [...map.keys()].sort((a, b) => b.length - a.length || a.localeCompare(b));
  const result = { map, keys };
  dictCache.set(reg, result);
  return result;
}

function annotatePlainText(text: string, dict: { map: Map<string, HighlightSpec>; keys: string[] }): RichTextToken[] {
  const tokens: RichTextToken[] = [];
  let plainStart = 0;
  let i = 0;
  while (i < text.length) {
    let matched: HighlightSpec | undefined;
    for (const key of dict.keys) {
      if (text.startsWith(key, i)) {
        matched = dict.map.get(key);
        break;
      }
    }
    if (matched) {
      if (i > plainStart) tokens.push({ kind: 'text', text: text.slice(plainStart, i) });
      tokens.push(
        matched.entityId
          ? { kind: 'entity', text: matched.text, type: matched.type, entityId: matched.entityId }
          : { kind: 'entity', text: matched.text, type: matched.type },
      );
      i += matched.text.length;
      plainStart = i;
    } else {
      i += 1;
    }
  }
  if (plainStart < text.length) tokens.push({ kind: 'text', text: text.slice(plainStart) });
  return tokens;
}

function serializeTokens(tokens: readonly RichTextToken[]): string {
  return tokens
    .map((t) => {
      if (t.kind === 'text') return t.text;
      return `[[${t.text}|${t.entityId ?? t.type}]]`;
    })
    .join('');
}

/**
 * 在既有 RichText Token 流上，对普通文本片段自动标注已知特殊名（最长匹配优先）。
 * 已显式标记的 entity Token 原样保留，不重复包裹。
 */
export function annotateRichTokens(reg: ContentRegistry, tokens: readonly RichTextToken[]): RichTextToken[] {
  const dict = buildDictionary(reg);
  const out: RichTextToken[] = [];
  for (const token of tokens) {
    if (token.kind === 'entity') {
      out.push(token);
      continue;
    }
    const parts = annotatePlainText(token.text, dict);
    for (const part of parts) {
      const last = out[out.length - 1];
      if (part.kind === 'text' && last?.kind === 'text') last.text += part.text;
      else out.push(part);
    }
  }
  return out;
}

/** 对原始 i18n 文本（已插值、可含既有标记）完成解析 + 特殊名自动标注 */
export function annotateRichText(reg: ContentRegistry, rawText: string): {
  richText?: string;
  plainText: string;
} {
  const tokens = annotateRichTokens(reg, parseRichText(rawText));
  const plainText = tokensToPlainText(tokens);
  const serialized = serializeTokens(tokens);
  // 没有任何实体标记时保持纯文本，避免无意义地写入 richText 字段
  const hasEntity = tokens.some((t) => t.kind === 'entity');
  return hasEntity ? { richText: serialized, plainText } : { plainText };
}
