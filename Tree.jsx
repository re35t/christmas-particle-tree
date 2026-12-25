import Village from "./Village";
import React, { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as T from "three";

const rand = Math.random,
  tau = 2 * Math.PI;
const OPEN_DURATION = 10.2;
const END_FOV = 34;

// Ken Perlin quintic smootherstep (C2-continuous, zero acceleration kinks).
function smootherstep(x, a, b) {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * u * (u * (u * 6 - 15) + 10);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function applyRevealWipe(el, progress, shiftPx) {
  if (!el) return;
  el.style.maskImage =
    progress >= 1
      ? "none"
      : "linear-gradient(100deg,black " +
        (progress * 135 - 35) +
        "%,transparent " +
        progress * 135 +
        "%)";
  el.style.transform = "translateY(" + (1 - progress) * shiftPx + "px)";
}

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
    sizes = [],
    flows = [];
  function dot(x, y, z, color, size, power = 1, flowHeight = -1, flowDrift = 0) {
    positions.push(x, y, z);
    colors.push(...new T.Color(color).multiplyScalar(power).toArray());
    sizes.push(size);
    flows.push(flowHeight, flowDrift);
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
        t,
        drift,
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
    ["flow", flows, 2],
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
        flowTime: { value: 0 },
        scale: { value: 1 },
      },
      vertexShader: `
   attribute vec3 tint; attribute float diameter; attribute vec2 flow;
   varying vec3 v; varying float crystal,phase;uniform float time,scale,reveal,aspect,flowTime;
   void main(){
    crystal=step(11.,diameter);phase=time*.5+position.z*33.;vec3 p=position;
    ${kind === "snow" ? "p.y=mod(p.y+1.-time*.008*diameter,2.)-1.;p.x+=.03*sin(time*.4+p.z*20.);" : ""}
    float light=1.,flowFade=1.;
    ${
      kind === "tree"
        ? `
    // Subtle independent star-dust motion. Keep the silhouette and the
    // original rotating tree; each point drifts around its own rest position.
    if(flowTime>0.){
      float strength=smoothstep(0.,2.4,flowTime);
      float localPhase=position.x*37.+position.z*29.+position.y*11.;
      if(flow.x>=0.){
        // Bounded drift along the original golden helix, not a full-height wrap.
        float h=clamp(flow.x+.006*strength*sin(flowTime*.58+localPhase),0.,1.);
        float a=h*3.7*6.2831853+.6;
        float r=(.39*h+.009)*1.12+flow.y*.19;
        p=vec3(r*sin(a),.5-h+.03*sin(a)+flow.y*.48,r*cos(a));
        p.y+=.007*strength*sin(flowTime*.76+localPhase*1.17);
        flowFade=1.+.06*strength*sin(a*2.4-flowTime*.55+localPhase*.2);
      }else{
        float h=clamp(.5-position.y,0.,1.);
        float wave=sin(h*11.-flowTime*.6+position.x*10.+position.z*7.);
        float curl=.055*strength*wave;
        float pulse=sin(flowTime*.48+localPhase);
        float bob=sin(flowTime*.76+localPhase*1.3)+.35*sin(flowTime*.37+localPhase*.71);
        p.xz=mat2(cos(curl),sin(curl),-sin(curl),cos(curl))*p.xz;
        p.xz*=1.+.025*strength*pulse;
        p.y+=.010*strength*bob*(.45+.55*h);
        flowFade=1.+.07*strength*wave;
      }
    }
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
    v=tint*(.78+.22*sin(time*2.+position.x*1234.))*flowFade;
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
  const reducedMotion = useMemo(() => matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  const [tree, ground, flakes] = useMemo(
    () => ["tree", "ground", "snow"].map(cloud),
    [],
  );
  const clouds = useMemo(() => [tree, ground, flakes], [tree, ground, flakes]);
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
      header: document.querySelector("header"),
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
    const duration = OPEN_DURATION;
    const t = state.finished
      ? duration
      : Math.min(duration, (now - state.start) / 1000);
    const { width: w, height: h } = size,
      target = layout(w, h);

    // Anchor endDistance to the settled 34° lens so FOV breathing never shifts final framing.
    const endFocal = h / (2 * Math.tan(T.MathUtils.degToRad(END_FOV / 2)));
    const endDistance = endFocal / target.s;
    const startDist = Math.max(10.6, endDistance + 6.0, endDistance * 2.2);
    const startAlt = Math.min(
      Math.max(6.8, endDistance * 1.45),
      startDist * 0.645,
    );

    // Act I (0.0s – 1.85s): High-altitude establishing pause & gentle drift.
    const pauseDrift = smootherstep(t, 0.0, 2.2);
    const driftDist = startDist - 0.4 * pauseDrift;
    const driftAlt = startAlt - 0.22 * pauseDrift;
    const driftYaw = lerp(-1.28, -1.18, pauseDrift);

    // Act II (1.85s – 6.4s) & Act III (6.4s – 9.6s): Sweeping crane dive & hero settle.
    const dive = smootherstep(t, 1.55, 9.55);
    const arcLift = dive > 0 && dive < 1 ? Math.sin(dive * Math.PI) : 0;
    const distance = lerp(driftDist, endDistance, dive) / state.zoom;
    const altitude =
      (lerp(driftAlt, endDistance * 0.085, dive) + 0.85 * arcLift) / state.zoom;
    const reach = Math.sqrt(Math.max(0, distance * distance - altitude * altitude));
    const yaw = lerp(driftYaw, 0, dive);

    // Cinema lens breathing: telephoto 30° -> ~35.15° mid-dive -> settled 34°.
    const fovT = smootherstep(t, 1.7, 9.3);
    const fovArc = fovT > 0 && fovT < 1 ? Math.sin(fovT * Math.PI) : 0;
    const nextFov = lerp(30, END_FOV, fovT) + 2.85 * fovArc;
    if (Math.abs(camera.fov - nextFov) > 1e-4) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }

    const lookAtY = lerp(-0.32, 0, smootherstep(t, 2.1, 8.8)) - 0.04 * arcLift;
    camera.position.set(reach * Math.sin(yaw), altitude, reach * Math.cos(yaw));
    camera.lookAt(0, lookAtY, 0);

    // Light aerial fog in Act I deepens smoothly into the intimate hero backdrop.
    scene.fog.density = (0.052 + 0.304 * smootherstep(t, 3.8, 9.2)) * state.zoom;

    const viewT = smootherstep(t, 4.8, 9.5);
    const x = lerp(w * 0.5, target.x, viewT);
    const y = lerp(h * 0.5, target.y, viewT);
    camera.setViewOffset(w, h, w / 2 - x, h / 2 - y, w, h);
    camera.updateMatrixWorld();
    state.camera = camera;

    const currentFocal =
      h / (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)));
    const k = currentFocal / distance;

    // Tree awakens from a warm ember heart; ground magic ring precedes the crane dive.
    tree.material.uniforms.reveal.value =
      0.1 +
      0.06 * smootherstep(t, 0.0, 1.85) +
      0.84 * smootherstep(t, 1.85, 7.2);
    ground.material.uniforms.reveal.value =
      0.15 + 0.85 * smootherstep(t, 0.5, 4.0);

    if (rotate && !state.busy && !(state.pause > now))
      state.angle += Math.min(dt, 0.1) * 0.09;
    const angle = state.angle;
    if (!state.settled || t < duration) {
      if (dom.header)
        dom.header.style.opacity = 0.25 + 0.75 * smootherstep(t, 0.5, 1.8);
      if (dom.horizon) {
        const hp = smootherstep(t, 1.8, 9.5);
        dom.horizon.style.transform =
          "translateY(" + (1 - hp) * 1.8 + "%) scale(" + (1 + hp * 0.085) + ")";
      }
      if (dom.veil) dom.veil.style.opacity = smootherstep(t, 5.4, 8.8);
      if (dom.shade) dom.shade.style.opacity = smootherstep(t, 5.6, 8.9);
      if (dom.em) {
        const emP = smootherstep(t, 6.9, 8.1);
        dom.em.style.opacity = emP;
        dom.em.style.transform = "translateY(" + (1 - emP) * 8 + "px)";
      }
      applyRevealWipe(dom.span, smootherstep(t, 7.2, 8.9), 14);
      applyRevealWipe(dom.b, smootherstep(t, 7.9, 9.5), 14);
      if (dom.small) {
        const smallP = smootherstep(t, 8.8, 10.0);
        dom.small.style.opacity = smallP;
        dom.small.style.transform = "translateY(" + (1 - smallP) * 6 + "px)";
      }
      if (dom.footer) {
        const footerP = smootherstep(t, 8.6, 9.9);
        dom.footer.style.opacity = footerP;
        dom.footer.style.transform = "translateY(" + (1 - footerP) * 14 + "px)";
        dom.footer.inert = t < 8.9;
      }
      state.settled = t === duration;
    }

    // Begin continuous GPU particle flow only after the cinematic entrance.
    // Do not couple this clock to tree rotation or pointer gestures.
    const flowClock = tree.material.uniforms.flowTime;
    flowClock.value = state.settled && !state.restarting && !reducedMotion
      ? flowClock.value + Math.min(dt, 0.1)
      : 0;
    tree.rotation.y = angle;
    ground.rotation.y = -clock.elapsedTime * 0.045;
    flakes.material.uniforms.aspect.value = w / h;
    const dpr = gl.getPixelRatio();
    for (let i = 0; i < clouds.length; i++) {
      const p = clouds[i];
      p.material.uniforms.scale.value =
        dpr * (p === flakes ? (w < 700 ? 0.66 : 0.89) : Math.max(0.43, k / 459));
      if (p !== flakes || snow) p.material.uniforms.time.value += dt;
    }
    if (dom.shade)
      dom.shade.style.transform =
        "translate(" + x + "px," + y + "px) scale(" + k / 500 + ")";
    const star = dom.star;
    if (star) {
      anchor.set(0, 0.53, 0).project(camera);
      star.style.opacity = smootherstep(t, 6.5, 7.6);
      star.style.transform =
        "translate(" +
        x +
        "px," +
        ((1 - anchor.y) * h) / 2 +
        "px) scale(" +
        (k / 490) * (1 + Math.exp(-(((t - 7.35) * 3.2) ** 2)) * 0.58) +
        ")";
    }
    const orbs = orbRef.current;
    for (let i = 0; i < items.length; i++) {
      const o = items[i];
      let el = orbs.get(o.id);
      if (!el) {
        el = document.getElementById(o.id);
        if (!el) continue;
        orbs.set(o.id, el);
      }
      const a = o.a + angle,
        z = Math.cos(a - yaw),
        r = radius(o.t) * 1.01;
      const orbReveal = smootherstep(
        t,
        7.4 + o.t * 0.85,
        8.35 + o.t * 1.15,
      );
      anchor.set(r * Math.sin(a), 0.5 - o.t, r * Math.cos(a)).project(camera);
      el.style.transform =
        "translate(" +
        ((1 + anchor.x) * w) / 2 +
        "px," +
        ((1 - anchor.y) * h) / 2 +
        "px) scale(" +
        Math.max(0.69, k / 625) * (0.92 + 0.14 * z) * (0.76 + 0.24 * orbReveal) +
        ")";
      el.style.opacity = orbReveal * Math.max(0, Math.min(1, (z + 0.24) * 3));
      el.style.pointerEvents = t < 9.3 || z < -0.24 ? "none" : "auto";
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
