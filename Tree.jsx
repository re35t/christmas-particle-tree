import React, { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as T from "three";

const rand = Math.random,
  tau = 2 * Math.PI;
export const radius = (t) => 0.39 * t + 0.009;
export function layout(w, h) {
  const mobile = w < 760;
  return {
    x: w * (mobile ? 0.5 : 0.61),
    y: h * (mobile ? 0.505 : 0.46),
    s: Math.min(h * (mobile ? 0.54 : 0.635), w * 0.96),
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
    // Curved sprays curl away from the trunk in descending tiers.
    for (let tier = 0; tier < 12; tier++) {
      const h = (tier + 1) / 12;
      for (let j = 0; j < 25; j++) {
        const angle = (j * tau) / 25 + tier * 2.4;
        const length = radius(h) * (0.78 + 0.32 * rand());
        const shade = rand();
        for (let i = 0; i < 58; i++) {
          const f = Math.sqrt(rand()),
            bend = f * f;
          const a = angle + 0.65 * bend + 0.12 * rand();
          const t =
            h -
            (0.1 + 0.09 * h) * (1 - f) +
            0.032 * Math.sin(f * 5) +
            0.035 * Math.sin(angle * 3) * f +
            0.023 * rand();
          polar(
            f * length,
            a,
            0.5 - t,
            shade < 0.22 ? "#ffbbaa" : shade < 0.48 ? "#bfa8ff" : "#85caff",
            0.6 + rand() * 2.5,
            (0.31 + rand() * 1.23) * f,
          );
        }
      }
    }
    for (let i = 0; i < 2000; i++) {
      const t = rand() ** 1.65;
      polar(
        radius(t) * (0.42 + 0.52 * rand()),
        t * 30 + rand() * 5,
        0.5 - t,
        "#b4caff",
        1 + rand() * 2,
        0.4,
      );
    }
    for (let i = 0; i < 3550; i++) {
      const t = Math.sqrt(rand()),
        a = t * 3.7 * tau + 0.6;
      const drift = (rand() - 0.5) * (0.02 + rand() ** 4 * 0.24);
      polar(
        radius(t) * 1.12 + drift * 0.19,
        a,
        0.5 - t + 0.03 * Math.sin(a) + drift * 0.48,
        "#ffbe80",
        1 + rand() * 2.6,
        0.45 + rand(),
      );
    }
    for (let i = 0; i < 340; i++) {
      const t = Math.sqrt(rand());
      polar(
        radius(t) * (0.76 + rand() * 0.48),
        tau * rand(),
        0.5 - t,
        "#ffc797",
        rand() * 7 + 2,
        1.8,
      );
    }
  } else if (kind === "ground") {
    for (let i = 0; i < 1900; i++) {
      const r = 0.16 + rand() ** 1.5 * 0.66,
        a = tau * rand();
      polar(
        r + 0.02 * Math.sin(a * 3),
        a,
        -0.51 + 0.006 * rand(),
        i % 4 ? "#ab98ff" : "#ffcb76",
        1 + rand() * 2.6,
        (0.84 - r) * rand() * 1.7,
      );
    }
  } else {
    for (let i = 0; i < 640; i++)
      dot(
        rand() * 5 - 2.5,
        rand() * 2 - 1,
        rand() * 2 - 1,
        i % 7 ? "#c9eaff" : "#ffe0a2",
        i % 50 === 0 ? 11 + rand() * 3 : 1 + rand() ** 5 * 7,
        rand() * 1.3,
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
      uniforms: {
        reveal: { value: 0 },
        time: { value: 0 },
        scale: { value: 1 },
      },
      vertexShader: `
   attribute vec3 tint; attribute float diameter;
   varying vec3 v; varying float crystal,phase;uniform float time,scale,reveal;
   void main(){
    crystal=step(11.,diameter);phase=time*.5+position.z*33.;vec3 p=position;
    ${kind === "snow" ? "p.y=mod(p.y+1.-time*.008*diameter,2.)-1.;p.x+=.03*sin(time*.4+p.z*20.);" : ""}
    float light=1.;
    ${
      kind === "tree"
        ? `
    if(reveal<1.){
    float spark=sin(position.x*347.+position.z*145.);
    light=smoothstep(-.29,.16,reveal*1.45-.71-p.y+.12*spark);
    p.y+=.105*(1.-light)*spark;
    float spin=(1.-light)*1.8;
    p.xz=mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*p.xz*(1.+spin*.39);
    p.y+=.036*spin;
    }
    `
        : ""
    }
    vec4 mv=modelViewMatrix*vec4(p,1.);
    v=tint*(.78+.22*sin(time*2.+position.x*1234.));
    ${kind === "tree" ? "v*=light*(.25+1.24*smoothstep(-.045,.056,(mv.z+1000.)/500.))*(1.+.45*(1.-light));" : ""}
    ${kind === "ground" ? "v*=smoothstep(0.,.21,reveal);" : ""}
    gl_Position=projectionMatrix*mv;
    ${kind === "snow" ? "v*=1.-.92*smoothstep(.68,.85,gl_Position.y);" : ""}
    gl_PointSize=max(1.4,diameter*scale)*2.65;
   }`,
      fragmentShader: `
   varying vec3 v; varying float crystal,phase;
   void main(){
    float r=length(gl_PointCoord-.5)*2.;
    ${
      kind === "snow"
        ? `if(crystal>.5){
      vec2 uv=(gl_PointCoord-.5)*2.;
      float a=mod(atan(uv.y,uv.x)+phase,1.0472)-.5236;
      vec2 q=vec2(cos(a),abs(sin(a)))*r;
      float arm=min(q.y,abs(q.y-abs(q.x-.48))+.7*max(0.,.48-q.x));
      float ice=(1.-smoothstep(.028,.094,arm))*(1.-smoothstep(.66,.94,r));
      gl_FragColor=vec4(v*(ice*.57+.16*exp(-3.*r*r)),0.);
      return;
    }`
        : ""
    }
    gl_FragColor=vec4(v*(exp(-r*r*25.)+.19*exp(-r*r*3.1)),0.);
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
    state.zoom = T.MathUtils.damp(state.zoom, state.target, 12, dt);
    const now = performance.now();
    state.start ??= now;
    const t = state.finished ? 5 : Math.min(5, (now - state.start) / 1000);
    const smooth = (from, to) => T.MathUtils.smoothstep(t, from, to);
    const travel = smooth(0, 4.5);
    const { width: w, height: h } = size,
      target = layout(w, h);
    const x = T.MathUtils.lerp(w * 0.5, target.x, travel);
    const y = T.MathUtils.lerp(h * 0.63, target.y, travel);
    const k = target.s * state.zoom * (0.32 + 0.68 * travel);
    tree.material.uniforms.reveal.value = smooth(0, 3.12);
    ground.material.uniforms.reveal.value = tree.material.uniforms.reveal.value;
    if (rotate && !state.busy && !(state.pause > now))
      state.angle += Math.min(dt, 0.1) * 0.09;
    const angle = state.angle - (1 - travel) * 1.35;
    if (!state.settled || t < 5) {
      const horizon = document.querySelector(".horizon");
      horizon.style.transform = "scale(" + (1 + travel * 0.09) + ")";
      const opacity = (selector, value) =>
        (document.querySelector(selector).style.opacity = value);
      opacity("#shade", smooth(0.3, 2.9));
      opacity("aside em", smooth(1.8, 2.6));
      opacity("aside small", smooth(3.5, 4.65));
      opacity("footer", smooth(3.06, 3.95));
      document.querySelector("footer").inert = t < 3.15;
      for (const [selector, progress] of [
        ["aside span", smooth(1.48, 3.32)],
        ["aside b", smooth(2.3, 3.97)],
      ]) {
        const el = document.querySelector(selector);
        el.style.maskImage =
          progress === 1
            ? "none"
            : "linear-gradient(100deg,black " +
              (progress * 135 - 35) +
              "%,transparent " +
              progress * 135 +
              "%)";
        el.style.transform = "translateY(" + (1 - progress) * 13 + "px)";
      }
      state.settled = t === 5;
    }

    ref.current.position.set(x - w / 2, h / 2 - y, 0);
    ref.current.scale.setScalar(k);
    tree.rotation.y = angle;
    ground.rotation.y = -clock.elapsedTime * 0.045;
    flakes.scale.setScalar(h);
    for (const p of [tree, ground, flakes]) {
      p.material.uniforms.scale.value =
        gl.getPixelRatio() *
        (p === flakes ? (w < 700 ? 0.66 : 0.89) : Math.max(0.43, k / 463));
      if (p !== flakes || snow) p.material.uniforms.time.value += dt;
    }
    document.getElementById("shade").style.transform =
      "translate(" + x + "px," + y + "px) scale(" + k / 500 + ")";
    const star = document.getElementById("star");
    star.style.opacity = smooth(2.44, 3.03);
    star.style.transform =
      "translate(" +
      x +
      "px," +
      (y - k * 0.53) +
      "px) scale(" +
      (k / 490) * (1 + Math.exp(-(((t - 3.13) * 4) ** 2)) * 0.85) +
      ")";
    for (const o of items) {
      const el = document.getElementById(o.id);
      if (!el) continue;
      const a = o.a + angle,
        z = Math.cos(a),
        r = radius(o.t) * 1.01;
      el.style.transform =
        "translate(" +
        (x + k * r * Math.sin(a)) +
        "px," +
        (y + k * (o.t - 0.5 + 0.085 * r * z)) +
        "px) scale(" +
        Math.max(0.69, k / 625) * (0.92 + 0.14 * z) +
        ")";
      el.style.opacity =
        smooth(3 - o.t, 3.7 - o.t) * Math.max(0, Math.min(1, (z + 0.24) * 3));
      el.style.pointerEvents = t < 3.6 || z < -0.24 ? "none" : "auto";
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
