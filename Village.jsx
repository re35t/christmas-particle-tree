import React, { useMemo } from "react";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Static geometry is batched by material. The light pools and tracks share one map.
function build() {
  let seed = 2424;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1536;
  const pen = canvas.getContext("2d");
  pen.translate(768, 768);
  pen.scale(128, 128);
  pen.fillStyle = "#1b2546";
  pen.fillRect(-6, -6, 12, 12);
  function pool(x, z, r, color) {
    const g = pen.createRadialGradient(x, z, 0, x, z, r);
    g.addColorStop(0, color);
    g.addColorStop(1, color.slice(0, 7) + "00");
    pen.fillStyle = g;
    pen.fillRect(x - r, z - r, 2 * r, 2 * r);
  }
  pool(0, 0, 2.7, "#202748");
  for (let i = 0; i < 20000; i++) {
    pen.fillStyle = i % 2 ? "#ffffff18" : "#03092826";
    pen.fillRect(random() * 10 - 5, random() * 10 - 5, 0.009, 0.009);
  }
  for (let r of [0.55, 0.58, 0.75, 1.41, 2.17, 3.1]) {
    pen.beginPath();
    pen.arc(0, 0, r, 0, Math.PI * 2);
    pen.strokeStyle = r < 0.6 ? "#d4b08280" : "#12132a65";
    pen.lineWidth = r < 0.6 ? 0.005 : 0.045;
    pen.stroke();
  }
  const parts = [],
    lights = [],
    windows = [];
  const box = new T.BoxGeometry(),
    cone = new T.ConeGeometry(0.5, 1, 8);
  let cx = 0,
    cz = 0,
    angle = 0;
  function locate(x, y, z) {
    return new T.Vector3(x, y, z)
      .applyAxisAngle(new T.Vector3(0, 1, 0), angle)
      .add(new T.Vector3(cx, 0, cz));
  }
  function shape(x, y, z, w, h, d, hex, slope = 0, geometry = box) {
    const g = geometry.clone().scale(w, h, d).rotateZ(slope).rotateY(angle);
    const p = locate(x, y, z);
    g.translate(p.x, p.y, p.z);
    const tint = new T.Color(hex),
      arr = new Float32Array(g.attributes.position.count * 3);
    for (let j = 0; j < arr.length; j += 3) tint.toArray(arr, j);
    g.setAttribute("color", new T.BufferAttribute(arr, 3));
    (hex === "#ffe39b" || hex === "#ffdb80" || hex === "#ffefac"
      ? windows
      : parts
    ).push(g);
  }
  function pine(x, z, h) {
    cx = x;
    cz = z;
    angle = 0;
    pool(x, z, h * 0.55, "#06091bcc");
    for (let j = 0; j < 3; j++) {
      const y = h * (0.29 + j * 0.22),
        w = h * (0.48 - j * 0.092);
      shape(0, y, 0, w, h * 0.54, w, "#0c1830", 0, cone);
      shape(
        0,
        y + 0.06 * h,
        0,
        w * 0.87,
        h * 0.46,
        w * 0.87,
        "#44597d",
        0,
        cone,
      );
    }
  }
  function cottage(x, z, a, s) {
    cx = x;
    cz = z;
    angle = a;
    const w = s * 0.94,
      d = s * 1.2,
      h = s * (0.5 + random() * 0.27);
    pool(x, z, s * 1.1, "#06081ec0");
    shape(0, h / 2, 0, w, h, d, random() < 0.5 ? "#4d3040" : "#303653");
    shape(0, h, 0, w * 0.7, w * 0.7, d, 0x342838, Math.PI / 4);
    for (const side of [-1, 1]) {
      shape(
        side * w * 0.275,
        h + w * 0.255,
        0,
        w * 0.83,
        w * 0.086,
        d * 1.13,
        "#7484a9",
        (-side * Math.PI) / 4,
      );
      shape(
        side * w * 0.275,
        h + w * 0.195,
        0,
        w * 0.83,
        w * 0.055,
        d * 1.12,
        "#26182a",
        (-side * Math.PI) / 4,
      );
      for (const i of [-1, 1]) {
        const lit = random() > 0.16 ? "#ffe39b" : "#b15a32";
        shape(
          i * w * 0.29,
          h * 0.53,
          side * d * 0.505,
          w * 0.14,
          h * 0.38,
          s * 0.022,
          lit,
        );
        shape(
          side * w * 0.505,
          h * 0.53,
          i * d * 0.25,
          s * 0.022,
          h * 0.38,
          w * 0.16,
          lit,
        );
      }
      shape(
        0,
        h * 1.21,
        side * d * 0.508,
        w * 0.13,
        w * 0.15,
        s * 0.025,
        "#ffdb80",
      );
      const door = locate(0, 0, side * d * 0.59);
      pool(door.x, door.z, s * 0.74, "#ff9849c9");
      lights.push(door.x, h * 0.53, door.z);
      const attic = locate(0, h * 1.21, side * d * 0.52);
      lights.push(attic.x, attic.y, attic.z);
    }
    shape(
      -s * 0.21,
      h + s * 0.38,
      -d * 0.26,
      s * 0.13,
      s * 0.49,
      s * 0.15,
      "#342637",
    );
    shape(
      -s * 0.21,
      h + s * 0.63,
      -d * 0.26,
      s * 0.16,
      s * 0.04,
      s * 0.17,
      "#95a8cc",
    );
  }
  for (const r of [1.08, 1.86, 2.81, 3.95]) {
    const n = Math.floor(r * 11);
    for (let i = 0; i < n; i++) {
      const a = (i * Math.PI * 2) / n + r * 0.4,
        x = Math.sin(a) * r,
        z = Math.cos(a) * r;
      if (z > 0.36 && Math.abs(x) < z * 0.9 + 0.43) continue;
      if (random() < 0.75)
        cottage(x, z, a + random() * 0.5 - 0.24, 0.17 + random() * 0.082);
      else pine(x, z, 0.28 + random() * 0.26);
      if (random() > 0.27)
        pine(
          Math.sin(a + 0.25 / r) * r,
          Math.cos(a + 0.25 / r) * r,
          0.14 + random() * 0.23,
        );
    }
  }
  cx = 0.89;
  cz = -1.16;
  angle = -0.28;
  shape(0, 0.24, 0, 0.145, 0.48, 0.145, "#584459");
  shape(0, 0.47, 0, 0.18, 0.033, 0.18, "#8ea0c9");
  shape(0, 0.62, 0, 0.24, 0.32, 0.24, "#4c5779", 0, cone);
  shape(0, 0.8, 0, 0.009, 0.09, 0.009, "#ffdb80");
  for (const side of [-1, 1]) {
    shape(0, 0.399, side * 0.074, 0.036, 0.075, 0.005, "#ffdb80");
    shape(side * 0.074, 0.399, 0, 0.005, 0.075, 0.036, "#ffdb80");
  }
  lights.push(cx, 0.82, cz);
  for (let i = 0; i < 22; i++) {
    const a = (i * Math.PI) / 11;
    cx = 0.66 * Math.sin(a);
    cz = 0.66 * Math.cos(a);
    shape(0, 0.032, 0, 0.009, 0.063, 0.009, "#251b31");
    shape(0, 0.089, 0, 0.038, 0.023, 0.038, "#241827", 0, cone);
    shape(0, 0.069, 0, 0.019, 0.026, 0.019, "#ffefac");
    pool(cx, cz, 0.089, "#ffaf5277");
    lights.push(cx, 0.094, cz);
  }
  const edge = pen.createRadialGradient(0, 0, 2.4, 0, 0, 5.85);
  edge.addColorStop(0, "white");
  edge.addColorStop(1, "transparent");
  pen.globalCompositeOperation = "destination-in";
  pen.fillStyle = edge;
  pen.fillRect(-6, -6, 12, 12);
  const mesh = mergeGeometries(parts),
    lit = mergeGeometries(windows);
  parts.concat(windows).forEach((p) => p.dispose());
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
          intensity={2.18}
          color="#b0c6ff"
        />
        <mesh geometry={lit}>
          <meshBasicMaterial vertexColors fog={false} color="#fbb883" />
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
 gl_PointSize=clamp(76./gl_Position.w,4.,44.);
 }`}
            fragmentShader={`void main(){
 vec2 p=gl_PointCoord-.5;
 float d=dot(p,p);
 gl_FragColor=vec4(1.,.52,.16,exp(-d*33.)*.54+exp(-d*340.));
 }`}
          />
        </points>
      </group>
    </>
  );
}
