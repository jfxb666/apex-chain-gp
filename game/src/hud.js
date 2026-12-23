// Heads-up display: lap counter, position, timer, chain meter, speedometer,
// item slot, toast messages, wrong-way warning and the live minimap.

import { RACE, ITEMS } from './config.js';
import { clamp, formatTime, ordinal } from './mathx.js';

const ICONS = {
  nitro: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2 4 5v6c0 5 3.4 9.3 8 11 4.6-1.7 8-6 8-11V5l-8-3z"/></svg>',
  missile: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M21 3c-4 0-8 2-10 5l-4 1-4 4 5 1 1 5 4-4 1-4c3-2 5-4 7-8z"/></svg>',
  mine: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2 5 5-2-2 5 5 2-5 2 2 5-5-2-2 5-2-5-5 2 2-5-5-2 5-2-2-5 5 2 2-5z"/></svg>',
  none: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="7"/><path d="M8 12h8"/></svg>',
};

export class Hud {
  constructor(track) {
    this.track = track;
    this.el = {
      hud: document.getElementById('hud'),
      lap: document.getElementById('hud-lap'),
      pos: document.getElementById('hud-pos'),
      timer: document.getElementById('hud-timer'),
      chain: document.getElementById('hud-chain'),
      lapdelta: document.getElementById('hud-lapdelta'),
      speed: document.getElementById('hud-speed'),
      itemSlot: document.getElementById('item-slot'),
      itemIcon: document.getElementById('item-icon'),
      itemName: document.getElementById('item-name'),
      toast: document.getElementById('hud-toast'),
      warn: document.getElementById('hud-warn'),
      countdown: document.getElementById('countdown'),
      minimap: document.getElementById('minimap'),
    };
    this.minimapCtx = this.el.minimap.getContext('2d');
    this._computeBounds();
    this._lastItem = undefined;
    this._lapDeltaTimer = 0;
  }

  _computeBounds() {
    const t = this.track;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < t.N; i++) {
      if (t.px[i] < minX) minX = t.px[i];
      if (t.px[i] > maxX) maxX = t.px[i];
      if (t.pz[i] < minZ) minZ = t.pz[i];
      if (t.pz[i] > maxZ) maxZ = t.pz[i];
    }
    this.bounds = { minX, maxX, minZ, maxZ };
  }

  setVisible(on) {
    this.el.hud.classList.toggle('hidden', !on);
  }

  showCountdown(text, go = false) {
    const c = this.el.countdown;
    if (!text) {
      c.classList.add('hidden');
      c.textContent = '';
      return;
    }
    c.classList.remove('hidden');
    c.classList.toggle('go', go);
    c.textContent = text;
    c.style.animation = 'none';
    void c.offsetWidth;
    c.style.animation = '';
  }

  toast(text, variant = '') {
    const div = document.createElement('div');
    div.className = 'toast' + (variant ? ' ' + variant : '');
    div.textContent = text;
    this.el.toast.appendChild(div);
    while (this.el.toast.children.length > 3) this.el.toast.removeChild(this.el.toast.firstChild);
    setTimeout(() => div.classList.add('fade'), 1100);
    setTimeout(() => { if (div.parentNode) div.parentNode.removeChild(div); }, 1700);
  }

  setWarn(on) {
    this.el.warn.classList.toggle('show', on);
  }

  showLapTime(lap, time) {
    this.el.lapdelta.textContent = `LAP ${lap} · ${formatTime(time)}`;
    this._lapDeltaTimer = 4;
  }

  setItem(itemId) {
    if (itemId === this._lastItem) return;
    this._lastItem = itemId;
    const slot = this.el.itemSlot;
    slot.classList.remove('has-item', 'item-nitro', 'item-shield', 'item-missile', 'item-mine');
    if (itemId && ITEMS[itemId]) {
      slot.classList.add('has-item', `item-${itemId}`);
      this.el.itemIcon.innerHTML = ICONS[itemId] || ICONS.none;
      this.el.itemName.textContent = ITEMS[itemId].name;
    } else {
      this.el.itemIcon.innerHTML = ICONS.none;
      this.el.itemName.textContent = 'EMPTY';
    }
  }

  update(dt, kart, race) {
    const displayLap = clamp(kart.lap < 1 ? 1 : kart.lap, 1, RACE.laps);
    this.el.lap.textContent = `${displayLap}/${RACE.laps}`;
    this.el.pos.textContent = ordinal(kart.rank);
    const time = kart.finished ? kart.finishTime : race.raceTime;
    this.el.timer.textContent = formatTime(time);
    this.el.speed.textContent = String(kart.speedKmh);

    const chain = kart.chain;
    this.el.chain.textContent = `CHAIN ×${chain}`;
    this.el.chain.classList.toggle('chain-active', chain > 0);
    this.el.chain.classList.toggle('chain-hot', chain >= 3);

    this.setItem(kart.item);
    this.setWarn(kart.wrongWayTimer > 0.4);

    if (this._lapDeltaTimer > 0) {
      this._lapDeltaTimer -= dt;
      if (this._lapDeltaTimer <= 0) this.el.lapdelta.textContent = '';
    }
    this._drawMinimap(kart, race.karts);
  }

  _drawMinimap(player, karts) {
    const ctx = this.minimapCtx;
    const W = this.el.minimap.width;
    const H = this.el.minimap.height;
    const pad = 20;
    const { minX, maxX, minZ, maxZ } = this.bounds;
    const scale = Math.min((W - pad * 2) / (maxX - minX), (H - pad * 2) / (maxZ - minZ));
    const ox = (W - (maxX - minX) * scale) / 2 - minX * scale;
    const oz = (H - (maxZ - minZ) * scale) / 2 - minZ * scale;
    const t = this.track;

    ctx.clearRect(0, 0, W, H);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // road body
    ctx.beginPath();
    for (let i = 0; i <= t.N; i += 6) {
      const k = i % t.N;
      const x = t.px[k] * scale + ox;
      const y = t.pz[k] * scale + oz;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(110, 130, 200, 0.35)';
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(150, 230, 255, 0.85)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // start line tick
    const sx = t.px[0] * scale + ox;
    const sz = t.pz[0] * scale + oz;
    ctx.fillStyle = '#ffe169';
    ctx.beginPath();
    ctx.arc(sx, sz, 3.4, 0, Math.PI * 2);
    ctx.fill();

    // karts (rivals first, player on top)
    for (const k of karts) {
      if (k === player) continue;
      const x = k.pos.x * scale + ox;
      const y = k.pos.z * scale + oz;
      ctx.fillStyle = '#' + k.color.toString(16).padStart(6, '0');
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    const px = player.pos.x * scale + ox;
    const pz = player.pos.z * scale + oz;
    ctx.beginPath();
    ctx.arc(px, pz, 6.2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px, pz, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = '#00e5ff';
    ctx.fill();
  }
}
