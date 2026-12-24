/**
 * 《出包魔法师》Abraca...what? 精品程序化 Web Audio 魔法音效引擎
 * - 零外部音频依赖，内建主级 DynamicsCompressor 防爆音与平滑主音量总线
 * - 为 8 种原版咒语量身打造差异化奥术声景（巨龙咆哮烈焰、幽灵低语颤音、甜梦竖琴、猫头鹰夜啼水晶、
 *   闪电电弧霹雳、暴风雪寒风冰晶、火球呼啸爆燃、魔法药水气泡治愈）
 * - 滑稽出包反噬噗呲音效、连击升调增益、回合提示与大法师登顶凯旋号角
 */

class MagicAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.compressor = null;
    this.muted = localStorage.getItem('abraca_muted') === '1';
  }

  ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-16, this.ctx.currentTime);
      comp.knee.setValueAtTime(18, this.ctx.currentTime);
      comp.ratio.setValueAtTime(4.5, this.ctx.currentTime);
      comp.attack.setValueAtTime(0.004, this.ctx.currentTime);
      comp.release.setValueAtTime(0.14, this.ctx.currentTime);

      const master = this.ctx.createGain();
      master.gain.setValueAtTime(0.9, this.ctx.currentTime);

      master.connect(comp);
      comp.connect(this.ctx.destination);

      this.compressor = comp;
      this.master = master;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(m) {
    this.muted = !!m;
    localStorage.setItem('abraca_muted', this.muted ? '1' : '0');
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0.0001 : 0.9, this.ctx.currentTime, 0.02);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  // 带低通柔化与主总线路由的基础振荡器
  tone(freq, dur, type = 'sine', gain = 0.16, delay = 0, freqEnd = null, cutoff = null) {
    const ctx = this.ensureCtx();
    if (!ctx || !this.master) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), now);
    if (freqEnd !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + dur);
    }

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff || Math.min(6800, Math.max(900, freq * 5)), now);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + Math.min(0.018, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  // 带颤音 LFO 的幽灵/奥术吟唱音色
  vibratoTone(freq, dur, type = 'sine', gain = 0.14, delay = 0, freqEnd = null, vibRate = 6.5, vibDepth = 18) {
    const ctx = this.ensureCtx();
    if (!ctx || !this.master) return;
    const now = ctx.currentTime + delay;

    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const g = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), now);
    if (freqEnd !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + dur);
    }

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(vibRate, now);
    lfoGain.gain.setValueAtTime(vibDepth, now);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + Math.min(0.04, dur * 0.22));
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(g);
    g.connect(this.master);

    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.03);
    lfo.stop(now + dur + 0.03);
  }

  // 滤波器扫频噪声（火焰、风雪、电弧、烟雾）
  noise(dur, filterFreq = 900, filterType = 'bandpass', gain = 0.16, delay = 0, q = 1.5, filterFreqEnd = null) {
    const ctx = this.ensureCtx();
    if (!ctx || !this.master) return;
    const now = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 0.7);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(40, filterFreq), now);
    if (filterFreqEnd !== null) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterFreqEnd), now + dur);
    }
    filter.Q.setValueAtTime(q, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + Math.min(0.02, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + dur + 0.03);
  }

  playClick() {
    this.tone(580, 0.055, 'triangle', 0.075, 0, 790, 2600);
  }

  playSelect() {
    this.tone(660, 0.065, 'sine', 0.08, 0, 880, 3200);
    this.tone(990, 0.09, 'triangle', 0.055, 0.035, 1180, 3800);
  }

  playEndTurn() {
    this.tone(440, 0.11, 'triangle', 0.09, 0, 523.25, 2200);
    this.tone(659.25, 0.2, 'sine', 0.095, 0.07, 659.25, 2800);
  }

  playTurnStart() {
    this.tone(523.25, 0.13, 'triangle', 0.1, 0, null, 2800);
    this.tone(659.25, 0.15, 'triangle', 0.1, 0.08, null, 3200);
    this.tone(783.99, 0.26, 'sine', 0.11, 0.16, null, 3600);
    this.tone(1046.5, 0.22, 'sine', 0.06, 0.21, null, 4200);
  }

  playDiceRoll() {
    for (let i = 0; i < 6; i++) {
      const f = 310 + Math.random() * 340;
      this.tone(f, 0.04, 'triangle', 0.065, i * 0.048, f * 0.72, 1800);
      this.noise(0.025, 2200, 'bandpass', 0.045, i * 0.048, 2.2);
    }
  }

  playSpell(spellId, comboCount = 1) {
    const pitchBoost = comboCount > 1 ? Math.min(1.26, 1 + (comboCount - 1) * 0.06) : 1;

    switch (Number(spellId)) {
      case 1: // 古代巨龙：震撼龙吼低频 + 炽热龙息余烬 + 威严铜管
        this.tone(135, 0.62, 'sawtooth', 0.2, 0, 44, 680);
        this.tone(198, 0.52, 'sawtooth', 0.13, 0.03, 66, 980);
        this.noise(0.6, 1200, 'lowpass', 0.25, 0.04, 1.3, 280);
        this.noise(0.32, 3200, 'bandpass', 0.1, 0.18, 2.5, 900);
        this.tone(440 * pitchBoost, 0.24, 'triangle', 0.11, 0.1, 659.25 * pitchBoost, 2400);
        break;

      case 2: // 黑暗幽灵：诡谲颤音鬼语 + 吸魂回旋
        this.vibratoTone(640, 0.48, 'sine', 0.14, 0, 275, 7.2, 26);
        this.vibratoTone(480, 0.5, 'triangle', 0.1, 0.06, 215, 6.0, 18);
        this.noise(0.36, 950, 'bandpass', 0.08, 0.02, 3.8, 420);
        this.tone(587.33 * pitchBoost, 0.26, 'sine', 0.095, 0.26, 880 * pitchBoost, 3400);
        break;

      case 3: // 甜蜜的梦：星河竖琴柔美琶音 + 梦境泛音
        [523.25, 659.25, 783.99, 987.77, 1174.66, 1318.51].forEach((f, idx) => {
          this.tone(f * pitchBoost, 0.42, 'sine', 0.09, idx * 0.052, null, 4500);
          this.tone(f * 2 * pitchBoost, 0.22, 'triangle', 0.028, idx * 0.052 + 0.015, null, 5800);
        });
        break;

      case 4: // 猫头鹰：夜林双音咕咕啼鸣 + 秘石洞悉水晶风铃
        this.tone(455, 0.16, 'sine', 0.14, 0, 388, 1200);
        this.tone(510, 0.28, 'sine', 0.14, 0.19, 362, 1200);
        this.tone(1174.66 * pitchBoost, 0.26, 'sine', 0.085, 0.34, null, 5200);
        this.tone(1567.98 * pitchBoost, 0.34, 'triangle', 0.08, 0.42, null, 5800);
        break;

      case 5: // 闪电暴风雨：高压电弧噼啪 + 双路霹雳 + 沉雷尾音
        this.noise(0.14, 3400, 'highpass', 0.24, 0, 1.0, 1200);
        this.tone(1080, 0.12, 'sawtooth', 0.12, 0.01, 210, 3200);
        this.noise(0.18, 2600, 'bandpass', 0.22, 0.1, 1.8, 700);
        this.tone(860, 0.15, 'sawtooth', 0.11, 0.12, 150, 2600);
        this.tone(92, 0.36, 'triangle', 0.14, 0.14, 46, 360);
        break;

      case 6: // 暴风雪：凛冽寒风呼啸 + 冰晶清脆碎响
        this.noise(0.5, 1900, 'bandpass', 0.17, 0, 3.2, 720);
        [1318.5, 1567.98, 1760, 2093, 2637].forEach((f, i) => {
          this.tone(f * pitchBoost, 0.22, 'sine', 0.068, 0.05 + i * 0.048, f * 1.03, 6200);
        });
        break;

      case 7: // 火球术：呼啸破空 + 炽烈火球轰爆 + 噼啪火星
        this.noise(0.18, 650, 'bandpass', 0.14, 0, 1.6, 1850);
        this.tone(420, 0.18, 'sawtooth', 0.1, 0, 145, 1600);
        this.noise(0.36, 980, 'lowpass', 0.24, 0.1, 1.1, 220);
        this.tone(135, 0.28, 'triangle', 0.18, 0.11, 48, 420);
        break;

      case 8: // 魔法药水：咕噜气泡上涌 + 翡翠治愈三和弦
        this.tone(320, 0.085, 'sine', 0.11, 0, 590, 2200);
        this.tone(430, 0.085, 'sine', 0.11, 0.085, 760, 2600);
        this.tone(540, 0.085, 'sine', 0.1, 0.165, 920, 3000);
        this.tone(523.25 * pitchBoost, 0.28, 'triangle', 0.1, 0.23, null, 3000);
        this.tone(659.25 * pitchBoost, 0.3, 'sine', 0.095, 0.26, null, 3400);
        this.tone(783.99 * pitchBoost, 0.34, 'sine', 0.09, 0.29, null, 3800);
        break;

      default:
        this.tone(660 * pitchBoost, 0.15, 'triangle', 0.1);
        break;
    }

    // 2 连击及以上叠加清脆奥术跃升和声
    if (comboCount >= 2) {
      const bonusFreq = 659.25 * Math.pow(1.12246, Math.min(comboCount - 1, 6));
      this.tone(bonusFreq, 0.18, 'sine', 0.075, 0.16, bonusFreq * 1.25, 4800);
    }
  }

  playBackfire(isDragon = false) {
    // 滑稽出包噗呲滑音 + 烟雾爆裂（1号巨龙额外叠加深沉龙焰反噬）
    this.tone(460, 0.17, 'sawtooth', 0.13, 0, 215, 1600);
    this.tone(265, 0.34, 'sawtooth', 0.14, 0.13, 82, 950);
    this.tone(175, 0.26, 'triangle', 0.14, 0.18, 65, 600);
    this.noise(isDragon ? 0.5 : 0.28, isDragon ? 720 : 1200, 'lowpass', isDragon ? 0.26 : 0.18, 0.06, 1.2, 220);
    if (isDragon) {
      this.tone(118, 0.5, 'sawtooth', 0.19, 0.08, 42, 560);
    }
  }

  playRoundEnd() {
    [440, 554.37, 659.25, 880].forEach((f, i) => {
      this.tone(f, 0.36, 'triangle', 0.11, i * 0.085, null, 3400);
    });
  }

  playVictory() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.51];
    const times = [0, 0.095, 0.19, 0.3, 0.46, 0.58, 0.72];
    notes.forEach((f, i) => {
      this.tone(f, 0.44, 'triangle', 0.13, times[i], null, 4200);
      this.tone(f * 0.5, 0.36, 'sine', 0.07, times[i], null, 1800);
    });
    this.tone(1567.98, 0.55, 'sine', 0.085, 0.84, null, 5400);
  }
}

window.magicAudio = new MagicAudio();
