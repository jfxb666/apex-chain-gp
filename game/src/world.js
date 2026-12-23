// The scenery around the circuit: gradient dusk sky dome, low sun, drifting
// clouds, the neon city skyline, two packed grandstands, balloons and the
// scene lighting rig. Everything is built from primitives and canvas textures.

import { COLORS } from './config.js';
import { mulberry32 } from './mathx.js';

const T = () => globalThis.THREE;

export function buildWorld(scene, renderer) {
  const T3 = T();
  scene.background = new T3.Color(COLORS.skyMid);
  scene.fog = new T3.FogExp2(0x4b2b63, 0.00115);

  buildSky(scene);
  buildSun(scene);
  buildClouds(scene);
  buildCity(scene);
  buildGrandstands(scene);
  buildBalloons(scene);
  buildLights(scene, renderer);

  return {
    update(dt, time) {
      for (const c of scene.userData.clouds || []) {
        c.position.x += c.userData.drift * dt;
        if (c.position.x > 620) c.position.x = -620;
      }
      for (const b of scene.userData.balloons || []) {
        b.position.y = b.userData.baseY + Math.sin(time * 1.1 + b.userData.phase) * 1.6;
        b.rotation.y += dt * 0.25;
      }
    },
  };
}

function buildSky(scene) {
  const T3 = T();
  const geo = new T3.SphereGeometry(1400, 32, 20);
  const mat = new T3.ShaderMaterial({
    side: T3.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new T3.Color(COLORS.skyTop) },
      midColor: { value: new T3.Color(COLORS.skyMid) },
      horizonColor: { value: new T3.Color(COLORS.horizon) },
      sunDir: { value: new T3.Vector3(0.86, 0.12, 0.5).normalize() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, -0.05, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.28, h));
        col = mix(col, topColor, smoothstep(0.22, 0.75, h));
        float glow = pow(max(dot(normalize(vDir), normalize(sunDir)), 0.0), 12.0);
        col += vec3(1.0, 0.72, 0.38) * glow * 0.55;
        float band = sin(h * 40.0) * 0.008;
        gl_FragColor = vec4(col + band, 1.0);
      }
    `,
  });
  const sky = new T3.Mesh(geo, mat);
  scene.add(sky);
}

function buildSun(scene) {
  const T3 = T();
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255,244,214,1)');
  grad.addColorStop(0.34, 'rgba(255,206,130,0.95)');
  grad.addColorStop(0.6, 'rgba(255,130,110,0.35)');
  grad.addColorStop(1, 'rgba(255,100,120,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new T3.CanvasTexture(canvas);
  tex.colorSpace = T3.SRGBColorSpace;
  const sun = new T3.Sprite(new T3.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, blending: T3.AdditiveBlending }));
  sun.scale.set(420, 420, 1);
  sun.position.set(720, 110, 420);
  scene.add(sun);

  const disc = new T3.Mesh(
    new T3.CircleGeometry(58, 48),
    new T3.MeshBasicMaterial({ color: 0xffe3ad, fog: false, toneMapped: false }),
  );
  disc.position.set(720, 118, 420);
  disc.lookAt(0, 40, 0);
  scene.add(disc);
}

function buildClouds(scene) {
  const T3 = T();
  const rng = mulberry32(11);
  scene.userData.clouds = [];
  const mat = new T3.MeshBasicMaterial({ color: 0xffc4b0, transparent: true, opacity: 0.62, fog: false, depthWrite: false });
  const mat2 = new T3.MeshBasicMaterial({ color: 0xf59ac0, transparent: true, opacity: 0.5, fog: false, depthWrite: false });
  const geo = new T3.SphereGeometry(1, 12, 8);
  for (let i = 0; i < 16; i++) {
    const cluster = new T3.Group();
    const puffs = 3 + Math.floor(rng() * 4);
    for (let p = 0; p < puffs; p++) {
      const puff = new T3.Mesh(geo, rng() > 0.5 ? mat : mat2);
      const r = 12 + rng() * 16;
      puff.scale.set(r * (1.5 + rng()), r * 0.55, r);
      puff.position.set((rng() - 0.5) * 46, (rng() - 0.5) * 6, (rng() - 0.5) * 16);
      cluster.add(puff);
    }
    const ang = (i / 16) * Math.PI * 2 + rng() * 0.3;
    const radius = 420 + rng() * 240;
    cluster.position.set(Math.cos(ang) * radius, 95 + rng() * 120, Math.sin(ang) * radius);
    cluster.userData.drift = 1.5 + rng() * 2.5;
    scene.add(cluster);
    scene.userData.clouds.push(cluster);
  }
}

function makeWindowTexture(seed, palette) {
  const T3 = T();
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(seed);
  ctx.fillStyle = '#0c0a24';
  ctx.fillRect(0, 0, 128, 256);
  for (let y = 8; y < 250; y += 12) {
    for (let x = 8; x < 122; x += 11) {
      const r = rng();
      if (r < 0.44) {
        ctx.fillStyle = palette[Math.floor(rng() * palette.length)];
        ctx.globalAlpha = 0.55 + rng() * 0.45;
        ctx.fillRect(x, y, 6, 7);
      } else if (r < 0.62) {
        ctx.fillStyle = 'rgba(120,150,255,0.25)';
        ctx.fillRect(x, y, 6, 7);
      }
    }
  }
  ctx.globalAlpha = 1;
  const tex = new T3.CanvasTexture(canvas);
  tex.colorSpace = T3.SRGBColorSpace;
  tex.wrapS = T3.RepeatWrapping;
  tex.wrapT = T3.RepeatWrapping;
  return tex;
}

function buildCity(scene) {
  const T3 = T();
  const rng = mulberry32(23);
  const palettes = [
    ['#ffd166', '#ff8fab', '#7de8ff'],
    ['#ffe8a3', '#c8b6ff', '#ff9a76'],
    ['#7de8ff', '#ffd166', '#ff5e8a'],
  ];
  const textures = palettes.map((p, i) => makeWindowTexture(100 + i * 7, p));
  const group = new T3.Group();
  const total = 78;
  for (let i = 0; i < total; i++) {
    const angle = (i / total) * Math.PI * 2 + rng() * 0.06;
    const radius = 265 + rng() * 130;
    const cx = -10, cz = 44;
    const x = cx + Math.cos(angle) * radius * 1.18;
    const z = cz + Math.sin(angle) * radius * 0.95;
    const w = 18 + rng() * 26;
    const d = 18 + rng() * 24;
    const h = 26 + rng() * rng() * 110;
    const tex = textures[i % textures.length].clone();
    tex.needsUpdate = true;
    tex.repeat.set(Math.max(1, Math.round(w / 16)), Math.max(1, Math.round(h / 30)));
    const mat = new T3.MeshBasicMaterial({ map: tex, color: 0xbfb6ff });
    const b = new T3.Mesh(new T3.BoxGeometry(w, h, d), mat);
    b.position.set(x, h / 2 - 0.4, z);
    b.rotation.y = rng() * Math.PI;
    group.add(b);
    if (rng() > 0.72) {
      const cap = new T3.Mesh(
        new T3.BoxGeometry(w * 0.5, 1.2, d * 0.5),
        new T3.MeshBasicMaterial({ color: 0x1a1030 }),
      );
      cap.position.set(x, h + 0.2, z);
      group.add(cap);
      const beacon = new T3.Mesh(new T3.SphereGeometry(0.9, 8, 6), new T3.MeshBasicMaterial({ color: i % 2 ? 0xff4466 : 0x66f0ff }));
      beacon.position.set(x, h + 2.2, z);
      group.add(beacon);
    }
  }
  scene.add(group);
}

function makeCrowdTexture(seed) {
  const T3 = T();
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(seed);
  ctx.fillStyle = '#12102a';
  ctx.fillRect(0, 0, 256, 128);
  const colors = ['#ffd166', '#ff5e8a', '#7de8ff', '#c8b6ff', '#2ee59d', '#ffbe0b', '#ffe8e8'];
  for (let y = 10; y < 124; y += 12) {
    for (let x = 6; x < 254; x += 9) {
      if (rng() < 0.86) {
        ctx.fillStyle = colors[Math.floor(rng() * colors.length)];
        ctx.beginPath();
        ctx.arc(x + rng() * 3, y + rng() * 2, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(10,8,24,0.55)';
        ctx.fillRect(x - 3, y + 4, 7, 6);
      }
    }
  }
  const tex = new T3.CanvasTexture(canvas);
  tex.colorSpace = T3.SRGBColorSpace;
  return tex;
}

function buildGrandstands(scene) {
  const T3 = T();
  // Two stands on the infield side of the main straight, facing the grid.
  const stands = [
    { x: 34, z: -34, len: 48, rot: 0.02 },
    { x: 96, z: -42, len: 44, rot: -0.32 },
  ];
  stands.forEach((s, idx) => {
    const g = new T3.Group();
    const crowdTex = makeCrowdTexture(300 + idx);
    const frameMat = new T3.MeshStandardMaterial({ color: 0x232a52, roughness: 0.7 });
    for (let tier = 0; tier < 4; tier++) {
      const step = new T3.Mesh(new T3.BoxGeometry(s.len, 2.2 + tier * 1.9, 5.2), frameMat);
      step.position.set(0, 1.1 + tier * 0.95, -tier * 5.2);
      g.add(step);
      const crowdMat = new T3.MeshBasicMaterial({ map: crowdTex });
      const crowd = new T3.Mesh(new T3.PlaneGeometry(s.len * 0.97, 2.6 + tier * 1.2), crowdMat);
      crowd.position.set(0, 2.8 + tier * 1.7, -tier * 5.2 - 2.65);
      g.add(crowd);
    }
    const roof = new T3.Mesh(new T3.BoxGeometry(s.len + 4, 0.9, 24), new T3.MeshStandardMaterial({ color: 0xff3b8c, roughness: 0.5, emissive: 0x5a0f33, emissiveIntensity: 0.8 }));
    roof.position.set(0, 13.5, -8);
    roof.rotation.x = 0.14;
    g.add(roof);
    for (const side of [-1, 1]) {
      const post = new T3.Mesh(new T3.BoxGeometry(0.8, 13.5, 0.8), frameMat);
      post.position.set(side * (s.len / 2 - 1), 6.7, 3.2);
      g.add(post);
    }
    const trim = new T3.Mesh(new T3.BoxGeometry(s.len + 2, 0.35, 0.35), new T3.MeshBasicMaterial({ color: 0x00e5ff }));
    trim.position.set(0, 12.9, 3.4);
    g.add(trim);
    g.position.set(s.x, 0, s.z);
    g.rotation.y = s.rot;
    scene.add(g);
  });
}

function buildBalloons(scene) {
  const T3 = T();
  scene.userData.balloons = [];
  const specs = [
    { x: 18, y: 44, z: -18, color: 0xff2e9a },
    { x: 58, y: 52, z: 30, color: 0xffbe0b },
    { x: 110, y: 46, z: -26, color: 0x00e5ff },
    { x: -42, y: 50, z: 40, color: 0x9b5cff },
    { x: 148, y: 48, z: 70, color: 0x2ee59d },
    { x: -120, y: 54, z: 70, color: 0xff5e3a },
  ];
  specs.forEach((s, i) => {
    const g = new T3.Group();
    const env = new T3.Mesh(new T3.SphereGeometry(4.6, 18, 14), new T3.MeshStandardMaterial({ color: s.color, emissive: s.color, emissiveIntensity: 0.35, roughness: 0.35 }));
    env.scale.y = 1.18;
    g.add(env);
    const basket = new T3.Mesh(new T3.BoxGeometry(1.8, 1.4, 1.8), new T3.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.8 }));
    basket.position.y = -6.4;
    g.add(basket);
    const rope = new T3.Mesh(new T3.CylinderGeometry(0.06, 0.06, 2.2, 5), new T3.MeshBasicMaterial({ color: 0xffffff }));
    rope.position.y = -5.1;
    g.add(rope);
    g.position.set(s.x, s.y, s.z);
    g.userData.baseY = s.y;
    g.userData.phase = i * 1.7;
    scene.add(g);
    scene.userData.balloons.push(g);
  });
}

function buildLights(scene, renderer) {
  const T3 = T();
  const hemi = new T3.HemisphereLight(0xffc39a, 0x2a1650, 1.05);
  scene.add(hemi);

  const sun = new T3.DirectionalLight(0xffc98f, 2.3);
  sun.position.set(180, 90, 110);
  sun.castShadow = true;
  if (renderer && renderer.shadowMap) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T3.PCFSoftShadowMap;
  }
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -240;
  sun.shadow.camera.right = 240;
  sun.shadow.camera.top = 240;
  sun.shadow.camera.bottom = -240;
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 520;
  sun.shadow.bias = -0.0006;
  scene.add(sun);
  scene.add(sun.target);
  sun.target.position.set(0, 0, 40);

  const rim = new T3.DirectionalLight(0x7aa2ff, 0.55);
  rim.position.set(-140, 60, -120);
  scene.add(rim);

  const fill = new T3.PointLight(0xff5ea8, 120, 160, 2);
  fill.position.set(0, 16, 0);
  scene.add(fill);
}
