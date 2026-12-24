import React, { useMemo } from "react";
import * as T from "three";

// Static geometry is batched by material. The light pools and tracks share one map.
function build() {
  let seed = 2424;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1536;
  const pen = canvas.getContext("2d");
  pen.translate(768, 768);
  pen.scale(128, 128);
  pen.fillStyle = "#233251";
  pen.fillRect(-6, -6, 12, 12);
  function pool(x, z, r, color) {
    const g = pen.createRadialGradient(x, z, 0, x, z, r);
    g.addColorStop(0, color);
    g.addColorStop(1, color.slice(0, 7) + "00");
    pen.fillStyle = g;
    pen.fillRect(x - r, z - r, 2 * r, 2 * r);
  }
  pool(0, 0, 2.7, "#222c49");
  for (let i = 0; i < 20000; i++) {
    pen.fillStyle = i % 2 ? "#ffffff18" : "#03092826";
    pen.fillRect(random() * 10 - 5, random() * 10 - 5, 0.009, 0.009);
  }
  // Irregular lanes with packed snow, wheel tracks and drifted edges.
  for (let i = 0; i < 660; i++) {
    pool(
      random() * 9 - 4.5,
      random() * 9 - 4.5,
      0.14 + random() * 0.43,
      i % 2 ? "#8796c011" : "#070f2614",
    );
  }
  const tau = 2 * Math.PI;
  const lanes = [0.72, 1.56, 2.45, 3.47, 4.42];
  function bend(a, r) {
    return r * (1 + 0.053 * Math.sin(3 * a + r) + 0.024 * Math.cos(6 * a));
  }
  function road(points) {
    for (const [w, c] of [
      [0.135, "#8095ba1c"],
      [0.107, "#0b14292e"],
      [0.065, "#101a344b"],
      [0.051, "#48547a51"],
    ]) {
      pen.beginPath();
      for (const [x, z] of points) pen.lineTo(x, z);
      pen.lineWidth = w;
      pen.strokeStyle = c;
      pen.stroke();
    }
  }
  for (const r of lanes)
    road(
      Array.from({ length: 241 }, (_, i) => {
        const a = (tau * i) / 240;
        return [Math.sin(a) * bend(a, r), Math.cos(a) * bend(a, r)];
      }),
    );
  for (let i = 0; i < 5; i++)
    road(
      Array.from({ length: 60 }, (_, j) => {
        const r = 0.7 + j * 0.071,
          a = ((i + 0.5) * tau) / 5 + 0.16 * Math.sin(r * 1.5 + i);
        return [Math.sin(a) * r, Math.cos(a) * r];
      }),
    );

  // Combine building elements directly into typed geometry rather than
  // allocating and merging a Three.js mesh per timber, pane or snow cap.
  function batch() {
    const positions = [],
      colors = [],
      indices = [];
    return {
      face(A, B, C, D, color) {
        const n = positions.length / 3;
        const tint = new T.Color(color);
        for (const p of D ? [A, B, C, D] : [A, B, C]) {
          positions.push(...p);
          colors.push(tint.r, tint.g, tint.b);
        }
        indices.push(n, n + 1, n + 2);
        if (D) indices.push(n, n + 2, n + 3);
      },
      geometry() {
        const g = new T.BufferGeometry();
        g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
        g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
        g.setIndex(indices);
        g.computeVertexNormals();
        return g;
      },
    };
  }
  const parts = batch(),
    windows = batch(),
    lights = [];
  let cx, cz, sn, cs;
  function site(x, z, a = 0) {
    cx = x;
    cz = z;
    sn = Math.sin(a);
    cs = Math.cos(a);
  }
  const locate = (x, y, z) => [cx + x * cs + z * sn, y, cz - x * sn + z * cs];
  const wood = "#30212a",
    trim = "#231d2b",
    snow = "#98a9c4",
    stone = "#514759";
  function shape(x, y, z, w, h, d, color, slope = 0, target = parts) {
    const c = Math.cos(slope),
      s = Math.sin(slope);
    const P = (i, j, k) =>
      locate(
        x + (i * w * c - j * h * s) / 2,
        y + (i * w * s + j * h * c) / 2,
        z + (k * d) / 2,
      );
    const a = P(-1, -1, 1),
      b = P(1, -1, 1),
      f = P(1, 1, 1),
      e = P(-1, 1, 1);
    const u = P(-1, -1, -1),
      v = P(1, -1, -1),
      q = P(1, 1, -1),
      p = P(-1, 1, -1);
    target.face(a, b, f, e, color);
    target.face(v, u, p, q, color);
    target.face(u, a, e, p, color);
    target.face(b, v, q, f, color);
    target.face(e, f, q, p, color);
  }
  function pine(x, z, h) {
    site(x, z, random() * tau);
    pool(x, z, h * 0.44, "#040819d4");
    const layers = h > 0.23 ? 11 : 7;
    for (let j = 0; j < layers; j++) {
      const f = j / layers,
        r = h * (0.21 - 0.163 * f),
        y = h * (0.1 + 0.82 * f);
      const count = 7;
      const apex = locate(0, Math.min(h, y + h * 0.27), 0);
      const ring = [];
      for (let i = 0; i < count * 2; i++) {
        const a = (i * Math.PI) / count + j * 2.1;
        const size = r * (i % 2 ? 0.44 : 0.78 + random() * 0.3);
        ring.push(
          locate(
            Math.sin(a) * size,
            y + h * (i % 2 ? 0.063 : random() * 0.043),
            Math.cos(a) * size,
          ),
        );
      }
      for (let i = 0; i < ring.length; i++) {
        const A = ring[i],
          B = ring[(i + 1) % ring.length];
        parts.face(A, B, apex, null, random() > 0.54 ? "#566985" : "#192e43");
      }
    }
  }
  function cottage(x, z, a, s) {
    site(x, z, a);
    const w = s * (0.87 + random() * 0.27),
      d = s * (1.08 + random() * 0.32);
    const levels = random() > 0.48 ? 2 : 1,
      story = s * 0.43,
      h = levels * story + 0.025;
    const rise = w * (0.44 + random() * 0.29),
      slope = Math.atan2(rise, w / 2);
    const wall = ["#795c52", "#87818a", "#4f3a37", "#635560"][
      Math.floor(random() * 4)
    ];
    const close = Math.hypot(x, z) < 2.44;
    pool(x + 0.038, z + 0.038, s * 1.09, "#050d22db");
    pool(x, z, s * 0.82, "#040921df");
    shape(0, h / 2, 0, w, h, d, wall);
    shape(0, 0.015, 0, w + 0.011, 0.032, d + 0.009, stone);
    for (const side of [-1, 1]) {
      const g = (side * d) / 2;
      parts.face(
        locate((-side * w) / 2, h, g),
        locate((side * w) / 2, h, g),
        locate(0, h + rise, g),
        null,
        wood,
      );
      // Overhanging rafters, fascia, and a raised blanket of roof snow.
      const length = Math.hypot(w / 2, rise) * 1.21;
      const roof = (dx, dy, width, thickness, depth, color) =>
        shape(
          side * w * dx,
          h + rise * (1 - 2 * dx) + dy,
          0,
          width,
          thickness,
          depth,
          color,
          -side * slope,
        );
      roof(0.286, 0, length, 0.016, d + 0.043, trim);
      roof(0.286, 0.014, length + 0.007, 0.016, d + 0.05, snow);
      if (close) {
        for (let j = 0; j < 5; j++) {
          const dx = 0.1 + j * 0.098;
          shape(
            side * w * dx,
            h + rise * (1 - 2 * dx) + 0.029,
            0,
            w * 0.068,
            0.004,
            d * 0.98,
            "#93a4c2",
            -side * slope,
          );
        }
        for (let j = -2; j <= 2; j++)
          shape(
            side * w * 0.524,
            h - rise * 0.1,
            d * 0.21 * j,
            0.031,
            0.012,
            0.01,
            wood,
          );
      }
      // Gable trim and a small recessed attic light.
      const pane = random() > 0.51 ? "#b87d49" : "#241f2a";
      shape(
        0,
        h + rise * 0.33,
        g * 1.021,
        w * 0.13,
        story * 0.34,
        0.006,
        pane,
        0,
        windows,
      );
      shape(0, h + rise * 0.33, g * 1.06, 0.004, story * 0.37, 0.006, wood);
      shape(0, h - 0.008, g * 1.015, w, 0.013, 0.009, trim);
      if (close) {
        shape(side * w * 0.46, h / 2, 0, 0.014, h, d + 0.018, wood);
        shape(0, h + rise * 0.63, g * 1.02, 0.009, rise * 0.54, 0.006, trim);
      }
      for (let j = 0; j < levels; j++) {
        const mid = 0.021 + story * (j + 0.52);
        if (j > 0)
          shape(0, mid - story * 0.52, 0, w + 0.012, 0.012, d + 0.012, wood);
        for (const sign of [-1, 1]) {
          const px = sign * w * 0.293,
            pz = g + side * 0.005,
            pw = w * 0.135,
            ph = story * 0.435;
          const lit = random() > 0.42;
          const light = lit
            ? random() > 0.5
              ? "#f6b56e"
              : "#d89054"
            : "#202034";
          shape(px, mid, pz, pw, ph, 0.005, light, 0, windows);
          shape(
            side * (w * 0.5 + 0.003),
            mid,
            sign * d * 0.24,
            0.005,
            ph,
            pw,
            random() > 0.47 ? light : "#1c202d",
            0,
            windows,
          );
          if (lit) lights.push(...locate(px, mid, pz + side * 0.009));
          if (close) {
            shape(px, mid, pz + side * 0.004, 0.003, ph, 0.004, trim);
            shape(px, mid + 0.006, pz + side * 0.004, pw, 0.003, 0.004, trim);
            shape(px, mid - ph * 0.53, pz, pw + 0.015, 0.005, 0.015, snow);
            shape(
              px + sign * pw * 0.75,
              mid,
              pz,
              pw * 0.4,
              ph,
              0.006,
              "#382831",
            );
          }
        }
      }
      shape(
        0,
        0.023 + story * 0.32,
        g * 1.032,
        w * 0.16,
        story * 0.7,
        0.01,
        trim,
      );
      if (close) {
        shape(0, story * 0.8 + 0.021, g * 1.091, w * 0.32, 0.011, 0.048, snow);
        shape(0, 0.009, g * 1.1, w * 0.27, 0.018, 0.068, stone);
        shape(
          0,
          0.073,
          g * 1.095,
          w * 0.09,
          0.009,
          0.006,
          "#ffb668",
          0,
          windows,
        );
      }
      const door = locate(0, 0, side * d * 0.59);
      pool(door[0], door[2], s * 0.54, "#fdad5e5e");
    }
    shape(0, h + rise + 0.018, 0, 0.022, 0.019, d + 0.055, snow);
    const flue = rise + h + 0.034;
    shape(-w * 0.235, flue - 0.058, -d * 0.29, 0.031, 0.119, 0.035, stone);
    shape(-w * 0.235, flue, -d * 0.29, 0.039, 0.012, 0.045, trim);
    shape(-w * 0.235, flue + 0.01, -d * 0.29, 0.04, 0.009, 0.046, snow);
    if (close) {
      // Eave brackets and strings of tiny lanterns under selected gables.
      for (const side of [-1, 1]) {
        if (random() < 0.48) {
          for (let j = -4; j <= 4; j++) {
            const dz = side * (d / 2 + 0.016);
            shape(
              j * w * 0.113,
              h - 0.012 - 0.021 * Math.cos(j * 0.355),
              dz,
              0.004,
              0.005,
              0.004,
              "#d99e57",
              0,
              windows,
            );
          }
        }
        if (levels === 2) {
          const y = 0.023 + story,
            z = side * (d / 2 + 0.022);
          shape(0, y, z, w * 0.88, 0.012, 0.05, trim);
          shape(0, y + 0.054, z + side * 0.02, w * 0.88, 0.006, 0.007, snow);
          for (let j = -4; j <= 4; j++)
            shape(
              j * 0.1 * w,
              y + 0.027,
              z + side * 0.02,
              0.005,
              0.053,
              0.005,
              wood,
            );
        }
      }
    }
    if (close && random() > 0.38) {
      // Dormer set into the visible roof slope.
      const side = x > 0 ? -1 : 1,
        dx = w * 0.33 * side,
        dy = h + rise * 0.49;
      shape(dx, dy, 0, w * 0.28, rise * 0.42, d * 0.205, wood);
      shape(
        dx + side * w * 0.147,
        dy,
        0,
        0.006,
        0.033,
        d * 0.11,
        "#dda669",
        0,
        windows,
      );
      shape(
        dx,
        dy + rise * 0.22,
        0,
        w * 0.37,
        0.012,
        d * 0.26,
        snow,
        side * -0.21,
      );
    }
  }
  for (let j = 0; j < 4; j++) {
    const middle = (lanes[j] + lanes[j + 1]) / 2;
    const n = Math.floor(middle * 12.7);
    for (let i = 0; i < n; i++) {
      const a = (tau * (i + random() * 0.24)) / n + j * 0.33;
      const r = bend(a, middle) + (random() - 0.5) * 0.29;
      const x = Math.sin(a) * r,
        z = Math.cos(a) * r;
      if (z > 0.2 && Math.abs(x) < z * 1.25 + 0.41) continue;
      if (Math.hypot(x - 0.98, z + 1.02) < 0.38) continue;
      const lane = Math.round((a * 5) / tau - 0.5);
      const heading =
        ((lane + 0.5) * tau) / 5 + 0.16 * Math.sin(r * 1.5 + lane);
      if (Math.abs(heading - a) * r < 0.185) continue;
      if (random() > 0.28)
        cottage(x, z, a + random() * 0.55 - 0.27, 0.168 + random() * 0.093);
      else pine(x, z, 0.28 + random() * 0.31);
      const gap = a + 0.24 / r;
      for (let k = 0; k < 1 + Math.floor(random() * 3); k++) {
        const distance = r + 0.16 * k - 0.12;
        pine(
          Math.sin(gap) * distance,
          Math.cos(gap) * distance,
          0.14 + random() * 0.23,
        );
      }
    }
  }
  // Bell tower with recessed belfry, cornices and a tapered slate spire.
  site(0.98, -1.02, -0.26);
  shape(0, 0.221, 0, 0.16, 0.442, 0.16, "#71646a");
  for (const y of [0.08, 0.32, 0.447, 0.479]) {
    shape(0, y, 0, 0.187, 0.018, 0.187, trim);
    shape(0, y + 0.013, 0, 0.19, 0.009, 0.19, snow);
  }
  for (const side of [-1, 1]) {
    for (const x of [-0.067, 0.067])
      shape(x, 0.228, side * 0.081, 0.013, 0.44, 0.014, stone);
    for (const x of [-0.023, 0.023])
      shape(x, 0.391, side * 0.082, 0.022, 0.068, 0.005, "#ba834c", 0, windows);
    shape(0, 0.25, side * 0.082, 0.023, 0.065, 0.005, "#211b23");
  }
  for (let i = 0; i < 8; i++) {
    const point = (a) =>
      locate(0.132 * Math.sin(a), 0.488, 0.132 * Math.cos(a));
    parts.face(
      point((i * tau) / 8),
      point(((i + 1) * tau) / 8),
      locate(0, 0.767, 0),
      null,
      i % 2 ? "#455369" : "#7989a2",
    );
  }
  shape(0, 0.77, 0, 0.005, 0.09, 0.005, "#bc9b63");
  // Moonlit clock dial on the tower facing the square.
  for (let j = 0; j < 24; j++) {
    const rim = (a) =>
      locate(0.041 * Math.cos(a), 0.231 + 0.041 * Math.sin(a), 0.084);
    parts.face(
      locate(0, 0.231, 0.084),
      rim((j * tau) / 24),
      rim(((j + 1) * tau) / 24),
      null,
      "#121828",
    );
    if (j % 2 === 0)
      shape(
        0.034 * Math.cos((j * tau) / 24),
        0.231 + 0.034 * Math.sin((j * tau) / 24),
        0.086,
        0.004,
        0.004,
        0.003,
        "#c99962",
        0,
        windows,
      );
  }
  shape(0.009, 0.238, 0.087, 0.024, 0.003, 0.002, "#ffc779", 0.66, windows);
  shape(-0.009, 0.245, 0.087, 0.033, 0.003, 0.002, "#ffc779", -0.99, windows);
  for (let i = 0; i < 14; i++) {
    const a = (i * tau) / 14;
    site(0.651 * Math.sin(a), 0.651 * Math.cos(a), a);
    shape(0, 0.031, 0, 0.004, 0.063, 0.004, trim);
    shape(0, 0.008, 0, 0.013, 0.016, 0.013, trim);
    shape(0, 0.074, 0, 0.019, 0.005, 0.019, stone);
    shape(0, 0.064, 0, 0.011, 0.017, 0.011, "#ffc47a", 0, windows);
    pool(cx, cz, 0.12, "#ffb46168");
    lights.push(cx, 0.067, cz + 0.009);
  }
  const edge = pen.createRadialGradient(0, 0, 2.4, 0, 0, 5.85);
  edge.addColorStop(0, "white");
  edge.addColorStop(1, "transparent");
  pen.globalCompositeOperation = "destination-in";
  pen.fillStyle = edge;
  pen.fillRect(-6, -6, 12, 12);
  const mesh = parts.geometry(),
    lit = windows.geometry();
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  const bulbs = new T.BufferGeometry();
  bulbs.setAttribute("position", new T.Float32BufferAttribute(lights, 3));
  return { mesh, texture, bulbs, lit };
}
export default function Village() {
  const { mesh, texture, bulbs, lit } = useMemo(build, []);
  return (
    <>
      <fogExp2 attach="fog" args={["#13162f", 0.2]} />
      <group position={[0, -0.54, 0]}>
        <hemisphereLight args={["#dbddff", "#747494", 1.28]} />
        <directionalLight
          position={[-4, 6, 1]}
          intensity={1.65}
          color="#b0c6ff"
        />
        <mesh geometry={lit}>
          <meshBasicMaterial vertexColors fog={false} color="#c5b2a2" />
        </mesh>
        <mesh geometry={mesh}>
          <meshLambertMaterial vertexColors />
        </mesh>
        <mesh renderOrder={-1} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[12, 12]} />
          <meshBasicMaterial transparent map={texture} />
        </mesh>
        <points geometry={bulbs} renderOrder={1}>
          <shaderMaterial
            transparent
            depthWrite={false}
            blending={T.AdditiveBlending}
            vertexShader={`void main(){
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 gl_PointSize=clamp(49./gl_Position.w,4.,44.);
 }`}
            fragmentShader={`void main(){
 vec2 p=gl_PointCoord-.5;
 float d=dot(p,p);
 gl_FragColor=vec4(1.,.52,.16,exp(-d*33.)*.25+.54*exp(-d*340.));
 }`}
          />
        </points>
      </group>
    </>
  );
}
