import * as T from "three";

const pine = 0x164b46,
  white = 0xfffaff,
  wood = 0x512f32,
  gold = 0xffc355;
const geo = {
  box: new T.BoxGeometry(),
  ball: new T.SphereGeometry(1, 16, 10),
  cone: new T.ConeGeometry(1, 1, 12),
  tube: new T.CylinderGeometry(1, 1, 1, 16),
  bulb: new T.IcosahedronGeometry(1, 0),
};
const paints = new Map();
function part(root, type, color, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
  if (!paints.has(color)) {
    const bright = [gold, 0xffedaf, 0xff8844].includes(color);
    paints.set(
      color,
      bright
        ? new T.MeshBasicMaterial({ color })
        : new T.MeshLambertMaterial({ color }),
    );
  }
  const mesh = new T.Mesh(geo[type], paints.get(color));
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  mesh.rotation.set(rx, ry, rz);
  root.add(mesh);
  return mesh;
}
export const orb = (root, c, x, y, z, r, h = r, d = r) =>
  part(root, "ball", c, x, y, z, r, h, d);
function group(root, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  root.add(g);
  g.position.set(x, y, z);
  return g;
}
function star(root, x, y, z, s) {
  const shape = new T.Shape();
  for (let j = 0; j < 10; j++) {
    let a = (j * Math.PI) / 5,
      r = j % 2 ? 0.46 : 1;
    shape[j ? "lineTo" : "moveTo"](Math.sin(a) * r, Math.cos(a) * r);
  }
  const m = new T.Mesh(
    new T.ExtrudeGeometry(shape, {
      depth: 0.22,
      bevelSize: 0.07,
      bevelThickness: 0.05,
      bevelSegments: 1,
    }),
    new T.MeshBasicMaterial({ color: 0xffec9b }),
  );
  m.scale.setScalar(s);
  m.position.set(x, y, z);
  root.add(m);
}
export function person(scene, blue = false) {
  const g = group(scene),
    body = group(g),
    coat = blue ? 0x346ba8 : 0xb8202c,
    trim = blue ? 0x71d4dc : 0xf24835;
  const legs = [],
    arms = [];
  for (let i of [-1, 1]) {
    const leg = group(body, i * 0.135, 0.42, 0);
    legs.push(leg);
    orb(leg, 0x263451, 0, -0.15, 0, 0.114, 0.19, 0.11);
    orb(leg, wood, 0, -0.31, 0.045, 0.128, 0.112, 0.173);
    const arm = group(body, i * 0.263, 0.76, 0);
    arms.push(arm);
    arm.rotation.z = i * 0.21;
    orb(arm, coat, 0, -0.125, 0, 0.109, 0.203, 0.12);
    orb(arm, 0x402c39, 0, -0.31, 0.024, 0.105, 0.12, 0.115);
  }
  orb(body, coat, 0, 0.605, 0, 0.327, 0.359, 0.26);
  for (let y of [0.5, 0.64]) orb(body, gold, 0, y, 0.254, 0.026);
  orb(body, 0x462834, 0, 1.17, -0.022, 0.433, 0.42, 0.389);
  orb(body, 0xffc095, 0, 1.14, 0.08, 0.41, 0.362, 0.365);
  for (let i of [-1, 1]) {
    orb(body, 0x291b26, i * 0.154, 1.142, 0.418, 0.035, 0.056, 0.027);
    orb(body, white, i * 0.154 + 0.009, 1.163, 0.443, 0.011);
    orb(body, 0xff8266, i * 0.243, 1.063, 0.371, 0.065, 0.032, 0.023);
    orb(body, wood, i * 0.363, 1.26, 0.198, 0.064, 0.159, 0.093);
  }
  orb(body, 0x873b30, 0, 1.035, 0.435, 0.044, 0.019, 0.012);
  orb(body, 0xff9769, 0, 1.093, 0.45, 0.033, 0.023, 0.02);
  orb(body, trim, 0, 1.453, -0.02, 0.45, 0.372, 0.425);
  orb(body, white, 0, 1.845, -0.02, 0.142);
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8;
    orb(
      body,
      blue ? 0x2a9db7 : 0xcd2d29,
      0.419 * Math.sin(a),
      1.482,
      0.405 * Math.cos(a) - 0.02,
      0.045,
      0.085,
      0.041,
    );
  }
  orb(body, gold, 0.18, 1.516, 0.361, 0.073, 0.073, 0.04);
  orb(body, white, 0, 1.397, 0, 0.48, 0.105, 0.455);
  orb(body, blue ? 0x1c426a : 0xffab27, 0, 0.866, 0, 0.354, 0.101, 0.335);
  part(
    body,
    "box",
    blue ? 0x1c426a : 0xffab27,
    -0.147,
    0.708,
    -0.288,
    0.14,
    0.363,
    0.065,
    -0.31,
    0,
    -0.15,
  );
  return { g, body, arms, legs };
}
export function snowman(scene, x, z) {
  const g = group(scene, x, 0, z);
  orb(g, white, 0, 0.49, 0, 0.57);
  orb(g, white, 0, 1.16, 0, 0.408);
  orb(g, 0xe82c30, 0, 0.9, 0, 0.45, 0.09, 0.45);
  for (let i of [-1, 1]) {
    part(
      g,
      "tube",
      wood,
      i * 0.66,
      0.767,
      0,
      0.033,
      0.61,
      0.033,
      0,
      0,
      -i * 1.05,
    );
    orb(g, 0x231a24, i * 0.135, 1.23, 0.38, 0.043);
  }
  part(g, "cone", 0xff6b14, 0, 1.145, 0.48, 0.077, 0.32, 0.077, 1.57);
  for (let y of [0.42, 0.65]) orb(g, wood, 0, y, 0.56, 0.045);
  part(g, "tube", 0x1e3148, 0, 1.49, 0, 0.408, 0.056, 0.408);
  part(g, "tube", 0x1e3148, 0, 1.645, 0, 0.269, 0.32, 0.269);
  part(g, "tube", 0xc42232, 0, 1.56, 0, 0.277, 0.074, 0.277);
  return g;
}
// Batch the stationary scenery by shape. Per-instance colours keep the draw count low.
function batch(scene, root) {
  root.updateMatrixWorld(true);
  for (const geometry of Object.values(geo)) {
    for (const lit of [true, false]) {
      const list = [];
      root.traverse((o) => {
        if (o.geometry === geometry && !!o.material.isMeshBasicMaterial === lit)
          list.push(o);
      });
      if (!list.length) continue;
      const mat = lit ? new T.MeshBasicMaterial() : new T.MeshLambertMaterial();
      const mesh = new T.InstancedMesh(geometry, mat, list.length);
      list.forEach((o, i) => {
        mesh.setMatrixAt(i, o.matrixWorld);
        mesh.setColorAt(i, o.material.color);
      });
      scene.add(mesh);
    }
  }
}
export function village(scene, shadow, glow) {
  let seed = 231;
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const map = new T.Group(),
    walls = [];
  const halo = document.createElement("canvas");
  halo.width = halo.height = 64;
  const ctx = halo.getContext("2d"),
    gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "#ffba5baf");
  gradient.addColorStop(0.3, "#ff963640");
  gradient.addColorStop(1, "#ff9a4300");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const mat = new T.SpriteMaterial({
    map: new T.CanvasTexture(halo),
    blending: T.AdditiveBlending,
    depthWrite: false,
  });
  function gleam(x, y, z, w) {
    const sprite = new T.Sprite(mat);
    sprite.scale.setScalar(w);
    sprite.position.set(x, y, z);
    scene.add(sprite);
  }
  function block(x, z, w, d = w) {
    walls.push({ x, z, w, d });
    shadow(x, z, w * 1.5, d * 1.55);
  }
  function house(x, z, c, w, h, d, angle = 0, tower = false) {
    const root = group(map, x, 0, z);
    root.rotation.y = angle;
    block(x, z, w * 0.5 + 0.12, d * 0.5 + 0.12);
    const box = (...args) => part(root, "box", ...args);
    box(c, 0, h / 2, 0, w, h, d);
    box(0x535263, 0, 0.22, 0, w + 0.12, 0.44, d + 0.12);
    const peak = w * 0.33;
    for (let i of [-1, 1]) {
      const side = group(root);
      side.rotation.y = i === 1 ? 0 : Math.PI;
      const slope = Math.atan2(peak, w / 2);
      for (let j of [0, 1]) {
        part(
          side,
          "box",
          j ? white : wood,
          w * 0.25,
          h + peak * 0.5 + j * 0.145,
          0,
          w * 0.61 + 0.34,
          0.18,
          d + 0.54,
          0,
          0,
          -slope,
        );
      }
      for (let j = 0; j < 2; j++) {
        const front = group(side);
        front.rotation.y = (j * Math.PI) / 2;
        const depth = (j ? w : d) * 0.5,
          width = j ? d : w;
        const columns = Math.max(2, Math.round(width / 1.26));
        for (let k = 0; k < columns; k++) {
          const u = width * ((k + 0.5) / columns - 0.5);
          for (let floor = 0; floor < Math.floor(h / 1.4); floor++) {
            const y = 1.06 + floor * 1.44;
            const door = !floor && k === Math.floor(columns / 2) && !j;
            const pane = (color, dx, dy, dz, a, b, t) =>
              part(front, "box", color, u + dx, y + dy, depth + dz, a, b, t);
            pane(
              wood,
              0,
              door ? -0.23 : 0,
              0.045,
              0.797,
              door ? 1.66 : 0.99,
              0.09,
            );
            pane(
              rand() < 0.15 ? 0x273454 : rand() < 0.42 ? gold : 0xffedaf,
              0,
              0,
              0.096,
              0.602,
              0.767,
              0.025,
            );
            pane(wood, 0, 0, 0.117, 0.044, 0.79, 0.035);
            pane(wood, 0, 0, 0.12, 0.65, 0.047, 0.035);
            pane(white, 0, 0.52, 0.1, 0.907, 0.087, 0.193);
            if (!door) pane(white, 0, -0.49, 0.107, 0.866, 0.074, 0.2);
          }
        }
        for (let k of [-1, 1])
          part(
            front,
            "box",
            wood,
            k * (width * 0.5 - 0.065),
            h / 2,
            depth,
            0.122,
            h,
            0.14,
          );
        part(front, "box", wood, 0, h - 0.095, depth, width, 0.175, 0.15);
      }
      // Round attic window and a snow-capped lintel.
      orb(side, wood, 0, h + 0.44, d * 0.5, 0.34, 0.34, 0.052);
      orb(side, gold, 0, h + 0.44, d * 0.5 + 0.05, 0.245, 0.245, 0.032);
      part(side, "box", wood, 0, h + 0.44, d * 0.5 + 0.09, 0.04, 0.5, 0.04);
      for (let j = 0; j < 12; j++) {
        let u = w * (j / 11 - 0.5);
        part(
          side,
          "bulb",
          j % 3 ? gold : 0xff8844,
          u,
          h + peak - Math.abs(u) * 0.66 - 0.05,
          d * 0.5 + 0.257,
          0.057,
          0.057,
          0.057,
        );
      }
    }
    for (let k = 0; k < 14; k++)
      box(
        c,
        0,
        h + ((k + 0.5) * peak) / 14,
        0,
        w * (1 - k / 14),
        peak / 14 + 0.01,
        d,
      );
    box(wood, w * 0.28, h + peak * 0.81, -0.6, 0.51, 1.44, 0.55);
    box(white, w * 0.28, h + peak * 0.81 + 0.72, -0.6, 0.65, 0.135, 0.7);
    if (tower) {
      box(0xd6ae85, 0, h + 0.88, 0, 2.25, 3.6, 2.2);
      part(root, "cone", 0x223655, 0, h + 4.47, 0, 1.8, 4, 1.8, 0, 0.785);
      orb(root, gold, 0, h + 1.77, 1.12, 0.51, 0.51, 0.06);
      box(wood, 0, h + 1.92, 1.2, 0.055, 0.31, 0.05);
      box(wood, 0.126, h + 1.77, 1.2, 0.27, 0.05, 0.05);
    }
    glow(x, z + d / 2, 3.6);
    if (z > -10) gleam(x, 1.1, z + d / 2 + 0.42, 3.5);
  }
  function fir(x, z, s, festive = false) {
    block(x, z, s * (festive ? 0.303 : 0.24));
    const g = group(map, x, 0, z);
    g.scale.setScalar(s);
    part(g, "tube", wood, 0, 0.14, 0, 0.048, 0.28, 0.048);
    for (let i = 0; i < 4; i++) {
      const r = 0.335 - i * 0.06,
        y = 0.315 + 0.16 * i;
      part(g, "cone", pine, 0, y, 0, r, 0.411, r);
      part(g, "cone", white, 0, y + 0.046, 0, r * 0.93, 0.366, r * 0.93);
      if (festive) {
        for (let j = 0; j < 22; j++) {
          const a = (6.283 * j) / 22 + i;
          orb(
            g,
            j % 4 ? gold : 0xe92620,
            r * Math.cos(a),
            y - 0.16 + 0.025 * Math.cos(4 * a),
            r * Math.sin(a),
            j % 4 ? 0.013 : 0.024,
          );
        }
      }
    }
    if (festive) {
      star(scene, x, s * 1.07, z, 0.45);
      glow(x, z, 3.5);
      gleam(x, s * 1.07, z + 0.2, 2.5);
    }
  }
  const colors = [0x924333, 0xf2c790, 0x467773, 0xbe753d, 0x9a3741, 0xe6cbad];
  for (let j = 0; j < 2; j++) {
    for (let i = -3; i <= 3; i++) {
      const x = i * 5.9 + rand() - 0.5 + j * 0.55;
      house(
        x,
        -8.5 - j * 6 + rand(),
        colors[Math.floor(rand() * 6)],
        4 + rand() * 1.2,
        rand() < 0.5 ? 3.12 : 4.57,
        3.6 + rand(),
        rand() * 0.3 - 0.15,
        !j && i === -1,
      );
    }
  }
  for (let side of [-1, 1]) {
    for (let i = 0; i < 4; i++)
      house(
        side * (12 + rand() * 2),
        i * 5.65 - 2,
        colors[i + (side + 1) / 2],
        4.8,
        3.1 + rand(),
        4.1,
        side * 0.12,
      );
    for (let i = 0; i < 15; i++)
      fir(side * (16 + rand() * 2), i * 2 - 7, 3 + rand() * 3);
    for (let i = 0; i < 5; i++)
      fir(side * (7.4 + rand() * 1.6), -4.9 + 5.3 * i, 2 + rand() * 2);
  }
  fir(-3.1, -2.7, 4.92, true);
  for (let i = 0; i < 7; i++) {
    const a = i * 0.85;
    part(
      map,
      "box",
      colors[i % 6],
      -3.1 + Math.cos(a) * 1.19,
      0.25,
      -2.7 + Math.sin(a) * 1.19,
      0.52,
      0.5,
      0.52,
    );
    part(
      map,
      "box",
      gold,
      -3.1 + Math.cos(a) * 1.19,
      0.26,
      -2.7 + Math.sin(a) * 1.19,
      0.092,
      0.52,
      0.54,
    );
  }
  for (let i = 0; i < 24; i++)
    fir(rand() * 33 - 16, 17 + rand() * 6, 2 + rand() * 3);
  for (const x of [-6, 5.4]) {
    for (const z of [-4.6, 3.3, 11.3]) {
      block(x, z, 0.18);
      glow(x, z, 2.28);
      gleam(x, 2.53, z + 0.28, 2.45);
      part(map, "tube", 0x263245, x, 1.17, z, 0.066, 2.34, 0.066);
      part(map, "tube", wood, x, 0.31, z, 0.147, 0.62, 0.147);
      part(map, "tube", 0xffedaf, x, 2.54, z, 0.197, 0.49, 0.197);
      part(map, "cone", wood, x, 2.91, z, 0.39, 0.3, 0.39);
      part(map, "cone", white, x, 2.97, z, 0.37, 0.288, 0.37);
    }
  }

  // Timber benches, snowbanks, and strands of warm bulbs flank the footpath.
  for (let side of [-1, 1]) {
    for (let z of [1, 8.6, 13.6]) {
      const x = side * 6.65,
        b = group(map, x, 0, z);
      block(x, z, 0.49, 1.29);
      for (let end of [-1, 1]) {
        part(b, "box", wood, 0, 0.29, end * 0.91, 0.65, 0.54, 0.12);
        part(b, "box", wood, side * 0.28, 0.59, end * 0.91, 0.12, 1.13, 0.12);
      }
      for (let j of [-1, 0, 1])
        part(b, "box", 0x985238, j * 0.21, 0.55, 0, 0.19, 0.1, 2.4);
      part(b, "box", wood, side * 0.31, 1, 0, 0.11, 0.29, 2.4);
      part(b, "box", white, side * 0.31, 1.18, 0, 0.15, 0.09, 2.43);
      orb(b, white, 0, 0.616, -0.78, 0.33, 0.085, 0.52);
    }
    for (let j = 0; j < 22; j++) {
      const z = -5 + j * 0.93;
      orb(
        map,
        white,
        side * (9.5 + rand()),
        0,
        z,
        0.64 + rand(),
        0.26 + rand() * 0.36,
        0.8,
      );
    }
  }
  for (let j = 0; j < 40; j++) {
    const t = j / 39;
    const x = -6 + 11.4 * t,
      y = 2.73 - 0.48 * Math.sin(Math.PI * t);
    part(
      map,
      "box",
      wood,
      x,
      y,
      -4.6,
      0.315,
      0.024,
      0.03,
      0,
      0,
      -0.13 * Math.cos(Math.PI * t),
    );
    part(
      map,
      "bulb",
      j % 3 ? gold : 0xff8844,
      x,
      y - 0.08,
      -4.6,
      0.056,
      0.094,
      0.056,
    );
    if (j % 4 === 0) gleam(x, y - 0.08, -4.5, 0.64);
  }
  batch(scene, map);
  return walls;
}
