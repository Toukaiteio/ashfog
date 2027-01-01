import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { ConditionSchema, EffectSchema, EventNodeSchema } from '../src/core/schemas';
import { ICON_NAMES, iconMarkup } from '../src/ui/components/Icon';
import { ICONS, ICON_ALIASES } from '../src/ui/icons';

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

describe('世界观与视觉硬约束扫描', () => {
  it('内容层（文案/属性/物品/词条/序章）不含现代废土词汇与 Emoji', () => {
    const banned = [
      '矿泉水', '汽油', '柴油', '抗生素', '步枪', '手枪', '冲锋枪', '弹药',
      '收音机', '对讲机', '电池', '手电筒', '防弹', '可乐', '啤酒罐', '易拉罐', '超市', '加油站',
    ];
    // Emoji 主区块（不含 ◆ — 等几何排版符号）
    const emojiRe = /[\u{1F300}-\u{1FAFF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}\u{2600}-\u{27BF}]/u;

    const files = [
      ...walk('src/content'),
      'src/core/types.ts',
      'src/ui/Modals.ts',
    ];
    const offenders: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, 'utf-8');
      for (const w of banned) {
        if (text.includes(w)) offenders.push(`${f}: 含违禁词「${w}」`);
      }
      if (emojiRe.test(text)) offenders.push(`${f}: 含 Emoji 字符`);
    }
    // 顺带确认聚合后的 zh-CN 词条数量充足且全部经过 Zod schema 校验
    const reg = createContentRegistry('zh-CN');
    expect(Object.keys(reg.i18n.getMessages('zh-CN')).length).toBeGreaterThan(100);
    expect(offenders).toEqual([]);
  });

  it('全角色外貌约束：干净自然的低魔复古学院派外观，不含穿孔/纹身/身体改造与违和装饰', () => {
    const banned = [
      '耳洞', '耳钉', '耳环', '耳骨钉', '耳骨夹', '耳扩', '鼻钉', '鼻环', '唇钉', '唇环', '舌钉', '眉钉', '脐环', '穿孔',
      '纹身', '刺青', '图腾彩绘', '装饰性烙印', '身体涂鸦',
      '牙钻', '齿饰', '嵌珠', '割痕改造',
      '染发', '挑染', '浓妆', '异色美瞳', '金属颈圈',
    ];
    // 铁链仅作为场景杂物出现时允许；只拦截佩戴在角色身上的饰物语境
    const wornChainRe = /(戴着|系着|挂着|佩戴|缠着|套着|脖子上|手腕上|腰间)[^。；\n]{0,12}铁链/;
    const files = [...walk('src/content'), ...walk('src/core'), ...walk('src/ui')].filter((f) => f.endsWith('.ts'));
    const offenders: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, 'utf-8');
      for (const w of banned) {
        if (text.includes(w)) offenders.push(`${f}: 含违禁外貌要素「${w}」`);
      }
      if (wornChainRe.test(text)) offenders.push(`${f}: 含佩戴铁链饰物`);
    }
    expect(offenders).toEqual([]);
  });

  it('UI 样式无渐变 / 阴影 / 毛玻璃 / 现代滤镜', () => {
    for (const file of walk('src/ui').filter((f) => f.endsWith('.css'))) {
      const css = readFileSync(file, 'utf-8')
        .replace(/\/\*[\s\S]*?\*\//g, ''); // 去除注释，只检查实际规则
      // CG 对话层使用画面底部字幕遮罩渐变，其余界面仍禁止渐变。
      const gradientCss = file.replace(/\\/g, '/').endsWith('overlays/cg.css')
        ? css.replace(/\.cg-dialogue\s*\{[^}]*\}/g, '')
        : css;
      expect(gradientCss, file).not.toMatch(/linear-gradient|radial-gradient|conic-gradient/);
      expect(css, file).not.toMatch(/box-shadow\s*:|text-shadow\s*:|drop-shadow\s*\(/);
      expect(css, file).not.toMatch(/backdrop-filter\s*:/);
      expect(css, file).not.toMatch(/(?<!backdrop-)filter\s*:/);
    }
  });

  it('core 层零 DOM/UI 依赖（不引用 ui 或 content 目录，不直接读写 window/document）', () => {
    for (const file of walk('src/core')) {
      if (extname(file) !== '.ts') continue;
      const src = readFileSync(file, 'utf-8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(src).not.toMatch(/from ['"]\.\.\/(ui|content)/);
      expect(src).not.toMatch(/\bwindow\b|\bdocument\b/);
      // localStorage 仅允许出现在 StorageAdapter 类实现中
      if (!file.endsWith('SaveManager.ts')) {
        expect(src).not.toMatch(/localStorage/);
      }
    }
  });

  it('Registry 加载的内容通过 Zod 严格校验并含齐全注册项', () => {
    const reg = createContentRegistry('zh-CN');
    expect(reg.stats.all().length).toBeGreaterThanOrEqual(7);
    expect(reg.coreStats()).toHaveLength(4);
    expect(reg.survivalStats().map((s) => s.id)).toEqual(['hunger', 'thirst', 'nutrition']);
    expect(reg.items.all().length).toBeGreaterThanOrEqual(5);
    expect(reg.tags.all().length).toBeGreaterThanOrEqual(2);
    expect(reg.nodes.all().filter((n) => n.phase === 'prologue')).toHaveLength(14);
    expect(reg.npcs.get('noah')).toMatchObject({
      id: 'noah',
      name: '诺亚',
      gender: 'male',
      romanceable: true,
      initialAffection: 15,
    });

    for (const n of reg.nodes.all()) expect(() => EventNodeSchema.parse(n)).not.toThrow();
    for (const t of reg.triggers.all()) {
      if (t.condition) expect(() => ConditionSchema.parse(t.condition)).not.toThrow();
      for (const e of t.effects) expect(() => EffectSchema.parse(e)).not.toThrow();
    }
  });

  it('数据层 icon key 全部映射到 Phosphor regular 图标（统一 SVG 组件）', () => {
    const reg = createContentRegistry('zh-CN');
    const known = new Set<string>(ICON_NAMES);
    const resolve = (k: string) => ICONS[k as keyof typeof ICONS] ?? ICON_ALIASES[k] ?? null;
    const missing: string[] = [];
    const check = (where: string, icon?: string) => {
      if (!icon) return;
      if (!known.has(icon) && !resolve(icon)) missing.push(`${where}: ${icon}`);
    };
    for (const s of reg.stats.all()) {
      expect(typeof s.icon).toBe('string');
      check(`stat.${s.id}`, s.icon);
    }
    for (const item of reg.items.all()) {
      expect(typeof item.icon).toBe('string');
      check(`item.${item.id}`, item.icon);
    }
    for (const tag of reg.tags.all()) check(`tag.${tag.id}`, tag.icon);
    for (const node of reg.nodes.all()) {
      for (const env of node.world?.env ?? []) check(`node.${node.id}.env`, env.icon);
    }
    expect(missing).toEqual([]);

    const svg = iconMarkup({ name: 'flame', size: 16 });
    expect(svg).toContain('class="ui-icon"');
    expect(svg).toContain('width="16"');
    expect(svg).toContain('height="16"');
    expect(svg).toContain('viewBox="0 0 24 24"');
    expect(svg).toContain('stroke-width="1.5"');
    expect(svg).toContain('stroke="currentColor"');
    expect(svg).not.toMatch(/<defs|<linearGradient|<filter/);
    expect(svg).toContain('<path');
  });
});
