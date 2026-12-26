import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import {
  dragGhostLabel,
  renderDragModeSwitchHtml,
  resolveDragMode,
  setDragMode,
  getDragMode,
} from '../src/ui/dragControls';

const reg = createContentRegistry('zh-CN');

describe('三态拖拽模式切换与修饰键映射', () => {
  it('默认整组，模式切换条输出三个不换行按钮与激活态', () => {
    setDragMode('whole');
    expect(getDragMode()).toBe('whole');
    const html = renderDragModeSwitchHtml(reg);
    expect(html).toContain('data-drag-mode="whole"');
    expect(html).toContain('data-drag-mode="single"');
    expect(html).toContain('data-drag-mode="split"');
    expect(html).toContain('整组');
    expect(html).toContain('单个');
    expect(html).toContain('拆分');
    expect(html).toContain('aria-pressed="true"');
    setDragMode('single');
    expect(renderDragModeSwitchHtml(reg)).toContain('class="drag-mode-btn is-active" data-drag-mode="single"');
    setDragMode('whole');
  });

  it('修饰键优先级高于顶部模式：Alt/右键=单个，Shift/Ctrl=拆分', () => {
    setDragMode('whole');
    expect(resolveDragMode({})).toBe('whole');
    setDragMode('split');
    expect(resolveDragMode({})).toBe('split');
    expect(resolveDragMode({ altKey: true })).toBe('single');
    expect(resolveDragMode({ button: 2, shiftKey: true })).toBe('single');
    expect(resolveDragMode({ shiftKey: true })).toBe('split');
    setDragMode('whole');
    expect(resolveDragMode({ ctrlKey: true })).toBe('split');
    expect(resolveDragMode({ shiftKey: true, ctrlKey: true })).toBe('split');
    setDragMode('whole');
  });

  it('拖拽虚影标签：整组 ×N、单个 ×1、拆分显示拆分', () => {
    expect(dragGhostLabel('whole', 3, reg)).toBe('×3');
    expect(dragGhostLabel('single', 3, reg)).toBe('×1');
    expect(dragGhostLabel('split', 3, reg)).toBe(reg.t('equipment.ui.drag_split'));
    expect(reg.t('equipment.ui.drag_split')).toBe('拆分');
  });
});
