import type { ExploreCardDefV2 } from './config';
import { COMMON_AND_SPECIAL_CARDS } from './cardsCommon';
import { OUTDOOR_CARDS } from './cardsOutdoor';
import { INDOOR_CARDS } from './cardsIndoor';
import { STORY_CARDS } from './cardsStory';

/**
 * 全量种子事件卡：通用池（10+）+ 驻地突发池（foothold）+ 隐藏线索池（hidden）
 * + 12 个探索区域专属池（每区专属卡 + 尾卡）+ 结界衰减/撤离冲散剧情池（story）。
 */
export const EXPLORE_CARDS_V2: ExploreCardDefV2[] = [
  ...COMMON_AND_SPECIAL_CARDS,
  ...OUTDOOR_CARDS,
  ...INDOOR_CARDS,
  ...STORY_CARDS,
];
