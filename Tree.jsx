import React, { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as T from "three";

const rand = Math.random,
  tau = 2 * Math.PI;
export const radius = (t) => 0.39 * t + 0.009;
export function layout(w, h) {
  const mobile = w < 760;
  return {
    x: w * (mobile ? 0.5 : 0.56),
    y: h * (mobile ? 0.515 : 0.47),
    s: Math.min(h * (mobile ? 0.55 : 0.66), w * 1.04),
  };
}

function cloud(kind) {
  const positions = [],
    colors = [],
    sizes = [];
  function dot(x, y, z, color, size, power = 1) {
    positions.push(x, y, z);
    colors.push(...new T.Color(color).multiplyScalar(power).toArray());
    sizes.push(size);
  }
  function polar(r, a, y, ...rest) {
    dot(r * Math.sin(a), y, r * Math.cos(a), ...rest);
  }
  if (kind === "tree") {
    // Layered sprays of needles along drooping boughs
    for (let i = 0; i < 960; i++) {
      const t = Math.pow(rand(), 0.73),
        a = i * 2.4,
        r = radius(t) * (0.72 + 0.32 * rand());
      const tint = ["#32f1a5", "#00cd92", "#46ffc8", "#0fbb88", "#84fbae"][
        i % 5
      ];
      for (let j = 0; j < 55; j++) {
        const f = rand(),
          d = 0.025 * t * rand();
        polar(
          r * (0.24 + 0.76 * f) + d,
          a + (rand() - 0.5) * 0.25,
          0.5 - t + 0.105 * t * (1 - f * f) + 0.034 * (rand() - 0.5),
          tint,
          1 + rand() * 3,
          0.13 + 0.55 * rand(),
        );
      }
    }
    for (let i = 0; i < 6700; i++) {
      const t = Math.sqrt(rand()),
        a = t * 4.6 * tau + 0.7;
      const spread = (rand() - 0.5) * (rand() ** 3 + 0.06);
      polar(
        radius(t) * 1.04 + 0.04 * spread,
        a + spread,
        0.5 - t + 0.027 * Math.sin(a) + spread * 0.081,
        "#ffb74e",
        1 + rand() * 3.7,
        0.45 + rand(),
      );
    }
    for (let i = 0; i < 570; i++) {
      const t = Math.sqrt(rand());
      polar(
        radius(t) * (0.88 + rand() * 0.22),
        tau * rand(),
        0.5 - t,
        i % 5 ? "#ffca60" : "#ff3528",
        rand() * 8 + 3,
        2,
      );
    }
  } else if (kind === "ground") {
    for (let i = 0; i < 5500; i++) {
      const r = 0.28 + rand() ** 1.7 * 0.54,
        a = tau * rand();
      polar(
        r + 0.02 * Math.sin(a * 3),
        a,
        -0.55 + 0.006 * rand(),
        i % 4 ? "#58c6dc" : "#ffcb76",
        1 + rand() * 2.6,
        (0.84 - r) * rand() * 1.7,
      );
    }
  } else {
    for (let i = 0; i < 2300; i++)
      dot(
        rand() * 5 - 2.5,
        rand() * 2 - 1,
        rand() * 2 - 1,
        i % 7 ? "#c9eaff" : "#ffe0a2",
        1 + rand() ** 5 * 7,
        rand() * 0.95,
      );
  }
  const g = new T.BufferGeometry();
  for (const [name, data, n] of [
    ["position", positions, 3],
    ["tint", colors, 3],
    ["diameter", sizes, 1],
  ])
    g.setAttribute(name, new T.Float32BufferAttribute(data, n));
  return new T.Points(
    g,
    new T.ShaderMaterial({
      transparent: true,
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneFactor,
      depthWrite: false,
      uniforms: { time: { value: 0 }, scale: { value: 1 } },
      vertexShader: `
   attribute vec3 tint; attribute float diameter;
   varying vec3 v;uniform float time,scale;
   void main(){
    vec3 p=position;
    ${kind === "snow" ? "p.y=mod(p.y+1.-time*.009*diameter,2.)-1.;p.x+=.03*sin(time*.4+p.z*20.);" : ""}
    vec4 mv=modelViewMatrix*vec4(p,1.);
    v=tint*(.78+.22*sin(time*2.+position.x*1234.));
    ${kind === "tree" ? "v*=.64+.36*smoothstep(-.08,.08,(mv.z+1000.)/500.);" : ""}
    gl_Position=projectionMatrix*mv;
    gl_PointSize=max(1.4,diameter*scale)*3.4;
   }`,
      fragmentShader: `
   varying vec3 v;
   void main(){
    float r=length(gl_PointCoord-.5)*2.;
    gl_FragColor=vec4(v*(exp(-r*r*39.)+.16*exp(-r*r*4.8)),0.);
   }`,
    }),
  );
}

export default function Tree({ state, items, snow, rotate }) {
  const ref = useRef();
  const [tree, ground, flakes] = useMemo(
    () => ["tree", "ground", "snow"].map(cloud),
    [],
  );
  useFrame(({ size, gl, clock }, dt) => {
    const { width: w, height: h } = size,
      { x, y, s } = layout(w, h),
      k = s * state.zoom;
    if (rotate && !state.busy) state.angle += Math.min(dt, 0.05) * 0.105;
    ref.current.position.set(x - w / 2, h / 2 - y, 0);
    ref.current.scale.setScalar(k);
    tree.rotation.y = state.angle;
    ground.rotation.y = -clock.elapsedTime * 0.045;
    flakes.scale.setScalar(h);
    for (const p of [tree, ground, flakes]) {
      p.material.uniforms.scale.value =
        gl.getPixelRatio() * (p === flakes ? 0.83 : Math.max(0.66, k / 560));
      if (p !== flakes || snow) p.material.uniforms.time.value += dt;
    }
    const star = document.getElementById("star");
    star.style.transform =
      "translate(" + x + "px," + (y - k * 0.53) + "px) scale(" + k / 540 + ")";
    for (const o of items) {
      const el = document.getElementById(o.id);
      if (!el) continue;
      const a = o.a + state.angle,
        z = Math.cos(a),
        r = radius(o.t) * 1.01;
      el.style.transform =
        "translate(" +
        (x + k * r * Math.sin(a)) +
        "px," +
        (y + k * (o.t - 0.5 + 0.085 * r * z)) +
        "px) scale(" +
        Math.max(0.65, k / 590) * (0.92 + 0.14 * z) +
        ")";
      el.style.opacity = z < -0.24 ? 0.09 : 1;
      el.style.pointerEvents = z < -0.24 ? "none" : "auto";
    }
  });
  return (
    <>
      <primitive object={flakes} visible={snow} />
      <group ref={ref} rotation={[-0.085, 0, 0]}>
        <primitive object={tree} />
        <primitive object={ground} />
      </group>
    </>
  );
}
