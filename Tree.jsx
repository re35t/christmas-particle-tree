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
    s: Math.min(h * (mobile ? 0.54 : 0.655), w * 1.04),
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
    for(let tier=0;tier<12;tier++){
      const h=(tier+1)/12
      for(let j=0;j<32;j++){
        const angle=j*tau/32+tier*2.4
        const length=radius(h)*(.78+.32*rand())
        const shade=rand()
        for(let i=0;i<70;i++){
          const f=Math.sqrt(rand()), bend=f*f
          const a=angle+.65*bend+.12*rand()
          const t=h-(.10+.09*h)*(1-f)+.036*Math.sin(f*5)+.023*rand()
          polar(f*length,a,.5-t,shade<.22?'#ffbbaa':shade<.48?'#bfa8ff':'#85caff',.6+rand()*2.5,(.14+rand()*.9)*f)
        }
      }
    }
    for(let i=0;i<4300;i++){
      const t=Math.sqrt(rand()),a=t*3.7*tau+.6
      const drift=(rand()-.5)*(.02+rand()**4*.24)
      polar(radius(t)*1.12+drift*.19,a,.5-t+.022*Math.sin(a)+drift*.48,'#ffba76',1+rand()*2.6,.45+rand())
    }
    for(let i=0;i<340;i++){
      const t=Math.sqrt(rand())
      polar(radius(t)*(.76+rand()*.48),tau*rand(),.5-t,'#ffc797',rand()*7+2,1.8)
    }
  } else if (kind === "ground") {
    for (let i = 0; i < 5500; i++) {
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
    for (let i = 0; i < 1700; i++)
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
    ${kind === "tree" ? "v*=.14+.86*smoothstep(-.04,.08,(mv.z+1000.)/500.);" : ""}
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
    if (rotate && !state.busy) state.angle += Math.min(dt, 0.05) * 0.085;
    ref.current.position.set(x - w / 2, h / 2 - y, 0);
    ref.current.scale.setScalar(k);
    tree.rotation.y = state.angle;
    ground.rotation.y = -clock.elapsedTime * 0.045;
    flakes.scale.setScalar(h);
    for (const p of [tree, ground, flakes]) {
      p.material.uniforms.scale.value =
        gl.getPixelRatio() * (p === flakes ? 0.74 : Math.max(0.66, k / 530));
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
        Math.max(0.56, k / 735) * (0.92 + 0.14 * z) +
        ")";
      el.style.opacity = z < -0.24 ? 0 : Math.min(1,(z+.24)*3);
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
