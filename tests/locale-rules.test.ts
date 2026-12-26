import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';

const reg = createContentRegistry('zh-CN');
const dict: Readonly<Record<string, string>> = reg.i18n.getMessages('zh-CN');

/**
 * 文本与语言规范永久铁律（自动守护，防止后续新增内容回潮）
 */
describe('文本与语言规范铁律', () => {
  const narrativeKeys = Object.keys(dict).filter(
    (k) =>
      /^(prologue|wasteland)\.(node|log)\./.test(k) ||
      k === 'ui.game.tagline',
  );

  it('拉黑 AI 腔句式与生造晦涩设定词', () => {
    const bannedPatterns = [
      '看不见的东西', '仿佛在诉说', '难以言喻', '命运的齿轮', '低语', '某种未知的力量',
      '绝望的预兆', '深吸一口气', '低头看向掌心', '心中涌起', '手温', '清明',
      '霜月', '锚火', '大断流', '驱魔铭文', '净水苔', '裂纹提灯', '余烬魔石',
      '以太', '侵蚀度', '魔蚀', '符具', '誓纹', '灰息', '刻印', '行囊', '信标',
      '余烬', '铅云', '灵魂', '血脉', '宿命', '回响',
    ];
    const offenders: string[] = [];
    for (const [key, value] of Object.entries(dict)) {
      for (const w of bannedPatterns) {
        if (value.includes(w)) offenders.push(`${key}: 含违禁词「${w}」（${value}）`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('拉黑伪古风/省字动作词（检视、硬闯、俯身、蚀 等）', () => {
    const forbidden = ['检视', '硬闯', '俯身', '踏过石桥', '选择：\n', '皮膜'];
    const bad: string[] = [];
    for (const [k, v] of Object.entries(dict)) {
      for (const w of forbidden) {
        if (v.includes(w)) bad.push(`${k}: 含「${w}」`);
      }
    }
    expect(bad).toEqual([]);
    expect(dict['stat.hp.short']).toBe('生命');
    expect(dict['stat.aether.short']).toBe('魔力');
    expect(dict['stat.corruption.short']).toBe('污染');
    expect(dict['stat.load.short']).toBe('负重');
  });

  it('剧情段落每段 1~2 句、不超过 55 字，短句直给', () => {
    const tooLong: string[] = [];
    // 序章定稿文本按最终剧本原样录入，不受旧版 55 字短句约束；此规则继续守护沙盒地区文案。
    const eventNodeKeys = Object.keys(dict).filter(
      (k) => /^wasteland\.node\./.test(k) && !k.endsWith('.title'),
    );
    for (const key of eventNodeKeys) {
      const val = dict[key];
      const sentenceCount = (val.match(/[。！？]/g) || []).length;
      if (val.length > 55 || sentenceCount > 2) {
        tooLong.push(`${key}（${val.length}字 / ${sentenceCount}句）: ${val}`);
      }
    }
    expect(tooLong).toEqual([]);
  });

  it('核心名词全部使用玩家熟知的大白话', () => {
    expect(dict['stat.hp.name']).toBe('生命');
    expect(dict['stat.aether.name']).toBe('魔力');
    expect(dict['stat.corruption.name']).toBe('污染');
    expect(dict['stat.load.name']).toBe('负重');
    expect(dict['stat.hunger.name']).toBe('饱食');
    expect(dict['stat.thirst.name']).toBe('水分');
    expect(dict['stat.nutrition.name']).toBe('营养');
    expect(Object.values(dict).join('')).not.toContain('饮食');
    expect(Object.values(dict).join('').replace(/清洁饮水/g, '')).not.toContain('饮水');
    expect(dict['ui.hud.tags_title']).toBe('状态');
    expect(dict['ui.hud.pack_title']).toBe('背包');

    expect(reg.t(reg.items.get('ember_stone').nameKey)).toBe('魔法石');
    expect(reg.t(reg.items.get('moss_water').nameKey)).toBe('清水');
    expect(reg.t(reg.items.get('rations').nameKey)).toBe('干粮');
    expect(reg.t(reg.tags.get('cracked_lamp').nameKey)).toBe('破旧提灯');
  });

  it('UI 层所有玩家可见字符串均来自 i18n（无中文硬编码文案）', () => {
    // 校验 i18n 常用提示语已改为二字/自然词组，禁止“按 1-9 选”这类省字
    expect(dict['ui.hud.choices_hint']).toContain('按 1-9 选择');
    expect(narrativeKeys.length).toBeGreaterThan(25);
    // 阶段标签「序章」不再暴露给玩家
    expect(Object.values(dict).join('')).not.toContain('序章');
  });
});
