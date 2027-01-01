import type { GameState } from './types';

export interface CorruptionSymptoms {
  id: 'stable' | 'mild' | 'impaired' | 'severe' | 'critical';
  name: string;
  description: string;
  effortMultiplier: number;
}

/** 身体负担始终读取属性栏原值；护具减少新暴露，不隐藏已经进入身体的污染。 */
export function corruptionSymptoms(state: Pick<GameState, 'stats'>): CorruptionSymptoms {
  const value = state.stats.corruption ?? 0;
  if (value >= 85) return { id: 'critical', name: '濒临失力', description: '手脚僵硬，继续接触灰雾会耗损体力。作业耗时与施法消耗增加35%，请返回灯下或使用净化药物。', effortMultiplier: 1.35 };
  if (value >= 65) return { id: 'severe', name: '严重侵蚀', description: '动作迟缓，难以稳定魔力。作业耗时与施法消耗增加20%，应尽快休整。', effortMultiplier: 1.2 };
  if (value >= 40) return { id: 'impaired', name: '明显不适', description: '手指发颤，精神难以集中。作业耗时与施法消耗增加10%。', effortMultiplier: 1.1 };
  if (value >= 20) return { id: 'mild', name: '轻度侵蚀', description: '手脚发凉，暂不影响行动。留意雾中停留时间。', effortMultiplier: 1 };
  return { id: 'stable', name: '状态稳定', description: '尚无明显侵蚀症状。', effortMultiplier: 1 };
}
