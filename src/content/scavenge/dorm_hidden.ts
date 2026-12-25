import type { ScavengePoolDef } from '../../core/types';

/**
 * 学生宿舍区隐藏搜刮彩蛋池（预埋数据，供后续宿舍区搜刮玩法调用）：
 * noah_shampoo 独立于广场互动选项，但受 !hasFlag('noah_permanently_removed') 与 npcRemoved 双重约束。
 */
const pool: ScavengePoolDef = {
  id: 'dorm_area_hidden',
  entries: [
    {
      itemId: 'noah_shampoo',
      npcId: 'noah',
      condition: { not: { hasFlag: 'noah_permanently_removed' } },
      weight: 1,
    },
  ],
};

export default pool;
