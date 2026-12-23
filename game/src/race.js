// Race director: owns the eight karts, the countdown / racing / finished
// state machine, live ranking, camera work, sound and HUD event routing, and
// the deterministic demo poses used to capture screenshots.

import { RACE, KART, DRIVERS, ITEMS, TRACK } from './config.js';
import { clamp, damp, formatTime, ordinal, wrapAngle } from './mathx.js';
import { Kart } from './kart.js';
import { AIDriver } from './ai-driver.js';

const T = () => globalThis.THREE;

const AI_SKILLS = [0.995, 0.975, 0.955, 0.935, 0.915, null, 0.90, 0.88];
const AI_LANES = [-2.6, 2.2, -1.2, 2.8, 0.2, null, -2.4, 1.6];

export class Race {
  constructor({ scene, camera, track, input, audio, particles, items, hud }) {
    this.scene = scene;
    this.camera = camera;
    this.track = track;
    this.input = input;
    this.audio = audio;
    this.particles = particles;
    this.items = items;
    this.hud = hud;

    this.state = 'menu';
    this.raceTime = 0;
    this.countdown = 0;
    this.goTimer = 0;
    this.finishTimer = 0;
    this.resultsShown = false;
    this.maxChain = 0;
    this.shake = 0;
    this.cameraMode = 0;
    this.cameraFov = 60;
    this.demoMode = null;
    this.paused = false;
    this._camPos = new (T().Vector3)();
    this._camLook = new (T().Vector3)();
    this._tmp = new (T().Vector3)();

    this.karts = [];
    this._buildKarts();

    this.player = this.karts.find((k) => k.isPlayer);

    // Park every kart on the grid straight away so the title screen shows the field.
    for (const kart of this.karts) kart.placeAt(kart.gridS, kart.gridLateral, 0);
    this._updateRanks();

    this._el = {
      menu: document.getElementById('menu'),
      results: document.getElementById('results'),
      pause: document.getElementById('pause'),
      resPlace: document.getElementById('results-place'),
      resSub: document.getElementById('results-sub'),
      resTotal: document.getElementById('results-total'),
      resBest: document.getElementById('results-best'),
      resChain: document.getElementById('results-chain'),
      resLaps: document.getElementById('results-laps'),
    };

    this.items.onEvent = (type, payload) => this._onItemEvent(type, payload);

    this._params = new URLSearchParams(window.location.search);
    this.shot = this._params.get('shot');
    if (this.shot) this._setupShot(this.shot);
  }

  _buildKarts() {
    const grid = this.track.gridSlots;
    for (let slot = 0; slot < RACE.totalKarts; slot++) {
      const isPlayer = slot === 5;
      const driver = DRIVERS[slot];
      const kart = new Kart({
        id: slot,
        name: driver.name,
        color: driver.color,
        accent: driver.accent,
        number: slot + 1,
        isPlayer,
        track: this.track,
        scene: this.scene,
      });
      kart.gridSlot = slot;
      kart.gridS = grid[slot].s;
      kart.gridLateral = grid[slot].lateral;
      if (isPlayer) {
        kart.ai = null;
      } else {
        kart.ai = new AIDriver(kart, {
          skill: AI_SKILLS[slot] ?? 0.9,
          lane: AI_LANES[slot] ?? 0,
          itemDelay: 2.0 + (slot % 4) * 0.6,
          seed: slot * 13 + 5,
        });
      }
      this.karts.push(kart);
    }
  }

  // ------------------------------------------------------------- lifecycle

  startRace() {
    this.audio.start();
    this.items.reset();
    this.paused = false;
    this._el.pause.classList.add('hidden');
    this._el.menu.classList.add('hidden');
    this._el.results.classList.add('hidden');
    this.hud.setVisible(true);
    this.hud.setWarn(false);
    for (const light of this.track.startLights) light.color.setHex(0x3a0d18);

    for (const kart of this.karts) {
      kart.placeAt(kart.gridS, kart.gridLateral, 0);
      if (kart.ai) {
        kart.ai.itemTimer = 2.0 + Math.random() * 2.0;
        kart.ai.stuckTimer = 0;
      }
    }
    this.input.enabled = true;
    this.raceTime = 0;
    this.maxChain = 0;
    this.countdown = RACE.countdownSeconds;
    this.goTimer = 0;
    this.finishTimer = 0;
    this.resultsShown = false;
    this.shake = 0;
    this._lastCountShown = null;
    this.state = 'countdown';
    this._updateRanks();
    this._snapCamera();
  }

  togglePause() {
    if (this.state !== 'racing' && this.state !== 'countdown' && this.state !== 'finished') return;
    this.paused = !this.paused;
    this._el.pause.classList.toggle('hidden', !this.paused);
  }

  // ---------------------------------------------------------------- update

  update(dt, time) {
    this._globalKeys();

    if (this.state === 'menu') {
      this.track.update(dt, time);
      this.particles.update(dt);
      this._menuCamera(dt);
      return;
    }

    if (this.state === 'demo') {
      this.track.update(dt, time);
      this.particles.update(dt);
      this._updateDemo(dt, time);
      return;
    }

    if (this.paused) {
      return;
    }

    if (this.state === 'countdown') {
      this.countdown -= dt;
      const n = Math.max(0, Math.ceil(this.countdown));
      if (n !== this._lastCountShown) {
        this._lastCountShown = n;
        if (n > 0) {
          this.hud.showCountdown(String(n), false);
          this.audio.playCountdown(false);
        }
      }
      for (const kart of this.karts) kart.update(dt, 0, false);
      this.track.update(dt, time);
      this.particles.update(dt);
      this._updateRanks();
      this._chaseCamera(dt, 0.2);
      this.hud.update(dt, this.player, this);
      this.audio.setEngine(0, false, false);
      if (this.countdown <= 0) {
        this.state = 'racing';
        this.raceTime = 0;
        this.goTimer = 0.85;
        this.hud.showCountdown('GO!', true);
        this.audio.playCountdown(true);
      }
      return;
    }

    if (this.goTimer > 0) {
      this.goTimer -= dt;
      if (this.goTimer <= 0) this.hud.showCountdown('', false);
    }

    if (this.state === 'racing' || this.state === 'finished') {
      if (this.state === 'racing') {
        this.raceTime += dt;
        this.input.writeControls(this.player.controls);
        this.maxChain = Math.max(this.maxChain, this.player.chain);
      } else {
        this.finishTimer += dt;
        const c = this.player.controls;
        c.throttle = 0;
        c.brake = 0;
        c.steer = 0;
        c.drift = false;
        c.useItem = false;
        if (!this.resultsShown && this.finishTimer > 1.15) this._showResults();
      }

      for (const kart of this.karts) {
        if (kart.ai) kart.ai.update(dt, this.raceTime, this.player.progress, this.track.length);
      }

      for (const kart of this.karts) {
        kart.update(dt, this.raceTime, true);
        if (kart.controls.useItem) {
          if (kart.item && kart.itemCooldown <= 0 && kart.spinTimer <= 0 && !kart.finished) {
            this.items.use(kart, kart.item);
          }
          kart.controls.useItem = false;
        }
      }

      this.items.update(dt, this.karts, this.raceTime);
      this._emitKartParticles(dt);
      this._updateRanks();
      this._drainEvents();
      this.track.update(dt, time);
      this.particles.update(dt);

      if (this.state === 'finished') this._finishCamera(dt);
      else this._chaseCamera(dt, 1);

      this.shake = Math.max(0, this.shake - dt * 1.8);
      this.hud.update(dt, this.player, this);

      const active = this.player.finished ? 0.25 : 1;
      this.audio.setEngine(clamp(Math.abs(this.player.speed) / KART.maxSpeed, 0, 1.4), this.player.boostTimer > 0, true * active > 0.5);
    }
  }

  _globalKeys() {
    if (this.input.consumeMute()) {
      this.audio.start();
      this.audio.toggleMute();
    }
    if (this.state === 'racing' || this.state === 'countdown' || this.state === 'finished') {
      if (this.input.consumePause()) this.togglePause();
      if (this.input.consumeRestart()) this.startRace();
      if (this.input.consumeCamera()) this.cameraMode = (this.cameraMode + 1) % 2;
    } else if (this.state === 'menu') {
      if (this.input.consumeStart()) this.startRace();
    }
  }

  _updateRanks() {
    const sorted = [...this.karts].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    sorted.forEach((k, i) => {
      k.rank = i + 1;
      k.rankFraction = sorted.length > 1 ? i / (sorted.length - 1) : 0;
    });
  }

  _emitKartParticles(dt) {
    for (const kart of this.karts) {
      if (!kart.model.group.visible) continue;
      if (kart.drifting && Math.abs(kart.speed) > 10) {
        const colors = [0xcfeaff, 0x4fc3ff, 0xffbe0b, 0xff2e9a];
        const color = colors[kart.driftTier];
        const fx = Math.sin(kart.heading);
        const fz = Math.cos(kart.heading);
        const bx = kart.pos.x - fx * 1.5;
        const bz = kart.pos.z - fz * 1.5;
        if (Math.random() < 0.75) this.particles.sparks(bx, kart.pos.y + 0.32, bz, color, 2, 6 + kart.driftTier * 2.5);
      }
      if (kart.boostTimer > 0) {
        const fx = Math.sin(kart.heading);
        const fz = Math.cos(kart.heading);
        const bx = kart.pos.x - fx * 2.3;
        const bz = kart.pos.z - fz * 2.3;
        this.particles.flame(bx + (Math.random() - 0.5) * 0.5, kart.pos.y + 0.65, bz + (Math.random() - 0.5) * 0.5, kart.chain >= 3 ? 0x7df4ff : 0xff8a3d);
      }
    }
  }

  _onItemEvent(type, payload) {
    if (type === 'use') {
      this.audio.playUse(payload.item);
      if (payload.kart.isPlayer) this.hud.toast(`USED · ${ITEMS[payload.item].name}`);
    } else if (type === 'hit') {
      this.particles.burst(payload.kart.pos.x, payload.kart.pos.y + 1.0, payload.kart.pos.z, 0xff5e3a, 26, 15);
    }
  }

  _drainEvents() {
    for (const kart of this.karts) {
      if (kart.events.length === 0) continue;
      const isPlayer = kart.isPlayer;
      for (const ev of kart.events.splice(0)) {
        switch (ev.type) {
          case 'pickup':
            if (isPlayer) {
              this.audio.playPickup();
              this.hud.toast(`GOT · ${ITEMS[ev.item].name}`, 'gold');
            }
            break;
          case 'item-used':
            if (isPlayer) this.hud.toast(`USED · ${ITEMS[ev.item].name}`);
            break;
          case 'drift-tier':
            if (isPlayer) this.audio.playDriftTier(ev.tier);
            break;
          case 'drift-boost':
            if (isPlayer) {
              this.audio.playBoost(ev.tier);
              this.hud.toast(ev.tier === 3 ? 'SUPER TURBO!' : ev.tier === 2 ? 'TURBO BOOST' : 'MINI TURBO');
            }
            break;
          case 'gate':
            if (isPlayer) {
              this.audio.playGate(ev.chain);
              this.hud.toast(`OVERDRIVE ×${ev.chain}`, ev.chain >= 3 ? 'gold' : '');
              this.particles.burst(kart.pos.x, kart.pos.y + 1.2, kart.pos.z, 0x7df4ff, 22, 13);
            }
            break;
          case 'hit':
            if (isPlayer) {
              this.audio.playHit();
              this.shake = 0.65;
              this.hud.toast('SPUN OUT!', 'warn');
            }
            break;
          case 'blocked':
            if (isPlayer) {
              this.audio.playBlocked();
              this.hud.toast('SHIELD BLOCKED!', 'gold');
            }
            break;
          case 'lap':
            if (isPlayer) {
              this.audio.playLap();
              this.hud.showLapTime(ev.lap, ev.time);
            }
            break;
          case 'lap-start':
            if (isPlayer) this.hud.toast(`LAP ${ev.lap} / ${RACE.laps}`, 'gold');
            break;
          case 'finish':
            if (isPlayer) this._onPlayerFinish();
            else if (kart.rank <= 3) this.hud.toast(`${kart.name} FINISHED`, '');
            break;
          case 'bump':
            if (isPlayer) this.audio.playBump();
            break;
          case 'wrong-way':
            if (isPlayer) this.hud.toast('WRONG WAY!', 'warn');
            break;
          default:
            break;
        }
      }
    }
  }

  _onPlayerFinish() {
    this.state = 'finished';
    this.finishTimer = 0;
    this.resultsShown = false;
    this.maxChain = Math.max(this.maxChain, this.player.chain);
    this.audio.playFinish();
    const p = this.player.pos;
    this.particles.confetti(p.x, p.y + 2.5, p.z, 110);
    this.hud.toast(`FINISH! ${ordinal(this.player.rank)} PLACE`, 'gold');
  }

  _showResults() {
    this.resultsShown = true;
    const p = this.player;
    this._el.resPlace.textContent = `${ordinal(p.rank)} PLACE`;
    this._el.resSub.textContent = `FINISH! · BAYFRONT GP · ${p.name}`;
    this._el.resTotal.textContent = formatTime(p.finishTime);
    this._el.resBest.textContent = formatTime(p.bestLap);
    this._el.resChain.textContent = `×${this.maxChain}`;
    const rows = p.lapTimes.map((t, i) => {
      const best = t === p.bestLap ? ' best' : '';
      return `<div class="lap-row${best}"><span>LAP ${i + 1}</span><span>${formatTime(t)}</span></div>`;
    }).join('');
    this._el.resLaps.innerHTML = rows;
    this._el.results.classList.remove('hidden');
  }

  // ---------------------------------------------------------------- camera

  _menuCamera(dt) {
    const t = this.track;
    const pos = t.posAt(t.length - 56, 15, this._tmp, 8.2);
    this._camPos.lerp(pos, 1 - Math.exp(-3 * dt));
    const look = t.posAt(t.length - 26, -2.5, new (T().Vector3)(), 1.3);
    this._camLook.lerp(look, 1 - Math.exp(-3 * dt));
    this.camera.position.copy(this._camPos);
    this.camera.lookAt(this._camLook);
    this._setFov(58, dt);
  }

  _snapCamera() {
    const t = this.track;
    t.posAt(this.player.s - 11, this.player.lateral * 0.6, this._camPos, 4.6);
    t.posAt(this.player.s + 10, this.player.lateral * 0.4, this._camLook, 1.4);
    this.camera.position.copy(this._camPos);
    this.camera.lookAt(this._camLook);
  }

  _chaseCamera(dt, blend) {
    const t = this.track;
    const p = this.player;
    const heading = p.heading + p.slip * 0.5;
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    const rx = Math.cos(heading);
    const rz = -Math.sin(heading);
    const near = this.cameraMode === 0;
    const dist = near ? 9.4 : 13.6;
    const height = near ? 4.15 : 6.1;
    const side = near ? 0.6 : 1.1;

    const speedFactor = clamp(Math.abs(p.speed) / KART.maxSpeed, 0, 1.3);
    const desiredX = p.pos.x - fx * dist + rx * side;
    const desiredZ = p.pos.z - fz * dist + rz * side;
    const desiredY = p.pos.y + height;
    const rate = blend >= 1 ? 5.5 : 3.5;
    const k = 1 - Math.exp(-rate * dt);
    this._camPos.x += (desiredX - this._camPos.x) * k;
    this._camPos.y += (desiredY - this._camPos.y) * k;
    this._camPos.z += (desiredZ - this._camPos.z) * k;

    const lookX = p.pos.x + fx * 8.5;
    const lookY = p.pos.y + 1.55;
    const lookZ = p.pos.z + fz * 8.5;
    const lk = 1 - Math.exp(-7 * dt);
    this._camLook.x += (lookX - this._camLook.x) * lk;
    this._camLook.y += (lookY - this._camLook.y) * lk;
    this._camLook.z += (lookZ - this._camLook.z) * lk;

    const shakeAmt = this.shake * 0.35;
    this.camera.position.set(
      this._camPos.x + (Math.random() - 0.5) * shakeAmt,
      this._camPos.y + (Math.random() - 0.5) * shakeAmt,
      this._camPos.z + (Math.random() - 0.5) * shakeAmt,
    );
    this.camera.lookAt(this._camLook);
    const targetFov = 58 + speedFactor * 9 + (p.boostTimer > 0 ? 7 : 0);
    this._setFov(targetFov, dt);
  }

  _finishCamera(dt) {
    const t = this.track;
    const p = this.player;
    const ang = this.finishTimer * 0.35 + 0.55;
    const fx = Math.sin(p.heading);
    const fz = Math.cos(p.heading);
    const rx = Math.cos(p.heading);
    const rz = -Math.sin(p.heading);
    const dist = 9.5;
    const desiredX = p.pos.x + fx * Math.cos(ang) * dist - rx * Math.abs(Math.sin(ang)) * dist * 0.9;
    const desiredZ = p.pos.z + fz * Math.cos(ang) * dist - rz * Math.abs(Math.sin(ang)) * dist * 0.9;
    const desiredY = p.pos.y + 3.6 + Math.sin(ang) * 1.2;
    const k = 1 - Math.exp(-2.2 * dt);
    this._camPos.x += (desiredX - this._camPos.x) * k;
    this._camPos.y += (desiredY - this._camPos.y) * k;
    this._camPos.z += (desiredZ - this._camPos.z) * k;
    this._camLook.lerp(this._tmp.set(p.pos.x, p.pos.y + 1.3, p.pos.z), 1 - Math.exp(-5 * dt));
    this.camera.position.copy(this._camPos);
    this.camera.lookAt(this._camLook);
    this._setFov(55, dt);
  }

  _setFov(target, dt) {
    const next = damp(this.camera.fov, target, 4, dt);
    if (Math.abs(next - this.camera.fov) > 0.01) {
      this.camera.fov = next;
      this.camera.updateProjectionMatrix();
    }
  }

  // ------------------------------------------------------------ demo poses

  _setupShot(name) {
    if (!['grid', 'race', 'items', 'finish'].includes(name)) return;
    this._el.menu.classList.add('hidden');
    this._el.results.classList.add('hidden');
    this.hud.setVisible(true);
    this.items.reset();
    this.state = 'demo';
    this.demoMode = name;
    this.input.enabled = false;

    const t = this.track;
    const L = t.length;
    const player = this.player;

    if (name === 'grid') {
      for (const k of this.karts) k.placeAt(k.gridS, k.gridLateral, 0);
      for (const light of t.startLights) light.color.setHex(0xff2e63);
      this.raceTime = 0;
      this._updateRanks();
      this.hud.showCountdown('', false);
      this._camPos.copy(t.posAt(L - 80, 11, new (T().Vector3)(), 7.0));
      this._camLook.copy(t.posAt(L - 36, 0, new (T().Vector3)(), 1.2));
      this.camera.position.copy(this._camPos);
      this.camera.lookAt(this._camLook);
      this.camera.fov = 58;
      this.camera.updateProjectionMatrix();
      this.hud.update(0, player, this);
      return;
    }

    if (name === 'race') {
      const base = L * 0.402;
      const offsets = [13, 24, -6, -14, -23, -33, -44];
      const lats = [-2.5, 3, 3.5, -4, 1.5, -3.5, 4.2];
      let n = 0;
      for (const k of this.karts) {
        if (k.isPlayer) continue;
        k.placeAt(base + offsets[n], lats[n], 0);
        k.speed = 41;
        k.lap = 2;
        if (n === 0) k.boostTimer = 1.0;
        n++;
      }
      player.placeAt(base, -1.5, 0);
      player.speed = 44;
      player.lap = 2;
      player.drifting = true;
      player.driftDir = 1;
      player.driftCharge = 1.32;
      player.driftTier = 2;
      player.steer = 0.55;
      player.chain = 2;
      player.chainTimer = 5;
      this.raceTime = 62.48;
      this._updateRanks();
      player._updateVisuals(0.016, 0.85);
      this.hud.update(0, player, this);
      this._poseChaseCamera(9.0, 4.0, 1.4, 11, 60);
      return;
    }

    if (name === 'items') {
      const base = L * 0.122;
      const offsets = [8, 17, 28, -10, -19, -28, -38];
      const lats = [-1, 2.5, -2, 2, -3, 1, -2];
      let n = 0;
      let lead = null;
      for (const k of this.karts) {
        if (k.isPlayer) continue;
        k.placeAt(base + offsets[n], lats[n], 0);
        k.speed = 40;
        k.lap = 2;
        if (n === 0) lead = k;
        n++;
      }
      player.placeAt(base, -1, 0);
      player.speed = 42;
      player.lap = 2;
      player.shieldTimer = 5.5;
      player.chain = 1;
      player.chainTimer = 4.5;
      player.item = 'missile';
      player.itemCooldown = 2;
      this.raceTime = 48.92;
      this._updateRanks();
      this.items._spawnMissile(player);
      const m = this.items.projectiles[this.items.projectiles.length - 1];
      m.age = 0.6;
      m.s = t.wrapS(player.s + 5.2);
      m.lateral = -1.2;
      m.target = lead;
      m.speed = 0;
      m.life = 999;
      player._updateVisuals(0.016, 0.85);
      this.hud.update(0, player, this);
      this._poseChaseCamera(9.6, 4.2, 1.6, 12, 60);
      return;
    }

    if (name === 'finish') {
      player.placeAt(3.5, -1.6, 0);
      player.lap = RACE.laps + 1;
      player.finished = true;
      player.finishTime = 141.87;
      player.lapTimes = [47.12, 45.71, 49.04];
      player.bestLap = 45.71;
      player.speed = 52;
      let n = 0;
      for (const k of this.karts) {
        if (k.isPlayer) continue;
        k.placeAt(-9 - n * 7.5, [-3, 2.5, -1, 4, -4, 1.5, 3][n], 0);
        k.speed = 48;
        k.lap = RACE.laps;
        n++;
      }
      this.raceTime = 141.87;
      this._updateRanks();
      player._updateVisuals(0.016, 0.95);
      this.hud.update(0, player, this);
      this.hud.toast('FINISH! 1ST PLACE', 'gold');
      this.hud.showLapTime(3, 49.04);
      this.particles.confetti(player.pos.x, player.pos.y + 3.2, player.pos.z, 130);
      this._camPos.copy(t.posAt(26, 7.5, new (T().Vector3)(), 4.6));
      this._camLook.copy(t.posAt(1.5, -1.2, new (T().Vector3)(), 2.4));
      this.camera.position.copy(this._camPos);
      this.camera.lookAt(this._camLook);
      this.camera.fov = 56;
      this.camera.updateProjectionMatrix();
    }
  }

  _poseChaseCamera(dist, height, side, lookAhead, fov) {
    const p = this.player;
    const fx = Math.sin(p.heading);
    const fz = Math.cos(p.heading);
    const rx = Math.cos(p.heading);
    const rz = -Math.sin(p.heading);
    this._camPos.set(p.pos.x - fx * dist + rx * side, p.pos.y + height, p.pos.z - fz * dist + rz * side);
    this._camLook.set(p.pos.x + fx * lookAhead, p.pos.y + 1.5, p.pos.z + fz * lookAhead);
    this.camera.position.copy(this._camPos);
    this.camera.lookAt(this._camLook);
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  _updateDemo(dt, time) {
    for (const k of this.karts) {
      k._updateVisuals(dt, 0.85);
    }
    for (const k of this.karts) {
      if (k.drifting) {
        const colors = [0xcfeaff, 0x4fc3ff, 0xffbe0b, 0xff2e9a];
        const color = colors[k.driftTier];
        const fx = Math.sin(k.heading);
        const fz = Math.cos(k.heading);
        const bx = k.pos.x - fx * 1.5;
        const bz = k.pos.z - fz * 1.5;
        this.particles.sparks(bx, k.pos.y + 0.32, bz, color, 3, 6 + k.driftTier * 2.5);
      }
      if (k.boostTimer > 0) {
        const fx = Math.sin(k.heading);
        const fz = Math.cos(k.heading);
        const bx = k.pos.x - fx * 2.3;
        const bz = k.pos.z - fz * 2.3;
        this.particles.flame(bx + (Math.random() - 0.5) * 0.5, k.pos.y + 0.65, bz + (Math.random() - 0.5) * 0.5, 0xff8a3d);
      }
    }
    if (this.demoMode === 'items') {
      this.items.update(dt, this.karts, this.raceTime);
    }
    if (this.demoMode === 'finish') {
      if (Math.random() < 0.08) {
        const p = this.player.pos;
        this.particles.confetti(p.x + (Math.random() - 0.5) * 14, p.y + 8, p.z + (Math.random() - 0.5) * 14, 8);
      }
      this.camera.position.copy(this._camPos);
      this.camera.lookAt(this._camLook);
    }
    this.hud.update(dt, this.player, this);
  }
}
