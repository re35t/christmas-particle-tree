import Village from "./Village";
import React, { useEffect, useMemo, useRef } from "react";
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
    s: Math.min(h * (mobile ? 0.54 : 0.605), w * 0.96),
  };
}

// Intersect the pointer ray with the same conical surface used by the ornaments.
export function attachment(camera, x, y) {
  if (!camera) return;
  const ray = new T.Raycaster();
  ray.setFromCamera(
    new T.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2),
    camera,
  );
  const { origin: p, direction: d } = ray.ray;
  const base = radius(0.5 - p.y) * 1.01,
    slope = -0.39 * 1.01 * d.y;
  const a = d.x * d.x + d.z * d.z - slope * slope;
  const b = p.x * d.x + p.z * d.z - base * slope;
  const c = p.x * p.x + p.z * p.z - base * base;
  if (b * b < a * c) return;
  const hit = ray.ray.at((-b - Math.sqrt(b * b - a * c)) / a, new T.Vector3());
  const t = 0.5 - hit.y;
  if (t > 0.04 && t < 1) return { t, a: Math.atan2(hit.x, hit.z) };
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
      depthTest: kind !== "snow",
      depthWrite: false,
      uniforms: {
        aspect: { value: 1 },
        reveal: { value: 0 },
        time: { value: 0 },
        scale: { value: 1 },
      },
      vertexShader: `
   attribute vec3 tint; attribute float diameter;
   varying vec3 v; varying float crystal,phase;uniform float time,scale,reveal,aspect;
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
    ${kind === "tree" ? "v*=(1.-.31*smoothstep(.33,.5,p.y))*light*(.25+1.24*smoothstep(-.043,.06,mv.z+length(cameraPosition)))*(1.+.45*(1.-light));" : ""}
    ${kind === "ground" ? "v*=smoothstep(0.,.21,reveal);" : ""}
    gl_Position=projectionMatrix*mv;
    ${kind === "snow" ? "gl_Position=vec4(2.*p.x/aspect,2.*p.y,0.,1.);v*=1.-.92*smoothstep(.68,.85,gl_Position.y);" : ""}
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
      vec3 c=v*(ice*.57+.16*exp(-3.*r*r));
      gl_FragColor=vec4(c,min(1.,max(c.r,max(c.g,c.b))));
      return;
    }`
        : ""
    }
    vec3 c=v*(exp(-r*r*25.)+.19*exp(-r*r*3.1));
    gl_FragColor=vec4(c,min(1.,max(c.r,max(c.g,c.b))));
   }`,
    }),
  );
}

export default function Tree({ state, items, snow, rotate }) {
  const anchor = useMemo(() => new T.Vector3(), []);
  const [tree, ground, flakes] = useMemo(
    () => ["tree", "ground", "snow"].map(cloud),
    [],
  );
  const domRef = useRef(null);
  const orbRef = useRef(new Map());
  useEffect(() => {
    const map = new Map();
    for (const o of items) {
      const el = document.getElementById(o.id);
      if (el) map.set(o.id, el);
    }
    orbRef.current = map;
  }, [items]);
  useFrame(({ size, gl, clock, camera, scene }, dt) => {
    const dom = (domRef.current ??= {
      horizon: document.querySelector(".horizon"),
      veil: document.querySelector(".veil"),
      shade: document.getElementById("shade"),
      star: document.getElementById("star"),
      em: document.querySelector("aside em"),
      small: document.querySelector("aside small"),
      span: document.querySelector("aside span"),
      b: document.querySelector("aside b"),
      footer: document.querySelector("footer"),
    });
    state.zoom = T.MathUtils.damp(state.zoom, state.target, 12, dt);
    const now = performance.now();
    state.start ??= now;
    const duration = 7.6;
    const t = state.finished
      ? duration
      : Math.min(duration, (now - state.start) / 1000);
    const smooth = (from, to) => T.MathUtils.smoothstep(t, from, to);
    const { width: w, height: h } = size,
      target = layout(w, h);
    const retreat = smooth(0, 3.18),
      travel = smooth(3.02, 7.35);
    const x = T.MathUtils.lerp(w * 0.5, target.x, travel);
    const y = T.MathUtils.lerp(h * 0.49, target.y, travel);
    // A descending arc: continue losing altitude through the widest shot.
    const focal = h / (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)));
    const endDistance = focal / target.s;
    const distance =
      T.MathUtils.lerp(
        2.78 + retreat * Math.max(2.45, endDistance - 1.32),
        endDistance,
        travel,
      ) / state.zoom;
    const altitude =
      T.MathUtils.lerp(
        2.69 - 1.05 * smooth(0, 4.4),
        endDistance * 0.085,
        travel,
      ) / state.zoom;
    const reach = Math.sqrt(distance ** 2 - altitude ** 2);
    const yaw = -0.91 * (1 - smooth(-0.5, 6.65));
    camera.position.set(reach * Math.sin(yaw), altitude, reach * Math.cos(yaw));
    camera.lookAt(0, 0, 0);
    scene.fog.density = (0.106 + 0.25 * travel) * state.zoom;
    camera.setViewOffset(w, h, w / 2 - x, h / 2 - y, w, h);
    camera.updateMatrixWorld();
    state.camera = camera;
    const k = focal / distance;
    tree.material.uniforms.reveal.value = 0.43 + 0.57 * smooth(0.25, 4.88);
    ground.material.uniforms.reveal.value = tree.material.uniforms.reveal.value;
    if (rotate && !state.busy && !(state.pause > now))
      state.angle += Math.min(dt, 0.1) * 0.09;
    const angle = state.angle;
    if (!state.settled || t < duration) {
      dom.horizon.style.transform = "scale(" + (1 + travel * 0.09) + ")";
      dom.veil.style.opacity = smooth(3.1, 6.2);
      dom.shade.style.opacity = smooth(3.35, 6.4);
      dom.em.style.opacity = smooth(4.3, 5.3);
      dom.small.style.opacity = smooth(6.35, 7.45);
      dom.footer.style.opacity = smooth(6.19, 7.15);
      dom.footer.inert = t < 6.38;
      for (const [el, progress] of [
        [dom.span, smooth(4.27, 6.21)],
        [dom.b, smooth(5.26, 7.02)],
      ]) {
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
      state.settled = t === duration;
    }

    tree.rotation.y = angle;
    ground.rotation.y = -clock.elapsedTime * 0.045;
    flakes.material.uniforms.aspect.value = w / h;
    for (const p of [tree, ground, flakes]) {
      p.material.uniforms.scale.value =
        gl.getPixelRatio() *
        (p === flakes ? (w < 700 ? 0.66 : 0.89) : Math.max(0.43, k / 459));
      if (p !== flakes || snow) p.material.uniforms.time.value += dt;
    }
    dom.shade.style.transform =
      "translate(" + x + "px," + y + "px) scale(" + k / 500 + ")";
    const star = dom.star;
    anchor.set(0, 0.53, 0).project(camera);
    star.style.opacity = smooth(4.04, 4.8);
    star.style.transform =
      "translate(" +
      x +
      "px," +
      ((1 - anchor.y) * h) / 2 +
      "px) scale(" +
      (k / 490) * (1 + Math.exp(-(((t - 4.89) * 4) ** 2)) * 0.85) +
      ")";
    const orbs = orbRef.current;
    for (const o of items) {
      let el = orbs.get(o.id);
      if (!el) {
        el = document.getElementById(o.id);
        if (!el) continue;
        orbs.set(o.id, el);
      }
      const a = o.a + angle,
        z = Math.cos(a - yaw),
        r = radius(o.t) * 1.01;
      anchor.set(r * Math.sin(a), 0.5 - o.t, r * Math.cos(a)).project(camera);
      el.style.transform =
        "translate(" +
        ((1 + anchor.x) * w) / 2 +
        "px," +
        ((1 - anchor.y) * h) / 2 +
        "px) scale(" +
        Math.max(0.69, k / 625) * (0.92 + 0.14 * z) +
        ")";
      el.style.opacity =
        smooth(5.4 - o.t, 6.5 - o.t) * Math.max(0, Math.min(1, (z + 0.24) * 3));
      el.style.pointerEvents = t < 7.25 || z < -0.24 ? "none" : "auto";
    }
  });
  return (
    <>
      <Village />
      <primitive
        object={flakes}
        visible={snow}
        frustumCulled={false}
        renderOrder={5}
      />
      <group>
        <primitive object={tree} />
        <primitive object={ground} />
      </group>
    </>
  );
}
