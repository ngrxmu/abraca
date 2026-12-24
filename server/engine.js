/**
 * 《出包魔法师》Abraca...what? 核心规则引擎与贝叶斯推理 AI
 *
 * 严格遵循原版实体桌游规则：
 * - 36 块咒语石（1~8 号各 N 块），每轮洗匀后暗置 4 块秘密咒语石。
 * - 2 人局开局明置 12 块至图板，3 人局明置 6 块，4~5 人局明置 0 块。
 * - 每位玩家起始 6 血、面前立放 5 块咒语石（仅他人可见，自己不可见）。
 * - 顺时针为左手边（leftIdx = (idx + 1) % n），逆时针为右手边（rightIdx = (idx - 1 + n) % n）。
 * - 每回合必须至少施法 1 次；成功后可结束回合或继续连击，连击编号必须 >= 上一次施法编号。
 * - 施法失败（出包）：普通咒语扣 1 血，1 号古代巨龙掷 1~3 骰扣对应血量；回合立刻结束。
 * - 回合结束补牌至 5 张（牌库不足则抽完为止，本轮不重洗弃牌）。
 * - 本轮结束条件：任意玩家清空手牌（其他所有人生命归 0，清空者 +3 分 + 猫头鹰加分），
 *   或任意玩家生命归 0（击杀者 +3 分，其余存活者 +1 分，自爆则其余存活者各 +1 分，所有存活者另加猫头鹰秘密石分）。
 * - 下一轮起始玩家：导致上一轮结束的玩家。
 * - 终局：任意玩家率先达到 >= 8 分；同轮多人达标按总分 > 本轮剩余血量 > 共享胜利判定。
 */

const {
  MAX_LIFE,
  WIN_SCORE,
  HAND_SIZE,
  SECRET_COUNT,
  DIE_FACES,
  INITIAL_REVEAL_BY_PLAYERS,
  SPELLS,
  SPELL_MAP
} = require('./data');

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function rollMagicDie() {
  return DIE_FACES[Math.floor(Math.random() * DIE_FACES.length)];
}

function createFullDeck(roundNumber) {
  const deck = [];
  let seq = 1;
  for (const spell of SPELLS) {
    for (let i = 0; i < spell.count; i++) {
      deck.push({
        uid: `r${roundNumber}-s${spell.id}-${seq++}`,
        spellId: spell.id
      });
    }
  }
  return shuffle(deck);
}

function createBoardSlots() {
  const slots = {};
  for (let id = 1; id <= 8; id++) {
    slots[id] = [];
  }
  return slots;
}

function createGameState(roomPlayers, options = {}) {
  const players = roomPlayers.map((p, idx) => ({
    id: p.id,
    name: p.name,
    opyUsername: p.isBot ? '' : (p.username || p.opyUsername || ''),
    isBot: !!p.isBot,
    avatarColor: p.avatarColor || '#f59e0b',
    seatIndex: idx,
    score: 0,
    life: MAX_LIFE,
    hand: [],        // [{ uid, spellId, drawnTurn }]
    owlStones: [],   // [{ uid, spellId }]
    lastReplenishTurn: 0,
    // AI 推理记忆：记录本轮中自己猜错过的咒语及其所在手牌集合，以便精准避雷
    botMissedInfo: {} // spellId -> Set<uid> (手牌快照中确定不含该咒语的 uid 集合)
  }));

  const starterIdx =
    typeof options.starterIndex === 'number' && options.starterIndex >= 0 && options.starterIndex < players.length
      ? options.starterIndex
      : Math.floor(Math.random() * players.length);

  const game = {
    status: 'playing',      // 'playing' | 'finished'
    phase: 'turn',          // 'turn' | 'round_over' | 'finished'
    roundNumber: 0,
    turnNumber: 0,
    players,
    currentPlayerIndex: starterIdx,
    lastCastSpell: null,    // 本回合上一次成功施展的咒语编号（连击约束 >= lastCastSpell）
    castCountThisTurn: 0,
    boardSlots: createBoardSlots(),
    secretPool: [],         // 剩余在中央的秘密咒语石（最多4块）
    drawPile: [],
    initialRevealCount: INITIAL_REVEAL_BY_PLAYERS[players.length] ?? 0,
    logs: [],
    eventSeq: 0,
    lastEvent: null,
    roundSummary: null,
    readyNextRound: [],     // round_over 阶段已点击“准备下一轮”的玩家 id
    winners: []
  };

  startNewRound(game, starterIdx);
  return game;
}

function addLog(game, text, kind = 'info') {
  game.logs.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    round: game.roundNumber,
    text,
    kind,
    ts: Date.now()
  });
  if (game.logs.length > 60) {
    game.logs.shift();
  }
}

function emitEvent(game, event) {
  game.eventSeq += 1;
  game.lastEvent = {
    seq: game.eventSeq,
    ts: Date.now(),
    ...event
  };
}

function startNewRound(game, starterIndex) {
  game.roundNumber += 1;
  game.turnNumber = 1;
  game.phase = 'turn';
  game.lastCastSpell = null;
  game.castCountThisTurn = 0;
  game.boardSlots = createBoardSlots();
  game.roundSummary = null;
  game.readyNextRound = [];

  const n = game.players.length;
  game.currentPlayerIndex = ((starterIndex % n) + n) % n;

  const deck = createFullDeck(game.roundNumber);

  // 1. 抽出 4 块秘密咒语石暗置中央
  game.secretPool = deck.splice(0, SECRET_COUNT);

  // 2. 按人数规则翻开初始明置咒语石（2人=12, 3人=6, 4~5人=0）
  const revealCount = INITIAL_REVEAL_BY_PLAYERS[n] ?? 0;
  game.initialRevealCount = revealCount;
  for (let i = 0; i < revealCount; i++) {
    const stone = deck.pop();
    if (stone) {
      game.boardSlots[stone.spellId].push({ ...stone, source: 'initial' });
    }
  }

  // 3. 重置玩家血量、手牌、猫头鹰收藏，并发 5 张手牌
  for (const p of game.players) {
    p.life = MAX_LIFE;
    p.owlStones = [];
    p.lastReplenishTurn = 0;
    p.botMissedInfo = {};
    p.hand = [];
    for (let k = 0; k < HAND_SIZE; k++) {
      const stone = deck.pop();
      if (stone) {
        p.hand.push({ ...stone, drawnTurn: 0 });
      }
    }
  }

  // 4. 剩余组成中央牌库
  game.drawPile = deck;

  const starter = game.players[game.currentPlayerIndex];
  const revealText = revealCount > 0 ? `，按 ${n} 人规则已明置 ${revealCount} 块咒语石` : '';
  addLog(
    game,
    `第 ${game.roundNumber} 轮开始！暗置 4 块秘密石${revealText}，由 ${starter.name} 先手施法。`,
    'round'
  );

  emitEvent(game, {
    type: 'ROUND_START',
    roundNumber: game.roundNumber,
    starterId: starter.id,
    starterName: starter.name,
    initialRevealCount: revealCount
  });
}

function getNeighborIndices(playerCount, idx) {
  const leftIdx = (idx + 1) % playerCount;
  const rightIdx = (idx - 1 + playerCount) % playerCount;
  return { leftIdx, rightIdx };
}

function replenishHand(game, player) {
  let drawn = 0;
  while (player.hand.length < HAND_SIZE && game.drawPile.length > 0) {
    const stone = game.drawPile.pop();
    player.hand.push({ ...stone, drawnTurn: game.turnNumber });
    drawn += 1;
  }
  player.lastReplenishTurn = drawn > 0 ? game.turnNumber : 0;
  return drawn;
}

function advanceTurn(game) {
  const active = game.players[game.currentPlayerIndex];
  const drawn = replenishHand(game, active);
  game.lastCastSpell = null;
  game.castCountThisTurn = 0;
  game.turnNumber += 1;
  game.currentPlayerIndex = (game.currentPlayerIndex + 1) % game.players.length;
  return drawn;
}

function finalizeRound(game, reason, triggerPlayer) {
  // reason: 'empty_hand' | 'knockout' | 'self_ko'
  if (reason === 'empty_hand') {
    // 原版规则：清空手牌时，其他所有玩家生命值立即归 0（不计存活、不获猫头鹰加分）
    for (const p of game.players) {
      if (p.id !== triggerPlayer.id) {
        p.life = 0;
      }
    }
  }

  const scoreChanges = [];
  for (const p of game.players) {
    let basePoints = 0;
    let owlBonus = 0;
    const survived = p.life > 0;

    if (reason === 'empty_hand') {
      if (p.id === triggerPlayer.id) {
        basePoints = 3;
        owlBonus = p.owlStones.length;
      }
    } else if (reason === 'knockout') {
      if (p.id === triggerPlayer.id && survived) {
        basePoints = 3;
        owlBonus = p.owlStones.length;
      } else if (survived) {
        basePoints = 1;
        owlBonus = p.owlStones.length;
      }
    } else if (reason === 'self_ko') {
      if (p.id !== triggerPlayer.id && survived) {
        basePoints = 1;
        owlBonus = p.owlStones.length;
      }
    }

    const totalAdded = basePoints + owlBonus;
    p.score += totalAdded;

    scoreChanges.push({
      id: p.id,
      name: p.name,
      opyUsername: p.isBot ? '' : (p.opyUsername || ''),
      isBot: Boolean(p.isBot),
      avatarColor: p.avatarColor,
      basePoints,
      owlBonus,
      totalAdded,
      newScore: p.score,
      remainingLife: p.life,
      eliminated: !survived
    });
  }

  // 记录本轮完整揭晓信息（手牌 + 4块秘密石）
  const revealedHands = {};
  for (const p of game.players) {
    revealedHands[p.id] = p.hand.map((s) => ({ uid: s.uid, spellId: s.spellId }));
  }

  const revealedSecrets = [];
  for (const p of game.players) {
    for (const s of p.owlStones) {
      revealedSecrets.push({
        uid: s.uid,
        spellId: s.spellId,
        ownerId: p.id,
        ownerName: p.name,
        ownerColor: p.avatarColor
      });
    }
  }
  for (const s of game.secretPool) {
    revealedSecrets.push({
      uid: s.uid,
      spellId: s.spellId,
      ownerId: null,
      ownerName: '未被揭晓',
      ownerColor: null
    });
  }

  // 判断是否有人达到胜利分数 >= 8
  const qualifiers = game.players.filter((p) => p.score >= WIN_SCORE);
  let winners = [];
  if (qualifiers.length > 0) {
    qualifiers.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.life - a.life;
    });
    const topScore = qualifiers[0].score;
    const topLife = qualifiers[0].life;
    winners = qualifiers
      .filter((p) => p.score === topScore && p.life === topLife)
      .map((p) => ({
        id: p.id,
        name: p.name,
        opyUsername: p.isBot ? '' : (p.opyUsername || ''),
        isBot: Boolean(p.isBot),
        score: p.score,
        life: p.life,
        avatarColor: p.avatarColor
      }));
  }

  const nextStarterIndex = game.players.findIndex((p) => p.id === triggerPlayer.id);

  game.roundSummary = {
    roundNumber: game.roundNumber,
    reason,
    triggerPlayerId: triggerPlayer.id,
    triggerPlayerName: triggerPlayer.name,
    scoreChanges,
    revealedHands,
    revealedSecrets,
    nextStarterIndex: nextStarterIndex >= 0 ? nextStarterIndex : 0,
    nextStarterId: triggerPlayer.id,
    nextStarterName: triggerPlayer.name,
    isGameOver: winners.length > 0,
    winners
  };

  if (winners.length > 0) {
    game.status = 'finished';
    game.phase = 'finished';
    game.winners = winners;
    const names = winners.map((w) => w.name).join('、');
    addLog(game, `🏆 终局！${names} 登上大法师塔顶赢得最终胜利！`, 'win');
  } else {
    game.phase = 'round_over';
    game.readyNextRound = [];
    const reasonLabel =
      reason === 'empty_hand'
        ? `${triggerPlayer.name} 清空所有手牌夺得本轮胜利！`
        : reason === 'knockout'
          ? `${triggerPlayer.name} 击败对手结束本轮！`
          : `${triggerPlayer.name} 施法反噬倒下，本轮结束！`;
    addLog(game, `✨ 第 ${game.roundNumber} 轮结算：${reasonLabel}`, 'round');
  }
}

function handleAction(game, playerId, action) {
  if (!game || game.status === 'finished') {
    return { ok: false, error: '对局已结束' };
  }

  const type = action?.type;

  // ==================== 轮间结算进入下一轮 ====================
  if (game.phase === 'round_over') {
    if (type === 'NEXT_ROUND') {
      const nextIdx = game.roundSummary?.nextStarterIndex ?? 0;
      startNewRound(game, nextIdx);
      return { ok: true };
    }
    if (type === 'READY_NEXT_ROUND') {
      const p = game.players.find((pl) => pl.id === playerId);
      if (!p) return { ok: false, error: '无效玩家' };
      if (!game.readyNextRound.includes(playerId)) {
        game.readyNextRound.push(playerId);
      }
      // 若所有非 Bot 玩家均已准备，立即开下一轮
      const humanIds = game.players.filter((pl) => !pl.isBot).map((pl) => pl.id);
      if (humanIds.length === 0 || humanIds.every((id) => game.readyNextRound.includes(id))) {
        const nextIdx = game.roundSummary?.nextStarterIndex ?? 0;
        startNewRound(game, nextIdx);
      }
      return { ok: true };
    }
    return { ok: false, error: '当前处于本轮结算阶段，请先进入下一轮' };
  }

  // ==================== 正常回合操作 ====================
  if (game.phase !== 'turn') {
    return { ok: false, error: '当前阶段无法执行此操作' };
  }

  const active = game.players[game.currentPlayerIndex];
  if (!active || active.id !== playerId) {
    return { ok: false, error: '现在还不是你的回合' };
  }

  if (type === 'END_TURN' || type === 'PASS') {
    if (game.castCountThisTurn < 1) {
      return { ok: false, error: '每回合至少必须尝试施放 1 次咒语，不能直接跳过' };
    }
    const prevName = active.name;
    const prevId = active.id;
    const drawn = advanceTurn(game);
    const nextPlayer = game.players[game.currentPlayerIndex];
    addLog(
      game,
      `${prevName} 见好就收结束了回合（补充 ${drawn} 块咒语石），轮到 ${nextPlayer.name}。`,
      'turn'
    );
    emitEvent(game, {
      type: 'END_TURN',
      actorId: prevId,
      actorName: prevName,
      drawnCount: drawn,
      nextPlayerId: nextPlayer.id,
      nextPlayerName: nextPlayer.name
    });
    return { ok: true };
  }

  if (type === 'CAST_SPELL') {
    const spellId = Number(action.spellId);
    const spell = Number.isInteger(spellId) ? SPELL_MAP[spellId] : null;
    if (!spell) {
      return { ok: false, error: '无效的咒语编号' };
    }
    if (game.lastCastSpell !== null && spellId < game.lastCastSpell) {
      return {
        ok: false,
        error: `连击施法必须大于或等于上一发咒语（≥ #${game.lastCastSpell} ${SPELL_MAP[game.lastCastSpell].name}）`
      };
    }

    const stoneIdx = active.hand.findIndex((s) => s.spellId === spellId);

    // ==================== 情况 1：施法出包（手中没有该咒语） ====================
    if (stoneIdx === -1) {
      // 记录该玩家当前手中所有牌均不是 spellId（供 AI 推理）
      active.botMissedInfo[spellId] = new Set(active.hand.map((s) => s.uid));

      let dieRoll = null;
      let selfDamage = 1;
      if (spellId === 1) {
        dieRoll = rollMagicDie();
        selfDamage = dieRoll;
      }

      active.life = Math.max(0, active.life - selfDamage);
      const died = active.life <= 0;

      const dieNote = dieRoll !== null ? `（掷出 ${dieRoll} 点反噬！）` : '';
      addLog(
        game,
        `💥 出包了！${active.name} 试图施放 #${spell.id} ${spell.name} 却没有此石${dieNote}，扣除 ${selfDamage} 点生命！`,
        'fail'
      );

      if (died) {
        finalizeRound(game, 'self_ko', active);
        emitEvent(game, {
          type: 'CAST_FAIL',
          actorId: active.id,
          actorName: active.name,
          spellId,
          spellName: spell.name,
          dieRoll,
          selfDamage,
          damaged: [{ id: active.id, amount: selfDamage, remaining: 0 }],
          roundEnded: true,
          roundEndReason: 'self_ko'
        });
      } else {
        const drawn = advanceTurn(game);
        const nextPlayer = game.players[game.currentPlayerIndex];
        emitEvent(game, {
          type: 'CAST_FAIL',
          actorId: active.id,
          actorName: active.name,
          spellId,
          spellName: spell.name,
          dieRoll,
          selfDamage,
          damaged: [{ id: active.id, amount: selfDamage, remaining: active.life }],
          drawnCount: drawn,
          nextPlayerId: nextPlayer.id,
          nextPlayerName: nextPlayer.name,
          roundEnded: false
        });
      }

      return { ok: true };
    }

    // ==================== 情况 2：施法成功！ ====================
    const [removedStone] = active.hand.splice(stoneIdx, 1);
    game.boardSlots[spellId].push({ ...removedStone, source: 'cast', casterId: active.id });
    game.lastCastSpell = spellId;
    game.castCountThisTurn += 1;

    const n = game.players.length;
    const { leftIdx, rightIdx } = getNeighborIndices(n, game.currentPlayerIndex);

    let dieRoll = null;
    const damaged = [];
    const healed = [];
    let owlClaimed = false;
    let owlStoneSecret = null; // 仅在 buildClientView 中对施法者本人可见

    switch (spellId) {
      case 1: {
        // 古代巨龙：掷骰 1-3，所有其他玩家失去对应生命
        dieRoll = rollMagicDie();
        for (const p of game.players) {
          if (p.id === active.id) continue;
          p.life = Math.max(0, p.life - dieRoll);
          damaged.push({ id: p.id, name: p.name, amount: dieRoll, remaining: p.life });
        }
        break;
      }
      case 2: {
        // 黑暗幽灵：所有其他玩家 -1 血，自己 +1 血
        for (const p of game.players) {
          if (p.id === active.id) continue;
          p.life = Math.max(0, p.life - 1);
          damaged.push({ id: p.id, name: p.name, amount: 1, remaining: p.life });
        }
        const before = active.life;
        active.life = Math.min(MAX_LIFE, active.life + 1);
        if (active.life > before) {
          healed.push({ id: active.id, name: active.name, amount: active.life - before, remaining: active.life });
        }
        break;
      }
      case 3: {
        // 甜蜜的梦：掷骰 1-3，自己恢复对应生命
        dieRoll = rollMagicDie();
        const before = active.life;
        active.life = Math.min(MAX_LIFE, active.life + dieRoll);
        healed.push({ id: active.id, name: active.name, amount: active.life - before, rolled: dieRoll, remaining: active.life });
        break;
      }
      case 4: {
        // 猫头鹰：从中央暗置秘密石中取 1 块偷看并收藏
        if (game.secretPool.length > 0) {
          const secret = game.secretPool.pop();
          active.owlStones.push(secret);
          owlClaimed = true;
          owlStoneSecret = { uid: secret.uid, spellId: secret.spellId };
        }
        break;
      }
      case 5: {
        // 闪电暴风雨：左右两侧邻居各 -1 血（2人局仅 1 个对手，扣 1 血）
        const targets = [...new Set([leftIdx, rightIdx])].filter((idx) => idx !== game.currentPlayerIndex);
        for (const idx of targets) {
          const t = game.players[idx];
          t.life = Math.max(0, t.life - 1);
          damaged.push({ id: t.id, name: t.name, amount: 1, remaining: t.life });
        }
        break;
      }
      case 6: {
        // 暴风雪：左手边玩家 -1 血
        const t = game.players[leftIdx];
        if (t && t.id !== active.id) {
          t.life = Math.max(0, t.life - 1);
          damaged.push({ id: t.id, name: t.name, amount: 1, remaining: t.life });
        }
        break;
      }
      case 7: {
        // 火球术：右手边玩家 -1 血
        const t = game.players[rightIdx];
        if (t && t.id !== active.id) {
          t.life = Math.max(0, t.life - 1);
          damaged.push({ id: t.id, name: t.name, amount: 1, remaining: t.life });
        }
        break;
      }
      case 8: {
        // 魔法药水：自己 +1 血
        const before = active.life;
        active.life = Math.min(MAX_LIFE, active.life + 1);
        healed.push({ id: active.id, name: active.name, amount: active.life - before, remaining: active.life });
        break;
      }
      default:
        break;
    }

    // 日志描述
    let effectText = '';
    if (spellId === 1) {
      effectText = `掷出 ${dieRoll} 点，所有对手失去 ${dieRoll} 点生命！`;
    } else if (spellId === 2) {
      effectText = `所有对手 -1 血，自己回复至 ${active.life} 血！`;
    } else if (spellId === 3) {
      effectText = `掷出 ${dieRoll} 点，生命回复至 ${active.life} 点！`;
    } else if (spellId === 4) {
      effectText = owlClaimed ? `偷看并收藏了 1 块秘密咒语石（存活 +1 分）！` : `成功施法（中央秘密石已被取完）。`;
    } else if (spellId === 5) {
      effectText = `${damaged.map((d) => d.name).join('、')} 各 -1 血！`;
    } else if (spellId === 6) {
      effectText = `左家 ${damaged[0]?.name || ''} -1 血！`;
    } else if (spellId === 7) {
      effectText = `右家 ${damaged[0]?.name || ''} -1 血！`;
    } else if (spellId === 8) {
      effectText = `生命回复至 ${active.life} 点！`;
    }

    const comboTag = game.castCountThisTurn > 1 ? `【${game.castCountThisTurn}连击】` : '';
    addLog(game, `✨ ${active.name} ${comboTag}成功施放 #${spell.id} ${spell.name}：${effectText}`, 'cast');

    // 检查本轮结束条件
    const anyOpponentDead = game.players.some((p) => p.id !== active.id && p.life <= 0);
    const emptiedHand = active.hand.length === 0;

    let roundEnded = false;
    let roundEndReason = null;

    if (anyOpponentDead) {
      roundEnded = true;
      roundEndReason = 'knockout';
      finalizeRound(game, 'knockout', active);
    } else if (emptiedHand) {
      roundEnded = true;
      roundEndReason = 'empty_hand';
      finalizeRound(game, 'empty_hand', active);
    }

    emitEvent(game, {
      type: 'CAST_SUCCESS',
      actorId: active.id,
      actorName: active.name,
      spellId,
      spellName: spell.name,
      removedStoneUid: removedStone.uid,
      comboCount: game.castCountThisTurn,
      dieRoll,
      damaged,
      healed,
      owlClaimed,
      _privateOwlStone: owlStoneSecret,
      roundEnded,
      roundEndReason
    });

    return { ok: true };
  }

  return { ok: false, error: '未知操作类型' };
}

/**
 * 构建发送给特定客户端的严格脱敏视图：
 * - 正常对局中，绝不下发查看者自己手牌的 spellId，防止通过控制台作弊
 * - 绝不下发其他玩家猫头鹰秘密石的 spellId
 * - 轮间结算（round_over）或终局（finished）时才全面公开
 */
function buildClientView(game, viewerId) {
  const revealAll = game.phase === 'round_over' || game.phase === 'finished';
  const active = game.players[game.currentPlayerIndex];

  const players = game.players.map((p, idx) => {
    const isMe = p.id === viewerId;
    const hideHand = isMe && !revealAll;
    const hideOwl = !isMe && !revealAll;

    return {
      id: p.id,
      name: p.name,
      opyUsername: p.isBot ? '' : (p.opyUsername || ''),
      isBot: p.isBot,
      avatarColor: p.avatarColor,
      seatIndex: idx,
      score: p.score,
      life: p.life,
      maxLife: MAX_LIFE,
      handCount: p.hand.length,
      hand: p.hand.map((s) => {
        const isNewStone = isMe
          ? p.lastReplenishTurn > 0 && s.drawnTurn === p.lastReplenishTurn
          : s.drawnTurn === game.turnNumber - 1 && game.turnNumber > 1;
        return hideHand
          ? { uid: s.uid, hidden: true, isNew: isNewStone }
          : { uid: s.uid, hidden: false, spellId: s.spellId, isNew: isNewStone };
      }),
      owlCount: p.owlStones.length,
      owlStones: p.owlStones.map((s) =>
        hideOwl ? { uid: s.uid, hidden: true } : { uid: s.uid, hidden: false, spellId: s.spellId }
      )
    };
  });

  // 过滤 lastEvent 中的私密猫头鹰信息
  let safeEvent = null;
  if (game.lastEvent) {
    const { _privateOwlStone, ...rest } = game.lastEvent;
    safeEvent = { ...rest };
    if (_privateOwlStone && (viewerId === game.lastEvent.actorId || revealAll)) {
      safeEvent.peekedOwlStone = _privateOwlStone;
    }
  }

  // 汇总中央图板各编号已明置数量
  const boardCounts = {};
  for (let id = 1; id <= 8; id++) {
    boardCounts[id] = game.boardSlots[id].length;
  }

  return {
    status: game.status,
    phase: game.phase,
    roundNumber: game.roundNumber,
    turnNumber: game.turnNumber,
    currentPlayerIndex: game.currentPlayerIndex,
    currentPlayerId: active ? active.id : null,
    lastCastSpell: game.lastCastSpell,
    castCountThisTurn: game.castCountThisTurn,
    canEndTurn: game.phase === 'turn' && active?.id === viewerId && game.castCountThisTurn >= 1,
    boardCounts,
    secretPoolCount: game.secretPool.length,
    drawPileCount: game.drawPile.length,
    initialRevealCount: game.initialRevealCount,
    winScore: WIN_SCORE,
    players,
    logs: game.logs.slice(-24),
    lastEvent: safeEvent,
    roundSummary: game.roundSummary,
    readyNextRound: game.readyNextRound,
    winners: game.winners
  };
}

// ==================== 贝叶斯组合推理 AI ====================

/**
 * 计算超几何分布 P(手牌中至少有 1 块 spellId)
 * = 1 - C(unknownTotal - remCount, handSlots) / C(unknownTotal, handSlots)
 */
function probAtLeastOne(unknownTotal, remCount, handSlots) {
  if (remCount <= 0 || handSlots <= 0 || unknownTotal <= 0) return 0;
  if (remCount > unknownTotal - handSlots) return 1;
  let probNone = 1;
  for (let i = 0; i < handSlots; i++) {
    probNone *= (unknownTotal - remCount - i) / (unknownTotal - i);
  }
  return Math.max(0, Math.min(1, 1 - probNone));
}

function decideBotAction(game) {
  if (!game || game.status !== 'playing') return null;

  if (game.phase === 'round_over') {
    return { type: 'READY_NEXT_ROUND' };
  }

  const active = game.players[game.currentPlayerIndex];
  if (!active) return null;

  const n = game.players.length;
  const { leftIdx, rightIdx } = getNeighborIndices(n, game.currentPlayerIndex);
  const leftPlayer = game.players[leftIdx];
  const rightPlayer = game.players[rightIdx];

  // 1. 仅使用合法的公开信息 + AI 自己偷看过的猫头鹰秘密石（绝不偷看自己手牌！）
  const knownCount = {};
  for (let id = 1; id <= 8; id++) {
    knownCount[id] = game.boardSlots[id].length;
  }
  for (const p of game.players) {
    if (p.id === active.id) continue;
    for (const s of p.hand) {
      knownCount[s.spellId] += 1;
    }
  }
  for (const s of active.owlStones) {
    knownCount[s.spellId] += 1;
  }

  // 未知区域总石数 = 自己手牌 + 未被自己偷看的秘密石 + 牌库
  const otherOwlCount = game.players.reduce((sum, p) => sum + (p.id === active.id ? 0 : p.owlStones.length), 0);
  const unknownSecretCount = game.secretPool.length + otherOwlCount;
  const unknownTotal = active.hand.length + unknownSecretCount + game.drawPile.length;

  const minSpell = game.lastCastSpell !== null ? game.lastCastSpell : 1;
  const candidates = [];

  for (let id = minSpell; id <= 8; id++) {
    const rem = Math.max(0, SPELL_MAP[id].count - knownCount[id]);
    if (rem <= 0) continue;

    // 排除本轮之前已经证伪（猜错过）的旧手牌槽位
    const missedSet = active.botMissedInfo[id];
    let eligibleHandSlots = active.hand.length;
    if (missedSet && missedSet.size > 0) {
      eligibleHandSlots = active.hand.filter((s) => !missedSet.has(s.uid)).length;
    }

    const excludedOwnSlots = active.hand.length - eligibleHandSlots;
    const effectiveUnknownTotal = Math.max(eligibleHandSlots, unknownTotal - excludedOwnSlots);
    const pHit = probAtLeastOne(effectiveUnknownTotal, rem, eligibleHandSlots);

    if (pHit <= 0) continue;

    // 评估战术收益
    let value = 1.0;
    const canClearHand = active.hand.length === 1;
    if (canClearHand) value += 2.2;

    if (id === 1) {
      const lethal = game.players.some((p) => p.id !== active.id && p.life <= 2);
      value += lethal ? 1.8 : 0.8;
      // 1 号失败反噬平均扣 2 血，低血时非常危险
      const failRisk = active.life <= 2 ? 3.5 : 1.7;
      value -= (1 - pHit) * failRisk;
    } else if (id === 2) {
      const lethal = game.players.some((p) => p.id !== active.id && p.life <= 1);
      value += lethal ? 2.0 : 0.7;
      if (active.life < MAX_LIFE) value += 0.35;
    } else if (id === 3) {
      value += active.life <= 3 ? 1.1 : active.life < MAX_LIFE ? 0.45 : -0.1;
    } else if (id === 4) {
      value += game.secretPool.length > 0 ? 0.95 : 0.05;
    } else if (id === 5) {
      const lethal = (leftPlayer && leftPlayer.life <= 1) || (rightPlayer && rightPlayer.life <= 1);
      value += lethal ? 1.9 : n >= 3 ? 0.65 : 0.35;
    } else if (id === 6) {
      value += leftPlayer && leftPlayer.life <= 1 ? 1.8 : 0.35;
    } else if (id === 7) {
      value += rightPlayer && rightPlayer.life <= 1 ? 1.8 : 0.35;
    } else if (id === 8) {
      value += active.life <= 2 ? 0.9 : active.life < MAX_LIFE ? 0.4 : 0.1;
    }

    // 首次出牌偏向稍小编号，为后续连击留出空间
    if (game.castCountThisTurn === 0 && id <= 5) {
      value += (6 - id) * 0.06;
    }

    // 综合期望评分（高命中率优先）
    const failPenalty = active.life <= 1 ? 3.6 : active.life <= 2 ? 2.0 : 1.15;
    const expectedScore = pHit * (1.2 + value * 0.45) - (1 - pHit) * failPenalty;

    candidates.push({ id, pHit, expectedScore });
  }

  candidates.sort((a, b) => b.expectedScore - a.expectedScore);

  // 如果已经施法过至少一次，决定是否贪连击还是见好就收
  if (game.castCountThisTurn >= 1) {
    if (candidates.length === 0) {
      return { type: 'END_TURN' };
    }
    const best = candidates[0];
    // 手牌只剩 1 块时可稍微冒险搏 +3 分清空
    const threshold = active.hand.length === 1 ? 0.42 : active.life <= 2 ? 0.78 : 0.58;
    if (best.pHit >= threshold && best.expectedScore > 0.15) {
      return { type: 'CAST_SPELL', spellId: best.id };
    }
    return { type: 'END_TURN' };
  }

  // 回合首次必须施法
  if (candidates.length > 0) {
    return { type: 'CAST_SPELL', spellId: candidates[0].id };
  }

  // 极端兜底（理论上不会走到，因为手牌一定有牌在未知池里）
  return { type: 'CAST_SPELL', spellId: Math.max(minSpell, 8) };
}

module.exports = {
  createGameState,
  startNewRound,
  handleAction,
  buildClientView,
  decideBotAction,
  probAtLeastOne
};
