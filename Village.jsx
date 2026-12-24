import React, { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as T from "three";
import {
  createRng,
  createGroundTextures,
  createWallTextures,
  createSnowTextures,
  createStoneTextures,
  createRoofTextures,
  createWindowTexture,
  createSmokeTexture,
  disposeTextureBundle,
} from "./villageTextures";
import {
  terrainHeight,
  buildVillageGeometry,
  disposeGeometryBundle,
} from "./villageGeometry";

const BULB_VERTEX = /* glsl */ `
  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(72.0 / gl_Position.w, 3.5, 42.0);
  }
`;

const BULB_FRAGMENT = /* glsl */ `
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = dot(p, p);
    float halo = exp(-d * 28.0) * 0.5 + exp(-d * 300.0) * 0.95;
    gl_FragColor = vec4(1.0, 0.6, 0.24, halo);
  }
`;

// 100% GPU-driven chimney smoke wisp vertex shader (zero CPU loops / buffer uploads per frame)
const SMOKE_VERTEX = /* glsl */ `
  uniform float uTime;
  attribute vec4 aMeta;  // (phase, speed, peakAlpha, maxHeight)
  attribute vec2 aExtra; // (baseSize, swirlPhase)
  varying float vAlpha;

  void main() {
    float life = fract(aMeta.x + uTime * aMeta.y);
    float swirlPhase = aExtra.y;
    float curl = sin(uTime * 0.9 + swirlPhase + life * 4.2) * 0.018 * life;
    float driftX = life * 0.075 + curl;
    float driftZ = -life * 0.032 + cos(uTime * 0.65 + swirlPhase + life * 3.1) * 0.012 * life;

    vec3 worldPos = position + vec3(driftX, life * aMeta.w, driftZ);
    vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);

    float fadeIn = min(1.0, life * 4.5);
    float fadeOut = pow(1.0 - life, 1.35);
    vAlpha = fadeIn * fadeOut * aMeta.z;

    float sz = aExtra.x + life * 0.125;
    gl_PointSize = clamp((sz * 210.0) / max(0.35, -mvPos.z), 2.0, 56.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const SMOKE_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    vec4 tex = texture2D(uMap, gl_PointCoord);
    gl_FragColor = vec4(uColor, tex.a * vAlpha);
  }
`;

function buildSmokeGeometry(emitters, wispsPerChimney = 9) {
  const rng = createRng(9091);
  const count = Math.max(0, emitters.length * wispsPerChimney);
  const positions = new Float32Array(count * 3);
  const meta = new Float32Array(count * 4);
  const extra = new Float32Array(count * 2);

  let idx = 0;
  for (let e = 0; e < emitters.length; e++) {
    const em = emitters[e];
    for (let k = 0; k < wispsPerChimney; k++) {
      const phase = (k / wispsPerChimney + rng() * (0.6 / wispsPerChimney)) % 1;
      const speed = 0.085 + rng() * 0.04;
      const peakAlpha = 0.072 + rng() * 0.056;
      const maxHeight = 0.28 + rng() * 0.18;
      const baseSize = 0.045 + rng() * 0.025;
      const swirlPhase = rng() * Math.PI * 2;

      positions[idx * 3] = em.x;
      positions[idx * 3 + 1] = em.y;
      positions[idx * 3 + 2] = em.z;

      meta[idx * 4] = phase;
      meta[idx * 4 + 1] = speed;
      meta[idx * 4 + 2] = peakAlpha;
      meta[idx * 4 + 3] = maxHeight;

      extra[idx * 2] = baseSize;
      extra[idx * 2 + 1] = swirlPhase;
      idx++;
    }
  }

  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.BufferAttribute(positions, 3));
  geometry.setAttribute("aMeta", new T.BufferAttribute(meta, 4));
  geometry.setAttribute("aExtra", new T.BufferAttribute(extra, 2));
  return geometry;
}

function buildVillage() {
  const { geometries, aoPools, lightPools, smokeEmitters } = buildVillageGeometry(2424);

  const groundTex = createGroundTextures({
    terrainHeight,
    aoPools,
    lightPools,
    seed: 2424,
  });
  const wallTex = createWallTextures(3101);
  const snowTex = createSnowTextures(4202);
  const stoneTex = createStoneTextures(5303);
  const roofTex = createRoofTextures(6404);
  const windowTex = createWindowTexture();
  const smokeTex = createSmokeTexture();

  const textures = {
    groundTex,
    wallTex,
    snowTex,
    stoneTex,
    roofTex,
    windowTex,
    smokeTex,
  };

  // Materials: roughness = 1.0 whenever roughnessMap encodes target roughness directly.
  const materials = {
    terrain: new T.MeshStandardMaterial({
      map: groundTex.albedoMap,
      normalMap: groundTex.normalMap,
      normalScale: new T.Vector2(1.15, 1.15),
      roughnessMap: groundTex.roughnessMap,
      roughness: 1.0,
      metalness: 0.05,
      emissive: new T.Color("#ffffff"),
      emissiveMap: groundTex.emissiveMap,
      emissiveIntensity: 0.82,
      transparent: true,
    }),
    walls: new T.MeshStandardMaterial({
      vertexColors: true,
      map: wallTex.albedoMap,
      normalMap: wallTex.normalMap,
      normalScale: new T.Vector2(0.95, 0.95),
      roughnessMap: wallTex.roughnessMap,
      roughness: 1.0,
      metalness: 0.02,
    }),
    stone: new T.MeshStandardMaterial({
      vertexColors: true,
      map: stoneTex.albedoMap,
      normalMap: stoneTex.normalMap,
      normalScale: new T.Vector2(1.2, 1.2),
      roughnessMap: stoneTex.roughnessMap,
      roughness: 1.0,
      metalness: 0.05,
    }),
    darkWoodRoof: new T.MeshStandardMaterial({
      vertexColors: true,
      map: roofTex.albedoMap,
      normalMap: roofTex.normalMap,
      normalScale: new T.Vector2(1.1, 1.1),
      roughnessMap: roofTex.roughnessMap,
      roughness: 1.0,
      metalness: 0.08,
    }),
    snowBlanket: new T.MeshStandardMaterial({
      vertexColors: true,
      normalMap: snowTex.normalMap,
      normalScale: new T.Vector2(0.9, 0.9),
      roughnessMap: snowTex.roughnessMap,
      roughness: 1.0,
      metalness: 0.04,
    }),
    pineFoliage: new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.0,
    }),
    pineSnow: new T.MeshStandardMaterial({
      vertexColors: true,
      normalMap: snowTex.normalMap,
      normalScale: new T.Vector2(0.85, 0.85),
      roughnessMap: snowTex.roughnessMap,
      roughness: 1.0,
      metalness: 0.03,
    }),
    iron: new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.45,
      metalness: 0.68,
    }),
    goldFinial: new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.28,
      metalness: 0.84,
      emissive: new T.Color("#d99e44"),
      emissiveIntensity: 0.52,
    }),
    warmTrim: new T.MeshStandardMaterial({
      vertexColors: true,
      emissive: new T.Color("#d9823b"),
      emissiveIntensity: 0.34,
      roughness: 0.85,
      metalness: 0.0,
    }),
    icicles: new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.18,
      metalness: 0.1,
      transparent: true,
      opacity: 0.78,
    }),
    litWindows: new T.MeshBasicMaterial({
      vertexColors: true,
      map: windowTex,
      fog: false,
    }),
    bulbs: new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: BULB_VERTEX,
      fragmentShader: BULB_FRAGMENT,
    }),
    smoke: new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uMap: { value: smokeTex },
        uColor: { value: new T.Color("#8da0c8") },
        uTime: { value: 0 },
      },
      vertexShader: SMOKE_VERTEX,
      fragmentShader: SMOKE_FRAGMENT,
    }),
  };

  const smokeGeo = buildSmokeGeometry(smokeEmitters, 9);

  return {
    geometries,
    textures,
    materials,
    smokeGeo,
  };
}

export default function Village() {
  const gl = useThree((s) => s.gl);
  const bundle = useMemo(buildVillage, []);
  const reducedMotionRef = useRef(
    typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const shadowBakedRef = useRef(false);

  // Bake directional shadow map once (static village geometry), restoring autoUpdate on unmount
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    shadowBakedRef.current = false;

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (e) => {
      reducedMotionRef.current = e.matches;
    };
    mq.addEventListener?.("change", onChange);

    return () => {
      mq.removeEventListener?.("change", onChange);
      gl.shadowMap.autoUpdate = true;
      disposeGeometryBundle(bundle.geometries);
      bundle.smokeGeo.dispose();
      disposeTextureBundle(bundle.textures);
      for (const mat of Object.values(bundle.materials)) {
        mat.dispose();
      }
    };
  }, [bundle, gl]);

  useFrame((_, delta) => {
    // Guarantee shadow map bakes after all meshes are mounted in the scene graph
    if (!shadowBakedRef.current) {
      shadowBakedRef.current = true;
      gl.shadowMap.needsUpdate = true;
    }
    if (reducedMotionRef.current) return;
    bundle.materials.smoke.uniforms.uTime.value += Math.min(delta, 0.05);
  });

  const { geometries, materials, smokeGeo } = bundle;

  return (
    <>
      <fogExp2 attach="fog" args={["#13162f", 0.2]} />
      <group position={[0, -0.54, 0]}>
        <hemisphereLight args={["#dbddff", "#747494", 1.28]} />
        <directionalLight
          position={[-4, 6, 1]}
          intensity={2.18}
          color="#b0c6ff"
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-camera-left={-4.6}
          shadow-camera-right={4.6}
          shadow-camera-top={4.6}
          shadow-camera-bottom={-4.6}
          shadow-camera-near={1}
          shadow-camera-far={16}
          shadow-bias={-0.0005}
          shadow-normalBias={0.025}
        />

        {/* Displaced snow & cobblestone plaza terrain (receives baked static shadow map) */}
        <mesh
          geometry={geometries.terrain}
          material={materials.terrain}
          receiveShadow
          renderOrder={-1}
        />

        {/* Major architectural & spruce meshes (cast + receive static shadow map) */}
        <mesh geometry={geometries.walls} material={materials.walls} castShadow receiveShadow />
        <mesh geometry={geometries.stone} material={materials.stone} castShadow receiveShadow />
        <mesh geometry={geometries.darkWoodRoof} material={materials.darkWoodRoof} castShadow receiveShadow />
        <mesh geometry={geometries.snowBlanket} material={materials.snowBlanket} castShadow receiveShadow />
        <mesh geometry={geometries.pineFoliage} material={materials.pineFoliage} castShadow receiveShadow />
        <mesh geometry={geometries.pineSnow} material={materials.pineSnow} castShadow receiveShadow />

        {/* Small detail meshes (excluded from shadow caster pass for speed) */}
        <mesh geometry={geometries.iron} material={materials.iron} />
        <mesh geometry={geometries.warmTrim} material={materials.warmTrim} />
        <mesh geometry={geometries.goldFinial} material={materials.goldFinial} />
        <mesh geometry={geometries.icicles} material={materials.icicles} />
        <mesh geometry={geometries.litWindows} material={materials.litWindows} />

        {/* Soft additive warm halos for lamps, doorways, attics, balconies, and spire cross */}
        <points geometry={geometries.bulbs} material={materials.bulbs} renderOrder={1} />

        {/* 100% GPU-driven rising chimney smoke wisps */}
        <points geometry={smokeGeo} material={materials.smoke} renderOrder={2} />
      </group>
    </>
  );
}
