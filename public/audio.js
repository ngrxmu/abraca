/**
 * 《出包魔法师》程序化 Web Audio 魔法音效引擎
 * 零外部音频依赖，首次交互自动唤醒 AudioContext，为 8 种咒语、掷骰、出包反噬、胜利打造专属音效
 */

class MagicAudio {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('abraca_muted') === '1';
  }

  ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(m) {
    this.muted = !!m;
    localStorage.setItem('abraca_muted', this.muted ? '1' : '0');
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  // 基础音色助手
  tone(freq, dur, type = 'sine', gain = 0.16, delay = 0, freqEnd = null) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + dur);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + Math.min(0.02, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  noise(dur, filterFreq = 900, filterType = 'bandpass', gain = 0.16, delay = 0, q = 1.5) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.setValueAtTime(q, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  playClick() {
    this.tone(540, 0.07, 'triangle', 0.08, 0, 740);
  }

  playTurnStart() {
    this.tone(523.25, 0.14, 'triangle', 0.11, 0);
    this.tone(659.25, 0.16, 'triangle', 0.11, 0.09);
    this.tone(783.99, 0.26, 'sine', 0.12, 0.18);
  }

  playDiceRoll() {
    for (let i = 0; i < 6; i++) {
      const f = 320 + Math.random() * 280;
      this.tone(f, 0.045, 'square', 0.055, i * 0.055, f * 0.7);
    }
  }

  playSpell(spellId) {
    switch (Number(spellId)) {
      case 1: // 古代巨龙：震撼低吼 + 烈焰冲击
        this.tone(150, 0.55, 'sawtooth', 0.18, 0, 52);
        this.tone(220, 0.45, 'sawtooth', 0.12, 0.04, 70);
        this.noise(0.55, 650, 'lowpass', 0.22, 0.05, 1.2);
        this.tone(523.25, 0.2, 'triangle', 0.1, 0.12, 1046.5);
        break;
      case 2: // 黑暗幽灵：幽冥颤音 + 吸魂回响
        this.tone(620, 0.42, 'sine', 0.13, 0, 290);
        this.tone(466, 0.45, 'triangle', 0.1, 0.08, 220);
        this.tone(587.33, 0.25, 'sine', 0.1, 0.25, 783.99);
        break;
      case 3: // 甜蜜的梦：梦幻竖琴星辉琶音
        [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.5].forEach((f, idx) => {
          this.tone(f, 0.34, 'sine', 0.095, idx * 0.055);
        });
        break;
      case 4: // 猫头鹰：神秘咕咕啼鸣 + 水晶提示音
        this.tone(440, 0.16, 'sine', 0.13, 0, 392);
        this.tone(493.88, 0.24, 'sine', 0.13, 0.18, 370);
        this.tone(1174.66, 0.28, 'triangle', 0.09, 0.3, 1567.98);
        break;
      case 5: // 闪电暴风雨：电弧霹雳双连击
        this.noise(0.18, 2400, 'highpass', 0.22, 0, 1.0);
        this.tone(920, 0.14, 'sawtooth', 0.12, 0.02, 180);
        this.noise(0.28, 1600, 'bandpass', 0.2, 0.12, 2.2);
        this.tone(760, 0.18, 'sawtooth', 0.11, 0.14, 140);
        break;
      case 6: // 暴风雪：凛冽冰风 + 冰晶碎响
        this.noise(0.45, 1400, 'bandpass', 0.15, 0, 3.0);
        [1318.5, 1567.98, 1760, 2093].forEach((f, i) => {
          this.tone(f, 0.2, 'sine', 0.07, 0.06 + i * 0.05);
        });
        break;
      case 7: // 火球术：呼啸飞驰 + 炽烈爆燃
        this.tone(360, 0.22, 'sawtooth', 0.11, 0, 120);
        this.noise(0.32, 800, 'lowpass', 0.22, 0.08, 1.1);
        this.tone(130, 0.26, 'triangle', 0.16, 0.12, 55);
        break;
      case 8: // 魔法药水：咕噜气泡 + 治愈和弦
        this.tone(340, 0.09, 'sine', 0.1, 0, 560);
        this.tone(450, 0.09, 'sine', 0.1, 0.09, 720);
        this.tone(587.33, 0.26, 'triangle', 0.11, 0.18);
        this.tone(880, 0.3, 'sine', 0.1, 0.22);
        break;
      default:
        this.tone(660, 0.15, 'triangle', 0.1);
        break;
    }
  }

  playBackfire(isDragon = false) {
    // 滑稽出包反噬：滑音噗呲 + 沉闷爆炸
    this.tone(380, 0.18, 'sawtooth', 0.14, 0, 210);
    this.tone(240, 0.34, 'sawtooth', 0.15, 0.14, 95);
    this.noise(isDragon ? 0.45 : 0.24, isDragon ? 500 : 900, 'lowpass', isDragon ? 0.24 : 0.16, 0.06);
    if (isDragon) {
      this.tone(110, 0.45, 'sawtooth', 0.18, 0.1, 48);
    }
  }

  playRoundEnd() {
    [440, 554.37, 659.25, 880].forEach((f, i) => {
      this.tone(f, 0.35, 'triangle', 0.11, i * 0.09);
    });
  }

  playVictory() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.5];
    const times = [0, 0.1, 0.2, 0.32, 0.48, 0.6, 0.75];
    notes.forEach((f, i) => {
      this.tone(f, 0.42, 'triangle', 0.13, times[i]);
    });
  }
}

window.magicAudio = new MagicAudio();
