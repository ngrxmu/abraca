/**
 * 《出包魔法师》全屏透明魔法特效 Canvas 引擎
 * - 背景星尘悬浮（轻量 24 粒）
 * - 8 大法术定向飞行/打击粒子特效（火球弹道、闪电弧线、暴风雪冰旋涡、巨龙烈焰冲击、幽灵吸魂、甜梦星辉、猫头鹰符文环、药水治愈泡）
 * - 出包反噬紫烟爆破 + 屏幕轻微震动 + 浮空伤害/治疗文字
 */

class MagicVFX {
  constructor() {
    this.canvas = null;
    this.ctx = null;
    this.particles = [];
    this.bolts = [];
    this.rings = [];
    this.ambient = [];
    this.raf = null;
    this.w = 0;
    this.h = 0;
  }

  init() {
    this.canvas = document.getElementById('vfxCanvas');
    if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d');
    this.resize();
    window.addEventListener('resize', () => this.resize());

    for (let i = 0; i < 28; i++) {
      this.ambient.push({
        x: Math.random() * this.w,
        y: Math.random() * this.h,
        r: 0.8 + Math.random() * 1.9,
        vx: (Math.random() - 0.5) * 0.22,
        vy: -0.12 - Math.random() * 0.25,
        alpha: 0.15 + Math.random() * 0.45,
        hue: Math.random() > 0.5 ? '#fbbf24' : '#a78bfa'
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

  spawnBurst(x, y, color, count = 24, speed = 4.2, size = 4) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.35 + Math.random() * 0.95) * speed;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: size * (0.5 + Math.random() * 0.8),
        color,
        life: 1,
        decay: 0.02 + Math.random() * 0.022,
        gravity: 0.04
      });
    }
  }

  spawnRing(x, y, color, maxR = 85) {
    this.rings.push({ x, y, r: 10, maxR, color, life: 1 });
  }

  spawnProjectile(from, to, color, trailColor = '#fde047') {
    const steps = 18;
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const delayFrames = i;
      setTimeout(() => {
        const px = from.x + (to.x - from.x) * t + (Math.random() - 0.5) * 10;
        const py = from.y + (to.y - from.y) * t + (Math.random() - 0.5) * 10;
        this.particles.push({
          x: px,
          y: py,
          vx: (Math.random() - 0.5) * 1.4,
          vy: (Math.random() - 0.5) * 1.4,
          r: 4 + (1 - Math.abs(t - 0.5)) * 5,
          color: i % 2 === 0 ? color : trailColor,
          life: 1,
          decay: 0.045,
          gravity: 0
        });
        if (i === steps - 1) {
          this.spawnBurst(to.x, to.y, color, 28, 5, 4.5);
          this.spawnRing(to.x, to.y, color, 75);
        }
      }, delayFrames * 16);
    }
  }

  spawnLightning(from, to, color = '#67e8f9') {
    const pts = [];
    const segs = 9;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const jitter = i === 0 || i === segs ? 0 : 28;
      pts.push({
        x: from.x + (to.x - from.x) * t + (Math.random() - 0.5) * jitter,
        y: from.y + (to.y - from.y) * t + (Math.random() - 0.5) * jitter
      });
    }
    this.bolts.push({ pts, color, life: 1 });
    this.spawnBurst(to.x, to.y, color, 22, 4.8, 3.6);
    this.spawnRing(to.x, to.y, color, 68);
  }

  playSpellEffect(spellId, actorPos, targetPositions = []) {
    const id = Number(spellId);
    const center = { x: this.w / 2, y: this.h * 0.45 };

    if (id === 1) {
      // 古代巨龙：全屏烈焰冲击波
      this.screenShake(10, 420);
      this.spawnRing(actorPos.x, actorPos.y, '#ef4444', 180);
      this.spawnBurst(actorPos.x, actorPos.y, '#f97316', 36, 6.2, 5.2);
      targetPositions.forEach((tp) => {
        this.spawnProjectile(actorPos, tp, '#ef4444', '#fbbf24');
      });
    } else if (id === 2) {
      // 黑暗幽灵：紫光吸魂
      targetPositions.forEach((tp) => {
        this.spawnProjectile(tp, actorPos, '#a855f7', '#38bdf8');
        this.spawnRing(tp.x, tp.y, '#a855f7', 65);
      });
      this.spawnRing(actorPos.x, actorPos.y, '#c084fc', 80);
    } else if (id === 3) {
      // 甜蜜的梦：金色星辉环绕
      this.spawnRing(actorPos.x, actorPos.y, '#fde047', 95);
      this.spawnBurst(actorPos.x, actorPos.y, '#fde047', 26, 3.5, 4);
      this.spawnBurst(actorPos.x, actorPos.y, '#c084fc', 16, 2.8, 3.5);
    } else if (id === 4) {
      // 猫头鹰：蓝宝石符文与秘石流光
      this.spawnProjectile(center, actorPos, '#3b82f6', '#93c5fd');
      this.spawnRing(actorPos.x, actorPos.y, '#60a5fa', 90);
    } else if (id === 5) {
      // 闪电暴风雨：双路雷电劈击
      this.screenShake(6, 280);
      targetPositions.forEach((tp) => {
        this.spawnLightning(actorPos, tp, '#22d3ee');
        setTimeout(() => this.spawnLightning(actorPos, tp, '#a78bfa'), 90);
      });
    } else if (id === 6) {
      // 暴风雪：凛冽冰晶风暴
      targetPositions.forEach((tp) => {
        this.spawnProjectile(actorPos, tp, '#38bdf8', '#e0f2fe');
        setTimeout(() => this.spawnBurst(tp.x, tp.y, '#bae6fd', 26, 4.2, 4.2), 180);
      });
    } else if (id === 7) {
      // 火球术：炽热流星火球
      targetPositions.forEach((tp) => {
        this.spawnProjectile(actorPos, tp, '#f97316', '#fde047');
      });
    } else if (id === 8) {
      // 魔法药水：翡翠治愈光点
      this.spawnRing(actorPos.x, actorPos.y, '#10b981', 85);
      this.spawnBurst(actorPos.x, actorPos.y, '#34d399', 24, 3.2, 4.2);
    }
  }

  playBackfireEffect(actorPos, isDragon = false) {
    this.screenShake(isDragon ? 10 : 6, 360);
    this.spawnRing(actorPos.x, actorPos.y, '#f43f5e', isDragon ? 130 : 90);
    this.spawnBurst(actorPos.x, actorPos.y, '#a855f7', 22, 4.2, 5.5);
    this.spawnBurst(actorPos.x, actorPos.y, '#fb7185', 22, 4.8, 4.2);
  }

  playConfetti() {
    const colors = ['#fbbf24', '#f472b6', '#38bdf8', '#34d399', '#a78bfa', '#fb923c'];
    for (let i = 0; i < 65; i++) {
      this.particles.push({
        x: Math.random() * this.w,
        y: -10 - Math.random() * 60,
        vx: (Math.random() - 0.5) * 3.2,
        vy: 2 + Math.random() * 3.8,
        r: 3.5 + Math.random() * 4,
        color: colors[i % colors.length],
        life: 1,
        decay: 0.008 + Math.random() * 0.007,
        gravity: 0.03
      });
    }
  }

  tick() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);

    // 1. 轻盈背景星尘
    for (const a of this.ambient) {
      a.x += a.vx;
      a.y += a.vy;
      if (a.y < -10) {
        a.y = this.h + 10;
        a.x = Math.random() * this.w;
      }
      if (a.x < -10) a.x = this.w + 10;
      if (a.x > this.w + 10) a.x = -10;
      ctx.globalAlpha = a.alpha;
      ctx.fillStyle = a.hue;
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. 扩散法阵光环
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.r += (r.maxR - r.r) * 0.14;
      r.life -= 0.035;
      if (r.life <= 0) {
        this.rings.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = r.life * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3 * r.life + 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 3. 闪电折线
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.life -= 0.07;
      if (b.life <= 0) {
        this.bolts.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = b.life;
      ctx.strokeStyle = b.color;
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 14;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      b.pts.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
      ctx.restore();
    }

    // 4. 魔法粒子
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.gravity;
      p.life -= p.decay;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * p.life, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = 1;
  }
}

window.magicVFX = new MagicVFX();
