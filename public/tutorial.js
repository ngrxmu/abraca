/**
 * 《出包魔法师》互动式分步新手教程（含可视化演示 + 2 道动手小练习 + 一键 AI 开练）
 */

class AbracaTutorial {
  constructor() {
    this.step = 0;
    this.totalSteps = 5;
    this.puzzle1Solved = false;
    this.puzzle2Solved = false;
    this.onStartPractice = null;
  }

  init({ onStartPractice }) {
    this.onStartPractice = onStartPractice;

    document.getElementById('btnOpenTutorial')?.addEventListener('click', () => this.open(0));
    document.getElementById('btnLobbyTutorial')?.addEventListener('click', () => this.open(0));
    document.getElementById('btnCloseTutorial')?.addEventListener('click', () => this.close());
    document.getElementById('btnTutPrev')?.addEventListener('click', () => this.go(this.step - 1));
    document.getElementById('btnTutNext')?.addEventListener('click', () => {
      if (this.step >= this.totalSteps - 1) {
        this.close();
      } else {
        this.go(this.step + 1);
      }
    });
    document.getElementById('btnTutPractice')?.addEventListener('click', () => {
      this.close();
      if (typeof this.onStartPractice === 'function') {
        this.onStartPractice();
      }
    });
  }

  open(startStep = 0) {
    this.step = startStep;
    this.puzzle1Solved = false;
    this.puzzle2Solved = false;
    document.getElementById('tutorialModal')?.classList.remove('hidden');
    window.magicAudio?.playClick();
    this.render();
  }

  close() {
    document.getElementById('tutorialModal')?.classList.add('hidden');
  }

  go(nextStep) {
    this.step = Math.max(0, Math.min(this.totalSteps - 1, nextStep));
    window.magicAudio?.playClick();
    this.render();
  }

  render() {
    const dotsEl = document.getElementById('tutStepDots');
    const bodyEl = document.getElementById('tutBody');
    const prevBtn = document.getElementById('btnTutPrev');
    const nextBtn = document.getElementById('btnTutNext');
    if (!dotsEl || !bodyEl) return;

    dotsEl.innerHTML = Array.from({ length: this.totalSteps }, (_, i) => {
      const cls = i === this.step ? 'active' : i < this.step ? 'done' : '';
      return `<span class="tut-dot ${cls}"></span>`;
    }).join('');

    prevBtn.disabled = this.step === 0;
    nextBtn.textContent = this.step === this.totalSteps - 1 ? '我学会啦 ✓' : '下一步 →';

    if (this.step === 0) {
      this.renderStep1(bodyEl);
    } else if (this.step === 1) {
      this.renderStep2(bodyEl);
    } else if (this.step === 2) {
      this.renderStep3(bodyEl);
    } else if (this.step === 3) {
      this.renderStep4(bodyEl);
    } else {
      this.renderStep5(bodyEl);
    }
  }

  renderStep1(bodyEl) {
    bodyEl.innerHTML = `
      <div>
        <div class="tut-step-title">第 1 步 / 5：反转视野 —— 看得到别人，看不到自己</div>
        <div class="tut-step-desc">
          每位魔法师初始拥有 <strong>6 点生命 ❤️</strong> 和 <strong>5 块咒语石</strong>。但你的咒语石全部<strong>朝外立着</strong>：对手能一眼看穿你的底牌，你自己只能看到黑曜石背面！
        </div>
      </div>
      <div class="tut-stage">
        <div style="font-size:12.5px;color:#7dd3fc;font-weight:700;">👀 你眼中的对手手牌（清清楚楚！）</div>
        <div class="reveal-mini-row">
          ${[7, 7, 6, 4, 8].map((id) => this.miniCardHtml(id)).join('')}
        </div>
        <div style="font-size:12.5px;color:#fde68a;font-weight:700;margin-top:6px;">❓ 你眼中的自己手牌（只能靠推理猜！）</div>
        <div class="my-hand-rack">
          ${[1, 2, 3, 4, 5].map(() => `
            <div class="my-hidden-stone" style="width:52px;height:70px;">
              <img src="assets/stone-back.jpg" alt="" />
              <span class="q-mark" style="font-size:18px;">?</span>
            </div>
          `).join('')}
        </div>
        <div style="font-size:12.5px;color:#b8add8;">
          💡 <strong>怎么施法？</strong> 轮到你时，大胆喊出你认为自己拥有的咒语！猜中就触发魔法效果；如果手里其实没有，就会「<strong>出包</strong>」扣 1 血并立刻结束回合！
        </div>
      </div>
    `;
  }

  renderStep2(bodyEl) {
    bodyEl.innerHTML = `
      <div>
        <div class="tut-step-title">第 2 步 / 5：动手试玩 ① —— 编号即总数，用排除法算牌！</div>
        <div class="tut-step-desc">
          全牌库共 36 块咒语石，<strong>编号几就正好有几块</strong>（例如 1 号巨龙只有 1 块，7 号火球有 7 块）。<br />
          观察下方局势，<strong>点击你最有把握拥有的咒语来试放一次！</strong>
        </div>
      </div>
      <div class="tut-stage">
        <div style="font-size:12.5px;color:#e2e8f0;line-height:1.6;">
          📊 <strong>当前公开线索</strong>：<br />
          • <strong>#7 火球术（共 7 块）</strong>：中央图板已出现 <strong>4 块</strong>，对手手里正举着 <strong>3 块</strong>（合计已见 <strong>7/7 块</strong>！）<br />
          • <strong>#8 魔法药水（共 8 块）</strong>：中央图板出现 <strong>1 块</strong>，对手手里只有 <strong>1 块</strong>（还有 <strong>6 块</strong> 藏在未知区！）
        </div>
        <div class="tut-quiz-grid">
          <div class="codex-card" data-tut-quiz1="7" style="--spell-color:#f97316;--spell-glow:rgba(249,115,22,0.4);">
            <div class="codex-art"><img src="assets/spell-7-fireball.jpg" alt="" /><span class="codex-num">7</span><span class="codex-count-tag">已见 7/7</span></div>
            <div class="codex-info"><div class="codex-name">试放：火球术</div><div class="codex-desc">右家 -1 血</div></div>
          </div>
          <div class="codex-card" data-tut-quiz1="8" style="--spell-color:#10b981;--spell-glow:rgba(16,185,129,0.4);">
            <div class="codex-art"><img src="assets/spell-8-potion.jpg" alt="" /><span class="codex-num">8</span><span class="codex-count-tag">已见 2/8</span></div>
            <div class="codex-info"><div class="codex-name">试放：魔法药水</div><div class="codex-desc">自己 +1 血</div></div>
          </div>
        </div>
        <div id="tutQuiz1Feedback" class="tut-feedback ${this.puzzle1Solved ? 'ok' : 'hidden'}">
          ${this.puzzle1Solved ? '🎉 漂亮！施法成功！火球 7 块全在外面肯定不在你手里，而药水还有 6 块在暗处，大概率就在你手中！' : ''}
        </div>
      </div>
    `;

    bodyEl.querySelectorAll('[data-tut-quiz1]').forEach((card) => {
      card.addEventListener('click', () => {
        const pick = Number(card.dataset.tutQuiz1);
        const fb = document.getElementById('tutQuiz1Feedback');
        const pos = window.magicVFX?.getCenter(card);
        if (pick === 7) {
          window.magicAudio?.playBackfire(false);
          if (pos) window.magicVFX?.playBackfireEffect(pos, false);
          fb.className = 'tut-feedback err';
          fb.textContent = '💥 出包啦！扣 1 血！因为 7 号火球总共只有 7 块，图板 4 块 + 对手 3 块已经全部现身，你手里 0% 可能有它！再试另一个吧～';
        } else {
          this.puzzle1Solved = true;
          window.magicAudio?.playSpell(8);
          if (pos) window.magicVFX?.playSpellEffect(8, pos, []);
          fb.className = 'tut-feedback ok';
          fb.textContent = '🎉 漂亮！魔法药水施放成功！记住“编号 = 总数”，排除外面已出现的牌就能精准猜出自己的手牌！';
        }
      });
    });
  }

  renderStep3(bodyEl) {
    bodyEl.innerHTML = `
      <div>
        <div class="tut-step-title">第 3 步 / 5：动手试玩 ② —— 递增连击 & 见好就收</div>
        <div class="tut-step-desc">
          每回合至少施法 1 次。成功后你可以<strong>继续连击</strong>，但<strong>下一发咒语编号必须 ≥ 上一发</strong>！<br />
          假设你刚才成功施放了 <strong>#4 猫头鹰</strong>，接下来哪一个操作是合法的？点点看！
        </div>
      </div>
      <div class="tut-stage">
        <div style="font-size:12.5px;color:#fde68a;font-weight:700;">🔥 当前连击状态：上一发为 #4 猫头鹰（下发必须 ≥ #4，或见好就收）</div>
        <div class="tut-quiz-grid">
          <div class="codex-card" data-tut-quiz2="2" style="--spell-color:#a855f7;opacity:0.55;">
            <div class="codex-art"><img src="assets/spell-2-ghost.jpg" alt="" /><span class="codex-num">2</span><span class="codex-count-tag">🔒 &lt; 4</span></div>
            <div class="codex-info"><div class="codex-name">#2 黑暗幽灵</div><div class="codex-desc">编号小于 4</div></div>
          </div>
          <div class="codex-card" data-tut-quiz2="6" style="--spell-color:#38bdf8;">
            <div class="codex-art"><img src="assets/spell-6-blizzard.jpg" alt="" /><span class="codex-num">6</span><span class="codex-count-tag">✓ ≥ 4</span></div>
            <div class="codex-info"><div class="codex-name">#6 暴风雪</div><div class="codex-desc">左家 -1 血</div></div>
          </div>
          <div class="codex-card" data-tut-quiz2="end" style="--spell-color:#10b981;">
            <div class="codex-art" style="display:grid;place-items:center;background:linear-gradient(135deg,#064e3b,#065f46);font-size:34px;">✋</div>
            <div class="codex-info"><div class="codex-name">见好就收</div><div class="codex-desc">安全结束回合并补满 5 张</div></div>
          </div>
        </div>
        <div id="tutQuiz2Feedback" class="tut-feedback ${this.puzzle2Solved ? 'ok' : 'hidden'}">
          ${this.puzzle2Solved ? '✨ 完全正确！连击时只能施放编号 ≥ 上一发的咒语，或者随时见好就收结束回合补牌！' : ''}
        </div>
      </div>
    `;

    bodyEl.querySelectorAll('[data-tut-quiz2]').forEach((card) => {
      card.addEventListener('click', () => {
        const pick = card.dataset.tutQuiz2;
        const fb = document.getElementById('tutQuiz2Feedback');
        const pos = window.magicVFX?.getCenter(card);
        if (pick === '2') {
          window.magicAudio?.playBackfire(false);
          fb.className = 'tut-feedback err';
          fb.textContent = '🚫 规则禁止哦！你刚放过 #4，连击只能放 ≥ #4 的咒语（#4、#5、#6、#7、#8）。所以如果想打大连击，通常从小号咒语先起手！';
        } else {
          this.puzzle2Solved = true;
          window.magicAudio?.playSpell(pick === '6' ? 6 : 8);
          if (pos) window.magicVFX?.playSpellEffect(pick === '6' ? 6 : 8, pos, [pos]);
          fb.className = 'tut-feedback ok';
          fb.textContent =
            pick === '6'
              ? '✨ 连击成功！#6 ≥ #4 完全合法！如果你敢一口气把手里 5 张牌全部放空，将直接拿下本轮 +3 分大胜！'
              : '✨ 明智之选！见好就收不会出包扣血，回合结束时会自动从牌库补满至 5 块咒语石。';
        }
      });
    });
  }

  renderStep4(bodyEl) {
    const spells = window.ABRACA_SPELLS || [];
    bodyEl.innerHTML = `
      <div>
        <div class="tut-step-title">第 4 步 / 5：记住关键咒语与左右邻座</div>
        <div class="tut-step-desc">
          对局时只要<strong>选中任意咒语</strong>，桌面就会用红色瞄准框标出受击目标，绝不会搞混左右家！特别留意三大特色咒语：
        </div>
      </div>
      <div class="tut-stage">
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px;font-size:12.5px;">
          <div class="rule-box"><h4>🐉 #1 古代巨龙（高风险高回报）</h4><p>成功：掷 1~3 骰，其他所有人扣对应血！<br /><strong style="color:#fda4af;">失败反噬</strong>：不是扣 1 血，而是掷骰扣自己 1~3 血！</p></div>
          <div class="rule-box"><h4>🦉 #4 猫头鹰（偷看 + 额外加分）</h4><p>从中央 4 块暗置秘密石中偷看并收藏 1 块（仅你可见，帮助算牌）；若本轮存活，每块秘密石额外 <strong>+1 分</strong>！</p></div>
          <div class="rule-box"><h4>⚡❄️🔥 #5/#6/#7 邻座攻击</h4><p><strong>#5 闪电</strong>打左右两家，<strong>#6 暴风雪</strong>打👈左家，<strong>#7 火球</strong>打👉右家（2人局都打唯一对手，各扣 1 血）。</p></div>
        </div>
        <div class="reveal-mini-row" style="justify-content:center;gap:8px;">
          ${spells.map((s) => this.miniCardHtml(s.id)).join('')}
        </div>
      </div>
    `;
  }

  renderStep5(bodyEl) {
    bodyEl.innerHTML = `
      <div>
        <div class="tut-step-title">第 5 步 / 5：计分登顶（先到 8 分获胜），立刻开练！</div>
        <div class="tut-step-desc">
          满足以下任意条件时本轮立刻结束、揭晓所有人底牌并计分；率先累计达到 <strong>8 分</strong> 的魔法师赢得整场胜利！
        </div>
      </div>
      <div class="tut-stage">
        <div class="rules-quick-grid">
          <div class="rule-box"><h4>🌟 清空手牌</h4><p>把面前咒语石全部放空：清空者 <strong>+3 分</strong>（其余所有人生命直接归 0，本轮得 0 分）。</p></div>
          <div class="rule-box"><h4>⚔️ 击杀对手</h4><p>用魔法把对手打到 0 血：击杀者 <strong>+3 分</strong>，其他存活者 <strong>+1 分</strong>，阵亡者 0 分。</p></div>
          <div class="rule-box"><h4>💥 施法自爆</h4><p>有人喊错咒语扣血倒下：自爆者 0 分，其余所有存活者各 <strong>+1 分</strong>。</p></div>
          <div class="rule-box"><h4>🦉 猫头鹰加成</h4><p>只要你在本轮结算时<strong>依然存活（血量 &gt; 0）</strong>，每块收藏的秘密石都额外 <strong>+1 分</strong>！</p></div>
        </div>
        <div style="text-align:center;padding-top:4px;color:#fde68a;font-size:13.5px;font-weight:700;">
          准备好了吗？点击下方绿色按钮「🧙 一键 AI 开练」，立刻体验一局 3 人魔法决斗！
        </div>
      </div>
    `;
  }

  miniCardHtml(spellId) {
    const s = (window.ABRACA_SPELLS || []).find((x) => x.id === spellId);
    if (!s) return '';
    return `
      <div class="mini-stone" style="--spell-color:${s.color};width:54px;height:72px;" title="#${s.id} ${s.name}：${s.shortDesc}">
        <img src="${s.art}" alt="${s.name}" />
        <span class="ms-num">${s.id}</span>
        <span class="ms-label">${s.name}</span>
      </div>
    `;
  }
}

window.abracaTutorial = new AbracaTutorial();
