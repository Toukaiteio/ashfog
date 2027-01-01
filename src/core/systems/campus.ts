import { grantPlayerTrait } from './playerTraits';
import { UNIFIED_WORLD_EDGES, UNIFIED_WORLD_NODES } from '../../content/exploreMaps/maps/unifiedWorld';
import type { GameEngine } from '../GameEngine';
import type { ContentRegistry } from '../Registry';
import type { Effect, EventChoice, GameState } from '../types';
import { getAccessibleItemCount } from '../itemRouting';
import { isNpcPermanentlyRemoved } from '../npc/state';
import { AILIN_PREVIEW_STAGE } from './ailinPreview';
import { knowsSpell, regionMetaByNodeId } from './config';
import { grantLoreFragment } from './npcEco';
import { awardExperience, dexterityMinutes, payableSpellMp, spellMpCost } from './progression';
import { homecomingObjective, protectedHomecomingSite } from './homecoming';

/** 顺序只是给任务栏的建议；几条支路可以穿插施工。 */
export const CAMPUS_WORKS = [
  ['water_room', 'water_valve_fixed', '修好公共水房的阀门'],
  ['keeper_room', 'keeper_lamp_fixed', '点亮宿管值班室的灯'],
  ['corridor_dorm', 'corridor_door_fixed', '修好公共走廊的门'],
  ['study_room', 'study_lamp_fixed', '修复自习室的灯'],
  ['boiler_room', 'boiler_pipe_fixed', '接好炉房的供暖管'],
  ['dorm_outskirts', 'outskirts_lamp_fixed', '点亮宿舍楼外的灯'],
  ['dorm_outskirts', 'outskirts_wall_fixed', '补上宿舍外墙的缺口'],
  ['shed_yard', 'shed_awning_fixed', '修好后勤棚屋的顶棚'],
  ['bleachers', 'bleachers_fence_fixed', '修好看台护栏'],
  ['sports_field', 'track_cleared', '清出操场跑道'],
  ['back_lot', 'back_lot_patrolled', '巡查校园后空地'],
  ['clinic_wing', 'clinic_bench_fixed', '修复校医室的配药台'],
  ['lecture_hall', 'lecture_array_fixed', '修复阶梯教室的示范法阵'],
  ['teaching_corridor', 'teach_window_sealed', '封住教学楼走廊的破窗'],
  ['teaching_corridor', 'teach_lamp_fixed', '点亮教学楼走廊的灯'],
  ['campus_fountain', 'fountain_bed_fixed', '恢复喷泉花坛的药圃'],
  ['campus_shop', 'shop_shutter_fixed', '修好小卖部的卷帘门'],
  ['campus_shop', 'shop_lamp_fixed', '点亮小卖部的灯'],
  ['canteen', 'canteen_stove_fixed', '修好食堂的炉灶'],
  ['main_boulevard', 'boulevard_lamp_fixed', '接通石板大道的路灯'],
  ['south_gate', 'gate_post_fixed', '在南门设岗'],
  ['rooftop', 'rooftop_lamp_fixed', '修好天台的灯'],
] as const;

const works = new Set<string>(CAMPUS_WORKS.map(([, key]) => key));
const sites = new Map(UNIFIED_WORLD_NODES.filter(n => n.group === 'campus' || n.group === 'dorm' || n.group === 'exile').map(n => [n.nodeId, n]));
const links = new Map<string, string[]>();
for (const { from, to } of UNIFIED_WORLD_EDGES) {
  if (!links.has(from)) links.set(from, []);
  if (!links.has(to)) links.set(to, []);
  links.get(from)!.push(to);
  links.get(to)!.push(from);
}

export function campusReady(s: GameState): boolean {
  const f = s.player.flags;
  return Boolean(f.campus_relay && f.campus_roof && f.campus_stand && f.campus_brew && CAMPUS_WORKS.every(([, flag]) => f[flag]));
}

export function towerOpen(s: GameState): boolean {
  return Boolean(s.player.flags.campus_restored || (s.player.flags.campus_isolated && campusReady(s)));
}

/** 只把与宿舍接成一段的设施算进庇护。先修远处的灯不会隔着断路生效。 */
export function safeCampusNodes(s: GameState): ReadonlySet<string> {
  const f = s.player.flags;
  const safe = new Set<string>();
  if (!f.prologue_completed) return safe;
  const wired = new Set(['dorm_hall', 'dorm_hub', 'dorm_304', 'corridor_dorm']);
  for (const [id, flag] of CAMPUS_WORKS) if (f[flag]) wired.add(id);
  if (!f.outskirts_lamp_fixed) wired.delete('dorm_outskirts');
  if (!f.teach_lamp_fixed) wired.delete('teaching_corridor');
  if (!f.shop_lamp_fixed) wired.delete('campus_shop');
  if (f.campus_isolated) wired.add('central_plaza');
  if (f.campus_restored) {
    for (const node of sites.values()) if (node.group !== 'exile') wired.add(node.id);
  }
  if (f.exile_started && f.exile_anchor_lit) wired.add('drain_stone_room');
  safe.add('dorm_hall');
  for (const point of safe) {
    for (const next of links.get(point) ?? []) if (wired.has(next)) safe.add(next);
  }
  return safe;
}

/** 分灯有自己的魔石，不能让在外作业额外耗掉宿舍总灯的燃料。 */
export function protectedSite(s: GameState): boolean {
  if (protectedHomecomingSite(s)) return true;
  const site = sites.get(s.locationId);
  if (!site || site.group === 'exile') return false;
  if (s.player.flags.campus_restored) return true;
  if (['dorm_hall', 'dorm_hub', 'dorm_304', 'corridor_dorm'].includes(site.id)) return false;
  return safeCampusNodes(s).has(site.id);
}

export function campusObjective(s: GameState) {
  const f = s.player.flags;
  if (f.campus_restored) return homecomingObjective(s);
  if (!f.prologue_completed || f.campus_restored || f[AILIN_PREVIEW_STAGE] === 'visiting' || f[AILIN_PREVIEW_STAGE] === 'guests') return;
  const step = (id: string, mapNodeId: string, title: string, description: string) => ({ id, mapNodeId, title, description });
  if (s.timedObjectives?.find_ailin?.status === 'active') return f.ailin_found_pending_return
    ? step('bring_ailin', 'dorm_hall', '送艾琳回去', '把艾琳送到宿舍楼大厅，找人帮忙。')
    : step('look_for_ailin', 'back_lot', '找到艾琳', '去校园后空地看看，留意泥地上的脚印。');
  if (s.quests.side_find_noah?.status === 'active' && !isNpcPermanentlyRemoved(s, 'noah')) {
    return step('find_noah', 'central_plaza', '寻找诺亚', '回广场花坛附近找人。先别急着修灯。');
  }
  if (f.ailin_ready_to_wake && !f[AILIN_PREVIEW_STAGE]) return step('visit', 'dorm_304', '去看看艾琳', '回自己的寝室接杯热水，去 304 敲门。');
  if (!f.campus_test) {
    if (f[AILIN_PREVIEW_STAGE] === 'heard') return step('black_fog', 'dorm_hall', '了解黑雾', '问问照看总灯的老师，亮着的魔石灯会把雾引过去吗？');
    if (f.campus_register) return step('report', 'dorm_hall', '两盏灯', '拿着值班记录去大厅，找守着总灯的老师。');
    if (f.lina_ailin_stage === 'completed' && s.npcs.ailin?.status === 'coma' && !f[AILIN_PREVIEW_STAGE]) {
      return step('care', 'dorm_304', '照应艾琳', '在自己的寝室安排照护。一天去一趟，也可以请诺亚帮忙。');
    }
    if (!f.horl_known) return step('meet', 'dorm_hall', '先安顿下来', '去宿舍楼大厅，问问守着魔石灯的人。');
    return step('register', 'keeper_room', '查看值班记录', '宿管值班室里有路灯的检修记录，顺便找找天台的钥匙。');
  }
  if (!f.campus_probe) return step('probe', 'teaching_corridor', '教学楼后的灯', '从教学楼走廊绕到背面，用微光探路查灯座。');
  if (!f.campus_relay && f.lecture_array_fixed) return step('relay', 'lecture_hall', '试接回路', '在阶梯教室复原灯座的纹路，试着让魔力绕开坏掉的那一段。');
  if (!f.campus_brew && f.clinic_bench_fixed) return step('brew', 'clinic_wing', '帮忙配药', '在校医室配一份恢复药剂。药草和蒸馏水都能就地找到。');
  if (!f.campus_roof && f.rooftop_lamp_fixed) return step('roof', 'rooftop', '在天台观测', '沿灯光的方向找出异样的支路，再到操场看台核对。');
  if (!f.campus_stand && f.campus_roof && f.bleachers_fence_fixed) return step('stand', 'bleachers', '换个方向再看', '在看台上比对天台的记录，确认哪一条线通往广场。');
  const next = CAMPUS_WORKS.find(([, flag]) => !f[flag]);
  if (next) {
    if (next[0] === 'rooftop' && !getAccessibleItemCount(s, 'dorm_spare_key')) return step('key', 'keeper_room', '找天台钥匙', '去宿管值班室找一把备用钥匙。');
    const done = CAMPUS_WORKS.filter(([, flag]) => f[flag]).length;
    return step(next[1], next[0], next[2], `校园设施 ${done} / ${CAMPUS_WORKS.length}。可以先修别处，连到宿舍的路就有了庇护。`);
  }
  if (!f.campus_isolated) return step('isolate', 'central_plaza', '隔开故障线路', '回中央广场，先给各处的灯安排备用供魔，再断开塔线。');
  if (!f.campus_aligned) return step('align', 'magic_tower', '校准聚能环', '进塔，把示范法阵上练过的接法用在聚能环上。');
  return step('restore', 'magic_tower', '恢复校园供魔', '确认广场上的信号，逐段接回校园的线路。');
}

const sources: Record<string, string> = {
  herb: '宿舍楼外围', stone_shard: '宿舍楼外围', distilled_water: '校医室', clean_water: '水房',
  mat_metal: '炉房', mat_tape: '公共走廊', mat_wire: '炉房', scrap_wood: '后勤棚屋院',
  mat_copper: '炉房', resin_glue: '后勤棚屋院', bandage: '校医室',
  waxed_cloth: '后勤棚屋院', scrap_lampcore: '炉房', clean_linen: '水房', mat_dust: '炉房',
  scrap_cloth: '公共走廊', mat_paper: '自习室', rations: '小卖部', dorm_spare_key: '值班室',
};

export function missingMaterials(choice: EventChoice, s: GameState, reg: ContentRegistry): string | null {
  const missing: string[] = [];
  for (const e of choice.effects) {
    if (e.type !== 'removeItem') continue;
    const lack = (e.count ?? 1) - getAccessibleItemCount(s, e.itemId);
    if (lack <= 0) continue;
    const source = sources[e.itemId];
    missing.push(`${reg.t(reg.items.get(e.itemId).nameKey)} ×${lack}${source ? `（${source}）` : ''}`);
  }
  return missing.length ? `还缺${missing.join('、')}` : null;
}

function repairFlag(effects: Effect[]): string | undefined {
  for (const e of effects) if (e.type === 'setFlag' && e.value === true && works.has(e.key)) return e.key;
}

/** 在选项进入视图前折算一次。执行仍从原始节点重新求值，不信任按钮上的旧价格。 */
export function campusChoice(s: GameState, nodeId: string, choice: EventChoice): EventChoice[] {
  const site = sites.get(nodeId);
  if (!site || !s.player.flags.prologue_completed) return [priceSpellChoice(s, choice)];
  const flags = s.player.flags;
  const repair = repairFlag(choice.effects);
  if (repair && flags[repair]) return [];
  if (choice.id === 'grid_isolate_line' && !campusReady(s)) return [];
  if (choice.id === 'grid_ward' && (protectedSite(s) || (nodeId === 'campus_shop' && flags.shop_shutter_fixed) || (nodeId === 'teaching_corridor' && flags.teach_window_sealed))) return [];
  if (choice.id === 'grid_brew' && (!flags.campus_probe || !flags.clinic_bench_fixed || flags.campus_brew)) return [];
  if ((choice.id === 'grid_brew_again' || choice.id === 'grid_brew_quick') && !flags.campus_brew) return [];
  if (choice.id === 'horl_fuel_lamp' && flags.campus_restored) return [];
  if (choice.id === 'grid_register' && (s.timedObjectives?.find_ailin?.status === 'active' || flags[AILIN_PREVIEW_STAGE] === 'heard')) return [];
  if (choice.id === 'grid_drain' && s.time < 3 * 1440 && !flags.has_sewer_map) return [];
  if (nodeId === 'dorm_hub' || (nodeId === 'dorm_hall' && !choice.id.startsWith('grid_'))) return [priceSpellChoice(s, choice)];
  const sheltered = protectedSite(s);
  if (sheltered && choice.effects.some(e => e.type === 'startCombat')) return [];
  const gathering = !choice.advancesStory && choice.effects.some(e => e.type === 'addItem');
  const salvage = gathering && knowsSpell(s, 'field_salvage');
  const effects = choice.effects.map((e): Effect => {
    if (e.type === 'advanceTime' && choice.practice === 'survey' && flags.trait_high_watch) {
      return { ...e, minutes: Math.ceil(e.minutes / 2) };
    }
    if (e.type === 'advanceTime' && (repair || gathering) && !choice.practice) {
      return { ...e, minutes: dexterityMinutes(s, salvage ? Math.max(1, Math.ceil(e.minutes * 0.8)) : e.minutes) };
    }
    return e;
  });
  if (flags.campus_ward_site === nodeId && choice.effects.some(e => e.type === 'advanceTime') && choice.id !== 'grid_ward') {
    effects.push({ type: 'setFlag', key: 'campus_ward_site', value: false });
  }
  if (gathering && flags.trait_salvage_hand && effects.some(e => e.type === 'addItem' && e.itemId === 'scrap_cloth')) {
    effects.push({ type: 'addItem', itemId: 'scrap_cloth', count: 1 });
  }
  return [priceSpellChoice(s, { ...choice, effects })];
}

/** 校园和校外剧情共用同一套法术消耗、熟练度与队伍减耗规则。 */
function priceSpellChoice(s: GameState, choice: EventChoice): EventChoice {
  if (!choice.manaCost) return choice;
  const cost = payableSpellMp(s, choice.manaCost, choice.spellId);
  return { ...choice, manaCost: cost, effects: [
    { type: 'modifyStat', target: 'aether', delta: -spellMpCost(s, choice.manaCost, choice.spellId) },
    ...choice.effects,
  ] };
}

/** 不按点击次数刷进度。三种不同的发现和一次修复即可掌握一处地点。 */
export function creditCampusAction(engine: GameEngine, nodeId: string, choice: EventChoice, assisted: boolean): void {
  if (choice.id.startsWith('main_') || choice.effects.some(e => e.type === 'startFestivalActivity' || e.type === 'regionalEncounter')) return;
  const site = sites.get(nodeId);
  if (!site || choice.effects.some(e => e.type === 'gotoNode' || e.type === 'startCombat')) return;
  const s = engine.store.getState();
  const story = choice.id.startsWith('grid_');
  if (!s.player.flags.prologue_completed || (!story && (nodeId === 'dorm_hub' || nodeId === 'dorm_hall'))) return;
  for (const e of choice.effects) {
    if (e.type === 'setFlag' && e.key.startsWith('frag_') && e.value === true) grantLoreFragment(engine, e.key);
  }
  const seen = `discovery_${choice.id}`;
  const first = !s.player.flags[seen];
  const repair = repairFlag(choice.effects);
  const xp = first ? (repair || story ? 24 : 8) : 0;
  engine.store.mutate(st => {
    st.player.flags[seen] = true;
    if (choice.practice) {
      const key = `practiced_${choice.practice}`;
      st.player.flags[key] = Number(st.player.flags[key] ?? 0) + 1;
    }
    if (xp || choice.practice) awardExperience(st, xp + (choice.practice && !assisted ? 8 : 0));
  });
  if (repair || choice.id === 'drain_calibrate') engine.simulation.syncLampBuffs();
  if (!first) return;
  const meta = regionMetaByNodeId(nodeId);
  const id = meta?.id ?? site.id;
  const prev = s.regionIntel[id]?.exploration ?? 0;
  const next = Math.min(100, prev + (repair ? 40 : 25));
  if (next === prev) return;
  engine.effects.dispatchOne({ type: 'updateRegionIntel', regionId: id, exploration: next, intelLevel: 'visited' });
  if (!meta) return;
  if (prev < 50 && next >= 50 && !s.regionRewards50?.includes(id)) {
    engine.store.mutate(st => { (st.regionRewards50 ??= []).push(id); });
    engine.effects.dispatch(meta.fiftySupply.map(i => ({ type: 'addItem', ...i })));
    const items = meta.fiftySupply.map(i => `${engine.reg.t(engine.reg.items.get(i.itemId).nameKey)} ×${i.count}`).join('、');
    if (items) engine.appendLog('campus.supply', 'system', { items });
  }
  if (next === 100 && meta.trait) {
    engine.store.mutate(state => grantPlayerTrait(state, meta.trait!));
    engine.appendLog('campus.trait', 'safe', { name: meta.traitName ?? meta.trait });
  }
}

export function restoreCampusState(s: GameState): void {
  const f = s.player.flags;
  for (const fragment of s.loreFragments) f[fragment] = true;
  if (!s.learnedSpells.includes('glimmer_bolt')) s.learnedSpells.push('glimmer_bolt');
  if ((f[AILIN_PREVIEW_STAGE] === 'returned' || f[AILIN_PREVIEW_STAGE] === 'guests' || f[AILIN_PREVIEW_STAGE] === 'heard') && s.npcs.ailin?.status === 'coma' && !isNpcPermanentlyRemoved(s, 'ailin')) {
    s.npcs.ailin.status = 'normal';
    f.ailin_ready_to_wake = false;
    f.noah_helping_ailin = false;
  }
  if (s.locationId === 'exile_drain_room') f.exile_started = true;

}
