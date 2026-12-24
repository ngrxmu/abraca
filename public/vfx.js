/**
 * 《出包魔法师》Abraca...what? DPR 自适应奥术粒子特效 Canvas 引擎
 * - 完整尊重 prefers-reduced-motion 无障碍偏好
 * - 柔和星辉奥术微尘悬浮 + 8 大法术专属色盘、弹道、闪电折线与双层冲击波环
 * - 出包反噬滑稽紫烟团 + 火星四溅；终局大法师登顶多波烟花礼炮 + 彩带雨
 */

const SPELL_PALETTES = {
  1: ['#ef4444', '#f97316', '#fbbf24', '#fef08a'], // 古代巨龙：烈焰金红
  2: ['#a855f7', '#7c3aed', '#c084fc', '#38bdf8'], // 黑暗幽灵：幽冥紫蓝
  3: ['#fde047', '#f59e0b', '#e879f9', '#fef9c3'], // 甜蜜的梦：星辉金粉
  4: ['#3b82f6', '#60a5fa', '#93c5fd', '#fde68a'], // 猫头鹰：秘境蓝金
  5: ['#06b6d4', '#22d3ee', '#a78bfa', '#e0f2fe'], // 闪电暴风雨：电弧青紫
  6: ['#38bdf8', '#7dd3fc', '#bae6fd', '#ffffff'], // 暴风雪：极寒冰蓝
  7: ['#f97316', '#fb923c', '#ef4444', '#fde047'], // 火球术：炽热橙金
  8: ['#10b981', '#34d399', '#6ee7b7', '#d1fae5']  // 魔法药水：翡翠生机
};

class MagicVFX {
  constructor() {
    this.canvas = null;
    this.ctx = null;
    this.particles = [];
    this.smokes = [];
    this.bolts = [];
    this.rings = [];
    this.ambient = [];
    this.raf = null;
    this.fireworksTimer = null;
    this.w = 0;
    this.h = 0;
    this.clock = 0;
    this.reducedMotion = Boolean(
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  init() {
    this.canvas = document.getElementById('vfxCanvas');
    if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d');
    this.resize();
    window.addEventListener('resize', () => this.resize());

    const ambientCount = this.reducedMotion ? 8 : 30;
    const ambientColors = ['#fbbf24', '#a78bfa', '#38bdf8', '#fde68a'];
    for (let i = 0; i < ambientCount; i++) {
      this.ambient.push({
        x: Math.random() * this.w,
        y: Math.random() * this.h,
        r: 0.9 + Math.random() * 2.1,
        vx: (Math.random() - 0.5) * 0.2,
        vy: -0.12 - Math.random() * 0.26,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.16 + Math.random() * 0.42,
        hue: ambientColors[i % ambientColors.length]
      });
    }

    const loop = () => {
      this.tick();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  resize() {
    if (!this.canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.floor(this.w * dpr);
    this.canvas.height = Math.floor(this.h * dpr);
    this.canvas.style.width = `${this.w}px`;
    this.canvas.style.height = `${this.h}px`;
    if (this.ctx) {
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  getCenter(selectorOrEl) {
    const el = typeof selectorOrEl === 'string' ? document.querySelector(selectorOrEl) : selectorOrEl;
    if (!el) return { x: this.w / 2, y: this.h / 2 };
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  screenShake(intensity = 6, duration = 320) {
    if (this.reducedMotion) return;
    const root = document.body;
    root.classList.remove('vfx-shake-sm', 'vfx-shake-lg');
    void root.offsetWidth;
    root.classList.add(intensity >= 8 ? 'vfx-shake-lg' : 'vfx-shake-sm');
    setTimeout(() => {
      root.classList.remove('vfx-shake-sm', 'vfx-shake-lg');
    }, duration);
  }

  spawnFloatingText(x, y, text, color = '#f87171') {
    const el = document.createElement('div');
    el.className = 'vfx-float-text';
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.color = color;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1250);
  }

  spawnBurst(x, y, colorOrPalette, count = 24, speed = 4.2, size = 4, options = {}) {
    const palette = Array.isArray(colorOrPalette) ? colorOrPalette : [colorOrPalette];
    const actualCount = this.reducedMotion ? Math.max(6, Math.round(count * 0.4)) : count;
    const gravity = options.gravity !== undefined ? options.gravity : 0.04;
    const shape = options.shape || 'orb';

    for (let i = 0; i < actualCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.32 + Math.random() * 0.95) * speed;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp + (options.vyBias || 0),
        r: size * (0.55 + Math.random() * 0.8),
        color: palette[i % palette.length],
        life: 1,
        decay: (0.018 + Math.random() * 0.022) * (options.decayMul || 1),
        gravity,
        shape,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.16
      });
    }
  }

  spawnSmokePuff(x, y, count = 14) {
    const actualCount = this.reducedMotion ? 5 : count;
    const colors = ['rgba(168, 85, 247, 0.55)', 'rgba(148, 163, 184, 0.5)', 'rgba(244, 63, 94, 0.42)'];
    for (let i = 0; i < actualCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.7 + Math.random() * 2.1;
      this.smokes.push({
        x: x + (Math.random() - 0.5) * 20,
        y: y + (Math.random() - 0.5) * 16,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 0.85,
        r: 12 + Math.random() * 14,
        grow: 0.45 + Math.random() * 0.4,
        color: colors[i % colors.length],
        life: 1,
        decay: 0.018 + Math.random() * 0.012
      });
    }
  }

  spawnRing(x, y, color, maxR = 85, lineWidth = 3.2) {
    this.rings.push({ x, y, r: 10, maxR, color, life: 1, lineWidth });
  }

  spawnProjectile(from, to, color, trailColor = '#fde047', palette = null) {
    const steps = this.reducedMotion ? 8 : 18;
    const hitPalette = palette || [color, trailColor];
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      setTimeout(() => {
        const px = from.x + (to.x - from.x) * t + (Math.random() - 0.5) * 9;
        const py = from.y + (to.y - from.y) * t + (Math.random() - 0.5) * 9;
        this.particles.push({
          x: px,
          y: py,
          vx: (Math.random() - 0.5) * 1.4,
          vy: (Math.random() - 0.5) * 1.4,
          r: 4 + (1 - Math.abs(t - 0.5)) * 4.5,
          color: i % 2 === 0 ? color : trailColor,
          life: 1,
          decay: 0.048,
          gravity: 0,
          shape: 'orb',
          rot: 0,
          vrot: 0
        });
        if (i === steps - 1) {
          this.spawnBurst(to.x, to.y, hitPalette, 28, 5, 4.4);
          this.spawnRing(to.x, to.y, color, 82, 3.4);
          this.spawnRing(to.x, to.y, trailColor, 52, 2.2);
        }
      }, i * (this.reducedMotion ? 22 : 15));
    }
  }

  spawnLightning(from, to, color = '#67e8f9') {
    const pts = [];
    const segs = 10;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const jitter = i === 0 || i === segs ? 0 : 28;
      pts.push({
        x: from.x + (to.x - from.x) * t + (Math.random() - 0.5) * jitter,
        y: from.y + (to.y - from.y) * t + (Math.random() - 0.5) * jitter
      });
    }
    this.bolts.push({ pts, color, life: 1 });
    this.spawnBurst(to.x, to.y, SPELL_PALETTES[5], 22, 5.2, 3.5, { shape: 'spark' });
    this.spawnRing(to.x, to.y, color, 74, 3);
  }

  playSpellEffect(spellId, actorPos, targetPositions = []) {
    const id = Number(spellId);
    const pal = SPELL_PALETTES[id] || ['#fbbf24', '#a78bfa'];
    const center = { x: this.w / 2, y: this.h * 0.44 };

    if (id === 1) {
      // 古代巨龙：全屏烈焰双环冲击波 + 龙息爆炎
      this.screenShake(10, 420);
      this.spawnRing(actorPos.x, actorPos.y, '#ef4444', 195, 4.5);
      this.spawnRing(actorPos.x, actorPos.y, '#fbbf24', 135, 3);
      this.spawnBurst(actorPos.x, actorPos.y, pal, 42, 6.4, 5.2, { shape: 'spark' });
      targetPositions.forEach((tp) => {
        this.spawnProjectile(actorPos, tp, '#ef4444', '#fbbf24', pal);
      });
    } else if (id === 2) {
      // 黑暗幽灵：紫蓝吸魂能量回流
      targetPositions.forEach((tp) => {
        this.spawnProjectile(tp, actorPos, '#a855f7', '#38bdf8', pal);
        this.spawnRing(tp.x, tp.y, '#a855f7', 68, 2.8);
      });
      this.spawnRing(actorPos.x, actorPos.y, '#c084fc', 88, 3.2);
      this.spawnBurst(actorPos.x, actorPos.y, pal, 24, 3.4, 4);
    } else if (id === 3) {
      // 甜蜜的梦：金色星辉双环与梦幻星辰
      this.spawnRing(actorPos.x, actorPos.y, '#fde047', 105, 3.2);
      this.spawnRing(actorPos.x, actorPos.y, '#e879f9', 68, 2.2);
      this.spawnBurst(actorPos.x, actorPos.y, pal, 34, 3.8, 4.2, { gravity: -0.025, shape: 'diamond' });
    } else if (id === 4) {
      // 猫头鹰：秘境符文流光飞向施法者
      this.spawnProjectile(center, actorPos, '#3b82f6', '#fde68a', pal);
      this.spawnRing(actorPos.x, actorPos.y, '#60a5fa', 94, 3);
      this.spawnBurst(center.x, center.y, pal, 18, 3.2, 3.6, { shape: 'diamond' });
    } else if (id === 5) {
      // 闪电暴风雨：双路高压雷电劈击
      this.screenShake(7, 280);
      this.spawnRing(actorPos.x, actorPos.y, '#22d3ee', 80, 2.6);
      targetPositions.forEach((tp) => {
        this.spawnLightning(actorPos, tp, '#22d3ee');
        setTimeout(() => this.spawnLightning(actorPos, tp, '#a78bfa'), 85);
      });
    } else if (id === 6) {
      // 暴风雪：极寒冰晶旋涡
      targetPositions.forEach((tp) => {
        this.spawnProjectile(actorPos, tp, '#38bdf8', '#ffffff', pal);
        setTimeout(() => {
          this.spawnBurst(tp.x, tp.y, pal, 30, 4.5, 4.2, { shape: 'diamond' });
          this.spawnRing(tp.x, tp.y, '#bae6fd', 92, 2.8);
        }, 170);
      });
    } else if (id === 7) {
      // 火球术：炽烈流星火球轰炸
      this.screenShake(5, 220);
      targetPositions.forEach((tp) => {
        this.spawnProjectile(actorPos, tp, '#f97316', '#fde047', pal);
      });
    } else if (id === 8) {
      // 魔法药水：翡翠气泡上浮治愈环
      this.spawnRing(actorPos.x, actorPos.y, '#10b981', 92, 3.2);
      this.spawnRing(actorPos.x, actorPos.y, '#6ee7b7', 58, 2.2);
      this.spawnBurst(actorPos.x, actorPos.y, pal, 28, 3.2, 4.5, { gravity: -0.045, vyBias: -1.4 });
    }
  }

  playBackfireEffect(actorPos, isDragon = false) {
    this.screenShake(isDragon ? 10 : 6, 360);
    this.spawnSmokePuff(actorPos.x, actorPos.y, isDragon ? 20 : 14);
    this.spawnRing(actorPos.x, actorPos.y, '#f43f5e', isDragon ? 140 : 95, 3.6);
    this.spawnRing(actorPos.x, actorPos.y, '#a855f7', isDragon ? 95 : 62, 2.4);
    this.spawnBurst(actorPos.x, actorPos.y, ['#f43f5e', '#a855f7', '#fbbf24', '#94a3b8'], isDragon ? 36 : 24, 5, 4.4, {
      shape: 'spark'
    });
  }

  playConfetti() {
    this.stopFireworks();
    const colors = ['#fbbf24', '#f472b6', '#38bdf8', '#34d399', '#a78bfa', '#fb923c', '#fde047'];
    const launchWave = () => {
      // 高空奥术烟花礼炮
      const fx = this.w * (0.2 + Math.random() * 0.6);
      const fy = this.h * (0.16 + Math.random() * 0.28);
      const col = colors[Math.floor(Math.random() * colors.length)];
      this.spawnRing(fx, fy, col, 115, 2.8);
      this.spawnBurst(fx, fy, colors, 34, 5.6, 4.2, { gravity: 0.055, shape: 'diamond', decayMul: 0.68 });

      // 飘落彩带
      const ribbonCount = this.reducedMotion ? 10 : 28;
      for (let i = 0; i < ribbonCount; i++) {
        this.particles.push({
          x: Math.random() * this.w,
          y: -12 - Math.random() * 50,
          vx: (Math.random() - 0.5) * 3,
          vy: 1.8 + Math.random() * 3.4,
          r: 3.6 + Math.random() * 3.8,
          color: colors[i % colors.length],
          life: 1,
          decay: 0.007 + Math.random() * 0.006,
          gravity: 0.025,
          shape: 'diamond',
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.22
        });
      }
    };

    launchWave();
    if (!this.reducedMotion) {
      let waves = 0;
      this.fireworksTimer = setInterval(() => {
        waves += 1;
        launchWave();
        if (waves >= 4) {
          this.stopFireworks();
        }
      }, 680);
    }
  }

  stopFireworks() {
    if (this.fireworksTimer) {
      clearInterval(this.fireworksTimer);
      this.fireworksTimer = null;
    }
  }

  tick() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    this.clock += 0.02;
    ctx.clearRect(0, 0, this.w, this.h);

    // 1. 轻盈奥术星尘微粒（带柔和呼吸闪烁）
    for (const a of this.ambient) {
      a.x += a.vx + Math.sin(this.clock + a.phase) * 0.12;
      a.y += a.vy;
      if (a.y < -12) {
        a.y = this.h + 12;
        a.x = Math.random() * this.w;
      }
      if (a.x < -12) a.x = this.w + 12;
      if (a.x > this.w + 12) a.x = -12;
      const pulse = 0.65 + 0.35 * Math.sin(this.clock * 1.8 + a.phase);
      ctx.globalAlpha = a.alpha * pulse;
      ctx.fillStyle = a.hue;
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. 出包反噬烟雾团
    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const s = this.smokes[i];
      s.x += s.vx;
      s.y += s.vy;
      s.vx *= 0.97;
      s.r += s.grow;
      s.life -= s.decay;
      if (s.life <= 0) {
        this.smokes.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = s.life * 0.65;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. 扩散法阵冲击波环
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.r += (r.maxR - r.r) * 0.14;
      r.life -= 0.034;
      if (r.life <= 0) {
        this.rings.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = r.life * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = (r.lineWidth || 3) * r.life + 0.8;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 4. 闪电折线
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.life -= 0.068;
      if (b.life <= 0) {
        this.bolts.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = b.life;
      ctx.strokeStyle = b.color;
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 16;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      b.pts.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
      ctx.restore();
    }

    // 5. 魔法粒子（光球 / 星钻 / 火星）
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.gravity;
      p.rot += p.vrot;
      p.life -= p.decay;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      const rad = Math.max(0.8, p.r * (0.45 + p.life * 0.55));
      if (p.shape === 'diamond') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.beginPath();
        ctx.moveTo(0, -rad * 1.25);
        ctx.lineTo(rad * 0.85, 0);
        ctx.lineTo(0, rad * 1.25);
        ctx.lineTo(-rad * 0.85, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (p.shape === 'spark') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.atan2(p.vy, p.vx));
        ctx.fillRect(-rad * 1.4, -rad * 0.42, rad * 2.8, rad * 0.84);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.globalAlpha = 1;
  }
}

window.magicVFX = new MagicVFX();
