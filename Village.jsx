import React, { useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as T from "three";

function halo() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const g = ctx.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,"#ffda8a");
  g.addColorStop(.24,"#ff992650");
  g.addColorStop(1,"#ff791000");
  ctx.fillStyle = g;
  ctx.fillRect(0,0,128,128);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const sprite = new T.Sprite(new T.SpriteMaterial({
    map, blending:T.AdditiveBlending, depthWrite:false, fog:false
  }));
  sprite.position.set(0,2.72,.3);
  sprite.scale.setScalar(1.6);
  return sprite;
}

function Quay({state}) {
  const group = useRef();
  useEffect(() => {
    const root = group.current;
    const controller = new AbortController();
    async function load() {
      const {GLTFLoader} = await import("three/addons/loaders/GLTFLoader.js");
      const res = await fetch(import.meta.env.BASE_URL+"quay.glb", {signal:controller.signal});
      if (!res.ok) throw Error(res.statusText);
      const {scene} = await new GLTFLoader().parseAsync(await res.arrayBuffer(), "");
      const glow = halo();
      scene.add(glow);
      const other = scene.clone();
      function release() {
        root.clear();
        scene.traverse(o => {
          if (o.isMesh) o.geometry.dispose();
          o.material?.dispose();
        });
        glow.material.map.dispose();
      }
      if (controller.signal.aborted) return release();
      controller.signal.addEventListener("abort",release);
      scene.scale.setScalar(.24);
      other.scale.setScalar(.24);
      root.add(scene,other);
      state.townReady = true;
    }
    load().catch(error => {
      if (!controller.signal.aborted) {
        console.warn(error);
        state.townReady = true;
      }
    });
    return () => controller.abort();
  }, [state]);
  useFrame(({size}) => {
    const aspect = size.width/size.height;
    const center = size.width < 760 ? .5 : .61;
    group.current.children.forEach((lamp,i) => {
      lamp.position.set((i ? .89-center : .11-center)*aspect*1.33,-.54,state.endDistance - .45);
    });
  });
  return <group ref={group} />;
}

export default function Village({state}) {
  const [active,setActive] = useState(!state.finished);
  useFrame(() => {
    if (active === state.settled) setActive(!state.settled);
  });
  return <>
    <fogExp2 attach="fog" args={["#13162f",.08]} />
    {active && <>
      <hemisphereLight args={["#dbddff","#747494",1.28]} />
      <directionalLight position={[-4,6,1]} intensity={2.18} color="#b0c6ff" />
      <Quay state={state} />
    </>}
  </>;
}
