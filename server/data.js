/**
 * 《出包魔法师》Abraca...what? 原版咒语与基础常量配置
 */

const MAX_LIFE = 6;
const WIN_SCORE = 8;
const HAND_SIZE = 5;
const SECRET_COUNT = 4;
const MIN_PLAYERS = 2;
const MAX_PLAYERS = 5;

// 原版 6 面 1~3 点魔法骰（1、2、3 各两面，等概率）
const DIE_FACES = [1, 1, 2, 2, 3, 3];

// 原版按人数的开局明置移除咒语石数量
// 2人局移除12块明置在中央图板，3人局移除6块，4~5人局不移除
const INITIAL_REVEAL_BY_PLAYERS = {
  2: 12,
  3: 6,
  4: 0,
  5: 0
};

const AVATAR_COLORS = ['#f59e0b', '#38bdf8', '#ec4899', '#34d399', '#a78bfa'];

const BOT_NAMES = [
  '梅林 Bot',
  '甘道夫 Bot',
  '摩根娜 Bot',
  '阿布拉卡 Bot',
  '星辰大法师 Bot'
];

// 8 种原版魔法，编号 N 同时等于该魔法在牌库中的总数量（合计 1+2+3+4+5+6+7+8 = 36 块）
const SPELLS = [
  {
    id: 1,
    count: 1,
    name: '古代巨龙',
    en: 'Ancient Dragon',
    icon: '🐉',
    art: 'assets/spell-1-dragon.jpg',
    color: '#ef4444',
    accent: '#fca5a5',
    glow: 'rgba(239, 68, 68, 0.5)',
    usesDie: true,
    targetType: 'all_others',
    shortDesc: '掷骰(1-3)，其他所有人扣对应血量',
    detailDesc: '成功：掷 1~3 点魔法骰，所有其他魔法师失去等量生命。失败反噬：掷骰并让自己失去等量生命！'
  },
  {
    id: 2,
    count: 2,
    name: '黑暗幽灵',
    en: 'Dark Ghost',
    icon: '👻',
    art: 'assets/spell-2-ghost.jpg',
    color: '#a855f7',
    accent: '#d8b4fe',
    glow: 'rgba(168, 85, 247, 0.5)',
    usesDie: false,
    targetType: 'self_and_others',
    shortDesc: '其他所有人 -1 血，自己 +1 血',
    detailDesc: '成功：所有其他魔法师各失去 1 点生命，自己恢复 1 点生命（上限 6 点）。'
  },
  {
    id: 3,
    count: 3,
    name: '甜蜜的梦',
    en: 'Sweet Dreams',
    icon: '🌙',
    art: 'assets/spell-3-dream.jpg',
    color: '#eab308',
    accent: '#fde047',
    glow: 'rgba(234, 179, 8, 0.45)',
    usesDie: true,
    targetType: 'self',
    shortDesc: '掷骰(1-3)，自己回复对应血量',
    detailDesc: '成功：掷 1~3 点魔法骰，自己恢复等量生命（不超过上限 6 点）。'
  },
  {
    id: 4,
    count: 4,
    name: '猫头鹰',
    en: 'Owl',
    icon: '🦉',
    art: 'assets/spell-4-owl.jpg',
    color: '#3b82f6',
    accent: '#93c5fd',
    glow: 'rgba(59, 130, 246, 0.5)',
    usesDie: false,
    targetType: 'secret',
    shortDesc: '偷看并收藏 1 块秘密石，存活 +1 分',
    detailDesc: '成功：从中央秘密咒语堆取 1 块暗置到自己面前并私密偷看；若本轮结束时仍存活，每块收藏的秘密石额外 +1 分！'
  },
  {
    id: 5,
    count: 5,
    name: '闪电暴风雨',
    en: 'Lightning Storm',
    icon: '⚡',
    art: 'assets/spell-5-lightning.jpg',
    color: '#06b6d4',
    accent: '#67e8f9',
    glow: 'rgba(6, 182, 212, 0.5)',
    usesDie: false,
    targetType: 'neighbors',
    shortDesc: '左家与右家各 -1 血（2人局对手 -1）',
    detailDesc: '成功：你左手边与右手边的魔法师各失去 1 点生命（2人局仅 1 名对手，失去 1 点生命）。'
  },
  {
    id: 6,
    count: 6,
    name: '暴风雪',
    en: 'Blizzard',
    icon: '❄️',
    art: 'assets/spell-6-blizzard.jpg',
    color: '#38bdf8',
    accent: '#bae6fd',
    glow: 'rgba(56, 189, 248, 0.5)',
    usesDie: false,
    targetType: 'left',
    shortDesc: '左手边玩家 -1 血',
    detailDesc: '成功：你左手边（顺时针下家）的魔法师失去 1 点生命。'
  },
  {
    id: 7,
    count: 7,
    name: '火球术',
    en: 'Fireball',
    icon: '🔥',
    art: 'assets/spell-7-fireball.jpg',
    color: '#f97316',
    accent: '#fdba74',
    glow: 'rgba(249, 115, 22, 0.5)',
    usesDie: false,
    targetType: 'right',
    shortDesc: '右手边玩家 -1 血',
    detailDesc: '成功：你右手边（逆时针上家）的魔法师失去 1 点生命。'
  },
  {
    id: 8,
    count: 8,
    name: '魔法药水',
    en: 'Magic Potion',
    icon: '🧪',
    art: 'assets/spell-8-potion.jpg',
    color: '#10b981',
    accent: '#6ee7b7',
    glow: 'rgba(16, 185, 129, 0.5)',
    usesDie: false,
    targetType: 'self',
    shortDesc: '自己回复 +1 血',
    detailDesc: '成功：自己恢复 1 点生命（不超过上限 6 点）。'
  }
];

const SPELL_MAP = Object.fromEntries(SPELLS.map((s) => [s.id, s]));

module.exports = {
  MAX_LIFE,
  WIN_SCORE,
  HAND_SIZE,
  SECRET_COUNT,
  MIN_PLAYERS,
  MAX_PLAYERS,
  DIE_FACES,
  INITIAL_REVEAL_BY_PLAYERS,
  AVATAR_COLORS,
  BOT_NAMES,
  SPELLS,
  SPELL_MAP
};
