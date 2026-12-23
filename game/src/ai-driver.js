// Rival driver brain: follows a look-ahead point on the centre line, slows
// for upcoming curvature, chooses a personal lane, uses items on a timer and
// gets a gentle rubber band so races stay close.

import { KART, TRACK } from './config.js';
import { clamp, wrapAngle } from './mathx.js';

const T = () => globalThis.THREE;

export class AIDriver {
  constructor(kart, { skill = 1, lane = 0, itemDelay = 2.5, seed = 0 } = {}) {
    this.kart = kart;
    this.skill = skill;
    this.lane = lane;
    this.itemDelay = itemDelay;
    this.itemTimer = 1.5 + (seed % 5) * 0.7;
    this.lanePhase = seed * 1.7;
    this.stuckTimer = 0;
    this._target = new (T().Vector3)();
  }

  update(dt, raceTime, playerProgress, L) {
    const kart = this.kart;
    const track = kart.track;
    const c = kart.controls;
    const controlsFrozen = kart.finished;

    let targetSpeed;
    if (controlsFrozen) {
      targetSpeed = KART.maxSpeed * 0.45;
    } else {
      const idxAhead = (kart.sampleIndex + Math.round((16 + kart.speed * 0.55) / track.ds)) % track.N;
      const curv = track.curvatureAt(idxAhead);
      targetSpeed = KART.maxSpeed * this.skill * clamp(1 - curv * 9, 0.72, 1.0);

      // rubber band toward the player's race progress: ease off when far
      // ahead so the pack stays catchable, push a little when far behind
      const gap = kart.progress - playerProgress;
      if (gap > 80) targetSpeed *= 0.93;
      if (gap > 190) targetSpeed *= 0.9;
      else if (gap < -80) targetSpeed *= 1.06;
    }

    const look = 15 + Math.max(0, kart.speed) * 0.42;
    const wander = Math.sin(raceTime * 0.5 + this.lanePhase) * 1.3;
    const maxLat = track.halfWidth - 3.2;
    const latTarget = clamp(this.lane + wander, -maxLat, maxLat);
    const tp = track.posAt(kart.s + look, latTarget, this._target);
    const dx = tp.x - kart.pos.x;
    const dz = tp.z - kart.pos.z;
    const desired = Math.atan2(dx, dz);
    const diff = wrapAngle(desired - kart.heading);

    c.steer = clamp(diff * 2.35, -1, 1);
    if (controlsFrozen) {
      c.throttle = 0.55;
      c.brake = 0;
      c.drift = false;
      c.useItem = false;
    } else {
      c.throttle = kart.speed < targetSpeed ? 1 : 0;
      c.brake = kart.speed > targetSpeed * 1.13 ? 0.6 : 0;
      c.drift = false;

      // recover if wedged against a barrier
      if (kart.speed < 2 && c.throttle > 0 && raceTime > 1) this.stuckTimer += dt;
      else this.stuckTimer = 0;
      if (this.stuckTimer > 1.3) {
        c.throttle = 0;
        c.brake = 1;
        c.steer = -Math.sign(kart.lateral || 1);
        if (this.stuckTimer > 2.3) this.stuckTimer = 0;
      }

      // items
      c.useItem = false;
      if (kart.item && kart.itemCooldown <= 0) {
        this.itemTimer -= dt;
        if (this.itemTimer <= 0) {
          const holdMine = kart.item === 'mine' && kart.rank <= 2;
          if (!holdMine) {
            c.useItem = true;
            this.itemTimer = this.itemDelay + Math.random() * 2.2;
          } else {
            this.itemTimer = 0.6;
          }
        }
      }
    }
  }
}
