/**
 * 《出包魔法师》Abraca...what? 客户端主逻辑
 * - WebSocket 断线重连、心跳保活、邀请码链接自动加入
 * - 大厅、等待室、2-5 人对局桌面、目标高亮预览、计牌辅助开关
 * - 施法播报 + 魔法骰动画 + 全屏粒子特效 + 专属音效联动
 */

const SPELLS = [
  { id: 1, count: 1, name: '古代巨龙', en: 'Ancient Dragon', icon: '🐉', art: 'assets/spell-1-dragon.jpg', color: '#ef4444', glow: 'rgba(239, 68, 68, 0.45)', targetType: 'all_others', shortDesc: '掷骰(1-3)，其他所有人扣对应血量', detailDesc: '成功：掷 1~3 点魔法骰，所有其他魔法师失去等量生命。失败反噬：掷骰并让自己失去等量生命！' },
  { id: 2, count: 2, name: '黑暗幽灵', en: 'Dark Ghost', icon: '👻', art: 'assets/spell-2-ghost.jpg', color: '#a855f7', glow: 'rgba(168, 85, 247, 0.45)', targetType: 'self_and_others', shortDesc: '其他所有人 -1 血，自己 +1 血', detailDesc: '成功：所有其他魔法师各失去 1 点生命，自己恢复 1 点生命（上限 6 点）。' },
  { id: 3, count: 3, name: '甜蜜的梦', en: 'Sweet Dreams', icon: '🌙', art: 'assets/spell-3-dream.jpg', color: '#eab308', glow: 'rgba(234, 179, 8, 0.42)', targetType: 'self', shortDesc: '掷骰(1-3)，自己回复对应血量', detailDesc: '成功：掷 1~3 点魔法骰，自己恢复等量生命（不超过上限 6 点）。' },
  { id: 4, count: 4, name: '猫头鹰', en: 'Owl', icon: '🦉', art: 'assets/spell-4-owl.jpg', color: '#3b82f6', glow: 'rgba(59, 130, 246, 0.45)', targetType: 'secret', shortDesc: '偷看并收藏 1 块秘密石，存活 +1 分', detailDesc: '成功：从中央秘密咒语堆取 1 块暗置到自己面前并私密偷看；若本轮结束时仍存活，每块收藏的秘密石额外 +1 分！' },
  { id: 5, count: 5, name: '闪电暴风雨', en: 'Lightning Storm', icon: '⚡', art: 'assets/spell-5-lightning.jpg', color: '#06b6d4', glow: 'rgba(6, 182, 212, 0.45)', targetType: 'neighbors', shortDesc: '左家与右家各 -1 血（2人局对手 -1）', detailDesc: '成功：你左手边与右手边的魔法师各失去 1 点生命（2人局仅 1 名对手，失去 1 点生命）。' },
  { id: 6, count: 6, name: '暴风雪', en: 'Blizzard', icon: '❄️', art: 'assets/spell-6-blizzard.jpg', color: '#38bdf8', glow: 'rgba(56, 189, 248, 0.45)', targetType: 'left', shortDesc: '左手边玩家 -1 血', detailDesc: '成功：你左手边（顺时针下家）的魔法师失去 1 点生命。' },
  { id: 7, count: 7, name: '火球术', en: 'Fireball', icon: '🔥', art: 'assets/spell-7-fireball.jpg', color: '#f97316', glow: 'rgba(249, 115, 22, 0.45)', targetType: 'right', shortDesc: '右手边玩家 -1 血', detailDesc: '成功：你右手边（逆时针上家）的魔法师失去 1 点生命。' },
  { id: 8, count: 8, name: '魔法药水', en: 'Magic Potion', icon: '🧪', art: 'assets/spell-8-potion.jpg', color: '#10b981', glow: 'rgba(16, 185, 129, 0.45)', targetType: 'self', shortDesc: '自己回复 +1 血', detailDesc: '成功：自己恢复 1 点生命（不超过上限 6 点）。' }
];
const SPELL_MAP = Object.fromEntries(SPELLS.map((s) => [s.id, s]));
window.ABRACA_SPELLS = SPELLS;

const INITIAL_REVEAL = { 2: 12, 3: 6, 4: 0, 5: 0 };

// ==================== 客户端状态 ====================
const state = {
  clientId: getOrCreateClientId(),
  platformAuth: null,
  ws: null,
  wsReady: false,
  reconnectTimer: null,
  pingTimer: null,
  replaced: false,

  lobbyRooms: [],
  room: null,
  game: null,

  selectedSpellId: null,
  showCountHelper: localStorage.getItem('abraca_helper') !== '0',
  lastEventSeq: 0,
  prevTurnPlayerId: null,
  prevLives: {},
  hpAnimMap: {},
  bannerTimer: null,
  pendingAutoJoinCode: null
};

function getOrCreateClientId() {
  let id = localStorage.getItem('abraca_client_id');
  if (!id) {
    id = 'mag-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    localStorage.setItem('abraca_client_id', id);
  }
  return id;
}

function syncAccountUI() {
  const inp = document.getElementById('nicknameInput');
  const box = document.getElementById('nickBox');
  const badge = document.getElementById('accountSyncBadge');
  const synced = Boolean(state.platformAuth && state.platformAuth.nickname);
  if (inp) {
    inp.readOnly = synced;
    inp.classList.toggle('synced-readonly', synced);
    if (synced) {
      inp.value = state.platformAuth.nickname;
    }
  }
  if (box) {
    box.classList.toggle('synced-readonly', synced);
  }
  if (badge) {
    if (synced) {
      const suffix = state.platformAuth.username ? ` · @${state.platformAuth.username}` : '';
      badge.textContent = `已同步 OpenPlayYard 账号${suffix}`;
      badge.classList.remove('hidden');
    } else {
      badge.textContent = '';
      badge.classList.add('hidden');
    }
  }
}

function applyPlatformAuth(auth) {
  if (!auth || !auth.nickname) return;
  const cleanNick = String(auth.nickname).trim().slice(0, 32);
  if (!cleanNick) return;
  state.platformAuth = {
    provider: auth.provider || 'openplayyard',
    id: auth.id || '',
    username: auth.username || '',
    nickname: cleanNick,
    role: auth.role || 'player'
  };
  if (auth.clientId) {
    state.clientId = auth.clientId;
  }
  syncAccountUI();
}

async function hydratePlatformProfile() {
  try {
    const res = await fetch('api/me', { credentials: 'same-origin', cache: 'no-store' });
    if (res.status === 401) {
      const nextUrl = encodeURIComponent(location.pathname + location.search);
      location.href = `/?next=${nextUrl}`;
      return;
    }
    if (!res.ok) return;
    const data = await res.json();
    if (data && data.authenticated && data.user) {
      applyPlatformAuth({
        provider: data.provider || 'openplayyard',
        id: data.user.id,
        username: data.user.username,
        nickname: data.user.nickname || data.user.username || '见习法师',
        role: data.user.role,
        clientId: data.user.clientId
      });
    }
  } catch {
    // Ignore transient network failures; WS WELCOME will also sync identity
  }
}

function getNickname() {
  if (state.platformAuth && state.platformAuth.nickname) {
    return state.platformAuth.nickname;
  }
  const inp = document.getElementById('nicknameInput');
  const val = (inp?.value || localStorage.getItem('abraca_nickname') || '').trim().slice(0, 32);
  if (val) {
    localStorage.setItem('abraca_nickname', val);
    return val;
  }
  return '见习法师';
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg, isError = false) {
  const box = document.getElementById('toastContainer');
  if (!box) return;
  const el = document.createElement('div');
  el.className = `toast ${isError ? 'error' : ''}`;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), 2900);
}

// ==================== WebSocket 连接管理 ====================
function getWsUrl() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  let base = location.pathname;
  if (base.endsWith('index.html')) {
    base = base.slice(0, -'index.html'.length);
  }
  if (!base.endsWith('/')) base += '/';
  return `${proto}//${location.host}${base}ws`;
}

function connectWS() {
  if (state.replaced) return;
  clearTimeout(state.reconnectTimer);
  clearInterval(state.pingTimer);

  const ws = new WebSocket(getWsUrl());
  state.ws = ws;

  ws.onopen = () => {
    state.wsReady = true;
    sendWS({ type: 'HELLO', clientId: state.clientId });
    state.pingTimer = setInterval(() => {
      if (ws.readyState === 1) sendWS({ type: 'PING', ts: Date.now() });
    }, 22000);
  };

  ws.onmessage = (ev) => {
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    handleServerMessage(msg);
  };

  ws.onclose = () => {
    state.wsReady = false;
    clearInterval(state.pingTimer);
    if (!state.replaced) {
      state.reconnectTimer = setTimeout(connectWS, 2200);
    }
  };
}

function sendWS(payload) {
  if (state.ws && state.ws.readyState === 1) {
    state.ws.send(JSON.stringify(payload));
    return true;
  }
  showToast('正在重新连接魔法塔服务器，请稍候...', true);
  return false;
}

function handleServerMessage(msg) {
  switch (msg.type) {
    case 'PONG':
      return;
    case 'WELCOME':
      if (msg.clientId) {
        state.clientId = msg.clientId;
      }
      if (msg.authProvider && msg.nickname) {
        applyPlatformAuth({
          provider: msg.authProvider,
          username: msg.username || '',
          nickname: msg.nickname,
          role: msg.role || 'player',
          clientId: msg.clientId
        });
      }
      return;
    case 'REPLACED':
      state.replaced = true;
      showToast(msg.message || '已在其他页面打开游戏', true);
      return;
    case 'ERROR':
      showToast(msg.message || '操作失败', true);
      window.magicAudio?.playBackfire(false);
      return;
    case 'KICKED':
      state.room = null;
      state.game = null;
      showToast(msg.message || '已被移出房间', true);
      renderApp();
      return;
    case 'LOBBY_LIST':
      state.lobbyRooms = msg.rooms || [];
      if (msg.resetRoom) {
        state.room = null;
        state.game = null;
      }
      if (state.pendingAutoJoinCode && !state.room) {
        const code = state.pendingAutoJoinCode;
        state.pendingAutoJoinCode = null;
        document.getElementById('inputJoinCode').value = code;
        sendWS({ type: 'JOIN_ROOM', name: getNickname(), code });
      }
      renderApp();
      return;
    case 'LEFT_ROOM':
      state.room = null;
      state.game = null;
      state.lobbyRooms = msg.rooms || [];
      state.selectedSpellId = null;
      state.lastEventSeq = 0;
      state.prevLives = {};
      state.hpAnimMap = {};
      window.magicVFX?.stopFireworks();
      renderApp();
      return;
    case 'ROOM_STATE': {
      const prevGame = state.game;
      state.room = msg.room;
      state.game = msg.game;
      // 校验当前选中咒语是否仍然合法
      if (state.game && state.game.phase === 'turn') {
        const minSpell = state.game.lastCastSpell || 1;
        if (state.selectedSpellId !== null && state.selectedSpellId < minSpell) {
          state.selectedSpellId = null;
        }
        if (state.game.currentPlayerId !== state.clientId) {
          state.selectedSpellId = null;
        }
      } else {
        state.selectedSpellId = null;
      }

      renderApp();
      processGameEvent(prevGame, state.game);
      return;
    }
    default:
      break;
  }
}

// ==================== 事件特效与音效联动 ====================
function processGameEvent(prevGame, game) {
  if (!game) return;

  // 检测每位玩家血量变化以触发心形受击/回血动画
  const nowTs = Date.now();
  const prevRound = prevGame ? prevGame.roundNumber : null;
  if (prevRound === game.roundNumber) {
    let anyHpAnim = false;
    for (const p of game.players) {
      const oldLife = state.prevLives[p.id];
      if (typeof oldLife === 'number' && oldLife !== p.life) {
        state.hpAnimMap[p.id] = {
          kind: p.life < oldLife ? 'hp-hit' : 'hp-heal',
          until: nowTs + 680
        };
        anyHpAnim = true;
      }
    }
    if (anyHpAnim) {
      applyHpAnimations();
    }
  } else {
    state.hpAnimMap = {};
  }
  state.prevLives = Object.fromEntries(game.players.map((p) => [p.id, p.life]));

  // 轮到我时播放温和提示音
  if (
    game.phase === 'turn' &&
    game.currentPlayerId === state.clientId &&
    state.prevTurnPlayerId !== state.clientId
  ) {
    window.magicAudio?.playTurnStart();
  }
  state.prevTurnPlayerId = game.phase === 'turn' ? game.currentPlayerId : null;

  const ev = game.lastEvent;
  if (!ev || ev.seq <= state.lastEventSeq) return;
  state.lastEventSeq = ev.seq;

  if (ev.type === 'ROUND_START') {
    window.magicVFX?.stopFireworks();
  } else if (ev.type === 'END_TURN') {
    window.magicAudio?.playEndTurn();
  } else if (ev.type === 'CAST_SUCCESS') {
    const spell = SPELL_MAP[ev.spellId];
    if (ev.dieRoll) window.magicAudio?.playDiceRoll();
    setTimeout(() => window.magicAudio?.playSpell(ev.spellId, ev.comboCount || 1), ev.dieRoll ? 120 : 0);

    const actorPos = getPlayerAnchorPos(ev.actorId);
    const targetPositions = (ev.damaged || []).map((d) => getPlayerAnchorPos(d.id));
    window.magicVFX?.playSpellEffect(ev.spellId, actorPos, targetPositions);

    // 浮空伤害 & 治疗数字
    (ev.damaged || []).forEach((d) => {
      const pos = getPlayerAnchorPos(d.id);
      window.magicVFX?.spawnFloatingText(pos.x, pos.y - 16, `-${d.amount} ❤️`, '#fb7185');
    });
    (ev.healed || []).forEach((h) => {
      if (h.amount > 0) {
        const pos = getPlayerAnchorPos(h.id);
        window.magicVFX?.spawnFloatingText(pos.x, pos.y - 16, `+${h.amount} ❤️`, '#34d399');
      }
    });

    // 播报条
    let sub = '';
    if (ev.spellId === 1) sub = `掷出 ${ev.dieRoll} 点！其他所有魔法师 -${ev.dieRoll} 血`;
    else if (ev.spellId === 2) sub = `吸取魂力！所有对手 -1 血，自己 +1 血`;
    else if (ev.spellId === 3) sub = `美梦降临！掷出 ${ev.dieRoll} 点恢复生命`;
    else if (ev.spellId === 4) {
      if (ev.peekedOwlStone) {
        const ps = SPELL_MAP[ev.peekedOwlStone.spellId];
        sub = `私密偷看到秘密石：#${ps.id} ${ps.name}！（存活 +1 分）`;
      } else {
        sub = ev.owlClaimed ? `偷看并收藏了 1 块秘密石` : `秘密石已取完，仅消除手牌`;
      }
    } else if (ev.spellId === 5) sub = `雷霆劈击左右邻座各 -1 血！`;
    else if (ev.spellId === 6) sub = `寒风冰封左家 -1 血！`;
    else if (ev.spellId === 7) sub = `烈焰火球轰击右家 -1 血！`;
    else if (ev.spellId === 8) sub = `饮下魔药恢复 +1 血！`;

    const comboTxt = ev.comboCount > 1 ? ` · ${ev.comboCount}连击!` : '';
    showCastBanner({
      spell,
      title: `✨ ${ev.actorName} 施放 #${spell.id} ${spell.name}${comboTxt}`,
      sub,
      dieRoll: ev.dieRoll,
      isFail: false
    });

    if (ev.roundEnded) {
      setTimeout(() => {
        if (game.status === 'finished') {
          window.magicAudio?.playVictory();
          window.magicVFX?.playConfetti();
        } else {
          window.magicAudio?.playRoundEnd();
        }
      }, 450);
    }
  } else if (ev.type === 'CAST_FAIL') {
    const spell = SPELL_MAP[ev.spellId];
    const isDragon = ev.spellId === 1;
    if (ev.dieRoll) window.magicAudio?.playDiceRoll();
    setTimeout(() => window.magicAudio?.playBackfire(isDragon), ev.dieRoll ? 140 : 0);

    const actorPos = getPlayerAnchorPos(ev.actorId);
    window.magicVFX?.playBackfireEffect(actorPos, isDragon);
    window.magicVFX?.spawnFloatingText(actorPos.x, actorPos.y - 20, `出包 -${ev.selfDamage} ❤️`, '#f43f5e');

    showCastBanner({
      spell,
      title: `💥 出包啦！${ev.actorName} 手里没有 #${spell.id} ${spell.name}`,
      sub: isDragon
        ? `古代巨龙反噬！掷出 ${ev.dieRoll} 点，扣除自己 ${ev.selfDamage} 点生命！`
        : `施法失败反噬，扣除 1 点生命并结束回合`,
      dieRoll: ev.dieRoll,
      isFail: true
    });

    if (ev.roundEnded) {
      setTimeout(() => {
        if (game.status === 'finished') {
          window.magicAudio?.playVictory();
          window.magicVFX?.playConfetti();
        } else {
          window.magicAudio?.playRoundEnd();
        }
      }, 450);
    }
  }
}

function applyHpAnimations() {
  const nowTs = Date.now();
  document.querySelectorAll('[data-hp-owner]').forEach((row) => {
    const pid = row.dataset.hpOwner;
    const anim = state.hpAnimMap[pid];
    row.classList.remove('hp-hit', 'hp-heal');
    if (anim && anim.until > nowTs) {
      void row.offsetWidth;
      row.classList.add(anim.kind);
      setTimeout(() => {
        if (state.hpAnimMap[pid] === anim) {
          row.classList.remove(anim.kind);
        }
      }, Math.max(80, anim.until - Date.now()));
    }
  });
}

function calcHitProbability(unknownTotal, remCount, handSlots) {
  if (remCount <= 0 || handSlots <= 0 || unknownTotal <= 0) return 0;
  if (remCount > unknownTotal - handSlots) return 1;
  let probNone = 1;
  for (let i = 0; i < handSlots; i++) {
    probNone *= (unknownTotal - remCount - i) / (unknownTotal - i);
  }
  return Math.max(0, Math.min(1, 1 - probNone));
}

function getPlayerAnchorPos(playerId) {
  const el = document.querySelector(`[data-player-anchor="${playerId}"]`);
  if (el && window.magicVFX) {
    return window.magicVFX.getCenter(el);
  }
  return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
}

function showCastBanner({ spell, title, sub, dieRoll, isFail }) {
  const banner = document.getElementById('castBanner');
  if (!banner || !spell) return;
  document.getElementById('cbArt').src = spell.art;
  document.getElementById('cbNum').textContent = spell.id;
  document.getElementById('cbTitle').textContent = title;
  document.getElementById('cbSub').textContent = sub;

  const dieBox = document.getElementById('cbDieBox');
  if (dieRoll !== null && dieRoll !== undefined) {
    dieBox.classList.remove('hidden');
    document.getElementById('cbDieVal').textContent = dieRoll;
  } else {
    dieBox.classList.add('hidden');
  }

  banner.classList.toggle('is-fail', !!isFail);
  banner.classList.remove('hidden');

  clearTimeout(state.bannerTimer);
  state.bannerTimer = setTimeout(() => {
    banner.classList.add('hidden');
  }, 2400);
}

// ==================== 渲染总控 ====================
function renderApp() {
  const screenLobby = document.getElementById('screenLobby');
  const screenWaiting = document.getElementById('screenWaiting');
  const screenGame = document.getElementById('screenGame');
  const topRoomBadge = document.getElementById('topRoomBadge');
  const btnLeave = document.getElementById('btnLeaveRoom');
  const btnDrawer = document.getElementById('btnToggleDrawer');

  const inRoom = !!state.room;
  const inGame = inRoom && (state.room.status === 'playing' || state.room.status === 'finished') && !!state.game;

  screenLobby.classList.toggle('hidden', inRoom);
  screenWaiting.classList.toggle('hidden', !inRoom || inGame);
  screenGame.classList.toggle('hidden', !inGame);

  topRoomBadge.classList.toggle('hidden', !inRoom);
  btnLeave.classList.toggle('hidden', !inRoom);
  btnDrawer.classList.toggle('hidden', !inGame);

  if (inRoom) {
    document.getElementById('topRoomCode').textContent = state.room.code;
  }

  if (!inRoom) {
    window.magicVFX?.stopFireworks();
    renderLobby();
    document.getElementById('roundModal')?.classList.add('hidden');
  } else if (!inGame) {
    window.magicVFX?.stopFireworks();
    renderWaiting();
    document.getElementById('roundModal')?.classList.add('hidden');
  } else {
    renderGame();
  }
}

// ==================== 1. 大厅渲染 ====================
function renderLobby() {
  const listEl = document.getElementById('lobbyRoomList');
  if (!listEl) return;

  if (!state.wsReady && state.lobbyRooms.length === 0) {
    listEl.innerHTML = `<div class="empty-hint">正在连接魔法塔服务器...</div>`;
    return;
  }

  if (state.lobbyRooms.length === 0) {
    listEl.innerHTML = `<div class="empty-hint">当前大厅暂无公开房间 —— 点击上方「✨ 创建房间」或「🧙 一键 AI 开练」立即开启！</div>`;
    return;
  }

  listEl.innerHTML = state.lobbyRooms
    .map((r) => {
      const statusTxt = r.status === 'waiting' ? '等待加入' : r.status === 'playing' ? '对局中' : '结算中';
      const canJoin = r.status === 'waiting' && r.playerCount < (r.maxPlayers || 5);
      return `
        <div class="room-card">
          <div>
            <div class="room-card-code">${escapeHtml(r.code)}</div>
            <div class="room-card-meta">房主：${escapeHtml(r.hostName)} · ${r.playerCount}/${r.maxPlayers || 5}人 · ${statusTxt}</div>
          </div>
          <button class="btn btn-sm ${canJoin ? 'btn-primary' : 'btn-ghost'}" data-join-code="${escapeHtml(r.code)}" ${canJoin ? '' : 'disabled'}>
            ${canJoin ? '加入' : statusTxt}
          </button>
        </div>
      `;
    })
    .join('');

  listEl.querySelectorAll('[data-join-code]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const code = btn.dataset.joinCode;
      sendWS({ type: 'JOIN_ROOM', name: getNickname(), code });
    });
  });
}

function renderCodexGrids() {
  const html = SPELLS.map((s) => `
    <div class="codex-card" data-preview-spell="${s.id}" style="--spell-color:${s.color};--spell-glow:${s.glow};">
      <div class="codex-art">
        <img src="${s.art}" alt="${s.name}" loading="lazy" />
        <span class="codex-num">${s.id}</span>
        <span class="codex-count-tag">共 ${s.count} 块</span>
      </div>
      <div class="codex-info">
        <div class="codex-name">${s.icon} ${s.name}</div>
        <div class="codex-desc">${s.detailDesc}</div>
      </div>
    </div>
  `).join('');

  ['lobbySpellGrid', 'codexModalGrid'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = html;
    el.querySelectorAll('[data-preview-spell]').forEach((card) => {
      card.addEventListener('click', () => {
        const sid = Number(card.dataset.previewSpell);
        window.magicAudio?.playSpell(sid);
        const pos = window.magicVFX?.getCenter(card);
        if (pos) window.magicVFX?.spawnRing(pos.x, pos.y, SPELL_MAP[sid].color, 72);
      });
    });
  });
}

// ==================== 2. 等待室渲染 ====================
function renderWaiting() {
  const room = state.room;
  if (!room) return;
  const isHost = room.hostId === state.clientId;
  const count = room.players.length;
  const maxP = room.maxPlayers || 5;

  document.getElementById('waitRoomCode').textContent = room.code;
  document.getElementById('waitPlayerCount').textContent = `(${count}/${maxP})`;

  const reveal = INITIAL_REVEAL[Math.max(2, Math.min(5, count))] ?? 0;
  const hintEl = document.getElementById('waitSetupHint');
  if (count < 2) {
    hintEl.innerHTML = `✨ 至少需要 <strong>2 名魔法师</strong> 即可开局（最多 5 人）。你可以复制邀请码喊好友，或直接点下方「🤖 添加 AI 魔法师」！`;
  } else {
    hintEl.innerHTML = `📜 原版 <strong>${count} 人局配置</strong>：36 块咒语石洗匀 → 暗置 <strong>4 块秘密石</strong> → 开局额外明置 <strong>${reveal} 块</strong> 到图板 → 每人发 <strong>5 块</strong>，先到 <strong>8 分</strong> 登顶获胜！`;
  }

  const listEl = document.getElementById('waitPlayerList');
  let html = '';
  for (let i = 0; i < maxP; i++) {
    const p = room.players[i];
    if (!p) {
      html += `<div class="wait-seat empty">空席位 · 等待魔法师加入</div>`;
      continue;
    }
    const tags = [];
    if (p.id === room.hostId) tags.push('<span class="tag-mini host">房主</span>');
    if (p.id === state.clientId) tags.push('<span class="tag-mini">我</span>');
    if (p.isBot) tags.push('<span class="tag-mini bot">AI 推理法师</span>');
    if (!p.isBot && !p.online) tags.push('<span class="tag-mini offline">离线重连中</span>');

    const kickBtn =
      isHost && p.id !== state.clientId
        ? `<button class="btn btn-danger-soft btn-xs" data-opy-ignore="1" data-kick-id="${escapeHtml(p.id)}">移除</button>`
        : '';

    const opyAttr =
      !p.isBot && p.opyUsername
        ? ` data-opy-username="${escapeHtml(p.opyUsername)}" data-opy-name="${escapeHtml(p.name)}" title="点击查看 ${escapeHtml(p.name)} 的各游戏胜率"`
        : '';

    html += `
      <div class="wait-seat${opyAttr ? ' opy-ps-clickable' : ''}"${opyAttr}>
        <div class="seat-left">
          <span class="avatar-dot" style="background:${p.avatarColor};color:${p.avatarColor};"></span>
          <div style="min-width:0;">
            <div class="seat-name">${escapeHtml(p.name)}${opyAttr ? ' <span class="opy-stat-hint">📊</span>' : ''}</div>
            <div class="seat-tags">${tags.join('')}</div>
          </div>
        </div>
        ${kickBtn}
      </div>
    `;
  }
  listEl.innerHTML = html;

  listEl.querySelectorAll('[data-kick-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sendWS({ type: 'REMOVE_PLAYER', targetId: btn.dataset.kickId });
    });
  });

  document.getElementById('waitHostControls').classList.toggle('hidden', !isHost);
  document.getElementById('waitGuestHint').classList.toggle('hidden', isHost);

  const btnAddBot = document.getElementById('btnAddBot');
  const btnStart = document.getElementById('btnStartGame');
  if (btnAddBot) btnAddBot.disabled = count >= maxP;
  if (btnStart) btnStart.disabled = count < 2;

  renderChatList('waitChatList', room.chat || []);
}

// ==================== 3. 对局主桌面渲染 ====================
function renderGame() {
  const g = state.game;
  if (!g) return;

  const meIdx = g.players.findIndex((p) => p.id === state.clientId);
  const me = meIdx >= 0 ? g.players[meIdx] : g.players[0];
  const n = g.players.length;
  const isMyTurn = g.phase === 'turn' && g.currentPlayerId === state.clientId;
  const activePlayer = g.players[g.currentPlayerIndex];

  // 1. 顶部魔法塔与局势栏
  document.getElementById('metaRound').textContent = g.roundNumber;
  document.getElementById('metaDraw').textContent = g.drawPileCount;
  document.getElementById('metaSecret').textContent = g.secretPoolCount;

  const towerEl = document.getElementById('towerTrack');
  towerEl.innerHTML = g.players
    .map((p) => {
      const pct = Math.min(100, Math.round((p.score / g.winScore) * 100));
      const act = g.phase === 'turn' && p.id === g.currentPlayerId;
      const opyAttr =
        !p.isBot && p.opyUsername
          ? ` data-opy-username="${escapeHtml(p.opyUsername)}" data-opy-name="${escapeHtml(p.name)}" title="点击查看 ${escapeHtml(p.name)} 的各游戏胜率"`
          : '';
      return `
        <div class="tower-chip ${act ? 'is-active' : ''}${opyAttr ? ' opy-ps-clickable' : ''}"${opyAttr}>
          <span class="avatar-dot" style="width:9px;height:9px;background:${p.avatarColor};color:${p.avatarColor};"></span>
          <span>${escapeHtml(p.name)}${opyAttr ? ' <span class="opy-stat-hint">📊</span>' : ''}</span>
          <div class="tower-bar"><div class="tower-bar-fill" style="width:${pct}%;background:${p.avatarColor};"></div></div>
          <strong style="color:#fde68a;">${p.score}/${g.winScore}</strong>
        </div>
      `;
    })
    .join('');

  const turnPill = document.getElementById('turnBannerPill');
  if (g.phase === 'finished') {
    turnPill.textContent = '🏆 对局已终局';
    turnPill.classList.remove('my-turn');
  } else if (g.phase === 'round_over') {
    turnPill.textContent = `✨ 第 ${g.roundNumber} 轮结算中`;
    turnPill.classList.remove('my-turn');
  } else if (isMyTurn) {
    turnPill.textContent = g.castCountThisTurn > 0 ? `🔥 你的回合 · ${g.castCountThisTurn} 连击中！` : '✨ 轮到你施法啦！';
    turnPill.classList.add('my-turn');
  } else {
    turnPill.textContent = `⏳ 等待 ${activePlayer?.name || ''} 施法...`;
    turnPill.classList.remove('my-turn');
  }

  // 2. 计算选中咒语的目标玩家（用于红色瞄准框高亮）
  const leftIdx = (meIdx + 1) % n;
  const rightIdx = (meIdx - 1 + n) % n;
  const previewTargets = new Set();
  if (isMyTurn && state.selectedSpellId) {
    const sp = SPELL_MAP[state.selectedSpellId];
    if (sp.targetType === 'all_others' || sp.targetType === 'self_and_others') {
      g.players.forEach((p, idx) => {
        if (idx !== meIdx) previewTargets.add(p.id);
      });
    } else if (sp.targetType === 'neighbors') {
      if (leftIdx !== meIdx) previewTargets.add(g.players[leftIdx].id);
      if (rightIdx !== meIdx) previewTargets.add(g.players[rightIdx].id);
    } else if (sp.targetType === 'left') {
      if (leftIdx !== meIdx) previewTargets.add(g.players[leftIdx].id);
    } else if (sp.targetType === 'right') {
      if (rightIdx !== meIdx) previewTargets.add(g.players[rightIdx].id);
    }
  }

  // 3. 对手席位区（按顺时针顺序排布：最左是左家，最右是右家，完全契合桌面几何直觉！）
  const oppsOrdered = [];
  for (let offset = 1; offset < n; offset++) {
    const idx = (meIdx + offset) % n;
    oppsOrdered.push({ player: g.players[idx], idx, offset });
  }

  const oppArea = document.getElementById('opponentsArea');
  oppArea.innerHTML = oppsOrdered
    .map(({ player: p, idx }) => {
      const isLeft = idx === leftIdx;
      const isRight = idx === rightIdx;
      let dirBadge = '';
      if (isLeft && isRight) {
        dirBadge = `<span class="dir-badge both">⚔️ 唯一对手(左&右)</span>`;
      } else if (isLeft) {
        dirBadge = `<span class="dir-badge left">👈 左家 · 暴风雪/闪电</span>`;
      } else if (isRight) {
        dirBadge = `<span class="dir-badge right">👉 右家 · 火球/闪电</span>`;
      } else {
        dirBadge = `<span class="dir-badge across">对家</span>`;
      }

      const isAct = g.phase === 'turn' && p.id === g.currentPlayerId;
      const isTarget = previewTargets.has(p.id);
      const stonesHtml = p.hand
        .map((st) => {
          const sp = SPELL_MAP[st.spellId];
          if (!sp) return '';
          return `
            <div class="mini-stone ${st.isNew ? 'is-new' : ''}" style="--spell-color:${sp.color};" title="#${sp.id} ${sp.name}：${sp.shortDesc}" data-quick-select="${sp.id}">
              <img src="${sp.art}" alt="${sp.name}" />
              <span class="ms-num">${sp.id}</span>
              <span class="ms-label">${sp.name}</span>
            </div>
          `;
        })
        .join('');

      const owlHtml = p.owlCount > 0 ? `<span class="owl-badge" title="已收藏秘密石，本轮存活每块 +1 分">🦉 ×${p.owlCount}</span>` : '';
      const oppOpyAttr =
        !p.isBot && p.opyUsername
          ? ` data-opy-username="${escapeHtml(p.opyUsername)}" data-opy-name="${escapeHtml(p.name)}" title="点击查看 ${escapeHtml(p.name)} 的各游戏胜率"`
          : '';

      return `
        <div class="opp-card ${isAct ? 'active-turn' : ''} ${isTarget ? 'target-preview' : ''} ${p.life <= 0 ? 'dead' : ''}" data-player-anchor="${escapeHtml(p.id)}">
          <div class="opp-head">
            <div class="opp-id${oppOpyAttr ? ' opy-ps-clickable' : ''}"${oppOpyAttr}>
              <span class="avatar-dot" style="background:${p.avatarColor};color:${p.avatarColor};"></span>
              <span class="opp-name">${escapeHtml(p.name)}${oppOpyAttr ? ' <span class="opy-stat-hint">📊</span>' : ''}</span>
              <span class="score-chip">★ ${p.score}</span>
            </div>
            ${dirBadge}
          </div>
          <div class="opp-stats">
            <div class="hearts-row" data-hp-owner="${escapeHtml(p.id)}">${renderHeartsHtml(p.life, p.maxLife)}</div>
            <div style="display:flex;align-items:center;gap:6px;">
              ${owlHtml}
              <span style="font-size:11.5px;color:var(--text-dim);">${p.handCount} 块</span>
            </div>
          </div>
          <div class="opp-stones">${stonesHtml || '<div style="grid-column:1/-1;text-align:center;color:var(--text-dim);font-size:12px;padding:12px 0;">手牌已清空</div>'}</div>
        </div>
      `;
    })
    .join('');

  // 点击对手的咒语石：可快速预览或轮到自己时快捷选中对应咒语
  oppArea.querySelectorAll('[data-quick-select]').forEach((stoneEl) => {
    stoneEl.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const sid = Number(stoneEl.dataset.quickSelect);
      const sp = SPELL_MAP[sid];
      if (!sp) return;
      const minNow = g.lastCastSpell !== null ? g.lastCastSpell : 1;
      if (isMyTurn && sid >= minNow) {
        window.magicAudio?.playSelect();
        state.selectedSpellId = state.selectedSpellId === sid ? null : sid;
        renderGame();
      } else {
        window.magicAudio?.playClick();
        showToast(`#${sp.id} ${sp.icon} ${sp.name}（共 ${sp.count} 块）：${sp.detailDesc}`);
      }
    });
  });

  // 4. 中央图板：秘密石视觉 + 计牌辅助按钮 + 8 槽位
  const secretEl = document.getElementById('secretPoolVisual');
  secretEl.innerHTML =
    `<span style="font-size:11px;color:#93c5fd;font-weight:700;margin-right:2px;">🦉秘石</span>` +
    Array.from({ length: 4 }, (_, i) => {
      const used = i >= g.secretPoolCount;
      return `<span class="secret-chip ${used ? 'used' : ''}"><img src="assets/stone-back.jpg" alt="" /></span>`;
    }).join('');

  const helperBtn = document.getElementById('btnHelperToggle');
  helperBtn.textContent = `🧮 计牌辅助：${state.showCountHelper ? '开' : '关'}`;
  helperBtn.classList.toggle('btn-gold', state.showCountHelper);

  const boardHint = document.getElementById('boardTurnHint');
  if (isMyTurn) {
    boardHint.textContent =
      g.lastCastSpell !== null
        ? `连击中：只能选 ≥ #${g.lastCastSpell} 的咒语，或点击「见好就收」`
        : '轮到你！点选咒语预览目标，再点「咏唱施法」（PC 可双击直放）';
  } else {
    boardHint.textContent = `图板圆点表示已明置数量 · 编号即牌库总数量`;
  }

  // 计算合法的公开可见数（图板 + 其他玩家手牌 + 我自己偷看的猫头鹰秘石）
  const visibleMap = {};
  for (let id = 1; id <= 8; id++) visibleMap[id] = g.boardCounts[id] || 0;
  g.players.forEach((p) => {
    if (p.id !== state.clientId) {
      p.hand.forEach((s) => {
        if (!s.hidden && s.spellId) visibleMap[s.spellId] += 1;
      });
    } else {
      p.owlStones.forEach((s) => {
        if (!s.hidden && s.spellId) visibleMap[s.spellId] += 1;
      });
    }
  });

  // 未知区域总石数（仅使用合法公开信息：我的手牌 + 中央秘密池 + 他人未公开猫头鹰石 + 牌库）
  const otherOwlTotal = g.players.reduce((sum, p) => sum + (p.id === state.clientId ? 0 : p.owlCount || 0), 0);
  const unknownPoolTotal = (me?.handCount || 0) + (g.secretPoolCount || 0) + otherOwlTotal + (g.drawPileCount || 0);

  const minAllowed = g.lastCastSpell !== null ? g.lastCastSpell : 1;
  const inComboChain = isMyTurn && g.lastCastSpell !== null;
  const gridEl = document.getElementById('spellBoardGrid');
  gridEl.innerHTML = SPELLS.map((s) => {
    const onBoard = g.boardCounts[s.id] || 0;
    const locked = isMyTurn && s.id < minAllowed;
    const castable = isMyTurn && !locked;
    const chainEligible = inComboChain && !locked;
    const selected = castable && state.selectedSpellId === s.id;
    const unknownRem = Math.max(0, s.count - visibleMap[s.id]);
    const hitPct = Math.round(calcHitProbability(unknownPoolTotal, unknownRem, me?.handCount || 0) * 100);

    const pipsHtml = Array.from({ length: s.count }, (_, idx) => {
      return `<span class="pip ${idx < onBoard ? 'filled' : ''}"></span>`;
    }).join('');

    let helperBadge = '';
    if (state.showCountHelper) {
      if (unknownRem === 0) {
        helperBadge = `<span class="slot-helper-badge zero" title="所有 #${s.id} 均已出现在公开区域，你手中必无此石">已全现 0%</span>`;
      } else if (hitPct >= 100) {
        helperBadge = `<span class="slot-helper-badge certain" title="按公开排除法，你手中必定至少有 1 块 #${s.id}">未见 ${unknownRem} · 必中!</span>`;
      } else {
        helperBadge = `<span class="slot-helper-badge" title="未知区域剩余 ${unknownRem} 块，推算手牌命中率约 ${hitPct}%">未见 ${unknownRem} · ${hitPct}%</span>`;
      }
    }

    const lockMask = locked ? `<div class="slot-lock-mask">🔒 需 ≥ #${minAllowed}</div>` : '';
    const chainPill = chainEligible ? `<span class="slot-chain-pill">✓ 可连击</span>` : '';
    const keycap = castable ? `<span class="slot-keycap" title="按键盘 ${s.id} 选咒，连按两次直放">${s.id}</span>` : '';

    return `
      <div class="spell-slot ${castable ? 'castable' : ''} ${chainEligible ? 'chain-eligible' : ''} ${selected ? 'selected' : ''} ${locked ? 'locked' : ''} ${onBoard >= s.count ? 'depleted' : ''}"
           style="--spell-color:${s.color};--spell-glow:${s.glow};"
           data-spell-id="${s.id}">
        <div class="slot-art">
          <img src="${s.art}" alt="${s.name}" />
          <span class="slot-num">${s.id}</span>
          ${keycap}
          ${helperBadge}
          ${chainPill}
          ${lockMask}
          <div class="slot-title-row">
            <span class="slot-name">${s.name}</span>
            <span class="slot-count-num">${onBoard}/${s.count}</span>
          </div>
        </div>
        <div class="slot-body">
          <div class="slot-desc">${s.shortDesc}</div>
          <div class="slot-pips" title="实心点=图板已明置，总数=${s.count}">${pipsHtml}</div>
        </div>
      </div>
    `;
  }).join('');

  gridEl.querySelectorAll('[data-spell-id]').forEach((card) => {
    const sid = Number(card.dataset.spellId);
    card.addEventListener('click', () => {
      if (!isMyTurn) {
        window.magicAudio?.playClick();
        showToast(`#${sid} ${SPELL_MAP[sid].name}：${SPELL_MAP[sid].detailDesc}`);
        return;
      }
      if (sid < minAllowed) {
        window.magicAudio?.playBackfire(false);
        showToast(`连击施法必须 ≥ #${minAllowed} ${SPELL_MAP[minAllowed].name}`, true);
        return;
      }
      window.magicAudio?.playSelect();
      state.selectedSpellId = state.selectedSpellId === sid ? null : sid;
      renderGame();
    });

    card.addEventListener('dblclick', () => {
      if (!isMyTurn || sid < minAllowed) return;
      castSpellNow(sid);
    });
  });

  // 5. 操作确认条
  const previewEl = document.getElementById('selectedSpellPreview');
  const btnCast = document.getElementById('btnCastSelected');
  const btnEnd = document.getElementById('btnEndTurn');

  if (!isMyTurn) {
    previewEl.innerHTML =
      g.phase === 'round_over'
        ? '本轮已结束，请在结算弹窗中查看手牌大揭秘并进入下一轮'
        : `当前由 <strong>${escapeHtml(activePlayer?.name || '')}</strong> 咏唱中 —— 趁现在默默推算自己的咒语石吧！`;
    btnCast.disabled = true;
    btnCast.textContent = '✨ 咏唱施法';
    btnEnd.disabled = true;
  } else if (state.selectedSpellId) {
    const sp = SPELL_MAP[state.selectedSpellId];
    const extraWarn = sp.id === 1 ? ' <span class="warn-dragon">（⚠️ 失败反噬掷骰扣 1~3 血！）</span>' : '';
    previewEl.innerHTML = `已选中 <strong>#${sp.id} ${sp.icon} ${sp.name}</strong>：${sp.shortDesc}${extraWarn}`;
    btnCast.disabled = false;
    btnCast.textContent = `✨ 咏唱 #${sp.id} ${sp.name}`;
    btnEnd.disabled = !g.canEndTurn;
  } else {
    previewEl.innerHTML =
      g.castCountThisTurn > 0
        ? `🔥 已成功连击 <strong>${g.castCountThisTurn}</strong> 次！可继续点选 ≥ #${minAllowed} 的咒语追击，或点右侧「见好就收」安全补牌。`
        : '✨ 轮到你了！点选上方任意咒语石预览受击目标，再点「咏唱施法」即可发动！';
    btnCast.disabled = true;
    btnCast.textContent = '✨ 咏唱施法';
    btnEnd.disabled = !g.canEndTurn;
  }

  // 6. 我自己的魔法席
  const mySeat = document.getElementById('mySeatPanel');
  mySeat.classList.toggle('my-turn', isMyTurn);
  mySeat.setAttribute('data-player-anchor', me.id);

  const myDot = document.getElementById('myAvatarDot');
  myDot.style.background = me.avatarColor;
  myDot.style.color = me.avatarColor;
  document.getElementById('myNameText').textContent = `${me.name}（我）`;
  document.getElementById('myScoreBadge').textContent = `★ ${me.score}/${g.winScore}`;

  const myIdent = document.getElementById('myIdentityBox');
  const myStatsHint = document.getElementById('myStatsHint');
  if (myIdent) {
    if (!me.isBot && me.opyUsername) {
      myIdent.classList.add('opy-ps-clickable');
      myIdent.dataset.opyUsername = me.opyUsername;
      myIdent.dataset.opyName = me.name;
      myIdent.title = `点击查看 ${me.name} 的各游戏胜率`;
      myStatsHint?.classList.remove('hidden');
    } else {
      myIdent.classList.remove('opy-ps-clickable');
      delete myIdent.dataset.opyUsername;
      delete myIdent.dataset.opyName;
      myIdent.removeAttribute('title');
      myStatsHint?.classList.add('hidden');
    }
  }

  const comboChip = document.getElementById('myComboBadge');
  if (isMyTurn && g.lastCastSpell !== null) {
    comboChip.classList.remove('hidden');
    comboChip.textContent = `🔥 ${g.castCountThisTurn}连击 · 下发 ≥ #${g.lastCastSpell}`;
  } else {
    comboChip.classList.add('hidden');
  }

  const myHeartsEl = document.getElementById('myHearts');
  myHeartsEl.dataset.hpOwner = me.id;
  myHeartsEl.innerHTML = renderHeartsHtml(me.life, me.maxLife);
  document.getElementById('myHandCountLabel').textContent = `${me.handCount} 块`;

  const myHandRack = document.getElementById('myHandRack');
  if (me.hand.length === 0) {
    myHandRack.innerHTML = `<div style="color:#6ee7b7;font-size:13px;font-weight:700;">🌟 你已清空所有咒语石！</div>`;
  } else {
    myHandRack.innerHTML = me.hand
      .map((st) => {
        if (!st.hidden && st.spellId) {
          const sp = SPELL_MAP[st.spellId];
          return `
            <div class="mini-stone" style="--spell-color:${sp.color};width:68px;height:92px;">
              <img src="${sp.art}" alt="${sp.name}" />
              <span class="ms-num">${sp.id}</span>
              <span class="ms-label">${sp.name}</span>
            </div>
          `;
        }
        return `
          <div class="my-hidden-stone" title="你面前的咒语石，自己不可见，对手可见">
            <img src="assets/stone-back.jpg" alt="隐藏咒语石" />
            <span class="q-mark">?</span>
            ${st.isNew ? '<span class="new-tag">新抽</span>' : ''}
          </div>
        `;
      })
      .join('');
  }

  const owlGroup = document.getElementById('myOwlGroup');
  const owlRack = document.getElementById('myOwlRack');
  if (me.owlStones && me.owlStones.length > 0) {
    owlGroup.classList.remove('hidden');
    owlRack.innerHTML = me.owlStones
      .map((st) => {
        const sp = SPELL_MAP[st.spellId];
        if (!sp) return '';
        return `
          <div class="mini-stone" style="--spell-color:${sp.color};" title="你偷看到的秘密石：#${sp.id} ${sp.name}（它一定不在任何人的手里！）">
            <img src="${sp.art}" alt="${sp.name}" />
            <span class="ms-num">${sp.id}</span>
            <span class="ms-label">${sp.name}</span>
          </div>
        `;
      })
      .join('');
  } else {
    owlGroup.classList.add('hidden');
  }

  // 7. 战报 & 聊天
  renderLogs(g.logs || []);
  renderChatList('gameChatList', state.room?.chat || []);

  // 8. 轮间结算 / 终局弹窗
  if ((g.phase === 'round_over' || g.phase === 'finished') && g.roundSummary) {
    renderRoundModal(g);
  } else {
    document.getElementById('roundModal')?.classList.add('hidden');
  }

  applyHpAnimations();
}

function renderHeartsHtml(life, maxLife = 6) {
  let out = '';
  for (let i = 0; i < maxLife; i++) {
    out += `<span class="heart ${i < life ? '' : 'lost'}">❤️</span>`;
  }
  return out;
}

function renderLogs(logs) {
  const el = document.getElementById('gameLogList');
  if (!el) return;
  el.innerHTML = logs
    .map((l) => `<div class="log-entry ${escapeHtml(l.kind || '')}">${escapeHtml(l.text)}</div>`)
    .join('');
  el.scrollTop = el.scrollHeight;
}

function renderChatList(containerId, list) {
  const el = document.getElementById(containerId);
  if (!el) return;
  if (!list.length) {
    el.innerHTML = `<div style="color:var(--text-dim);font-size:12px;text-align:center;padding:18px 0;">暂无消息，发一句魔法传音吧～</div>`;
    return;
  }
  el.innerHTML = list
    .map((m) => {
      if (m.sender === '系统') {
        return `<div class="chat-item sys">✦ ${escapeHtml(m.text)}</div>`;
      }
      return `<div class="chat-item"><span class="chat-sender">${escapeHtml(m.sender)}:</span>${escapeHtml(m.text)}</div>`;
    })
    .join('');
  el.scrollTop = el.scrollHeight;
}

// ==================== 轮间结算与终局弹窗 ====================
function renderRoundModal(g) {
  const modal = document.getElementById('roundModal');
  const sum = g.roundSummary;
  if (!modal || !sum) return;

  const isOver = g.phase === 'finished';
  const isHost = state.room?.hostId === state.clientId;

  const reasonText =
    sum.reason === 'empty_hand'
      ? `🌟 ${sum.triggerPlayerName} 清空全部手牌，霸气夺冠本轮！`
      : sum.reason === 'knockout'
        ? `⚔️ ${sum.triggerPlayerName} 击败对手，终结本轮魔法战！`
        : `💥 ${sum.triggerPlayerName} 施法反噬倒下，其余存活者各得 1 分！`;

  document.getElementById('rmTitle').textContent = isOver
    ? `🏆 大法师塔顶决出总冠军！`
    : `✨ 第 ${sum.roundNumber} 轮结算 · 手牌大揭秘`;
  document.getElementById('rmSubtitle').textContent = isOver
    ? `最终胜者：${(sum.winners || []).map((w) => w.name).join('、')}`
    : reasonText;

  const winnerIds = new Set((sum.winners || []).map((w) => w.id));

  const scoreRowsHtml = sum.scoreChanges
    .slice()
    .sort((a, b) => b.newScore - a.newScore || b.remainingLife - a.remainingLife)
    .map((sc) => {
      const bonusDetail =
        sc.totalAdded > 0
          ? `<span style="color:#6ee7b7;font-weight:800;">+${sc.totalAdded} 分</span>` +
            `<span style="font-size:11.5px;color:var(--text-dim);">（基础 +${sc.basePoints}${sc.owlBonus > 0 ? ` · 🦉猫头鹰 +${sc.owlBonus}` : ''}）</span>`
          : `<span style="color:var(--text-dim);">+0 分${sc.eliminated ? '（本轮阵亡）' : ''}</span>`;

      const scOpyAttr =
        !sc.isBot && sc.opyUsername
          ? ` data-opy-username="${escapeHtml(sc.opyUsername)}" data-opy-name="${escapeHtml(sc.name)}" title="点击查看各游戏胜率"`
          : '';

      return `
        <div class="score-row ${winnerIds.has(sc.id) ? 'winner-row' : ''}">
          <div class="score-player-ident${scOpyAttr ? ' opy-ps-clickable' : ''}"${scOpyAttr} style="display:flex;align-items:center;gap:8px;">
            <span class="avatar-dot" style="background:${sc.avatarColor};color:${sc.avatarColor};"></span>
            <strong>${escapeHtml(sc.name)}${scOpyAttr ? ' <span class="opy-stat-hint">📊</span>' : ''}</strong>
            ${winnerIds.has(sc.id) ? '<span class="tag-mini host">🏆 冠军</span>' : ''}
          </div>
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
            <div>${bonusDetail}</div>
            <div class="score-chip">总分 ${sc.newScore} / ${g.winScore}</div>
          </div>
        </div>
      `;
    })
    .join('');

  // 揭晓所有人手牌（最有节目效果的部分！）
  const handsHtml = g.players
    .map((p) => {
      const stones = sum.revealedHands?.[p.id] || [];
      const cards = stones
        .map((st) => {
          const sp = SPELL_MAP[st.spellId];
          return sp
            ? `<div class="mini-stone" style="--spell-color:${sp.color};"><img src="${sp.art}" alt="" /><span class="ms-num">${sp.id}</span><span class="ms-label">${sp.name}</span></div>`
            : '';
        })
        .join('');
      const pOpyAttr =
        !p.isBot && p.opyUsername
          ? ` data-opy-username="${escapeHtml(p.opyUsername)}" data-opy-name="${escapeHtml(p.name)}" title="点击查看各游戏胜率"`
          : '';
      return `
        <div class="reveal-player-box">
          <div class="reveal-player-head${pOpyAttr ? ' opy-ps-clickable' : ''}"${pOpyAttr} style="font-size:12.5px;font-weight:800;display:flex;align-items:center;gap:6px;">
            <span class="avatar-dot" style="width:10px;height:10px;background:${p.avatarColor};color:${p.avatarColor};"></span>
            <span>${escapeHtml(p.name)}${p.id === state.clientId ? '（原来你手里是这些！）' : ''}${pOpyAttr ? ' <span class="opy-stat-hint">📊</span>' : ''}</span>
          </div>
          <div class="reveal-mini-row">${cards || '<span style="font-size:12px;color:#6ee7b7;">手牌已全部放空！</span>'}</div>
        </div>
      `;
    })
    .join('');

  // 揭晓 4 块秘密咒语石
  const secretsHtml = (sum.revealedSecrets || [])
    .map((sec) => {
      const sp = SPELL_MAP[sec.spellId];
      if (!sp) return '';
      return `
        <div style="display:flex;flex-direction:column;align-items:center;gap:4px;">
          <div class="mini-stone" style="--spell-color:${sp.color};width:52px;height:70px;">
            <img src="${sp.art}" alt="" />
            <span class="ms-num">${sp.id}</span>
            <span class="ms-label">${sp.name}</span>
          </div>
          <span style="font-size:10.5px;color:${sec.ownerId ? '#93c5fd' : 'var(--text-dim)'};">${escapeHtml(sec.ownerName)}</span>
        </div>
      `;
    })
    .join('');

  document.getElementById('rmBody').innerHTML = `
    <div style="font-size:13.5px;color:#fde68a;font-weight:700;">${escapeHtml(reasonText)}</div>
    <div class="score-table">${scoreRowsHtml}</div>
    <div class="reveal-section">
      <h4>🎭 剩余手牌大揭秘</h4>
      <div class="reveal-hands-grid">${handsHtml}</div>
    </div>
    <div class="reveal-section">
      <h4>🦉 本轮 4 块秘密咒语石真相</h4>
      <div style="display:flex;gap:12px;flex-wrap:wrap;">${secretsHtml}</div>
    </div>
    ${!isOver ? `<div style="font-size:12.5px;color:#93c5fd;">📢 下一轮先手玩家：<strong>${escapeHtml(sum.nextStarterName)}</strong>（原版规则：由导致上一轮结束的玩家先手）</div>` : ''}
  `;

  const footer = document.getElementById('rmFooter');
  if (isOver) {
    footer.innerHTML = isHost
      ? `
        <button id="btnRmWait" class="btn btn-secondary">返回等待室</button>
        <button id="btnRmRematch" class="btn btn-primary">✨ 原班人马再来一局</button>
      `
      : `<span style="color:var(--text-sub);font-size:13px;">等待房主开启下一局...</span>`;
    document.getElementById('btnRmWait')?.addEventListener('click', () => sendWS({ type: 'RETURN_TO_WAITING' }));
    document.getElementById('btnRmRematch')?.addEventListener('click', () => sendWS({ type: 'START_GAME' }));
  } else {
    const iAmReady = (g.readyNextRound || []).includes(state.clientId);
    const humansTotal = g.players.filter((p) => !p.isBot).length;
    const readyCount = (g.readyNextRound || []).length;
    footer.innerHTML = isHost
      ? `
        <span style="font-size:12px;color:var(--text-dim);margin-right:auto;">已有 ${readyCount}/${humansTotal} 位真人准备</span>
        <button id="btnRmNext" class="btn btn-primary">✨ 开始第 ${sum.roundNumber + 1} 轮 →</button>
      `
      : `
        <span style="font-size:12px;color:var(--text-dim);margin-right:auto;">已有 ${readyCount}/${humansTotal} 位真人准备</span>
        <button id="btnRmReady" class="btn ${iAmReady ? 'btn-ghost' : 'btn-primary'}" ${iAmReady ? 'disabled' : ''}>
          ${iAmReady ? '✓ 已准备，等待开轮...' : '准备下一轮 →'}
        </button>
      `;
    document.getElementById('btnRmNext')?.addEventListener('click', () => {
      window.magicAudio?.playClick();
      sendWS({ type: 'GAME_ACTION', action: { type: 'NEXT_ROUND' } });
    });
    document.getElementById('btnRmReady')?.addEventListener('click', () => {
      window.magicAudio?.playClick();
      sendWS({ type: 'GAME_ACTION', action: { type: 'READY_NEXT_ROUND' } });
    });
  }

  modal.classList.remove('hidden');
}

// ==================== 玩家操作 ====================
function castSpellNow(spellId) {
  if (!spellId) return;
  state.selectedSpellId = null;
  sendWS({ type: 'GAME_ACTION', action: { type: 'CAST_SPELL', spellId } });
}

function startQuickPractice() {
  sendWS({ type: 'QUICK_PRACTICE', name: getNickname(), botCount: 2 });
}

function copyText(text, successMsg) {
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(
      () => showToast(successMsg),
      () => showToast(`复制内容：${text}`)
    );
  } else {
    showToast(`请手动复制：${text}`);
  }
}

// ==================== 初始化与事件绑定 ====================
function initApp() {
  window.magicVFX?.init();
  renderCodexGrids();

  // 恢复昵称与静音按钮
  const savedNick = localStorage.getItem('abraca_nickname');
  const nickInp = document.getElementById('nicknameInput');
  if (savedNick && nickInp && !state.platformAuth) nickInp.value = savedNick;
  syncAccountUI();
  nickInp?.addEventListener('change', () => {
    if (state.platformAuth) return;
    const v = nickInp.value.trim().slice(0, 32);
    if (v) localStorage.setItem('abraca_nickname', v);
  });

  // 嵌入式 iframe 模式下拦截返回 OpenPlayYard 链接
  let isEmbedded = false;
  try {
    isEmbedded = window.self !== window.top;
  } catch {
    isEmbedded = true;
  }
  if (isEmbedded) {
    document.getElementById('backHubLink')?.addEventListener('click', (ev) => {
      ev.preventDefault();
      try {
        window.parent.postMessage({ type: 'opy:close-arcade' }, window.location.origin);
      } catch {}
    });
  }

  const btnMute = document.getElementById('btnToggleMute');
  const syncMuteIcon = () => {
    if (btnMute) btnMute.textContent = window.magicAudio?.muted ? '🔇' : '🔊';
  };
  syncMuteIcon();
  btnMute?.addEventListener('click', () => {
    window.magicAudio?.toggleMute();
    syncMuteIcon();
    if (!window.magicAudio?.muted) window.magicAudio?.playClick();
  });

  // 大厅按钮
  document.getElementById('btnCreateRoom')?.addEventListener('click', () => {
    window.magicAudio?.playClick();
    sendWS({ type: 'CREATE_ROOM', name: getNickname() });
  });
  document.getElementById('btnQuickPractice')?.addEventListener('click', () => {
    window.magicAudio?.playClick();
    startQuickPractice();
  });
  document.getElementById('btnJoinRoom')?.addEventListener('click', () => {
    const code = (document.getElementById('inputJoinCode')?.value || '').trim().toUpperCase();
    if (!code) {
      showToast('请输入 4 位房间码', true);
      return;
    }
    window.magicAudio?.playClick();
    sendWS({ type: 'JOIN_ROOM', name: getNickname(), code });
  });
  document.getElementById('inputJoinCode')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') document.getElementById('btnJoinRoom')?.click();
  });
  document.getElementById('btnRefreshRooms')?.addEventListener('click', () => {
    sendWS({ type: 'LIST_ROOMS' });
  });

  // 房间操作
  document.getElementById('topRoomBadge')?.addEventListener('click', () => {
    if (state.room?.code) copyText(state.room.code, `已复制房间码：${state.room.code}`);
  });
  document.getElementById('btnCopyCode')?.addEventListener('click', () => {
    if (state.room?.code) copyText(state.room.code, `已复制房间码：${state.room.code}`);
  });
  document.getElementById('btnCopyLink')?.addEventListener('click', () => {
    if (!state.room?.code) return;
    const url = `${location.origin}${location.pathname}?room=${state.room.code}`;
    copyText(url, '已复制房间邀请链接！发给好友点开即可加入');
  });
  document.getElementById('btnAddBot')?.addEventListener('click', () => {
    window.magicAudio?.playClick();
    sendWS({ type: 'ADD_BOT' });
  });
  document.getElementById('btnStartGame')?.addEventListener('click', () => {
    window.magicAudio?.playClick();
    sendWS({ type: 'START_GAME' });
  });
  document.getElementById('btnLeaveRoom')?.addEventListener('click', () => {
    window.magicAudio?.playClick();
    sendWS({ type: 'LEAVE_ROOM' });
  });

  // 对局操作
  document.getElementById('btnCastSelected')?.addEventListener('click', () => {
    if (state.selectedSpellId) castSpellNow(state.selectedSpellId);
  });
  document.getElementById('btnEndTurn')?.addEventListener('click', () => {
    window.magicAudio?.playClick();
    sendWS({ type: 'GAME_ACTION', action: { type: 'END_TURN' } });
  });
  document.getElementById('btnHelperToggle')?.addEventListener('click', () => {
    state.showCountHelper = !state.showCountHelper;
    localStorage.setItem('abraca_helper', state.showCountHelper ? '1' : '0');
    window.magicAudio?.playClick();
    renderGame();
  });

  // 聊天与快捷语音
  const bindChatForm = (formId, inputId) => {
    document.getElementById(formId)?.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = document.getElementById(inputId);
      const text = (inp?.value || '').trim();
      if (!text) return;
      sendWS({ type: 'CHAT', text });
      inp.value = '';
    });
  };
  bindChatForm('waitChatForm', 'waitChatInput');
  bindChatForm('gameChatForm', 'gameChatInput');

  document.querySelectorAll('.emote-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      sendWS({ type: 'CHAT', text: btn.dataset.text });
    });
  });

  // 侧边抽屉（移动端） & 选项卡
  const drawer = document.getElementById('sideDrawer');
  document.getElementById('btnToggleDrawer')?.addEventListener('click', () => drawer?.classList.toggle('open'));
  document.getElementById('btnCloseDrawer')?.addEventListener('click', () => drawer?.classList.remove('open'));
  document.querySelectorAll('.drawer-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.tab;
      document.querySelectorAll('.drawer-tab').forEach((t) => t.classList.toggle('active', t === tab));
      document.getElementById('tabPanelLog')?.classList.toggle('active', target === 'log');
      document.getElementById('tabPanelChat')?.classList.toggle('active', target === 'chat');
    });
  });

  // 图鉴弹窗
  document.getElementById('btnOpenCodex')?.addEventListener('click', () => {
    window.magicAudio?.playClick();
    document.getElementById('codexModal')?.classList.remove('hidden');
  });
  document.getElementById('btnCloseCodex')?.addEventListener('click', () => {
    document.getElementById('codexModal')?.classList.add('hidden');
  });
  document.getElementById('codexModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'codexModal') document.getElementById('codexModal').classList.add('hidden');
  });

  // 互动新手教程
  window.abracaTutorial?.init({
    onStartPractice: () => startQuickPractice()
  });

  // 键盘快捷键：1-8 选咒/连按咏唱，Enter 确认咏唱或结束，Space 连击中见好就收，Esc 关闭弹窗
  document.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) {
      return;
    }

    const codexModal = document.getElementById('codexModal');
    const tutorialModal = document.getElementById('tutorialModal');
    const roundModal = document.getElementById('roundModal');
    const codexOpen = codexModal && !codexModal.classList.contains('hidden');
    const tutorialOpen = tutorialModal && !tutorialModal.classList.contains('hidden');
    const roundOpen = roundModal && !roundModal.classList.contains('hidden');

    if (e.key === 'Escape') {
      if (codexOpen) {
        codexModal.classList.add('hidden');
        return;
      }
      if (tutorialOpen) {
        window.abracaTutorial?.close();
        return;
      }
      if (drawer?.classList.contains('open')) {
        drawer.classList.remove('open');
        return;
      }
      if (state.selectedSpellId !== null) {
        state.selectedSpellId = null;
        renderGame();
      }
      return;
    }

    if (codexOpen || tutorialOpen || roundOpen) return;

    const g = state.game;
    const isMyTurn = g && g.phase === 'turn' && g.currentPlayerId === state.clientId;
    if (!isMyTurn) return;

    if (e.key >= '1' && e.key <= '8' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const sid = Number(e.key);
      const minAllowed = g.lastCastSpell !== null ? g.lastCastSpell : 1;
      if (sid < minAllowed) {
        window.magicAudio?.playBackfire(false);
        showToast(`连击施法必须 ≥ #${minAllowed} ${SPELL_MAP[minAllowed].name}`, true);
        return;
      }
      if (state.selectedSpellId === sid) {
        castSpellNow(sid);
      } else {
        window.magicAudio?.playSelect();
        state.selectedSpellId = sid;
        renderGame();
      }
      return;
    }

    if (e.key === 'Enter') {
      if (state.selectedSpellId !== null) {
        e.preventDefault();
        castSpellNow(state.selectedSpellId);
      } else if (g.canEndTurn) {
        e.preventDefault();
        window.magicAudio?.playClick();
        sendWS({ type: 'GAME_ACTION', action: { type: 'END_TURN' } });
      }
      return;
    }

    if (e.key === ' ' || e.code === 'Space') {
      if (g.canEndTurn) {
        e.preventDefault();
        window.magicAudio?.playClick();
        sendWS({ type: 'GAME_ACTION', action: { type: 'END_TURN' } });
      }
    }
  });

  // 检查 URL ?room=XXXX 自动加入
  const params = new URLSearchParams(location.search);
  const urlRoom = (params.get('room') || '').trim().toUpperCase();
  if (urlRoom) {
    state.pendingAutoJoinCode = urlRoom;
    const joinInp = document.getElementById('inputJoinCode');
    if (joinInp) joinInp.value = urlRoom;
    history.replaceState({}, '', location.pathname);
  }

  hydratePlatformProfile();
  connectWS();
}

document.addEventListener('DOMContentLoaded', initApp);
