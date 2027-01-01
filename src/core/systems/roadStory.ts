import type { EventChoice, GameState } from '../types';

export const ROAD_MAIN_QUESTS = ['main_link_settlements', 'main_trace_outage', 'main_reopen_routes'] as const;
const escortChoices = new Set(['hc_return_school', 'hc_city_to_poplar', 'hc_visit_noah', 'hc_back_poplar',
  'main_poplar_to_qinghe', 'main_qinghe_to_oran', 'main_oran_to_qinghe']);

/** 备用灯路线的收益同时作用于按钮预览与实际耗时；不缩短首次试走。 */
export function roadServiceChoice(s: GameState, choice: EventChoice): EventChoice {
  if (!s.player.flags.routes_opened || !s.player.flags.routes_backup_cache || !escortChoices.has(choice.id)) return choice;
  return { ...choice, effects: choice.effects.map(effect => effect.type === 'advanceTime'
    ? { ...effect, minutes: Math.max(1, effect.minutes - 30) } : effect) };
}

/** 目标指向当前能走到的换乘站，城际移动仍由带护送的剧情结算。 */
export function roadStoryObjective(s: GameState) {
  const f = s.player.flags;
  if (!f.poplar_restored || f.routes_epilogue) return;
  const step = (id: string, mapNodeId: string, title: string, description: string) => ({ id, mapNodeId, title, description });
  const atPoplar = s.locationId.startsWith('poplar_');
  const atQinghe = s.locationId.startsWith('qinghe_');
  const here = atPoplar ? 'poplar' : atQinghe ? 'qinghe' : 'oran';
  const reach = (region: 'poplar' | 'qinghe' | 'oran', goal: ReturnType<typeof step>) => {
    if (region === here) return goal;
    const station = `${here}_station`;
    const destination = region === 'oran' ? '奥兰大学' : region === 'poplar' ? '白杨镇' : '青河镇';
    return step(`${goal.id}_travel`, station, `前往${destination}`, `先到车站随护送队前往${destination}，清晨六点到上午十点出发。到达后${goal.description}`);
  };
  if (!f.roads_started) return reach('poplar', step('roads_start', 'poplar_station', '灯亮以后，消息还没到', '找白杨镇车站的值班员，看看沿线的求助登记。'));
  if (!f.roads_poplar_roster) return reach('poplar', step('roads_roster', 'town_library', '先把要找的人写下来', '在图书馆抄好寻人和缺药登记，交接镇里的维修记录。'));
  if (!f.roads_qinghe_report) return reach('qinghe', step('roads_qinghe', 'qinghe_town', '河边街的消息', '去河边街的临时登记桌，核对青河镇的名单和旧桥情况。'));
  if (!f.roads_qinghe_lamps) return reach('qinghe', step('roads_lamps', 'qinghe_station', '先留好落脚处', '在青河镇车站帮工人修好两盏独立灯，划出卸药和点名的位置。'));
  if (!f.roads_reports_delivered) return reach('oran', step('roads_deliver', 'oran_station', '把两镇的消息带回来', '把两镇名单和停魔记录交给奥兰站值班员。'));
  if (!f.outage_tower_read) return reach('oran', step('outage_tower', 'magic_tower', '比爆裂更早的灯闪', '在九点到十一点半找塔里的霍尔老师，核对塔内和两镇的记录。'));
  if (!f.outage_model_tested) return reach('oran', step('outage_model', 'lecture_hall', '把猜测放到教具上试', '在十三点到十五点半到阶梯教室，和霍尔老师做一次断线试验，无需课程考核。'));
  if (!f.outage_plan_chosen) return reach('oran', step('outage_plan', 'oran_station', '先送什么，怎么送', '在奥兰站听完物资清单，决定先增设备用灯，还是先送一批急需的药和信。'));
  if (!f.outage_trial_done) return reach('oran', step('outage_trial', 'oran_station', '第一次试走', '六点到十点随铁路工人完成检修路试走；坏桥绕行，沿途主线保持断开。'));
  if (!f.routes_poplar_handover) return reach('poplar', step('routes_poplar', 'magic_academy', '教会下一班的人', '在镇魔法学院把停机检查和换灯方法交给两名镇民，留下一份能看懂的记录。'));
  if (!f.routes_qinghe_handover) return reach('qinghe', step('routes_qinghe', 'qinghe_town', '有人接手的河边街', '在河边街和值班的人演练消息交接和换灯，确认老人也知道撤回哪里。'));
  if (!f.routes_opened) return reach('oran', step('routes_open', 'oran_station', '把护送班次写上墙', '在奥兰站确认三地都已有人接班，公布护送班次和停走条件。'));
  return reach('oran', step('routes_epilogue', 'lecture_hall', '迟到的第一份作业', '十三点到十五点半把沿线记录交给霍尔老师，听听这份实作报告的评语。'));
}
