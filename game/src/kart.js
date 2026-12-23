// Kart controller: arcade driving physics with three-tier drift charging,
// mini-turbo boosts, overdrive-gate chain boosts, spin-outs and shield hits.
// The kart owns its 3D model and pushes named events for audio/HUD/particles.

import { KART, TRACK, RACE } from './config.js';
import { clamp, lerp, damp, wrapAngle } from './mathx.js';
import { buildKartModel } from './kart-model.js';

export class Kart {
  constructor({ id, name, color, accent, number, isPlayer, track, scene }) {
    this.id = id;
    this.name = name;
    this.color = color;
    this.accent = accent;
    this.number = number;
    this.isPlayer = isPlayer;
    this.track = track;

    this.model = buildKartModel(color, accent);
    this.model.group.visible = false;
    scene.add(this.model.group);
    this.pos = this.model.group.position;

    this.controls = { throttle: 0, brake: 0, steer: 0, drift: false, useItem: false };
    this.events = [];

    this.item = null;
    this.itemCooldown = 0;

    this.s = 0;
    this.prevS = 0;
    this.lap = 0;
    this.sampleIndex = null;
    this.lateral = 0;
    this.onRoad = true;
    this.progress = 0;

    this.heading = 0;
    this.speed = 0;
    this.steer = 0;
    this.slip = 0;

    this.drifting = false;
    this.driftDir = 0;
    this.driftCharge = 0;
    this.driftTier = 0;
    this.driftLock = 0;

    this.boostTimer = 0;
    this.boostMult = 1;
    this.chain = 0;
    this.chainTimer = 0;

    this.spinTimer = 0;
    this.spinDir = 1;
    this.shieldTimer = 0;

    this.finished = false;
    this.finishTime = 0;
    this.lapStartTime = 0;
    this.lapTimes = [];
    this.bestLap = Infinity;
    this.rank = 1;
    this.rankFraction = 0;
    this.wrongWayTimer = 0;

    this._tmpA = null;
  }

  placeAt(s, lateral, raceTime = 0) {
    const track = this.track;
    const ws = track.wrapS(s);
    const p = track.posAt(ws, lateral);
    this.pos.set(p.x, p.y + 0.02, p.z);
    this.heading = track.headingAt(ws);
    this.s = ws;
    this.prevS = ws;
    this.lap = 0;
    this.lapTimes = [];
    this.bestLap = Infinity;
    this.lapStartTime = raceTime;
    this.speed = 0;
    this.steer = 0;
    this.slip = 0;
    this.drifting = false;
    this.driftTier = 0;
    this.driftCharge = 0;
    this.boostTimer = 0;
    this.boostMult = 1;
    this.chain = 0;
    this.chainTimer = 0;
    this.spinTimer = 0;
    this.shieldTimer = 0;
    this.finished = false;
    this.finishTime = 0;
    this.item = null;
    this.itemCooldown = 0;
    this.sampleIndex = track.nearestIndex(p.x, p.z, null);
    this.lateral = lateral;
    this.onRoad = true;
    this.model.group.visible = true;
    this.model.group.rotation.y = this.heading;
    this.model.body.rotation.set(0, 0, 0);
    this.model.shield.visible = false;
    this._setFlames(false);
    this.controls.throttle = 0;
    this.controls.brake = 0;
    this.controls.steer = 0;
    this.controls.drift = false;
    this.controls.useItem = false;
  }

  get speedKmh() {
    return Math.round(Math.abs(this.speed) * 3.6);
  }

  applyBoost(time, mult) {
    if (this.boostTimer <= 0) this.boostMult = mult;
    else this.boostMult = Math.max(this.boostMult, mult);
    this.boostTimer = Math.max(this.boostTimer, time);
  }

  applyHit() {
    if (this.finished) return;
    if (this.shieldTimer > 0) {
      this.shieldTimer = Math.min(this.shieldTimer, 0.35);
      this.events.push({ type: 'blocked' });
      return;
    }
    this.spinTimer = KART.spinOutTime;
    this.spinDir = this.spinDir >= 0 ? -1 : 1;
    this.speed = Math.min(this.speed, 12) * 0.35;
    this.drifting = false;
    this.driftTier = 0;
    this.driftCharge = 0;
    this.chain = 0;
    this.chainTimer = 0;
    this.boostTimer = 0;
    this.boostMult = 1;
    this.events.push({ type: 'hit' });
  }

  releaseDrift() {
    if (!this.drifting) return;
    if (this.driftTier > 0) {
      const tier = this.driftTier;
      this.applyBoost(KART.driftBoostTime[tier - 1], KART.driftBoostSpeed[tier - 1]);
      this.events.push({ type: 'drift-boost', tier });
    }
    this.drifting = false;
    this.driftDir = 0;
    this.driftTier = 0;
    this.driftCharge = 0;
    this.driftLock = 0.22;
  }

  _crossedGate(prevS, s, gateS, L) {
    if (s >= prevS) return prevS < gateS && s >= gateS;
    return gateS > prevS || gateS <= s;
  }

  update(dt, raceTime, racing) {
    const track = this.track;
    const controls = this.controls;
    if (!this.model.group.visible) return;

    if (!racing) {
      this._updateVisuals(dt, 0);
      return;
    }

    let loc = track.locate(this.pos.x, this.pos.z, this.sampleIndex);
    this.sampleIndex = loc.index;

    const hw = track.halfWidth;
    const maxLat = hw + TRACK.wallMargin;
    this.onRoad = Math.abs(loc.lateral) <= hw + 0.35;

    if (this.driftLock > 0) this.driftLock -= dt;
    if (this.shieldTimer > 0) this.shieldTimer = Math.max(0, this.shieldTimer - dt);
    if (this.itemCooldown > 0) this.itemCooldown -= dt;

    // --- steering ---
    const steerTarget = this.spinTimer > 0 ? 0 : controls.steer;
    this.steer = damp(this.steer, steerTarget, KART.steerResponse, dt);

    // --- drift state machine ---
    const canDrift = controls.drift && this.speed > KART.driftMinSpeed && Math.abs(controls.steer) > 0.25 && this.spinTimer <= 0;
    if (!this.drifting && canDrift && this.driftLock <= 0) {
      this.drifting = true;
      this.driftDir = Math.sign(controls.steer);
      this.driftCharge = 0;
      this.driftTier = 0;
      this.events.push({ type: 'drift-start' });
    }
    if (this.drifting) {
      const cancel = !controls.drift || this.speed < KART.driftMinSpeed * 0.75 || this.spinTimer > 0 || controls.steer * this.driftDir < -0.45;
      if (cancel) {
        this.releaseDrift();
      } else {
        this.driftCharge += dt;
        let tier = 0;
        for (const threshold of KART.driftChargeTiers) {
          if (this.driftCharge >= threshold) tier++;
        }
        if (tier !== this.driftTier) {
          this.driftTier = tier;
          if (tier > 0) this.events.push({ type: 'drift-tier', tier });
        }
      }
    }

    // --- boost and chain timers ---
    if (this.boostTimer > 0) {
      this.boostTimer -= dt;
      if (this.boostTimer <= 0) {
        this.boostTimer = 0;
        this.boostMult = 1;
      }
    }
    if (this.chain > 0) {
      this.chainTimer -= dt;
      if (this.chainTimer <= 0) {
        this.chain = 0;
        this.events.push({ type: 'chain-lost' });
      }
    }

    // --- longitudinal speed ---
    if (this.spinTimer > 0) {
      this.spinTimer -= dt;
      this.speed = damp(this.speed, 0, 3.2, dt);
      if (this.spinTimer <= 0) {
        this.spinTimer = 0;
        this.events.push({ type: 'spin-end' });
      }
    } else {
      let maxAllowed = KART.maxSpeed * (this.onRoad ? 1 : TRACK.offRoadSpeedFactor);
      const boosting = this.boostTimer > 0 && this.onRoad;
      if (boosting) maxAllowed *= this.boostMult * (1 + this.chain * KART.chainSpeedStep);
      if (controls.throttle > 0) {
        const accel = KART.acceleration * (this.onRoad ? 1 : 0.5) * (this.speed < 0 ? 1.7 : 1);
        if (this.speed < maxAllowed) this.speed = Math.min(maxAllowed, this.speed + accel * dt);
        else this.speed = Math.max(maxAllowed, this.speed - 24 * dt);
      } else if (controls.brake > 0) {
        this.speed = Math.max(-KART.reverseSpeed, this.speed - KART.brakeForce * dt);
      } else {
        const drag = KART.coastDrag + (this.onRoad ? 0 : TRACK.offRoadDrag * 8);
        const drop = drag * dt;
        if (Math.abs(this.speed) <= drop) this.speed = 0;
        else this.speed -= Math.sign(this.speed) * drop;
        if (this.speed > maxAllowed) this.speed = Math.max(maxAllowed, this.speed - 30 * dt);
      }
      if (this.speed > maxAllowed) this.speed = Math.max(maxAllowed, this.speed - 34 * dt);
    }

    // --- heading ---
    const speedFactor = clamp(Math.abs(this.speed) / KART.maxSpeed, 0, 1);
    if (this.spinTimer > 0) {
      this.heading += this.spinDir * dt * 10.5 * clamp(this.spinTimer / KART.spinOutTime + 0.25, 0, 1);
    } else {
      const baseRate = lerp(KART.steerRate, KART.steerRateHighSpeed, speedFactor);
      let yaw = this.steer * baseRate;
      if (this.drifting) yaw = this.driftDir * 0.58 + this.steer * baseRate * KART.driftTurnBonus * 0.9;
      const speedScale = clamp(Math.abs(this.speed) / 14, 0.2, 1);
      this.heading += yaw * speedScale * dt * (this.speed >= 0 ? 1 : -1);
    }

    // --- integrate ---
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    this.pos.x += fx * this.speed * dt;
    this.pos.z += fz * this.speed * dt;

    loc = track.locate(this.pos.x, this.pos.z, loc.index);
    this.sampleIndex = loc.index;

    // --- barrier clamp ---
    if (Math.abs(loc.lateral) > maxLat) {
      const clamped = Math.sign(loc.lateral) * maxLat;
      this.pos.x = track.px[loc.index] + track.lx[loc.index] * clamped;
      this.pos.z = track.pz[loc.index] + track.lz[loc.index] * clamped;
      this.speed *= 0.82;
      const trackHeading = track.headingAt(loc.s);
      this.heading += wrapAngle(trackHeading - this.heading) * 0.3;
      this.events.push({ type: 'bump' });
      loc = track.locate(this.pos.x, this.pos.z, loc.index);
    }
    this.lateral = loc.lateral;
    this.s = loc.s;
    this.sampleIndex = loc.index;

    // --- gates ---
    if (!this.finished) {
      for (const gate of track.gates) {
        if (this._crossedGate(this.prevS, this.s, gate.s, track.length) && Math.abs(this.lateral) <= hw + 0.4) {
          this.chain = Math.min(KART.chainMax, this.chain + 1);
          this.chainTimer = KART.chainHoldSeconds;
          this.applyBoost(KART.gateBoostTime, KART.gateBoostSpeed);
          gate.pulse = 1;
          this.events.push({ type: 'gate', chain: this.chain });
        }
      }
    }

    // --- laps and finish ---
    const L = track.length;
    if (!this.finished) {
      if (this.prevS > L * 0.75 && this.s < L * 0.25) {
        this.lap += 1;
        const lapTime = raceTime - this.lapStartTime;
        this.lapStartTime = raceTime;
        if (this.lap > 1) {
          this.lapTimes.push(lapTime);
          this.bestLap = Math.min(this.bestLap, lapTime);
          this.events.push({ type: 'lap', lap: this.lap - 1, time: lapTime });
        }
        if (this.lap > RACE.laps) {
          this.finished = true;
          this.finishTime = raceTime;
          this.events.push({ type: 'finish', time: raceTime });
        } else if (this.lap > 1) {
          this.events.push({ type: 'lap-start', lap: this.lap });
        }
      } else if (this.prevS < L * 0.25 && this.s > L * 0.75) {
        this.lap = Math.max(0, this.lap - 1);
      }
    }
    this.prevS = this.s;

    // unwrapped race progress used for live ranking
    const lapForProgress = Math.min(this.lap, RACE.laps);
    this.progress = lapForProgress * L + this.s;

    // --- wrong-way hint ---
    const th = track.headingAt(this.s);
    const dirDot = Math.sin(this.heading) * Math.sin(th) + Math.cos(this.heading) * Math.cos(th);
    if (this.isPlayer && this.speed > 6 && dirDot < -0.35) {
      this.wrongWayTimer += dt;
      if (this.wrongWayTimer > 1.2) {
        this.wrongWayTimer = 0;
        this.events.push({ type: 'wrong-way' });
      }
    } else {
      this.wrongWayTimer = 0;
    }

    // --- vertical placement and visuals ---
    const targetY = loc.groundY + 0.02;
    this.pos.y = damp(this.pos.y, targetY, 14, dt);
    this._updateVisuals(dt, speedFactor);
  }

  _setFlames(on) {
    for (const f of this.model.flames) f.visible = on;
  }

  _updateVisuals(dt, speedFactor = 0) {
    const m = this.model;
    const slipTarget = this.drifting ? this.driftDir * 0.42 : 0;
    this.slip = damp(this.slip, slipTarget, 9, dt);
    m.group.rotation.y = this.heading + this.slip;

    const rollTarget = -this.steer * 0.09 * speedFactor - (this.drifting ? this.driftDir * 0.07 : 0);
    m.body.rotation.z = damp(m.body.rotation.z, rollTarget, 8, dt);
    const pitchTarget = this.boostTimer > 0 ? -0.055 : (this.controls.brake > 0 && this.speed > 5 ? 0.05 : 0);
    m.body.rotation.x = damp(m.body.rotation.x, pitchTarget, 7, dt);

    const steeraAngle = this.steer * 0.42;
    for (const key in m.wheels) {
      const w = m.wheels[key];
      if (w.front) w.pivot.rotation.y = steeraAngle;
      w.spinner.rotation.x += (this.speed / w.radius) * dt;
    }

    const boosting = this.boostTimer > 0;
    this._setFlames(boosting);
    if (boosting) {
      const flick = 0.85 + Math.sin(performance.now() * 0.03) * 0.25 + this.boostMult * 0.15;
      for (const f of m.flames) f.scale.set(flick, flick * (0.9 + (this.chain * 0.12)), flick);
    }

    m.shield.visible = this.shieldTimer > 0;
    if (m.shield.visible) {
      m.shield.rotation.y += dt * 1.4;
      m.shield.material.opacity = 0.18 + Math.sin(performance.now() * 0.008) * 0.05;
    }
  }
}
