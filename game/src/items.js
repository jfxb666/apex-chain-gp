// Pickups and weapons: spinning item boxes that respawn, weighted item rolls
// by race position, nitro boosts, shields, homing missiles and dropped mines.

import { ITEMS, KART, TRACK } from './config.js';
import { clamp, damp, pickWeighted } from './mathx.js';

const T = () => globalThis.THREE;

export class ItemSystem {
  constructor({ scene, track, particles }) {
    this.scene = scene;
    this.track = track;
    this.particles = particles;
    this.projectiles = [];
    this.mines = [];
    this.onEvent = null;
  }

  _rollItem(kart) {
    const frac = clamp(kart.rankFraction, 0, 1);
    const table = frac < 0.34 ? ITEMS.weights.front : frac > 0.66 ? ITEMS.weights.back : ITEMS.weights.midfield;
    return pickWeighted(table, Math.random());
  }

  _pickup(kart, box) {
    if (kart.item) return;
    box.available = false;
    box.respawn = ITEMS.boxRespawn;
    box.group.visible = false;
    const id = this._rollItem(kart);
    kart.item = id;
    kart.itemCooldown = 0.25;
    kart.events.push({ type: 'pickup', item: id });
    const p = box.group.position;
    this.particles.pop(p.x, p.y, p.z, 0x7df4ff);
    if (this.onEvent) this.onEvent('pickup', { kart, item: id });
  }

  use(kart, itemId) {
    if (!itemId) return;
    kart.item = null;
    kart.itemCooldown = 0.4;
    if (itemId === 'nitro') {
      kart.applyBoost(ITEMS.nitro.boostTime, ITEMS.nitro.boostSpeed);
    } else if (itemId === 'shield') {
      kart.shieldTimer = ITEMS.shield.duration;
    } else if (itemId === 'missile') {
      this._spawnMissile(kart);
    } else if (itemId === 'mine') {
      this._dropMine(kart);
    }
    kart.events.push({ type: 'item-used', item: itemId });
    if (this.onEvent) this.onEvent('use', { kart, item: itemId });
  }

  _spawnMissile(owner) {
    const T3 = T();
    const group = new T3.Group();
    const bodyMat = new T3.MeshStandardMaterial({ color: 0xff3b5c, emissive: 0xff2244, emissiveIntensity: 1.4, roughness: 0.3, metalness: 0.4 });
    const body = new T3.Mesh(new T3.CylinderGeometry(0.3, 0.34, 1.9, 12), bodyMat);
    body.rotation.x = Math.PI / 2;
    group.add(body);
    const nose = new T3.Mesh(new T3.ConeGeometry(0.3, 0.9, 12), new T3.MeshStandardMaterial({ color: 0xffe169, emissive: 0xffaa00, emissiveIntensity: 1.2 }));
    nose.rotation.x = Math.PI / 2;
    nose.position.z = 1.38;
    group.add(nose);
    const finMat = new T3.MeshStandardMaterial({ color: 0xffe169, emissive: 0xff9900, emissiveIntensity: 0.8 });
    for (let i = 0; i < 4; i++) {
      const fin = new T3.Mesh(new T3.BoxGeometry(0.08, 0.6, 0.55), finMat);
      fin.position.z = -0.85;
      fin.rotation.z = (i / 4) * Math.PI * 2;
      fin.position.x = Math.cos(fin.rotation.z) * 0.34;
      fin.position.y = Math.sin(fin.rotation.z) * 0.34;
      group.add(fin);
    }
    const glow = new T3.Mesh(
      new T3.SphereGeometry(0.9, 12, 10),
      new T3.MeshBasicMaterial({ color: 0xff5e3a, transparent: true, opacity: 0.35, depthWrite: false, blending: T3.AdditiveBlending }),
    );
    glow.position.z = -0.6;
    group.add(glow);
    group.visible = false;
    this.scene.add(group);

    // Pick the nearest kart ahead in the running order as the homing target.
    this.projectiles.push({
      kind: 'missile',
      mesh: group,
      owner,
      target: null,
      s: owner.s,
      lateral: owner.lateral,
      speed: ITEMS.missile.speed,
      life: ITEMS.missile.life,
      age: 0,
      trailTimer: 0,
    });
  }

  _dropMine(owner) {
    const T3 = T();
    const group = new T3.Group();
    const core = new T3.Mesh(
      new T3.IcosahedronGeometry(0.95, 0),
      new T3.MeshStandardMaterial({ color: 0x2a1424, emissive: 0xff5a1f, emissiveIntensity: 1.3, roughness: 0.35, metalness: 0.4 }),
    );
    group.add(core);
    const ring = new T3.Mesh(
      new T3.TorusGeometry(1.3, 0.1, 8, 22),
      new T3.MeshBasicMaterial({ color: 0xffbe0b }),
    );
    ring.rotation.x = Math.PI / 2;
    group.add(ring);
    const spikeMat = new T3.MeshStandardMaterial({ color: 0xffbe0b, emissive: 0xff8800, emissiveIntensity: 0.9 });
    for (let i = 0; i < 6; i++) {
      const spike = new T3.Mesh(new T3.ConeGeometry(0.16, 0.7, 6), spikeMat);
      const a = (i / 6) * Math.PI * 2;
      spike.position.set(Math.cos(a) * 1.05, 0.1, Math.sin(a) * 1.05);
      spike.rotation.z = -a + Math.PI / 2;
      group.add(spike);
    }
    this.scene.add(group);
    const s = this.track.wrapS(owner.s - 5.0);
    const lateral = clamp(owner.lateral, -TRACK.halfWidth + 1.5, TRACK.halfWidth - 1.5);
    this.mines.push({ mesh: group, core, owner, s, lateral, life: ITEMS.mine.life, arm: 0.55 });
  }

  update(dt, karts, raceTime) {
    const track = this.track;
    const hw = track.halfWidth;

    // --- item boxes: respawn timers and pickups ---
    for (const box of track.itemBoxes) {
      if (box.available === undefined) box.available = true;
      if (!box.available) {
        box.respawn -= dt;
        if (box.respawn <= 0) {
          box.available = true;
          box.group.visible = true;
          this.particles.pop(box.group.position.x, box.group.position.y, box.group.position.z, 0xffe169);
        }
        continue;
      }
      for (const kart of karts) {
        if (kart.finished || kart.speed <= 0.1) continue;
        const dx = kart.pos.x - box.group.position.x;
        const dz = kart.pos.z - box.group.position.z;
        if (dx * dx + dz * dz < 2.9 * 2.9) {
          this._pickup(kart, box);
          break;
        }
      }
    }

    // --- homing missiles ---
    const L = track.length;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const m = this.projectiles[i];
      m.age += dt;
      m.life -= dt;
      if (m.age > 0.35 && !m.target) {
        let best = null;
        let bestGap = Infinity;
        for (const kart of karts) {
          if (kart === m.owner) continue;
          let gap = kart.progress - m.owner.progress;
          if (gap < 0) gap += L;
          if (gap > 0 && gap < bestGap) { bestGap = gap; best = kart; }
        }
        m.target = best;
      }
      m.s = track.wrapS(m.s + m.speed * dt);
      const wantLat = m.target ? m.target.lateral : m.lateral;
      m.lateral = damp(m.lateral, wantLat, m.target ? 3.0 : 0.5, dt);
      const pos = track.posAt(m.s, m.lateral, new (T().Vector3)(), 1.25);
      m.mesh.visible = true;
      m.mesh.position.copy(pos);
      m.mesh.rotation.y = track.headingAt(m.s);
      m.trailTimer -= dt;
      if (m.trailTimer <= 0) {
        m.trailTimer = 0.03;
        this.particles.flame(pos.x, pos.y, pos.z - Math.sin(m.mesh.rotation.y) * 0.8, 0xff7b2e);
      }

      let hitKart = null;
      for (const kart of karts) {
        if (kart === m.owner && m.age < 0.4) continue;
        if (kart.finished) continue;
        const dx = kart.pos.x - pos.x;
        const dz = kart.pos.z - pos.z;
        if (dx * dx + dz * dz < 2.5 * 2.5) { hitKart = kart; break; }
      }
      if (hitKart || m.life <= 0 || m.age > 8) {
        if (hitKart) {
          hitKart.applyHit();
          this.particles.burst(pos.x, pos.y, pos.z, 0xff5e3a, 34, 18);
          if (this.onEvent) this.onEvent('hit', { kart: hitKart, by: 'missile' });
        }
        this.scene.remove(m.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // --- mines ---
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const mine = this.mines[i];
      mine.life -= dt;
      mine.arm -= dt;
      const pos = track.posAt(mine.s, mine.lateral, new (T().Vector3)(), 1.0);
      mine.mesh.position.copy(pos);
      mine.mesh.rotation.y += dt * 2.2;
      const blink = 0.6 + Math.sin(raceTime * 12) * 0.5;
      mine.core.material.emissiveIntensity = 0.7 + blink;
      let hitKart = null;
      if (mine.arm <= 0) {
        for (const kart of karts) {
          if (kart === mine.owner || kart.finished) continue;
          const dx = kart.pos.x - pos.x;
          const dz = kart.pos.z - pos.z;
          if (dx * dx + dz * dz < 2.6 * 2.6) { hitKart = kart; break; }
        }
      }
      if (hitKart || mine.life <= 0) {
        if (hitKart) {
          hitKart.applyHit();
          this.particles.burst(pos.x, pos.y + 0.4, pos.z, 0xff7b2e, 30, 15);
          if (this.onEvent) this.onEvent('hit', { kart: hitKart, by: 'mine' });
        }
        this.scene.remove(mine.mesh);
        this.mines.splice(i, 1);
      }
    }
  }

  reset() {
    for (const m of this.projectiles) this.scene.remove(m.mesh);
    for (const m of this.mines) this.scene.remove(m.mesh);
    this.projectiles.length = 0;
    this.mines.length = 0;
    for (const box of this.track.itemBoxes) {
      box.available = true;
      box.group.visible = true;
    }
  }
}
