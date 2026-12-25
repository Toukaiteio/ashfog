import heartbeat from '@phosphor-icons/core/assets/regular/heartbeat.svg?raw';
import sparkle from '@phosphor-icons/core/assets/regular/sparkle.svg?raw';
import skull from '@phosphor-icons/core/assets/regular/skull.svg?raw';
import scales from '@phosphor-icons/core/assets/regular/scales.svg?raw';
import flame from '@phosphor-icons/core/assets/regular/flame.svg?raw';
import drop from '@phosphor-icons/core/assets/regular/drop.svg?raw';
import bread from '@phosphor-icons/core/assets/regular/bread.svg?raw';
import ticket from '@phosphor-icons/core/assets/regular/ticket.svg?raw';
import pill from '@phosphor-icons/core/assets/regular/pill.svg?raw';
import diamond from '@phosphor-icons/core/assets/regular/diamond.svg?raw';
import lamp from '@phosphor-icons/core/assets/regular/lamp.svg?raw';
import biohazard from '@phosphor-icons/core/assets/regular/biohazard.svg?raw';
import cloudFog from '@phosphor-icons/core/assets/regular/cloud-fog.svg?raw';
import cloud from '@phosphor-icons/core/assets/regular/cloud.svg?raw';
import wind from '@phosphor-icons/core/assets/regular/wind.svg?raw';
import tent from '@phosphor-icons/core/assets/regular/tent.svg?raw';
import shield from '@phosphor-icons/core/assets/regular/shield.svg?raw';
import clock from '@phosphor-icons/core/assets/regular/clock.svg?raw';
import floppyDisk from '@phosphor-icons/core/assets/regular/floppy-disk.svg?raw';
import check from '@phosphor-icons/core/assets/regular/check.svg?raw';
import archive from '@phosphor-icons/core/assets/regular/archive.svg?raw';
import gearSix from '@phosphor-icons/core/assets/regular/gear-six.svg?raw';
import house from '@phosphor-icons/core/assets/regular/house.svg?raw';
import list from '@phosphor-icons/core/assets/regular/list.svg?raw';
import bookOpen from '@phosphor-icons/core/assets/regular/book-open.svg?raw';
import backpack from '@phosphor-icons/core/assets/regular/backpack.svg?raw';
import binoculars from '@phosphor-icons/core/assets/regular/binoculars.svg?raw';
import mapTrifold from '@phosphor-icons/core/assets/regular/map-trifold.svg?raw';
import lock from '@phosphor-icons/core/assets/regular/lock.svg?raw';
import arrowRight from '@phosphor-icons/core/assets/regular/arrow-right.svg?raw';
import pkg from '@phosphor-icons/core/assets/regular/package.svg?raw';
import circle from '@phosphor-icons/core/assets/regular/circle.svg?raw';
import bowlFood from '@phosphor-icons/core/assets/regular/bowl-food.svg?raw';
import leaf from '@phosphor-icons/core/assets/regular/leaf.svg?raw';

/**
 * 全站唯一图标来源：Phosphor Icons regular 字重（禁止混用其他图标库或 Emoji）。
 * 数据层只保存字符串 key，由 Icon 组件统一映射为 SVG。
 */
export const ICON_SVGS = {
  heartbeat,
  sparkle,
  skull,
  scales,
  flame,
  drop,
  bread,
  ticket,
  pill,
  diamond,
  lamp,
  biohazard,
  'cloud-fog': cloudFog,
  cloud,
  wind,
  tent,
  shield,
  clock,
  'floppy-disk': floppyDisk,
  check,
  archive,
  'gear-six': gearSix,
  house,
  list,
  'book-open': bookOpen,
  backpack,
  binoculars,
  'map-trifold': mapTrifold,
  lock,
  'arrow-right': arrowRight,
  package: pkg,
  circle,
  'bowl-food': bowlFood,
  leaf,
} as const;

export type IconName = keyof typeof ICON_SVGS;
