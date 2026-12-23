// Builds the low-poly 3D kart model (chassis, wings, driver, wheels, shield
// bubble and exhaust flames) from primitives. Purely visual: physics lives in
// kart.js. Returns handles the kart controller animates every frame.

const T = () => globalThis.THREE;

function mat(color, opts = {}) {
  const T3 = T();
  return new T3.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.42,
    metalness: opts.metalness ?? 0.28,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
  });
}

function box(w, h, d, material, x, y, z) {
  const T3 = T();
  const mesh = new T3.Mesh(new T3.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildKartModel(primaryHex, accentHex) {
  const T3 = T();
  const group = new T3.Group();
  const body = new T3.Group();
  group.add(body);

  const primary = mat(primaryHex);
  const accent = mat(accentHex);
  const dark = mat(0x151827, { roughness: 0.6, metalness: 0.5 });
  const chrome = mat(0xcfd6ea, { roughness: 0.25, metalness: 0.75 });
  const rubber = mat(0x14141d, { roughness: 0.92, metalness: 0.05 });
  const visor = mat(0x0a0f1e, { roughness: 0.15, metalness: 0.6 });

  // Floor pan and nose cone
  body.add(box(1.95, 0.26, 3.0, primary, 0, 0.46, -0.05));
  body.add(box(1.25, 0.28, 1.15, primary, 0, 0.52, 1.55));
  body.add(box(0.85, 0.2, 0.55, accent, 0, 0.56, 2.18));
  // Side pods
  body.add(box(0.5, 0.4, 1.75, accent, -1.1, 0.52, -0.1));
  body.add(box(0.5, 0.4, 1.75, accent, 1.1, 0.52, -0.1));
  // Rear wing with endplates
  body.add(box(2.05, 0.14, 0.62, primary, 0, 1.28, -1.55));
  body.add(box(0.1, 0.52, 0.7, accent, -1.05, 1.24, -1.55));
  body.add(box(0.1, 0.52, 0.7, accent, 1.05, 1.24, -1.55));
  body.add(box(0.12, 0.62, 0.12, dark, -0.78, 0.98, -1.45));
  body.add(box(0.12, 0.62, 0.12, dark, 0.78, 0.98, -1.45));
  // Front wing
  body.add(box(1.95, 0.1, 0.5, accent, 0, 0.28, 1.95));
  body.add(box(0.09, 0.3, 0.5, primary, -0.98, 0.36, 1.95));
  body.add(box(0.09, 0.3, 0.5, primary, 0.98, 0.36, 1.95));

  // Seat and driver
  body.add(box(0.95, 0.42, 0.62, dark, 0, 0.8, -0.42));
  body.add(box(0.86, 0.72, 0.26, dark, 0, 1.1, -0.78));
  const torsoGeo = new T3.CapsuleGeometry(0.34, 0.42, 4, 10);
  const torso = new T3.Mesh(torsoGeo, accent);
  torso.position.set(0, 1.24, -0.32);
  torso.rotation.x = -0.18;
  torso.castShadow = true;
  body.add(torso);

  const helmet = new T3.Mesh(new T3.SphereGeometry(0.46, 20, 16), primary);
  helmet.position.set(0, 1.78, -0.24);
  helmet.castShadow = true;
  body.add(helmet);
  const helmetStripe = new T3.Mesh(new T3.TorusGeometry(0.462, 0.05, 8, 24, Math.PI), accent);
  helmetStripe.position.set(0, 1.78, -0.24);
  helmetStripe.rotation.set(0, Math.PI / 2, 0);
  body.add(helmetStripe);
  const visorMesh = new T3.Mesh(new T3.BoxGeometry(0.68, 0.2, 0.16), visor);
  visorMesh.position.set(0, 1.82, 0.12);
  body.add(visorMesh);

  const wheelGeo = new T3.TorusGeometry(0.32, 0.1, 8, 20);
  wheelGeo.rotateX(Math.PI / 2);
  const steering = new T3.Mesh(wheelGeo, dark);
  steering.position.set(0, 1.22, 0.22);
  steering.rotation.x = -0.5;
  body.add(steering);

  // Exhausts
  for (const side of [-0.46, 0.46]) {
    const pipe = new T3.Mesh(new T3.CylinderGeometry(0.12, 0.14, 0.5, 10), chrome);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(side, 0.62, -1.72);
    body.add(pipe);
  }

  // Wheels: pivot (steer) -> spinner (roll)
  const wheels = {};
  const specs = [
    ['fl', -1.16, 0.46, 1.28, 0.44, 0.36],
    ['fr', 1.16, 0.46, 1.28, 0.44, 0.36],
    ['rl', -1.24, 0.58, -1.12, 0.58, 0.54],
    ['rr', 1.24, 0.58, -1.12, 0.58, 0.54],
  ];
  for (const [key, x, y, z, radius, width] of specs) {
    const pivot = new T3.Group();
    pivot.position.set(x, y, z);
    const tireGeo = new T3.CylinderGeometry(radius, radius, width, 20);
    tireGeo.rotateZ(Math.PI / 2);
    const tire = new T3.Mesh(tireGeo, rubber);
    tire.castShadow = true;
    const hubGeo = new T3.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.04, 16);
    hubGeo.rotateZ(Math.PI / 2);
    const hub = new T3.Mesh(hubGeo, accent);
    tire.add(hub);
    pivot.add(tire);
    body.add(pivot);
    wheels[key] = { pivot, spinner: tire, radius, front: key[0] === 'f' };
  }

  // Shield bubble
  const shield = new T3.Mesh(
    new T3.SphereGeometry(2.35, 24, 18),
    new T3.MeshBasicMaterial({
      color: 0x6ef2ff,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: T3.AdditiveBlending,
      side: T3.DoubleSide,
    }),
  );
  shield.position.y = 1.15;
  shield.visible = false;
  group.add(shield);

  // Boost flames
  const flames = [];
  const flameMat = new T3.MeshBasicMaterial({
    color: 0xffa63d,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: T3.AdditiveBlending,
  });
  for (const side of [-0.46, 0.46]) {
    const cone = new T3.Mesh(new T3.ConeGeometry(0.28, 1.7, 10), flameMat);
    cone.rotation.x = Math.PI / 2;
    cone.position.set(side, 0.62, -2.55);
    cone.visible = false;
    group.add(cone);
    flames.push(cone);
  }

  // Soft contact shadow blob to ground the kart even where shadows are soft.
  const blob = new T3.Mesh(
    new T3.PlaneGeometry(2.9, 3.8),
    new T3.MeshBasicMaterial({ color: 0x05040c, transparent: true, opacity: 0.38, depthWrite: false }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.04;
  group.add(blob);

  return { group, body, wheels, shield, flames, flameMat };
}
