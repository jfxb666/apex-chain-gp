// Circuit layout and its 3D dressing: the spline centre line used by physics
// and AI, the asphalt ribbon, striped curbs, neon barriers, the start/finish
// gantry, overdrive boost gates and the item box anchor points.

import { TRACK, TRACK_POINTS, COLORS, ITEM_BOX_ROWS, GATE_FRACTIONS } from './config.js';
import { clamp } from './mathx.js';

const T = () => globalThis.THREE;

export class Track {
  constructor(scene) {
    this.scene = scene;
    this.halfWidth = TRACK.halfWidth;
    this.N = TRACK.samples;

    const T3 = T();
    const points = TRACK_POINTS.map(([x, y, z]) => new T3.Vector3(x, y, z));
    this.curve = new T3.CatmullRomCurve3(points, true, 'catmullrom', 0.5);
    this.length = this.curve.getLength();
    this.ds = this.length / this.N;

    this._bakeSamples();
    this._buildGround();
    this._buildRoad();
    this._buildCenterLine();
    this._buildCurbs();
    this._buildBarriers();
    this._buildStartGantry();
    this._buildGridMarks();
    this._buildGates();
    this._buildItemBoxes();
    this._buildRoadsideLights();
    this._buildBanners();
  }

  // ---------------------------------------------------------------- sampling

  _bakeSamples() {
    const raw = this.curve.getSpacedPoints(this.N);
    this.px = new Float32Array(this.N);
    this.py = new Float32Array(this.N);
    this.pz = new Float32Array(this.N);
    this.tx = new Float32Array(this.N);
    this.tz = new Float32Array(this.N);
    this.lx = new Float32Array(this.N);
    this.lz = new Float32Array(this.N);
    for (let i = 0; i < this.N; i++) {
      const p = raw[i];
      this.px[i] = p.x;
      this.py[i] = p.y;
      this.pz[i] = p.z;
    }
    for (let i = 0; i < this.N; i++) {
      const a = (i - 1 + this.N) % this.N;
      const b = (i + 1) % this.N;
      let dx = this.px[b] - this.px[a];
      let dz = this.pz[b] - this.pz[a];
      const len = Math.hypot(dx, dz) || 1;
      dx /= len;
      dz /= len;
      this.tx[i] = dx;
      this.tz[i] = dz;
      // left of travel direction on the ground plane
      this.lx[i] = dz;
      this.lz[i] = -dx;
    }
  }

  wrapS(s) {
    let w = s % this.length;
    if (w < 0) w += this.length;
    return w;
  }

  /** Interpolated point on or beside the centre line. */
  posAt(s, lateral = 0, out = new (T().Vector3)(), lift = 0) {
    const w = this.wrapS(s);
    const f = (w / this.length) * this.N;
    const i0 = Math.floor(f) % this.N;
    const i1 = (i0 + 1) % this.N;
    const t = f - Math.floor(f);
    const x = this.px[i0] + (this.px[i1] - this.px[i0]) * t;
    const y = this.py[i0] + (this.py[i1] - this.py[i0]) * t;
    const z = this.pz[i0] + (this.pz[i1] - this.pz[i0]) * t;
    const lx = this.lx[i0] + (this.lx[i1] - this.lx[i0]) * t;
    const lz = this.lz[i0] + (this.lz[i1] - this.lz[i0]) * t;
    return out.set(x + lx * lateral, y + lift, z + lz * lateral);
  }

  headingAt(s) {
    const w = this.wrapS(s);
    const f = (w / this.length) * this.N;
    const i0 = Math.floor(f) % this.N;
    const i1 = (i0 + 1) % this.N;
    const t = f - Math.floor(f);
    const dx = this.tx[i0] + (this.tx[i1] - this.tx[i0]) * t;
    const dz = this.tz[i0] + (this.tz[i1] - this.tz[i0]) * t;
    return Math.atan2(dx, dz);
  }

  /** Signed curvature (radians per metre) around a sample index. */
  curvatureAt(index) {
    const a = (index - 14 + this.N) % this.N;
    const b = (index + 14) % this.N;
    const da = this.tx[a] * this.tz[b] - this.tz[a] * this.tx[b];
    const dot = clamp(this.tx[a] * this.tx[b] + this.tz[a] * this.tz[b], -1, 1);
    const angle = Math.atan2(da, dot);
    return Math.abs(angle) / (28 * this.ds);
  }

  /** Nearest centre-line sample to a world position (x, z). */
  nearestIndex(x, z, hint = null) {
    let best = 0;
    let bestD = Infinity;
    if (hint === null || hint === undefined) {
      for (let i = 0; i < this.N; i += 4) {
        const dx = x - this.px[i];
        const dz = z - this.pz[i];
        const d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; best = i; }
      }
    } else {
      for (let o = -45; o <= 45; o++) {
        const i = (hint + o + this.N) % this.N;
        const dx = x - this.px[i];
        const dz = z - this.pz[i];
        const d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; best = i; }
      }
    }
    return best;
  }

  /** Full track-space description of a world position. */
  locate(x, z, hint = null) {
    const index = this.nearestIndex(x, z, hint);
    const dx = x - this.px[index];
    const dz = z - this.pz[index];
    const lateral = dx * this.lx[index] + dz * this.lz[index];
    const along = dx * this.tx[index] + dz * this.tz[index];
    return {
      index,
      s: this.wrapS(index * this.ds + along),
      lateral,
      y: this.py[index],
      groundY: this.py[index],
    };
  }

  // ------------------------------------------------------------------ visuals

  _buildGround() {
    const T3 = T();
    const geo = new T3.PlaneGeometry(1800, 1800, 1, 1);
    const mat = new T3.MeshStandardMaterial({ color: COLORS.ground, roughness: 0.95, metalness: 0.0 });
    const mesh = new T3.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = -0.55;
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    // Soft violet apron right below the circuit so the road reads as raised.
    const apron = new T3.Mesh(
      new T3.PlaneGeometry(900, 900),
      new T3.MeshStandardMaterial({ color: 0x23143f, roughness: 0.9 }),
    );
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(0, -0.42, 40);
    apron.receiveShadow = true;
    this.scene.add(apron);
  }

  _buildRoad() {
    const T3 = T();
    const N = this.N;
    const positions = new Float32Array((N + 1) * 2 * 3);
    const uvs = new Float32Array((N + 1) * 2 * 2);
    const indices = [];
    for (let i = 0; i <= N; i++) {
      const k = i % N;
      const hw = this.halfWidth;
      const lx = this.lx[k], lz = this.lz[k];
      const x = this.px[k], y = this.py[k] + 0.02, z = this.pz[k];
      positions[i * 6 + 0] = x + lx * hw;
      positions[i * 6 + 1] = y;
      positions[i * 6 + 2] = z + lz * hw;
      positions[i * 6 + 3] = x - lx * hw;
      positions[i * 6 + 4] = y;
      positions[i * 6 + 5] = z - lz * hw;
      const v = (i / N) * 24;
      uvs[i * 4 + 0] = 0; uvs[i * 4 + 1] = v;
      uvs[i * 4 + 2] = 1; uvs[i * 4 + 3] = v;
      if (i < N) {
        const a = i * 2, b = i * 2 + 1, c = (i + 1) * 2, d = (i + 1) * 2 + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new T3.BufferGeometry();
    geo.setAttribute('position', new T3.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new T3.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mat = new T3.MeshStandardMaterial({
      color: COLORS.asphalt,
      roughness: 0.82,
      metalness: 0.15,
    });
    const road = new T3.Mesh(geo, mat);
    road.receiveShadow = true;
    this.scene.add(road);

    // Thin glowing edge stripes inside the road boundary.
    for (const side of [-1, 1]) {
      const stripe = new T3.Mesh(
        this._ribbonGeometry(side * (this.halfWidth - 0.35), 0.42, 0.05),
        new T3.MeshBasicMaterial({ color: side < 0 ? 0xff5ea8 : 0x59ecff }),
      );
      this.scene.add(stripe);
    }
  }

  _ribbonGeometry(lateral, width, lift) {
    const T3 = T();
    const N = this.N;
    const positions = new Float32Array((N + 1) * 2 * 3);
    const indices = [];
    for (let i = 0; i <= N; i++) {
      const k = i % N;
      const cx = this.px[k] + this.lx[k] * lateral;
      const cz = this.pz[k] + this.lz[k] * lateral;
      const y = this.py[k] + lift;
      positions[i * 6 + 0] = cx + this.lx[k] * width * 0.5;
      positions[i * 6 + 1] = y;
      positions[i * 6 + 2] = cz + this.lz[k] * width * 0.5;
      positions[i * 6 + 3] = cx - this.lx[k] * width * 0.5;
      positions[i * 6 + 4] = y;
      positions[i * 6 + 5] = cz - this.lz[k] * width * 0.5;
      if (i < N) {
        const a = i * 2, b = i * 2 + 1, c = (i + 1) * 2, d = (i + 1) * 2 + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new T3.BufferGeometry();
    geo.setAttribute('position', new T3.BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  _buildCenterLine() {
    const T3 = T();
    const count = Math.floor(this.length / 13);
    const geo = new T3.BoxGeometry(0.34, 0.05, 3.4);
    const mat = new T3.MeshBasicMaterial({ color: 0xffe169 });
    const mesh = new T3.InstancedMesh(geo, mat, count);
    const dummy = new T3.Object3D();
    const p = new T3.Vector3();
    for (let i = 0; i < count; i++) {
      const s = 4 + i * 13;
      this.posAt(s, 0, p, 0.07);
      dummy.position.copy(p);
      dummy.rotation.set(0, this.headingAt(s), 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    this.scene.add(mesh);
  }

  _buildCurbs() {
    const T3 = T();
    const segLen = 2.6;
    const perSide = Math.floor(this.length / segLen);
    const geo = new T3.BoxGeometry(TRACK.curbWidth, 0.14, segLen * 0.94);
    const mat = new T3.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0.05 });
    const mesh = new T3.InstancedMesh(geo, mat, perSide * 2);
    const dummy = new T3.Object3D();
    const p = new T3.Vector3();
    const cA = new T3.Color(COLORS.curbA);
    const cB = new T3.Color(COLORS.curbB);
    let n = 0;
    for (const side of [-1, 1]) {
      for (let i = 0; i < perSide; i++) {
        const s = i * segLen + segLen * 0.5;
        this.posAt(s, side * (this.halfWidth + TRACK.curbWidth * 0.5 - 0.25), p, 0.09);
        dummy.position.copy(p);
        dummy.rotation.set(0, this.headingAt(s), 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(n, dummy.matrix);
        mesh.setColorAt(n, i % 2 === 0 ? cA : cB);
        n++;
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  _buildBarriers() {
    const T3 = T();
    const segLen = 3.6;
    const perSide = Math.floor(this.length / segLen);
    const geo = new T3.BoxGeometry(0.36, TRACK.railHeight, segLen * 0.98);
    const mat = new T3.MeshBasicMaterial({ color: 0xffffff });
    const mesh = new T3.InstancedMesh(geo, mat, perSide * 2);
    const dummy = new T3.Object3D();
    const p = new T3.Vector3();
    const leftColor = new T3.Color(COLORS.railLeft);
    const rightColor = new T3.Color(COLORS.railRight);
    const hot = new T3.Color(0xffffff);
    let n = 0;
    for (const side of [-1, 1]) {
      for (let i = 0; i < perSide; i++) {
        const s = i * segLen + segLen * 0.5;
        const lat = side * (this.halfWidth + TRACK.wallMargin - 0.35);
        this.posAt(s, lat, p, TRACK.railHeight * 0.5 + 0.02);
        dummy.position.copy(p);
        dummy.rotation.set(0, this.headingAt(s), 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(n, dummy.matrix);
        const base = side < 0 ? leftColor : rightColor;
        const c = (i % 9 === 0) ? hot : base;
        mesh.setColorAt(n, c);
        n++;
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.scene.add(mesh);
  }

  _makeSignTexture(lines, opts = {}) {
    const T3 = T();
    const canvas = document.createElement('canvas');
    canvas.width = opts.width || 1024;
    canvas.height = opts.height || 256;
    const ctx = canvas.getContext('2d');
    const bg = opts.bg || '#0c1224';
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (opts.stripes !== false) {
      ctx.fillStyle = opts.stripe || '#00e5ff';
      ctx.fillRect(0, 0, canvas.width, 14);
      ctx.fillStyle = opts.stripe2 || '#ff2e9a';
      ctx.fillRect(0, canvas.height - 14, canvas.width, 14);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const list = Array.isArray(lines) ? lines : [lines];
    list.forEach((line, i) => {
      const size = opts.size || 118;
      ctx.font = `italic 900 ${i === 0 ? size : size * 0.55}px "Segoe UI", Arial, sans-serif`;
      ctx.lineWidth = 10;
      ctx.strokeStyle = 'rgba(6,10,24,0.85)';
      const y = canvas.height * (list.length === 1 ? 0.52 : (i === 0 ? 0.42 : 0.78));
      ctx.strokeText(line, canvas.width / 2, y);
      ctx.fillStyle = opts.color || '#ffffff';
      ctx.fillText(line, canvas.width / 2, y);
    });
    const tex = new T3.CanvasTexture(canvas);
    tex.colorSpace = T3.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  _buildStartGantry() {
    const T3 = T();
    const group = new T3.Group();
    const p = new T3.Vector3();
    this.posAt(0, 0, p);
    group.position.set(p.x, p.y, p.z);
    group.rotation.y = this.headingAt(0);

    const span = (this.halfWidth + TRACK.wallMargin + 1.6) * 2;
    const pillarGeo = new T3.BoxGeometry(1.7, 15.5, 1.7);
    const pillarMat = new T3.MeshStandardMaterial({ color: 0x1b2244, roughness: 0.5, metalness: 0.4 });
    for (const side of [-1, 1]) {
      const pillar = new T3.Mesh(pillarGeo, pillarMat);
      pillar.position.set(side * (span / 2 - 0.8), 7.75, 0);
      pillar.castShadow = true;
      group.add(pillar);
      const neon = new T3.Mesh(new T3.BoxGeometry(0.3, 14.5, 0.35), new T3.MeshBasicMaterial({ color: side < 0 ? COLORS.railLeft : COLORS.railRight }));
      neon.position.set(side * (span / 2 - 1.75), 7.75, 0);
      group.add(neon);
    }
    const beam = new T3.Mesh(new T3.BoxGeometry(span + 1.2, 3.6, 2.2), pillarMat);
    beam.position.set(0, 14.4, 0);
    beam.castShadow = true;
    group.add(beam);

    const tex = this._makeSignTexture(['APEX CHAIN GP', 'START  ·  FINISH'], { size: 132 });
    const bannerMat = new T3.MeshBasicMaterial({ map: tex, toneMapped: false });
    for (const face of [1, -1]) {
      const banner = new T3.Mesh(new T3.PlaneGeometry(span - 2.4, 3.1), bannerMat);
      banner.position.set(0, 14.4, face * 1.13);
      if (face < 0) banner.rotation.y = Math.PI;
      group.add(banner);
    }

    // String of start lights on the leading edge of the beam.
    this.startLights = [];
    for (let i = 0; i < 5; i++) {
      const lampMat = new T3.MeshBasicMaterial({ color: 0x3a0d18 });
      const lamp = new T3.Mesh(new T3.SphereGeometry(0.42, 16, 12), lampMat);
      lamp.position.set(-4 + i * 2, 12.1, 1.3);
      group.add(lamp);
      this.startLights.push(lampMat);
    }
    this.scene.add(group);
    this.startGantry = group;
  }

  _buildGridMarks() {
    const T3 = T();
    this.gridSlots = [];
    for (let i = 0; i < 8; i++) {
      const s = this.wrapS(this.length - 11 - i * 8.2);
      const lateral = i % 2 === 0 ? -4.4 : 4.4;
      const slot = { s, lateral };
      this.gridSlots.push(slot);

      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, 128, 128);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 6;
      ctx.strokeRect(10, 10, 108, 108);
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.font = '900 72px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), 64, 70);
      const tex = new T3.CanvasTexture(canvas);
      tex.colorSpace = T3.SRGBColorSpace;
      const mat = new T3.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.82, depthWrite: false });
      const mark = new T3.Mesh(new T3.PlaneGeometry(3.6, 3.6), mat);
      const pos = this.posAt(s, lateral, new T3.Vector3(), 0.09);
      mark.position.copy(pos);
      mark.rotation.set(-Math.PI / 2, 0, -this.headingAt(s));
      this.scene.add(mark);
    }

    // Chequered start/finish strip painted across the road at s = 0.
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const cols = 32, rows = 4;
    const cw = canvas.width / cols, ch = canvas.height / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#f7f5ff' : '#12162b';
        ctx.fillRect(c * cw, r * ch, cw, ch);
      }
    }
    const tex = new T3.CanvasTexture(canvas);
    tex.colorSpace = T3.SRGBColorSpace;
    const stripMat = new T3.MeshBasicMaterial({ map: tex });
    const strip = new T3.Mesh(new T3.PlaneGeometry(this.halfWidth * 2 - 0.6, 3.4), stripMat);
    const p = this.posAt(0, 0, new T3.Vector3(), 0.08);
    strip.position.copy(p);
    strip.rotation.set(-Math.PI / 2, 0, -this.headingAt(0));
    this.scene.add(strip);
  }

  _buildGates() {
    const T3 = T();
    this.gates = [];
    const hw = this.halfWidth + 1.3;
    for (const fraction of GATE_FRACTIONS) {
      const s = this.wrapS(this.length * fraction);
      const group = new T3.Group();
      const p = new T3.Vector3();
      this.posAt(s, 0, p);
      group.position.copy(p);
      group.rotation.y = this.headingAt(s);

      const pillarGeo = new T3.BoxGeometry(1.15, 8.6, 1.15);
      const pillarMat = new T3.MeshStandardMaterial({ color: 0x0f1d3d, emissive: 0x004a66, emissiveIntensity: 1.4, roughness: 0.4 });
      for (const side of [-1, 1]) {
        const pillar = new T3.Mesh(pillarGeo, pillarMat);
        pillar.position.set(side * hw, 4.3, 0);
        pillar.castShadow = true;
        group.add(pillar);
        const stripe = new T3.Mesh(new T3.BoxGeometry(0.22, 8.0, 0.22), new T3.MeshBasicMaterial({ color: COLORS.gate }));
        stripe.position.set(side * (hw - 0.62), 4.3, 0.5);
        group.add(stripe);
      }
      const top = new T3.Mesh(new T3.BoxGeometry(hw * 2 + 1.2, 1.05, 1.2), pillarMat);
      top.position.set(0, 8.6, 0);
      group.add(top);

      const labelTex = this._makeSignTexture('OVERDRIVE GATE', { width: 1024, height: 192, size: 96, bg: '#04222e', color: '#bafcff', stripe: '#7de8ff', stripe2: '#7de8ff' });
      const label = new T3.Mesh(new T3.PlaneGeometry(11.5, 2.0), new T3.MeshBasicMaterial({ map: labelTex, toneMapped: false }));
      label.position.set(0, 9.9, 0);
      group.add(label);

      // Translucent energy curtain across the track.
      const curtainMat = new T3.MeshBasicMaterial({
        color: 0x63f2ff,
        transparent: true,
        opacity: 0.16,
        side: T3.DoubleSide,
        depthWrite: false,
        blending: T3.AdditiveBlending,
      });
      const curtain = new T3.Mesh(new T3.PlaneGeometry(this.halfWidth * 2, 7.4), curtainMat);
      curtain.position.set(0, 3.8, 0);
      group.add(curtain);

      const roadGlow = new T3.Mesh(
        new T3.PlaneGeometry(this.halfWidth * 2, 2.2),
        new T3.MeshBasicMaterial({ color: 0x7df4ff, transparent: true, opacity: 0.55, depthWrite: false }),
      );
      roadGlow.rotation.x = -Math.PI / 2;
      roadGlow.position.set(0, 0.09, 0);
      group.add(roadGlow);

      this.scene.add(group);
      this.gates.push({ s, index: Math.round((s / this.length) * this.N) % this.N, curtainMat, group, pulse: 0 });
    }
  }

  _buildItemBoxes() {
    const T3 = T();
    this.itemBoxes = [];
    const hw = this.halfWidth;
    const lanes = [-hw * 0.52, -hw * 0.18, hw * 0.18, hw * 0.52];
    const boxGeo = new T3.BoxGeometry(1.55, 1.55, 1.55);
    const coreGeo = new T3.OctahedronGeometry(0.42, 0);
    const edgeGeo = new T3.EdgesGeometry(boxGeo);
    for (const fraction of ITEM_BOX_ROWS) {
      const rowS = this.wrapS(this.length * fraction);
      for (let i = 0; i < lanes.length; i++) {
        const s = rowS + (i % 2 === 0 ? 0 : 1.4);
        const lateral = lanes[i];
        const group = new T3.Group();
        const p = this.posAt(s, lateral, new T3.Vector3(), 1.75);
        group.position.copy(p);
        const shell = new T3.Mesh(
          boxGeo,
          new T3.MeshStandardMaterial({
            color: 0x0a7fa8,
            emissive: 0x20c8f5,
            emissiveIntensity: 1.0,
            transparent: true,
            opacity: 0.82,
            roughness: 0.25,
            metalness: 0.3,
          }),
        );
        const core = new T3.Mesh(coreGeo, new T3.MeshBasicMaterial({ color: 0xffe169 }));
        const edges = new T3.LineSegments(edgeGeo, new T3.LineBasicMaterial({ color: 0xd6fbff }));
        group.add(shell, core, edges);
        this.scene.add(group);
        this.itemBoxes.push({ s, lateral, group, shell, core, respawn: 0, phase: i * 1.3 + fraction * 17, baseY: p.y });
      }
    }
  }

  _buildRoadsideLights() {
    const T3 = T();
    const group = new T3.Group();
    const poleGeo = new T3.CylinderGeometry(0.16, 0.22, 8.5, 8);
    const poleMat = new T3.MeshStandardMaterial({ color: 0x22284a, roughness: 0.6, metalness: 0.5 });
    const headGeo = new T3.SphereGeometry(0.42, 12, 10);
    const headMat = new T3.MeshBasicMaterial({ color: 0xfff0b0 });
    const p = new T3.Vector3();
    const spacing = 46;
    for (let s = 12; s < this.length; s += spacing) {
      for (const side of [1]) {
        this.posAt(s, side * (this.halfWidth + TRACK.wallMargin + 2.4), p);
        const pole = new T3.Mesh(poleGeo, poleMat);
        pole.position.set(p.x, p.y + 4.2, p.z);
        const head = new T3.Mesh(headGeo, headMat);
        head.position.set(p.x, p.y + 8.6, p.z);
        group.add(pole, head);
      }
    }
    this.scene.add(group);
  }

  _buildBanners() {
    const T3 = T();
    const palette = [0xff2e9a, 0x00e5ff, 0xffbe0b, 0x9b5cff, 0x2ee59d];
    const geo = new T3.BoxGeometry(0.35, 2.2, 7.5);
    const mat = new T3.MeshBasicMaterial({ color: 0xffffff });
    const count = 46;
    const mesh = new T3.InstancedMesh(geo, mat, count);
    const dummy = new T3.Object3D();
    const p = new T3.Vector3();
    const color = new T3.Color();
    // Alternate the side; keep banners on the outside of the opening straight clear.
    for (let i = 0; i < count; i++) {
      const s = 30 + i * (this.length / count);
      const side = i % 2 === 0 ? 1 : -1;
      this.posAt(s, side * (this.halfWidth + TRACK.wallMargin + 1.2), p, 1.7);
      dummy.position.copy(p);
      dummy.rotation.set(0, this.headingAt(s), 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      color.setHex(palette[i % palette.length]);
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.scene.add(mesh);
  }

  // ------------------------------------------------------------- per-frame FX

  update(dt, time) {
    for (const box of this.itemBoxes) {
      box.group.rotation.y += dt * 1.3;
      box.group.rotation.x = Math.sin(time * 1.7 + box.phase) * 0.25;
      box.group.position.y = box.baseY + Math.sin(time * 2.4 + box.phase) * 0.28;
      box.core.rotation.y -= dt * 3.1;
    }
    for (const gate of this.gates) {
      gate.pulse = Math.max(0, gate.pulse - dt * 1.5);
      gate.curtainMat.opacity = 0.16 + Math.sin(time * 3 + gate.s) * 0.05 + gate.pulse * 0.5;
    }
  }
}
