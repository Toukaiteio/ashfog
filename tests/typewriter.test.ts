import { describe, expect, it } from 'vitest';
import { buildTypePlan, measureFrameBudget } from '../src/ui/LogRenderer';

describe('打字机逐字时间轴（buildTypePlan）', () => {
  it('逐字推进完整覆盖原文（不丢字、不重字），普通步进 1 字、间隔贴近单帧周期', () => {
    const samples = [
      '「知道了，你就放心吧，我已经能照顾好自己了。」',
      '临行前，妈妈出于担心，啰里啰嗦地说了一大堆，直到我走出院子还在不停地嘱咐。',
      '我接过车票，顺手递上另一张卡片——那是用来存克朗的魔导卡，父母平时也能远程往里面充值额度。',
      '「{playerName}，快跑！」他大喊一声……',
      '后脑重重磕在石阶上，意识彻底沉进了黑暗里。',
    ];
    for (const text of samples) {
      for (const speed of ['normal', 'slow'] as const) {
        const plan = buildTypePlan(text, speed);
        const total = plan.reduce((acc, s) => acc + s.chars, 0);
        expect(total, text).toBe(text.length);
        for (const s of plan) {
          expect(s.chars).toBeGreaterThanOrEqual(1);
          expect(s.chars).toBeLessThanOrEqual(2); // 仅成对破折号/省略号合并为 2
          expect(s.delayMs).toBeGreaterThanOrEqual(8);
        }
      }
    }
  });

  it('不含标点的长句每步恰好 1 字且间隔严格一致（不蹦字）', () => {
    const text = '一二三四五六七八九十甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未';
    const plan = buildTypePlan(text, 'normal');
    expect(plan).toHaveLength(text.length);
    expect(plan.every((s) => s.chars === 1)).toBe(true);
    expect(plan.every((s) => s.delayMs === plan[0].delayMs)).toBe(true);
  });

  it('成对破折号与省略号不会被切拆到不同步里', () => {
    const text = '一道黑影掠过——那是……光！';
    const plan = buildTypePlan(text, 'normal');
    let cursor = 0;
    for (const s of plan) {
      cursor += s.chars;
      const prev = text[cursor - 1];
      const next = text[cursor];
      if (prev === '—' || prev === '…') {
        expect(next).not.toBe(prev);
      }
    }
  });
});

describe('打字机去拍频与段内顺滑节奏', () => {
  it('段内顿号、冒号、逗号全部零额外停顿：连续出字无卡顿间隔', () => {
    const text = '门窗、桌椅、床铺，都是家里常用的物件：平常得很，没什么稀奇。';
    for (const frameMs of [1000 / 60, 1000 / 120, 1000 / 144]) {
      const plan = buildTypePlan(text, 'normal', frameMs);
      // 顿号 '、' 和冒号 '：' 后一步的 delayMs 必须与无标点普通步完全一致
      const normalDelay = Math.round(20 / frameMs) * frameMs;
      let cursor = 0;
      for (const step of plan) {
        const prevEnd = cursor;
        cursor += step.chars;
        if (cursor < text.length) {
          const lastChar = text[cursor - 1];
          const nextDelay = plan[plan.indexOf(step) + 1].delayMs;
          if (lastChar === '、' || lastChar === '：' || lastChar === '，') {
            expect(nextDelay, `${frameMs}Hz 顿号/冒号/逗号后不应有额外停顿`).toBe(normalDelay);
          }
          // 任意步间隔都必须是帧周期的整数倍（消除拍频）
          expect(Math.abs(nextDelay / frameMs - Math.round(nextDelay / frameMs)), `${nextDelay} 对齐 ${frameMs}`).toBeLessThan(0.01);
        }
        void prevEnd;
      }
    }
  });

  it('不同刷新率下普通字间隔严格为整帧倍数（60Hz=1帧，120Hz=2帧，144Hz=3帧），无忽快忽慢', () => {
    const text = '这是一句没有任何标点符号用来测试平滑度的中文长句子保证足够长';
    const p60 = buildTypePlan(text, 'normal', 1000 / 60).slice(1).map((s) => s.delayMs);
    const p120 = buildTypePlan(text, 'normal', 1000 / 120).slice(1).map((s) => s.delayMs);
    const p144 = buildTypePlan(text, 'normal', 1000 / 144).slice(1).map((s) => s.delayMs);
    expect(new Set(p60).size).toBe(1);
    expect(p60[0]).toBeCloseTo(16.67, 1);
    expect(new Set(p120).size).toBe(1);
    expect(p120[0]).toBeCloseTo(16.67, 1);
    expect(new Set(p144).size).toBe(1);
    expect(p144[0]).toBeCloseTo(20.83, 1);
  });

  it('measureFrameBudget 取众数桶并抗尖峰/杂散短间隔干扰', () => {
    expect(measureFrameBudget([16.7, 16.6, 45, 16.8, 16.5, 16.7, 16.6, 16.8])).toBeCloseTo(1000 / 60, 1);
    expect(measureFrameBudget([])).toBeCloseTo(16.67, 1);
  });
});
