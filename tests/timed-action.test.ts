import { afterEach, describe, expect, it, vi } from 'vitest';
import { TimedAction } from '../src/ui/TimedAction';

afterEach(() => vi.useRealTimers());

describe('耗时选项的表现层进度', () => {
  it('等待期间不结算，手动完成与计时完成只能提交一次', () => {
    vi.useFakeTimers();
    const action = new TimedAction(), commit = vi.fn(), cleanup = vi.fn();
    action.start(1200, { isCurrent: () => true, commit, cleanup });
    vi.advanceTimersByTime(600);
    expect(commit).not.toHaveBeenCalled();
    action.complete(); action.complete(); vi.runAllTimers();
    expect(commit).toHaveBeenCalledTimes(1); expect(cleanup).toHaveBeenCalledTimes(1); expect(action.busy).toBe(false);
  });

  it('切换操作或读档取消旧进度，旧回调不会领取物资或完成新操作', () => {
    vi.useFakeTimers();
    const action = new TimedAction(), oldCommit = vi.fn(), nextCommit = vi.fn();
    action.start(1000, { isCurrent: () => true, commit: oldCommit, cleanup: vi.fn() });
    vi.advanceTimersByTime(800);
    action.cancel();
    action.start(1000, { isCurrent: () => true, commit: nextCommit, cleanup: vi.fn() });
    vi.advanceTimersByTime(200);
    expect(oldCommit).not.toHaveBeenCalled(); expect(nextCommit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(800);
    expect(nextCommit).toHaveBeenCalledTimes(1);
  });

  it('节点、周目或选项条件已变化时，计时结束也不能提交', () => {
    vi.useFakeTimers();
    const action = new TimedAction(), commit = vi.fn(), cleanup = vi.fn();
    let current = true;
    action.start(1000, { isCurrent: () => current, commit, cleanup });
    current = false; vi.runAllTimers();
    expect(commit).not.toHaveBeenCalled(); expect(cleanup).toHaveBeenCalledTimes(1); expect(action.busy).toBe(false);
  });
});
