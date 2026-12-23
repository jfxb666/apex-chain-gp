// Lightweight GPU particle pools built on THREE.Points: additive glow pool for
// drift sparks, boost flames, hit bursts and gate flashes, plus a normal-blend
// pool for confetti and pickup pops. No textures, no allocations per frame.

import { mulberry32 } from './mathx.js';

const T = () => globalThis.THREE;

class ParticlePool {
  constructor(scene, max, material) {
    const T3 = T();
    this.max = max;
    this.cursor = 0;
    this.positions = new Float32Array(max * 3);
    this.colors = new Float32Array(max * 3);
    this.baseColors = new Float32Array(max * 3);
    this.velocities = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.gravity = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.scaleIn = new Float32Array(max);
    this.rng = mulberry32(4242);
    for (let i = 0; i < max; i++) this.positions[i * 3 + 1] = -9999;

    const geo = new T3.BufferGeometry();
    geo.setAttribute('position', new T3.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new T3.BufferAttribute(this.colors, 3));
    this.points = new T3.Points(geo, material);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this._color = new T3.Color();
  }

  emit(x, y, z, opts) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    const rng = this.rng;
    const i3 = i * 3;
    this.positions[i3] = x;
    this.positions[i3 + 1] = y;
    this.positions[i3 + 2] = z;
    this.velocities[i3] = opts.vx;
    this.velocities[i3 + 1] = opts.vy;
    this.velocities[i3 + 2] = opts.vz;
    this.life[i] = opts.life;
    this.maxLife[i] = opts.life;
    this.gravity[i] = opts.gravity ?? 12;
    this.drag[i] = opts.drag ?? 1.6;
    this.scaleIn[i] = opts.scaleIn ?? 0.5;
    this._color.setHex(opts.color ?? 0xffffff);
    this.baseColors[i3] = this._color.r;
    this.baseColors[i3 + 1] = this._color.g;
    this.baseColors[i3 + 2] = this._color.b;
    this.colors[i3] = this._color.r;
    this.colors[i3 + 1] = this._color.g;
    this.colors[i3 + 2] = this._color.b;
    if (opts.spread) {
      this.velocities[i3] *= (0.4 + rng() * 1.2);
      this.velocities[i3 + 1] *= (0.4 + rng() * 1.2);
      this.velocities[i3 + 2] *= (0.4 + rng() * 1.2);
    }
  }

  update(dt) {
    const { positions, velocities, colors, baseColors, life, maxLife, gravity, drag } = this;
    let dirty = false;
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      const i3 = i * 3;
      if (life[i] <= 0) {
        positions[i3 + 1] = -9999;
        dirty = true;
        continue;
      }
      const k = Math.exp(-drag[i] * dt);
      velocities[i3] *= k;
      velocities[i3 + 1] = velocities[i3 + 1] * k - gravity[i] * dt;
      velocities[i3 + 2] *= k;
      positions[i3] += velocities[i3] * dt;
      positions[i3 + 1] += velocities[i3 + 1] * dt;
      positions[i3 + 2] += velocities[i3 + 2] * dt;
      const ratio = Math.max(0, life[i] / maxLife[i]);
      const fade = Math.min(1, ratio * 1.8);
      colors[i3] = baseColors[i3] * fade;
      colors[i3 + 1] = baseColors[i3 + 1] * fade;
      colors[i3 + 2] = baseColors[i3 + 2] * fade;
      dirty = true;
    }
    if (dirty) {
      const geo = this.points.geometry;
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    }
  }
}

function makeGlowTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new (T().CanvasTexture)(canvas);
  tex.colorSpace = globalThis.THREE.SRGBColorSpace;
  return tex;
}

export class ParticleSystem {
  constructor(scene) {
    const T3 = T();
    this.additive = new ParticlePool(
      scene,
      900,
      new T3.PointsMaterial({
        size: 0.72,
        map: makeGlowTexture(),
        vertexColors: true,
        transparent: true,
        opacity: 1,
        depthWrite: false,
        blending: T3.AdditiveBlending,
        sizeAttenuation: true,
      }),
    );
    this.solid = new ParticlePool(
      scene,
      500,
      new T3.PointsMaterial({
        size: 0.52,
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        sizeAttenuation: true,
      }),
    );
    this.rng = mulberry32(777);
  }

  sparks(x, y, z, color, count = 6, speed = 8, life = 0.42) {
    for (let i = 0; i < count; i++) {
      const a = this.rng() * Math.PI * 2;
      const s = speed * (0.4 + this.rng() * 0.8);
      this.additive.emit(x, y, z, {
        vx: Math.cos(a) * s,
        vy: 2 + this.rng() * speed * 0.7,
        vz: Math.sin(a) * s,
        life: life * (0.6 + this.rng() * 0.7),
        gravity: 16,
        drag: 1.4,
        color,
      });
    }
  }

  burst(x, y, z, color, count = 26, speed = 14) {
    for (let i = 0; i < count; i++) {
      const a = this.rng() * Math.PI * 2;
      const up = this.rng() * 0.9 + 0.1;
      const s = speed * (0.35 + this.rng() * 0.85);
      this.additive.emit(x, y, z, {
        vx: Math.cos(a) * s,
        vy: up * speed,
        vz: Math.sin(a) * s,
        life: 0.55 + this.rng() * 0.5,
        gravity: 14,
        drag: 1.1,
        color,
      });
    }
  }

  flame(x, y, z, color = 0xff8a3d) {
    this.additive.emit(x, y, z, {
      vx: (this.rng() - 0.5) * 2,
      vy: 1 + this.rng() * 2,
      vz: (this.rng() - 0.5) * 2,
      life: 0.28 + this.rng() * 0.2,
      gravity: -2,
      drag: 2.2,
      color,
    });
  }

  confetti(x, y, z, count = 70) {
    const palette = [0xff2e9a, 0x00e5ff, 0xffbe0b, 0x2ee59d, 0x9b5cff, 0xffffff];
    for (let i = 0; i < count; i++) {
      const a = this.rng() * Math.PI * 2;
      const s = 6 + this.rng() * 14;
      this.solid.emit(x, y, z, {
        vx: Math.cos(a) * s,
        vy: 6 + this.rng() * 16,
        vz: Math.sin(a) * s,
        life: 1.4 + this.rng() * 1.4,
        gravity: 7,
        drag: 0.7,
        color: palette[Math.floor(this.rng() * palette.length)],
      });
    }
  }

  pop(x, y, z, color = 0x7df4ff) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      this.additive.emit(x, y, z, {
        vx: Math.cos(a) * 7,
        vy: 2 + this.rng() * 3,
        vz: Math.sin(a) * 7,
        life: 0.36,
        gravity: 4,
        drag: 2.4,
        color,
      });
    }
  }

  update(dt) {
    this.additive.update(dt);
    this.solid.update(dt);
  }
}
