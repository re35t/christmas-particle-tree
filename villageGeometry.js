import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createRng, setWindowTileUV } from "./villageTextures";

const BASE_EMBED = -0.015;

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Shared terrain height function:
 * - Strictly flat (0) inside the central plaza (r <= 0.78)
 * - Gentle snowdrifts (0 .. +0.055) across 0.78 < r < 4.5
 * - Smoothly tapers back to 0 outside r > 4.68
 */
export function terrainHeight(x, z) {
  const r = Math.hypot(x, z);
  if (r <= 0.78 || r >= 4.68) return 0;
  const fadeIn = smoothstep(0.78, 1.28, r);
  const fadeOut = 1 - smoothstep(3.85, 4.68, r);
  const env = fadeIn * fadeOut;
  const wave =
    0.5 +
    0.26 * Math.sin(x * 1.15 + 0.4) * Math.cos(z * 1.05 - 0.3) +
    0.14 * Math.sin(x * 2.1 - z * 1.7 + 1.1) +
    0.1 * Math.cos(x * 0.65 + z * 2.4 - 0.8);
  return Math.max(0, Math.min(1, wave)) * 0.055 * env;
}

function isInSightline(x, z) {
  return z > 0.36 && Math.abs(x) < z * 0.9 + 0.43;
}

function buildTerrainGeometry(mobile = false) {
  const segs = mobile ? 40 : 56;
  const geo = new T.PlaneGeometry(12, 12, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, terrainHeight(x, z));
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Normalize a geometry so mergeGeometries() never fails:
 * non-indexed, with strictly { position, normal, uv, color } attributes.
 */
function normalizePart(raw, hex, { aoMin = 1.0, aoMax = 1.0, yMin = null, yMax = null, keepColor = false } = {}) {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  const count = g.attributes.position.count;
  if (!g.attributes.uv) {
    const uv = new Float32Array(count * 2);
    const pos = g.attributes.position;
    for (let i = 0; i < count; i++) {
      uv[i * 2] = pos.getX(i) * 4;
      uv[i * 2 + 1] = pos.getY(i) * 4;
    }
    g.setAttribute("uv", new T.BufferAttribute(uv, 2));
  }

  for (const key of Object.keys(g.attributes)) {
    if (key !== "position" && key !== "normal" && key !== "uv" && !(keepColor && key === "color")) {
      g.deleteAttribute(key);
    }
  }

  if (keepColor && g.attributes.color) {
    return g;
  }

  const baseColor = new T.Color(hex);
  const colors = new Float32Array(count * 3);
  if (aoMin !== aoMax) {
    const pos = g.attributes.position;
    let lo = yMin;
    let hi = yMax;
    if (lo === null || hi === null) {
      g.computeBoundingBox();
      lo = g.boundingBox.min.y;
      hi = g.boundingBox.max.y;
    }
    const span = Math.max(1e-4, hi - lo);
    for (let i = 0; i < count; i++) {
      const t = Math.max(0, Math.min(1, (pos.getY(i) - lo) / span));
      const shade = aoMin + (aoMax - aoMin) * t;
      colors[i * 3] = baseColor.r * shade;
      colors[i * 3 + 1] = baseColor.g * shade;
      colors[i * 3 + 2] = baseColor.b * shade;
    }
  } else {
    for (let i = 0; i < count; i++) {
      colors[i * 3] = baseColor.r;
      colors[i * 3 + 1] = baseColor.g;
      colors[i * 3 + 2] = baseColor.b;
    }
  }
  g.setAttribute("color", new T.BufferAttribute(colors, 3));
  return g;
}

function makeTiledBox(w, h, d, tileU = 0.25, tileV = 0.25, preserveFullV = false, vMin = 0) {
  const g = new T.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const norm = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const u = uv.getX(i);
    const v = uv.getY(i);
    if (ny > 0.5) {
      uv.setXY(i, u * (w / tileU), v * (d / tileV));
    } else if (nx > 0.5) {
      uv.setXY(i, u * (d / tileU), preserveFullV ? vMin + v * (1 - vMin) : v * (h / tileV));
    } else {
      uv.setXY(i, u * (w / tileU), preserveFullV ? vMin + v * (1 - vMin) : v * (h / tileV));
    }
  }
  uv.needsUpdate = true;
  return g;
}

function makeGablePrism(width, height, depth, uvTopPlaster = true) {
  const shape = new T.Shape();
  shape.moveTo(-width * 0.5, 0);
  shape.lineTo(width * 0.5, 0);
  shape.lineTo(0, height);
  shape.closePath();

  const geo = new T.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 1,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.computeVertexNormals();

  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (Math.abs(norm.getZ(i)) > 0.5) {
      const u = (x / Math.max(0.01, width) + 0.5) * 0.9;
      const vRaw = Math.max(0, Math.min(1, y / Math.max(0.01, height)));
      const v = uvTopPlaster ? 0.24 + vRaw * 0.72 : vRaw;
      uv.setXY(i, u, v);
    } else {
      uv.setXY(i, (z / Math.max(0.01, depth) + 0.5) * 0.8, 0.35 + (y / Math.max(0.01, height)) * 0.5);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Organic sculpted billowing snow roof slab with curved eave lip, wind undulations,
 * and baked vertex-color underside cool-indigo AO (#38486e) -> sunlit moonlit crest.
 */
function makeSculptedSnowRoof(slopeLen, depth, thickness, seed, topHex = "#859bc6", bottomHex = "#38486e", segX = 4, segZ = 5) {
  const geo = new T.BoxGeometry(slopeLen, thickness, depth, segX, 1, segZ);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const topCol = new T.Color(topHex);
  const botCol = new T.Color(bottomHex);
  const tmpCol = new T.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const xn = x / (slopeLen * 0.5); // -1..1 across slope
    const zn = z / (depth * 0.5);    // -1..1 along ridge

    // Gentle snowdrift waves along the length
    const wave =
      0.24 * Math.sin(zn * 3.1 + seed) +
      0.16 * Math.cos(xn * 2.7 - zn * 2.2 + seed * 1.3);
    // Thicker pillow near ridge and outer eave edge
    const edgeProfile = 0.72 + 0.38 * Math.pow(Math.abs(xn), 1.4);
    const zTaper = 1 - 0.16 * Math.pow(Math.abs(zn), 3.0);

    let ny = y;
    let nx = x;
    if (y > 0) {
      ny = thickness * (0.48 + 0.56 * edgeProfile * zTaper + wave * 0.34);
    } else {
      // Softly droop under outer lip
      ny = -thickness * (0.45 + 0.22 * Math.max(0, Math.abs(xn) - 0.75) / 0.25);
    }
    // Slight pillow bulge outward near ends
    nx = x * (1 + (y > 0 ? 0.025 : 0.01) * (1 - Math.abs(zn) * 0.4));
    pos.setXYZ(i, nx, ny, z);

    // Baked vertex color: cool-indigo underside AO vs moonlit snow top
    const blend = y > 0 ? Math.min(1, 0.72 + 0.28 * edgeProfile + wave * 0.15) : 0.08;
    tmpCol.lerpColors(botCol, topCol, Math.max(0, Math.min(1, blend)));
    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }

  geo.setAttribute("color", new T.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Fluted organic conifer bough tier with irregular radial scallops and downward droop.
 */
function makeFlutedPineTier(radiusBottom, height, radialSegs, seed, lobeFreq = 7, droop = 0.14) {
  const geo = new T.ConeGeometry(radiusBottom, height, radialSegs, 1, false);
  const pos = geo.attributes.position;
  const phase1 = (seed * 1.731) % (Math.PI * 2);
  const phase2 = (seed * 3.197) % (Math.PI * 2);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 1e-4) continue;
    const ang = Math.atan2(z, x);
    const t = Math.max(0, Math.min(1, (y + height * 0.5) / height));
    const flute =
      1 +
      0.19 * Math.sin(ang * lobeFreq + phase1) +
      0.11 * Math.cos(ang * (lobeFreq + 3) + phase2) +
      0.06 * Math.sin(ang * 2 + phase1 * 1.4);
    const scale = 1 + (flute - 1) * (1 - t * 0.78);
    const droopOffset =
      -droop * height * Math.pow(1 - t, 1.5) * (0.65 + 0.35 * Math.sin(ang * lobeFreq + phase1));
    pos.setXYZ(i, x * scale, y + droopOffset, z * scale);
  }
  geo.computeVertexNormals();
  return geo;
}

function safeMerge(list, name) {
  if (!list.length) {
    throw new Error(`villageGeometry: material bucket "${name}" is empty`);
  }
  const merged = mergeGeometries(list, false);
  if (!merged) {
    throw new Error(`villageGeometry: mergeGeometries returned null for bucket "${name}"`);
  }
  for (const g of list) g.dispose();
  return merged;
}

export function buildVillageGeometry(seed = 2424, { mobile = false } = {}) {
  const rng = createRng(seed);
  const buckets = {
    walls: [],
    stone: [],
    darkWoodRoof: [],
    snowBlanket: [],
    pineFoliage: [],
    pineSnow: [],
    iron: [],
    litWindows: [],
    goldFinial: [],
    warmTrim: [],
    icicles: [],
  };

  const aoPools = [];
  const lightPools = [];
  const lights = [];
  const smokeEmitters = [];

  // Readable moody twilight palette (high internal contrast, still darker than the glowing hero tree)
  const WALL_PALETTE = ["#584c60", "#645460", "#4b5574", "#5d4d58", "#525068"];
  const TIMBER_PALETTE = ["#201724", "#261b28", "#2c1f2e"];
  const ROOF_PALETTE = ["#2b2538", "#322b42", "#262033"];
  const STONE_PALETTE = ["#424b68", "#4d5674", "#3a425e"];
  const SNOW_TOP_PALETTE = ["#7b91bc", "#859bc6", "#92a9d2"];
  const PINE_PALETTE = ["#0d1d34", "#122640", "#172e4a"];
  const PINE_SNOW_PALETTE = ["#536b94", "#5e78a4", "#6882ae"];
  const IRON_HEX = "#1f192b";
  const WARM_TRIM_HEX = "#cc8546";
  const ICICLE_HEX = "#8fb4e8";
  const CLAY_POT_HEX = "#5c342e";

  const pick = (arr) => arr[Math.floor(rng() * arr.length)];

  // Shared lightweight templates
  const unitCyl = new T.CylinderGeometry(0.5, 0.5, 1, 6);
  const unitCone4 = new T.ConeGeometry(0.5, 1, 4);
  const unitCone8 = new T.ConeGeometry(0.5, 1, 8);
  const unitSphere = new T.SphereGeometry(0.5, 5, 4);
  const unitWindow = new T.PlaneGeometry(1, 1);

  let cx = 0;
  let cz = 0;
  let baseY = 0;
  let angle = 0;

  function setFrame(x, z, a = 0) {
    cx = x;
    cz = z;
    angle = a;
    baseY = terrainHeight(x, z) + BASE_EMBED;
  }

  function toWorld(lx, ly, lz) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return new T.Vector3(cx + lx * c + lz * s, baseY + ly, cz - lx * s + lz * c);
  }

  function pushGeo(
    bucket,
    rawGeo,
    lx,
    ly,
    lz,
    hex,
    { rx = 0, ry = 0, rz = 0, aoMin = 0.9, aoMax = 1.05, keepColor = false } = {},
  ) {
    const g = normalizePart(rawGeo, hex, { aoMin, aoMax, keepColor });
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    if (rz) g.rotateZ(rz);
    g.translate(lx, ly, lz);
    if (angle) g.rotateY(angle);
    g.translate(cx, baseY, cz);
    buckets[bucket].push(g);
    rawGeo.dispose();
  }

  function addBox(bucket, lx, ly, lz, w, h, d, hex, opts = {}) {
    const tileU = opts.tileU ?? 0.22;
    const tileV = opts.tileV ?? 0.22;
    const box = makeTiledBox(w, h, d, tileU, tileV, !!opts.preserveFullV, opts.vMin ?? 0);
    pushGeo(bucket, box, lx, ly, lz, hex, opts);
  }

  function pickWindowColor(distR) {
    const dim = rng() < 0.16;
    if (dim) return "#c27a44";
    if (distR > 3.2) return rng() > 0.5 ? "#e5ac68" : "#dca05e";
    return rng() > 0.4 ? "#ffdf9e" : "#f5c17a";
  }

  /**
   * True 3D recessed multi-pane window:
   *  - Deep dark timber casing frame
   *  - Warm golden bounce-lit inner jamb & sill rim (`warmTrim`)
   *  - Atlas-mapped glowing multi-pane vignette
   *  - Optional protruding 3D cross-mullions
   *  - Sloped sill topped with snow cushion
   *  - Optional angled 3D slatted shutters
   */
  function addWindow(
    lx,
    ly,
    lz,
    w,
    h,
    rotY,
    glowHex,
    {
      sill = true,
      frame = true,
      shutters = false,
      mullions = true,
      warmReveal = true,
      tile = -1,
      trimHex = "#241928",
    } = {},
  ) {
    const dx = Math.sin(rotY);
    const dz = Math.cos(rotY);
    const rx = Math.cos(rotY);
    const rz = -Math.sin(rotY);
    const atlasTile = tile >= 0 ? tile : Math.floor(rng() * 4);

    // Glowing interior glass plane mapped to 2x2 window atlas
    const pane = unitWindow.clone().scale(w, h, 1);
    setWindowTileUV(pane, atlasTile);
    pushGeo(
      "litWindows",
      pane,
      lx + dx * 0.0045,
      ly,
      lz + dz * 0.0045,
      glowHex,
      { ry: rotY, aoMin: 1, aoMax: 1 },
    );

    // Deep dark outer casing: proud dark frame box behind glowing pane (zero z-fighting, saves 36 tris/window vs 4 bars)
    if (frame) {
      const fDepth = mullions ? 0.009 : 0.0055;
      addBox("darkWoodRoof", lx + dx * 0.001, ly, lz + dz * 0.001, w * 1.18, h * 1.14, fDepth, trimHex, { ry: rotY, aoMin: 0.86, aoMax: 1.0 });
    }

    // Warm golden bounce-lit inner jamb & sill rim (skip top bar on outer fogged buildings)
    if (warmReveal && (mullions || sill)) {
      const rim = Math.max(0.003, w * 0.06);
      addBox("warmTrim", lx + dx * 0.0085, ly - h * 0.48, lz + dz * 0.0085, w * 1.02, rim, 0.007, WARM_TRIM_HEX, { ry: rotY, aoMin: 1, aoMax: 1 });
      if (mullions) {
        addBox("warmTrim", lx + dx * 0.0075, ly + h * 0.48, lz + dz * 0.0075, w * 1.02, rim * 0.8, 0.006, WARM_TRIM_HEX, { ry: rotY, aoMin: 0.9, aoMax: 1 });
      }
    }

    // Protruding 3D cross-mullions
    if (mullions) {
      const mw = Math.max(0.003, Math.min(w, h) * 0.085);
      addBox("darkWoodRoof", lx + dx * 0.0075, ly, lz + dz * 0.0075, mw, h, 0.0055, trimHex, { ry: rotY, aoMin: 0.85, aoMax: 1.0 });
      addBox("darkWoodRoof", lx + dx * 0.0075, ly + h * 0.04, lz + dz * 0.0075, w, mw, 0.0055, trimHex, { ry: rotY, aoMin: 0.85, aoMax: 1.0 });
    }

    // Sloped stone sill & rounded snow cushion
    if (sill) {
      addBox("stone", lx + dx * 0.011, ly - h * 0.57, lz + dz * 0.011, w * 1.38, Math.max(0.007, h * 0.12), 0.016, "#495270", { ry: rotY, aoMin: 0.88, aoMax: 1.02 });
      addBox("snowBlanket", lx + dx * 0.012, ly - h * 0.51 + 0.004, lz + dz * 0.012, w * 1.34, Math.max(0.006, h * 0.1), 0.016, "#889ec8", { ry: rotY, aoMin: 0.9, aoMax: 1.08 });
    }

    // Angled 3D slatted shutters flanking window
    if (shutters) {
      const sw = w * 0.42;
      for (const sgn of [-1, 1]) {
        const sx = lx + rx * sgn * (w * 0.84) + dx * 0.008;
        const sz = lz + rz * sgn * (w * 0.84) + dz * 0.008;
        addBox("darkWoodRoof", sx, ly, sz, sw, h * 1.06, 0.006, "#2c2030", {
          ry: rotY - sgn * 0.18,
          aoMin: 0.86,
          aoMax: 1.02,
        });
      }
    }
  }

  /**
   * Alternating protruding stone corner quoins on lower stone stories.
   */
  function addCornerQuoins(w, d, h, stoneHex, levels = 3) {
    const qH = h / levels;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        for (let i = 0; i < levels; i++) {
          const longX = i % 2 === 0;
          const qw = longX ? Math.max(0.014, w * 0.12) : Math.max(0.011, w * 0.085);
          const qd = longX ? Math.max(0.011, d * 0.085) : Math.max(0.014, d * 0.12);
          addBox(
            "stone",
            sx * (w * 0.5 - qw * 0.34),
            qH * (i + 0.5),
            sz * (d * 0.5 - qd * 0.34),
            qw,
            qH * 0.86,
            qd,
            stoneHex,
            { aoMin: 0.82, aoMax: 1.04 },
          );
        }
      }
    }
  }

  /**
   * Protruding 3D Half-Timber Framing (Fachwerk): corner posts, belt beams, center studs, diagonal braces.
   */
  function addFachwerk(w, d, y0, h, timberHex, withDiagonals = true) {
    const beamT = Math.max(0.006, Math.min(w, d) * 0.048);
    const out = beamT * 0.42;

    // 4 vertical corner posts
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox("darkWoodRoof", sx * (w * 0.5 + out * 0.15), y0 + h * 0.5, sz * (d * 0.5 + out * 0.15), beamT * 1.15, h * 1.01, beamT * 1.15, timberHex, { aoMin: 0.84, aoMax: 1.0 });
      }
    }

    // Horizontal top & bottom rail bands
    for (const hy of [y0 + beamT * 0.4, y0 + h - beamT * 0.4]) {
      addBox("darkWoodRoof", 0, hy, 0, w + out * 1.1, beamT * 0.95, d + out * 1.1, timberHex, { aoMin: 0.84, aoMax: 1.0 });
    }

    if (withDiagonals) {
      // Diagonal alpine braces on front/back faces
      const bLen = Math.hypot(w * 0.24, h * 0.82);
      const bAng = Math.atan2(w * 0.24, h * 0.82);
      for (const sz of [-1, 1]) {
        const fz = sz * (d * 0.5 + out * 0.35);
        for (const sx of [-1, 1]) {
          addBox("darkWoodRoof", sx * w * 0.34, y0 + h * 0.5, fz, beamT * 0.72, bLen, beamT * 0.68, timberHex, {
            rz: sx * bAng,
            aoMin: 0.84,
            aoMax: 1.0,
          });
        }
      }
      // Side center vertical studs
      for (const sx of [-1, 1]) {
        addBox("darkWoodRoof", sx * (w * 0.5 + out * 0.35), y0 + h * 0.5, 0, beamT * 0.68, h, beamT * 0.72, timberHex, {
          aoMin: 0.84,
          aoMax: 1.0,
        });
      }
    }
  }

  /**
   * Clusters of delicate icy-blue translucent icicles hanging beneath warm eaves.
   */
  function addIcicleRow(eaveX, eaveY, depth, count) {
    for (let i = 0; i < count; i++) {
      if (rng() < 0.22) continue;
      const iz = depth * (-0.42 + (0.84 * i) / Math.max(1, count - 1)) + (rng() - 0.5) * 0.015;
      const icH = 0.016 + rng() * 0.022;
      const icR = 0.0028 + rng() * 0.0018;
      const ic = unitCone4.clone().scale(icR * 2, icH, icR * 2);
      ic.rotateX(Math.PI); // tip pointing down
      pushGeo("icicles", ic, eaveX, eaveY - icH * 0.45, iz, ICICLE_HEX, { aoMin: 0.86, aoMax: 1.08 });
    }
  }

  /**
   * Sculpted gabled roof with triangular infill wall, diagonal gable Fachwerk braces,
   * rafter tails, knee braces, scalloped bargeboards, billowing snow roof slab, and icicles.
   */
  function addGableRoof({
    lx = 0,
    baseH,
    lz = 0,
    w,
    d,
    roofH,
    overX,
    overZ,
    wallHex,
    roofHex,
    snowTopHex,
    timberHex,
    ry = 0,
    rafters = 4,
    snowThickness = 0.02,
    isNear = true,
    withIcicles = true,
    withKneeBraces = true,
  }) {
    const prevCx = cx;
    const prevCz = cz;
    const prevBaseY = baseY;
    const prevAngle = angle;

    const wp = toWorld(lx, baseH, lz);
    cx = wp.x;
    baseY = wp.y;
    cz = wp.z;
    angle = prevAngle + ry;

    const gable = makeGablePrism(w * 0.985, roofH, d * 0.985, true);
    pushGeo("walls", gable, 0, 0, 0, wallHex, { aoMin: 0.9, aoMax: 1.05 });

    // Protruding 3D diagonal Fachwerk braces on front/back gable peaks
    if (isNear) {
      const bThick = Math.max(0.005, w * 0.036);
      const braceH = Math.hypot(w * 0.25, roofH * 0.56);
      const braceAng = Math.atan2(w * 0.25, roofH * 0.56);
      for (const endZ of [-1, 1]) {
        const gz = endZ * (d * 0.497);
        // Center king post
        addBox("darkWoodRoof", 0, roofH * 0.46, gz, bThick, roofH * 0.92, bThick * 0.85, timberHex, { aoMin: 0.85, aoMax: 1.0 });
        for (const sgn of [-1, 1]) {
          addBox("darkWoodRoof", sgn * w * 0.14, roofH * 0.28, gz, bThick * 0.85, braceH, bThick * 0.8, timberHex, {
            rz: -sgn * braceAng,
            aoMin: 0.84,
            aoMax: 1.0,
          });
        }
      }
    }

    const halfSpan = w * 0.5 + overX;
    const run = w * 0.5;
    const pitch = Math.atan2(roofH, run);
    const slopeLen = halfSpan / Math.cos(pitch);
    const slabD = d + overZ * 2;
    const woodThick = Math.max(0.011, w * 0.052);
    const snowThick = Math.max(snowThickness, w * 0.105);

    const midX = halfSpan * 0.5;
    const midY = roofH - Math.tan(pitch) * midX;

    for (const side of [-1, 1]) {
      const rz = -side * pitch;
      // Stepped wood/slate roof deck
      addBox(
        "darkWoodRoof",
        side * midX,
        midY + woodThick * 0.35,
        0,
        slopeLen,
        woodThick,
        slabD,
        roofHex,
        { rz, tileU: 0.15, tileV: 0.15, aoMin: 0.86, aoMax: 1.04 },
      );

      // Sculpted billowing snow roof slab with baked underside indigo AO (LOD: 4x1x5 near, 2x1x2 outer)
      const snowSlab = makeSculptedSnowRoof(
        slopeLen * 1.03,
        slabD * 1.03,
        snowThick,
        cx * 3.1 + cz * 5.3 + side * 1.9,
        snowTopHex,
        "#38486e",
        isNear ? 4 : 1,
        isNear ? 5 : 2,
      );
      pushGeo(
        "snowBlanket",
        snowSlab,
        side * midX * 0.99,
        midY + woodThick * 0.72 + snowThick * 0.45,
        0,
        snowTopHex,
        { rz, keepColor: true },
      );

      // Rounded overhanging eave snow lip (inner/mid hero buildings; outer slab lip already curves)
      const lipX = side * (halfSpan - 0.003);
      const lipY = roofH - Math.tan(pitch) * halfSpan + woodThick * 0.5 + snowThick * 0.35;
      if (isNear) {
        const lipCyl = unitCyl.clone().scale(snowThick * 1.08, slabD * 1.03, snowThick * 0.92);
        pushGeo("snowBlanket", lipCyl, lipX, lipY, 0, snowTopHex, { rx: Math.PI / 2, aoMin: 0.72, aoMax: 1.06 });
      }

      // Rafter tails visible underneath eaves
      if (rafters > 0 && isNear) {
        const rafterLen = overX * 1.15;
        const rafterY = roofH - Math.tan(pitch) * (run + overX * 0.45) - woodThick * 0.25;
        for (let i = 0; i < rafters; i++) {
          const rzPos = slabD * (-0.42 + (0.84 * i) / Math.max(1, rafters - 1));
          addBox(
            "darkWoodRoof",
            side * (run + overX * 0.45),
            rafterY,
            rzPos,
            rafterLen,
            woodThick * 0.65,
            Math.max(0.008, d * 0.036),
            timberHex,
            { rz, aoMin: 0.82, aoMax: 0.98 },
          );
        }
      }

      // Decorative diagonal knee-braces supporting overhanging eaves on front & back
      if (withKneeBraces && isNear && overX > 0.015) {
        for (const endZ of [-1, 1]) {
          addBox(
            "darkWoodRoof",
            side * (run + overX * 0.22),
            -overX * 0.25,
            endZ * (d * 0.46),
            overX * 0.95,
            Math.max(0.006, w * 0.034),
            Math.max(0.006, w * 0.034),
            timberHex,
            { rz: side * 0.65, aoMin: 0.82, aoMax: 1.0 },
          );
        }
      }

      // Delicate translucent icicles hanging beneath warm eaves
      if (withIcicles && isNear) {
        addIcicleRow(side * (halfSpan - 0.006), lipY - snowThick * 0.35, slabD * 0.86, 5);
      }
    }

    // Soft sculpted snow ridge roll
    const ridgeCap = unitCyl.clone().scale(snowThick * 1.48, slabD * 1.04, snowThick * 1.08);
    pushGeo("snowBlanket", ridgeCap, 0, roofH + woodThick * 0.6 + snowThick * 0.72, 0, "#92a9d2", {
      rx: Math.PI / 2,
      aoMin: 0.94,
      aoMax: 1.08,
    });

    // Dark gable fascia bargeboards (hero buildings get full bargeboards; outer keeps clean roof slab overhang)
    if (isNear) {
      for (const endZ of [-1, 1]) {
        const fz = endZ * (slabD * 0.498);
        for (const side of [-1, 1]) {
          addBox(
            "darkWoodRoof",
            side * midX,
            midY + woodThick * 0.35,
            fz,
            slopeLen * 1.02,
            woodThick * 1.42,
            0.011,
            timberHex,
            { rz: -side * pitch, aoMin: 0.85, aoMax: 1.02 },
          );
        }
        if (endZ > 0) {
          addBox("darkWoodRoof", 0, roofH + snowThick * 0.4, fz + 0.004, 0.008, roofH * 0.24, 0.008, timberHex, { aoMin: 0.88, aoMax: 1.0 });
        }
      }
    }

    cx = prevCx;
    cz = prevCz;
    baseY = prevBaseY;
    angle = prevAngle;
  }

  /**
   * Festive evergreen doorway wreath with tiny golden ribbon bow.
   */
  function addWreath(lx, ly, lz, rotY, radius = 0.015) {
    const torus = new T.TorusGeometry(radius, radius * 0.34, 4, 8);
    pushGeo("pineFoliage", torus, lx, ly, lz, "#18364e", { ry: rotY, aoMin: 0.9, aoMax: 1.08 });
    const bow = unitSphere.clone().scale(radius * 0.7, radius * 0.55, radius * 0.45);
    pushGeo("goldFinial", bow, lx, ly - radius * 0.78, lz + Math.cos(rotY) * 0.003, "#d9823b", { aoMin: 1, aoMax: 1 });
  }

  /**
   * Wooden door with frame, warm reveal jamb, stone stoop, snow canopy, and optional festive wreath.
   */
  function addDoorPorch(lx, lz, w, h, rotY, s, { lightPool = true, wreath = false, detailed = true } = {}) {
    const dx = Math.sin(rotY);
    const dz = Math.cos(rotY);
    // Stone stoop steps (2 stepped risers for hero buildings, 1 riser for outer fogged buildings)
    addBox("stone", lx + dx * (s * 0.07), s * 0.018, lz + dz * (s * 0.07), w * 1.88, s * 0.036, s * 0.16, "#495270", { ry: rotY, aoMin: 0.84, aoMax: 1.0 });
    if (detailed) {
      addBox("stone", lx + dx * (s * 0.045), s * 0.042, lz + dz * (s * 0.045), w * 1.56, s * 0.026, s * 0.11, "#525b78", { ry: rotY, aoMin: 0.88, aoMax: 1.02 });
    }

    // Timber doorframe & warm golden bounce-lit reveal
    addBox("darkWoodRoof", lx + dx * 0.004, h * 0.52, lz + dz * 0.004, w * 1.28, h * 1.08, 0.015, "#231926", { ry: rotY, aoMin: 0.84, aoMax: 1.0 });
    addBox("warmTrim", lx + dx * 0.01, h * 0.52, lz + dz * 0.01, w * 1.04, h * 0.96, 0.006, WARM_TRIM_HEX, { ry: rotY, aoMin: 0.92, aoMax: 1.0 });

    // Glowing door window pane (tile 0)
    const doorPane = unitWindow.clone().scale(w * 0.72, h * 0.46, 1);
    setWindowTileUV(doorPane, 0);
    pushGeo("litWindows", doorPane, lx + dx * 0.014, h * 0.68, lz + dz * 0.014, "#ffe09c", { ry: rotY, aoMin: 1, aoMax: 1 });

    if (wreath) {
      addWreath(lx + dx * 0.016, h * 0.34, lz + dz * 0.016, rotY, Math.max(0.01, w * 0.24));
    }

    // Porch awning & billowing snow cushion
    addBox("darkWoodRoof", lx + dx * (s * 0.062), h * 1.09, lz + dz * (s * 0.062), w * 1.85, s * 0.022, s * 0.135, "#261b2c", { ry: rotY, rx: 0.26, aoMin: 0.84, aoMax: 1.0 });
    addBox("snowBlanket", lx + dx * (s * 0.062), h * 1.09 + s * 0.018, lz + dz * (s * 0.062), w * 1.92, s * 0.022, s * 0.145, "#879ec8", { ry: rotY, rx: 0.26, aoMin: 0.78, aoMax: 1.08 });

    if (lightPool) {
      const poolPos = toWorld(lx + dx * (s * 0.13), Math.max(0.056, h * 0.72), lz + dz * (s * 0.13));
      lightPools.push({ x: poolPos.x, z: poolPos.z, r: s * 0.76, color: "#ff9b4d", alpha: "d4", emitAlpha: "92" });
      lights.push(poolPos.x, poolPos.y, poolPos.z);
    }
  }

  /**
   * Stacked firewood logs tucked beneath a cottage side eave.
   */
  function addFirewoodPile(lx, lz, s) {
    const logR = s * 0.03;
    const logLen = s * 0.14;
    for (let row = 0; row < 2; row++) {
      const count = 4 - row;
      for (let i = 0; i < count; i++) {
        const oz = (i - (count - 1) * 0.5) * logR * 1.85;
        const log = unitCyl.clone().scale(logR * 1.9, logLen, logR * 1.9);
        pushGeo("darkWoodRoof", log, lx, logR * (0.9 + row * 1.65), lz + oz, "#3a2524", {
          rz: Math.PI / 2,
          aoMin: 0.82,
          aoMax: 1.04,
        });
      }
    }
    // Thin dusting of snow atop the stacked logs
    addBox("snowBlanket", lx, logR * 3.7, lz, logLen * 0.94, logR * 0.55, logR * 5.6, "#859bc6", { aoMin: 0.86, aoMax: 1.06 });
  }

  /**
   * Stone chimney with collar rim, snow cap, and clay/terracotta chimney pot(s).
   */
  function addChimney(lx, ly, lz, w, h, d, { twinPot = false, recordSmoke = true } = {}) {
    addBox("stone", lx, ly + h * 0.5, lz, w, h, d, pick(STONE_PALETTE), { tileU: 0.1, tileV: 0.1, aoMin: 0.82, aoMax: 1.04 });
    // Stepped stone collar rim
    addBox("stone", lx, ly + h - w * 0.12, lz, w * 1.28, w * 0.28, d * 1.28, "#525b78", { tileU: 0.12, tileV: 0.12, aoMin: 0.9, aoMax: 1.06 });
    // Puffy snow rim cap
    const cap = unitCyl.clone().scale(w * 1.26, w * 0.24, d * 1.26);
    pushGeo("snowBlanket", cap, lx, ly + h + w * 0.05, lz, "#889ec8", { aoMin: 0.85, aoMax: 1.08 });

    // Clay chimney pot(s)
    const potH = w * 0.42;
    if (twinPot) {
      for (const ox of [-w * 0.24, w * 0.24]) {
        const pot = new T.CylinderGeometry(w * 0.14, w * 0.19, potH, 6);
        pushGeo("darkWoodRoof", pot, lx + ox, ly + h + potH * 0.48, lz, CLAY_POT_HEX, { aoMin: 0.86, aoMax: 1.04 });
      }
    } else {
      const pot = new T.CylinderGeometry(w * 0.18, w * 0.24, potH, 6);
      pushGeo("darkWoodRoof", pot, lx, ly + h + potH * 0.48, lz, CLAY_POT_HEX, { aoMin: 0.86, aoMax: 1.04 });
    }

    if (recordSmoke) {
      const tip = toWorld(lx, ly + h + potH + w * 0.14, lz);
      smokeEmitters.push({ x: tip.x, y: tip.y, z: tip.z });
    }
  }

  /**
   * Realistic multi-tier fluted spruce tree with snow-laden branch sprays.
   */
  function addPine(x, z, h, distR = 2.0) {
    setFrame(x, z, rng() * Math.PI * 2);
    aoPools.push({ x, z, r: h * 0.48, color: "#050819", alpha: "c4" });

    const trunkR = h * 0.052;
    const trunk = new T.CylinderGeometry(trunkR * 0.35, trunkR, h * 0.44, 6);
    pushGeo("darkWoodRoof", trunk, 0, h * 0.2, 0, "#2c1e1e", { aoMin: 0.68, aoMax: 0.98 });

    const isOuter = mobile ? distR > 1.5 : distR > 2.3;
    const tiers = mobile ? (isOuter ? 3 : 4) : isOuter ? 4 : h > 0.32 ? 6 : 5;
    const radialSegs = mobile ? (isOuter ? 6 : 7) : isOuter ? 8 : 10;
    const treeSeed = x * 13.7 + z * 29.3 + h * 41.1;
    const foliageHex = pick(PINE_PALETTE);
    const snowHex = pick(PINE_SNOW_PALETTE);

    for (let j = 0; j < tiers; j++) {
      const frac = j / (tiers - 1);
      const tierY = h * (0.21 + frac * 0.61);
      const tierH = h * (0.34 - frac * 0.11);
      const tierR = h * (0.275 - frac * 0.175) * (0.92 + rng() * 0.16);
      const rot = j * 2.39996 + rng() * 0.35;
      const lobeFreq = 6 + (j % 3);

      const foliageGeo = makeFlutedPineTier(tierR, tierH, radialSegs, treeSeed + j * 5.7, lobeFreq, 0.14);
      pushGeo("pineFoliage", foliageGeo, 0, tierY, 0, foliageHex, {
        ry: rot,
        aoMin: 0.72,
        aoMax: 1.06,
      });

      const snowGeo = makeFlutedPineTier(tierR * 0.94, tierH * 0.68, radialSegs, treeSeed + j * 5.7, lobeFreq, 0.12);
      pushGeo("pineSnow", snowGeo, 0, tierY + tierH * 0.2, 0, snowHex, {
        ry: rot + 0.04,
        aoMin: 0.84,
        aoMax: 1.1,
      });
    }
  }

  const chimneyCandidates = [];

  /**
   * 4 Distinct AAA Alpine/Nordic Building Archetypes:
   *  0: Swiss Alpine Chalet (carved 2nd-floor balcony + lantern, stacked firewood, clay chimney pot)
   *  1: Half-Timbered European Townhouse (2.5-story jettied Fachwerk on corbels, dormer, shop sign)
   *  2: Turret Corner Manor (octagonal stone turret w/ conical snow roof + projecting oriel bay window)
   *  3: Cozy Alpine Bakery / Inn (L-shaped, wide storefront bay windows, awning fairy lights, wreath)
   */
  function addCottage(x, z, a, s, archetype, distR) {
    setFrame(x, z, a);
    aoPools.push({ x, z, r: s * 1.18, color: "#05071b", alpha: "ce" });

    const wallHex = pick(WALL_PALETTE);
    const timberHex = pick(TIMBER_PALETTE);
    const roofHex = pick(ROOF_PALETTE);
    const stoneHex = pick(STONE_PALETTE);
    const snowTopHex = pick(SNOW_TOP_PALETTE);
    const isNear = distR <= (mobile ? 1.55 : 2.15);

    if (archetype === 0) {
      // --- Archetype 0: Swiss Alpine Chalet ---
      const w = s * 0.96;
      const d = s * 1.22;
      const plinthH = s * 0.24;
      const wallH = s * (0.44 + rng() * 0.12);
      const totalH = plinthH + wallH;
      const roofH = w * 0.64;

      addBox("stone", 0, plinthH * 0.5, 0, w * 1.03, plinthH, d * 1.03, stoneHex, { tileU: 0.15, tileV: 0.15, aoMin: 0.82, aoMax: 1.04 });
      if (isNear) addCornerQuoins(w * 1.04, d * 1.04, plinthH, "#555e7c", 3);

      addBox("walls", 0, plinthH + wallH * 0.5, 0, w, wallH, d, wallHex, { preserveFullV: true, vMin: 0.18, tileU: Math.max(0.2, w * 0.5), aoMin: 0.88, aoMax: 1.06 });
      addFachwerk(w, d, plinthH, wallH, timberHex, isNear);

      addGableRoof({
        baseH: totalH,
        w,
        d,
        roofH,
        overX: s * 0.13,
        overZ: s * 0.14,
        wallHex,
        roofHex,
        snowTopHex,
        timberHex,
        rafters: 4,
        isNear,
      });

      // Projecting 2nd-floor carved wooden balcony on front (+Z)
      const balY = plinthH + wallH * 0.16;
      const balW = w * 0.88;
      const balD = s * 0.17;
      const balZ = d * 0.5 + balD * 0.5;
      addBox("darkWoodRoof", 0, balY, balZ, balW, s * 0.025, balD, timberHex, { aoMin: 0.84, aoMax: 1.0 });
      // Support brackets under balcony deck
      for (const bx of [-balW * 0.36, 0, balW * 0.36]) {
        addBox("darkWoodRoof", bx, balY - s * 0.04, d * 0.5 + balD * 0.25, s * 0.022, s * 0.08, balD * 0.65, timberHex, { rx: 0.48, aoMin: 0.82, aoMax: 1.0 });
      }
      // Balcony balustrade posts & snow-capped handrail
      const railH = s * 0.14;
      const posts = isNear ? 7 : 3;
      for (let i = 0; i < posts; i++) {
        const px = balW * (-0.46 + (0.92 * i) / (posts - 1));
        addBox("darkWoodRoof", px, balY + railH * 0.5, balZ + balD * 0.44, s * 0.016, railH, s * 0.016, timberHex, { aoMin: 0.86, aoMax: 1.0 });
      }
      addBox("darkWoodRoof", 0, balY + railH, balZ + balD * 0.44, balW * 1.02, s * 0.02, s * 0.022, timberHex, { aoMin: 0.86, aoMax: 1.02 });
      addBox("snowBlanket", 0, balY + railH + s * 0.015, balZ + balD * 0.44, balW * 1.02, s * 0.016, s * 0.026, snowTopHex, { aoMin: 0.84, aoMax: 1.08 });
      // Hanging warm balcony lantern
      addBox("litWindows", balW * 0.36, balY + railH + s * 0.055, balZ + balD * 0.44, s * 0.036, s * 0.048, s * 0.036, "#ffe4a3", { aoMin: 1, aoMax: 1 });
      const bLanternW = toWorld(balW * 0.36, balY + railH + s * 0.06, balZ + balD * 0.44);
      lights.push(bLanternW.x, bLanternW.y, bLanternW.z);

      // Doorway & wreath on stone ground level
      addDoorPorch(0, d * 0.5, s * 0.21, plinthH * 0.96, 0, s, { lightPool: true, wreath: isNear && rng() > 0.35, detailed: isNear });

      // Front/back windows
      for (const side of [-1, 1]) {
        const rotY = side > 0 ? 0 : Math.PI;
        for (const ix of [-1, 1]) {
          addWindow(
            ix * w * 0.28,
            plinthH + wallH * 0.54,
            side * d * 0.5,
            w * 0.18,
            wallH * 0.42,
            rotY,
            pickWindowColor(distR),
            { shutters: isNear && side > 0, mullions: isNear, sill: isNear, tile: side > 0 ? 0 : 1 },
          );
        }
        // Attic window under gable peak
        const atticY = totalH + roofH * 0.36;
        addWindow(0, atticY, side * d * 0.493, w * 0.18, roofH * 0.32, rotY, pickWindowColor(distR), {
          mullions: isNear,
          sill: isNear,
          tile: 3,
        });
        const ap = toWorld(0, atticY, side * d * 0.52);
        lights.push(ap.x, ap.y, ap.z);
      }

      // Side windows
      for (const side of [-1, 1]) {
        const rotY = side > 0 ? Math.PI / 2 : -Math.PI / 2;
        for (const iz of [-1, 1]) {
          addWindow(side * w * 0.5, plinthH + wallH * 0.52, iz * d * 0.26, d * 0.16, wallH * 0.38, rotY, pickWindowColor(distR), {
            shutters: isNear,
            mullions: isNear,
            sill: isNear,
          });
        }
      }

      // Stacked firewood pile tucked under side eave
      if (isNear) {
        addFirewoodPile(w * 0.5 + s * 0.048, -d * 0.14, s);
      }

      const prevLen = smokeEmitters.length;
      addChimney(-w * 0.22, totalH + roofH * 0.24, -d * 0.24, s * 0.15, roofH * 0.84, s * 0.16, { twinPot: false });
      if (smokeEmitters.length > prevLen) chimneyCandidates.push({ emitter: smokeEmitters.pop(), r: distR });
    } else if (archetype === 1) {
      // --- Archetype 1: Half-Timbered European Townhouse (Fachwerk) ---
      const w1 = s * 0.96;
      const d1 = s * 1.12;
      const h1 = s * 0.36;
      const w2 = w1 * 1.1; // pronounced jettied upper floor
      const d2 = d1 * 1.08;
      const h2 = s * (0.4 + rng() * 0.08);
      const totalH = h1 + h2;
      const roofH = w2 * 0.56;

      addBox("stone", 0, h1 * 0.5, 0, w1, h1, d1, stoneHex, { tileU: 0.15, tileV: 0.15, aoMin: 0.82, aoMax: 1.04 });
      if (isNear) addCornerQuoins(w1, d1, h1, "#555e7c", 4);

      // 3D timber corbels supporting the cantilevered jetty
      if (isNear) {
        for (const sz of [-1, 1]) {
          for (const ix of [-0.36, -0.12, 0.12, 0.36]) {
            addBox("darkWoodRoof", ix * w1, h1 - s * 0.032, sz * (d1 * 0.5 + s * 0.025), s * 0.032, s * 0.065, s * 0.065, timberHex, { aoMin: 0.82, aoMax: 1.0 });
          }
        }
      }
      // Belt beam separating stories
      addBox("darkWoodRoof", 0, h1 + 0.005, 0, w2 * 1.02, s * 0.042, d2 * 1.02, timberHex, { aoMin: 0.85, aoMax: 1.0 });

      // Upper jettied half-timbered story
      addBox("walls", 0, h1 + h2 * 0.5, 0, w2, h2, d2, wallHex, { preserveFullV: true, vMin: 0.18, tileU: Math.max(0.2, w2 * 0.48), aoMin: 0.88, aoMax: 1.06 });
      addFachwerk(w2, d2, h1, h2, timberHex, true);

      addGableRoof({
        baseH: totalH,
        w: w2,
        d: d2,
        roofH,
        overX: s * 0.105,
        overZ: s * 0.095,
        wallHex,
        roofHex,
        snowTopHex,
        timberHex,
        rafters: 5,
        isNear,
      });

      // Projecting gabled dormer window on side slope
      const dormerSide = rng() > 0.5 ? 1 : -1;
      const dormerW = s * 0.32;
      const dormerH = roofH * 0.54;
      const dormerD = w2 * 0.48;
      const dormerX = dormerSide * (w2 * 0.28);
      const dormerY = totalH + roofH * 0.18;
      addBox("walls", dormerX, dormerY + dormerH * 0.5, 0, dormerD, dormerH, dormerW, wallHex, { preserveFullV: true, vMin: 0.22, aoMin: 0.9, aoMax: 1.04 });
      addGableRoof({
        lx: dormerX,
        baseH: dormerY + dormerH,
        lz: 0,
        w: dormerW,
        d: dormerD * 1.08,
        roofH: dormerW * 0.54,
        overX: s * 0.032,
        overZ: s * 0.038,
        wallHex,
        roofHex,
        snowTopHex,
        timberHex,
        ry: Math.PI / 2,
        rafters: 0,
        snowThickness: 0.012,
        isNear,
        withIcicles: false,
        withKneeBraces: false,
      });
      addWindow(
        dormerX + dormerSide * dormerD * 0.5,
        dormerY + dormerH * 0.52,
        0,
        dormerW * 0.52,
        dormerH * 0.6,
        dormerSide > 0 ? Math.PI / 2 : -Math.PI / 2,
        "#ffe4a3",
        { mullions: isNear, tile: 2 },
      );

      // Wrought-iron hanging shop sign bracket on front corner
      if (isNear) {
        const sgX = w1 * 0.46;
        const sgZ = d1 * 0.5 + s * 0.07;
        addBox("iron", sgX, h1 * 0.92, d1 * 0.5 + s * 0.04, s * 0.012, s * 0.012, s * 0.12, IRON_HEX, { aoMin: 0.85, aoMax: 1.0 });
        addBox("darkWoodRoof", sgX, h1 * 0.72, sgZ, s * 0.014, s * 0.11, s * 0.1, "#3b242a", { aoMin: 0.88, aoMax: 1.04 });
        addBox("goldFinial", sgX, h1 * 0.72, sgZ, s * 0.018, s * 0.04, s * 0.05, "#d9a252", { aoMin: 1, aoMax: 1 });
      }

      addDoorPorch(0, d1 * 0.5, s * 0.22, h1 * 0.86, 0, s, { lightPool: true, wreath: isNear && rng() > 0.5, detailed: isNear });

      for (const side of [-1, 1]) {
        const rotY = side > 0 ? 0 : Math.PI;
        for (const ix of [-1, 1]) {
          addWindow(ix * w1 * 0.31, h1 * 0.55, side * d1 * 0.5, w1 * 0.17, h1 * 0.48, rotY, pickWindowColor(distR), { shutters: isNear, mullions: isNear, sill: isNear, tile: 1 });
          addWindow(ix * w2 * 0.27, h1 + h2 * 0.52, side * d2 * 0.5, w2 * 0.17, h2 * 0.46, rotY, pickWindowColor(distR), { mullions: isNear, sill: isNear, tile: 0 });
        }
        // Arched attic window (tile 2)
        addWindow(0, totalH + roofH * 0.38, side * d2 * 0.493, w2 * 0.17, roofH * 0.32, rotY, pickWindowColor(distR), { mullions: isNear, sill: isNear, tile: 2 });
      }
      const oppSide = -dormerSide;
      const oppRot = oppSide > 0 ? Math.PI / 2 : -Math.PI / 2;
      for (const iz of [-1, 1]) {
        addWindow(oppSide * w2 * 0.5, h1 + h2 * 0.52, iz * d2 * 0.25, d2 * 0.16, h2 * 0.44, oppRot, pickWindowColor(distR), { shutters: isNear, mullions: isNear, sill: isNear });
      }

      const prevLen = smokeEmitters.length;
      addChimney(dormerSide * -w2 * 0.24, totalH + roofH * 0.24, d2 * 0.24, s * 0.16, roofH * 0.88, s * 0.17, { twinPot: true });
      if (smokeEmitters.length > prevLen) chimneyCandidates.push({ emitter: smokeEmitters.pop(), r: distR });
    } else if (archetype === 2) {
      // --- Archetype 2: Turret Corner Manor ---
      const w = s * 0.94;
      const d = s * 1.16;
      const plinthH = s * 0.22;
      const wallH = s * (0.48 + rng() * 0.12);
      const totalH = plinthH + wallH;
      const roofH = w * 0.58;

      addBox("stone", 0, plinthH * 0.5, 0, w * 1.03, plinthH, d * 1.03, stoneHex, { tileU: 0.15, tileV: 0.15, aoMin: 0.82, aoMax: 1.04 });
      if (isNear) addCornerQuoins(w * 1.04, d * 1.04, plinthH, "#555e7c", 3);

      addBox("walls", 0, plinthH + wallH * 0.5, 0, w, wallH, d, wallHex, { preserveFullV: true, vMin: 0.18, tileU: Math.max(0.2, w * 0.5), aoMin: 0.88, aoMax: 1.06 });
      addFachwerk(w, d, plinthH, wallH, timberHex, isNear);

      addGableRoof({
        baseH: totalH,
        w,
        d,
        roofH,
        overX: s * 0.11,
        overZ: s * 0.11,
        wallHex,
        roofHex,
        snowTopHex,
        timberHex,
        rafters: 4,
        isNear,
      });

      // Cylindrical/octagonal stone corner turret rising higher than eaves
      const tSide = rng() > 0.5 ? 1 : -1;
      const tx = tSide * (w * 0.44);
      const tz = d * 0.36;
      const tR = s * 0.23;
      const tH = totalH + roofH * 0.36;
      const turret = new T.CylinderGeometry(tR * 0.95, tR * 1.04, tH, 8);
      pushGeo("stone", turret, tx, tH * 0.5, tz, "#4b5472", { aoMin: 0.82, aoMax: 1.06 });
      // Corbeled cornice ring
      const cornice = new T.CylinderGeometry(tR * 1.18, tR * 0.98, s * 0.06, 8);
      pushGeo("stone", cornice, tx, tH - s * 0.02, tz, "#586280", { aoMin: 0.88, aoMax: 1.06 });
      // Steep conical turret roof + snow blanket cap + iron finial
      const tRoofH = s * 0.44;
      const tRoof = unitCone8.clone().scale(tR * 2.48, tRoofH, tR * 2.48);
      pushGeo("darkWoodRoof", tRoof, tx, tH + tRoofH * 0.48, tz, roofHex, { aoMin: 0.86, aoMax: 1.05 });
      const tSnow = unitCone8.clone().scale(tR * 2.54, tRoofH * 0.82, tR * 2.54);
      pushGeo("snowBlanket", tSnow, tx, tH + tRoofH * 0.56, tz, snowTopHex, { aoMin: 0.72, aoMax: 1.08 });
      const tFin = new T.CylinderGeometry(0.002, 0.006, s * 0.14, 4);
      pushGeo("iron", tFin, tx, tH + tRoofH + s * 0.05, tz, IRON_HEX, { aoMin: 0.9, aoMax: 1.0 });

      // Narrow glowing arched windows around the turret
      for (const wang of [-0.5, 0.4, 1.35]) {
        const wa = wang * tSide;
        addWindow(
          tx + Math.sin(wa) * tR * 0.96,
          tH * 0.74,
          tz + Math.cos(wa) * tR * 0.96,
          tR * 0.32,
          tH * 0.18,
          wa,
          "#ffe4a3",
          { mullions: false, tile: 2, sill: true },
        );
      }

      // Projecting 2nd-floor oriel / bay window on opposite side
      const bSide = -tSide;
      const bx = bSide * (w * 0.54);
      const by = plinthH + wallH * 0.55;
      addBox("walls", bx, by, 0, s * 0.16, wallH * 0.62, d * 0.38, wallHex, { preserveFullV: true, vMin: 0.2, aoMin: 0.9, aoMax: 1.04 });
      addBox("darkWoodRoof", bx, by + wallH * 0.34, 0, s * 0.2, s * 0.04, d * 0.44, timberHex, { aoMin: 0.84, aoMax: 1.0 });
      addBox("snowBlanket", bx, by + wallH * 0.38, 0, s * 0.21, s * 0.036, d * 0.46, snowTopHex, { aoMin: 0.82, aoMax: 1.08 });
      addWindow(bx + bSide * s * 0.08, by, 0, d * 0.24, wallH * 0.44, bSide > 0 ? Math.PI / 2 : -Math.PI / 2, "#ffdf9e", {
        mullions: isNear,
        tile: 1,
        sill: true,
      });

      addDoorPorch(-tSide * w * 0.16, d * 0.5, s * 0.21, plinthH * 1.02, 0, s, { lightPool: true, wreath: isNear, detailed: isNear });
      for (const side of [-1, 1]) {
        const rotY = side > 0 ? 0 : Math.PI;
        addWindow(-tSide * w * 0.18, plinthH + wallH * 0.54, side * d * 0.5, w * 0.2, wallH * 0.44, rotY, pickWindowColor(distR), { shutters: isNear, mullions: isNear, sill: isNear, tile: 0 });
        addWindow(0, totalH + roofH * 0.38, side * d * 0.493, w * 0.16, roofH * 0.3, rotY, pickWindowColor(distR), { mullions: isNear, sill: isNear, tile: 3 });
      }

      const prevLen = smokeEmitters.length;
      addChimney(bSide * w * 0.2, totalH + roofH * 0.25, -d * 0.28, s * 0.15, roofH * 0.86, s * 0.16, { twinPot: false });
      if (smokeEmitters.length > prevLen) chimneyCandidates.push({ emitter: smokeEmitters.pop(), r: distR });
    } else {
      // --- Archetype 3: Cozy Alpine Bakery / Inn (L-shaped, wide bay windows, fairy-light awning) ---
      const w = s * 0.98;
      const d = s * 1.24;
      const plinthH = s * 0.18;
      const wallH = s * (0.46 + rng() * 0.1);
      const totalH = plinthH + wallH;
      const roofH = w * 0.58;

      addBox("stone", 0, plinthH * 0.5, 0, w * 1.03, plinthH, d * 1.03, stoneHex, { tileU: 0.15, tileV: 0.15, aoMin: 0.82, aoMax: 1.04 });
      addBox("walls", 0, plinthH + wallH * 0.5, 0, w, wallH, d, wallHex, { preserveFullV: true, vMin: 0.18, tileU: Math.max(0.2, w * 0.5), aoMin: 0.88, aoMax: 1.06 });
      addFachwerk(w, d, plinthH, wallH, timberHex, isNear);
      addGableRoof({
        baseH: totalH,
        w,
        d,
        roofH,
        overX: s * 0.11,
        overZ: s * 0.1,
        wallHex,
        roofHex,
        snowTopHex,
        timberHex,
        rafters: 4,
        isNear,
      });

      // Perpendicular side wing
      const wingSide = rng() > 0.5 ? 1 : -1;
      const wingW = s * 0.58;
      const wingD = s * 0.64;
      const wingH = wallH * 0.9;
      const wingTotalH = plinthH + wingH;
      const wingX = wingSide * (w * 0.42 + wingD * 0.25);
      const wingZ = d * 0.12;

      addBox("stone", wingX, plinthH * 0.5, wingZ, wingD * 1.04, plinthH, wingW * 1.04, stoneHex, { tileU: 0.15, tileV: 0.15, aoMin: 0.82, aoMax: 1.04 });
      addBox("walls", wingX, plinthH + wingH * 0.5, wingZ, wingD, wingH, wingW, wallHex, { preserveFullV: true, vMin: 0.18, aoMin: 0.88, aoMax: 1.05 });
      addGableRoof({
        lx: wingX,
        baseH: wingTotalH,
        lz: wingZ,
        w: wingW,
        d: wingD * 1.16,
        roofH: wingW * 0.56,
        overX: s * 0.08,
        overZ: s * 0.08,
        wallHex,
        roofHex,
        snowTopHex,
        timberHex,
        ry: Math.PI / 2,
        rafters: 0,
        isNear,
      });

      // Wide glowing bakery/inn storefront window & timber snow awning with fairy-light dots
      const awZ = d * 0.5 + s * 0.075;
      const awY = plinthH + wallH * 0.64;
      addWindow(wingSide * w * 0.22, plinthH + wallH * 0.36, d * 0.5, w * 0.34, wallH * 0.48, 0, "#ffe4a3", {
        mullions: isNear,
        tile: 1,
        sill: true,
        warmReveal: true,
      });
      addBox("darkWoodRoof", wingSide * w * 0.22, awY, awZ, w * 0.46, s * 0.022, s * 0.14, timberHex, { rx: 0.28, aoMin: 0.84, aoMax: 1.0 });
      addBox("snowBlanket", wingSide * w * 0.22, awY + s * 0.018, awZ, w * 0.48, s * 0.022, s * 0.15, snowTopHex, { rx: 0.28, aoMin: 0.82, aoMax: 1.08 });

      // Tiny warm fairy-light dots draped along awning eave
      if (isNear) {
        const dotCount = 5;
        for (let i = 0; i < dotCount; i++) {
          const fx = wingSide * w * 0.22 + w * (-0.19 + (0.38 * i) / (dotCount - 1));
          const fy = awY - s * 0.022 - Math.sin((i / (dotCount - 1)) * Math.PI) * s * 0.014;
          const bead = unitSphere.clone().scale(s * 0.024, s * 0.024, s * 0.024);
          pushGeo("litWindows", bead, fx, fy, awZ + s * 0.068, "#ffe7a8", { aoMin: 1, aoMax: 1 });
        }
      }

      addDoorPorch(-wingSide * w * 0.18, d * 0.5, s * 0.24, totalH * 0.7, 0, s, { lightPool: true, wreath: isNear, detailed: isNear });

      // Corner wrought-iron lamp post near wing
      const postX = wingX + wingSide * wingD * 0.46;
      const postZ = wingZ + wingW * 0.58;
      addBox("iron", postX, s * 0.14, postZ, s * 0.024, s * 0.28, s * 0.024, IRON_HEX, { aoMin: 0.85, aoMax: 1.0 });
      addBox("litWindows", postX, s * 0.29, postZ, s * 0.052, s * 0.06, s * 0.052, "#ffe4a3", { aoMin: 1, aoMax: 1 });
      const sconceW = toWorld(postX, s * 0.3, postZ);
      lights.push(sconceW.x, sconceW.y, sconceW.z);
      lightPools.push({ x: sconceW.x, z: sconceW.z, r: s * 0.42, color: "#ff9d4d", alpha: "b4", emitAlpha: "74" });

      // Wing & rear windows
      addWindow(wingX, plinthH + wingH * 0.48, wingZ + wingW * 0.5, wingD * 0.34, wingH * 0.46, 0, "#ffdf9e", { shutters: isNear, mullions: isNear, sill: isNear, tile: 0 });
      addWindow(wingX + wingSide * wingD * 0.5, plinthH + wingH * 0.48, wingZ, wingW * 0.34, wingH * 0.44, wingSide > 0 ? Math.PI / 2 : -Math.PI / 2, "#f5c17a", { mullions: isNear, sill: isNear, tile: 1 });
      addWindow(0, totalH + roofH * 0.36, d * 0.493, w * 0.17, roofH * 0.32, 0, "#ffe4a3", { mullions: isNear, sill: isNear, tile: 3 });
      addWindow(0, totalH + roofH * 0.36, -d * 0.493, w * 0.17, roofH * 0.32, Math.PI, pickWindowColor(distR), { mullions: isNear, sill: isNear, tile: 3 });
      addWindow(0, plinthH + wallH * 0.48, -d * 0.5, w * 0.22, wallH * 0.42, Math.PI, pickWindowColor(distR), { mullions: isNear, sill: isNear });

      const oppSide = -wingSide;
      const oppRot = oppSide > 0 ? Math.PI / 2 : -Math.PI / 2;
      for (const iz of [-1, 1]) {
        addWindow(oppSide * w * 0.5, plinthH + wallH * 0.48, iz * d * 0.25, d * 0.16, wallH * 0.38, oppRot, pickWindowColor(distR), { shutters: isNear, mullions: isNear, sill: isNear });
      }

      const prevLen = smokeEmitters.length;
      addChimney(-wingSide * w * 0.24, totalH + roofH * 0.26, -d * 0.26, s * 0.15, roofH * 0.85, s * 0.16, { twinPot: true });
      if (smokeEmitters.length > prevLen) chimneyCandidates.push({ emitter: smokeEmitters.pop(), r: distR });
    }
  }

  /**
   * Upgraded Gothic Alpine Church landmark at cx = 0.89, cz = -1.16, angle = -0.28:
   * - Stone nave w/ stepped side buttresses, lancet windows, sculpted snow roof
   * - Glowing circular rose window on nave facade
   * - Tall bell tower w/ 4 stepped corner buttresses, arched belfry w/ recessed dark bell chamber,
   *   snow-ribbed octagonal spire, and radiant golden cross finial.
   */
  function addChurch() {
    const chX = 0.89;
    const chZ = -1.16;
    const chAngle = -0.28;
    setFrame(chX, chZ, chAngle);

    aoPools.push({ x: chX, z: chZ, r: 0.44, color: "#05071b", alpha: "d4" });
    const navePoolPos = toWorld(0, 0, -0.24);
    aoPools.push({ x: navePoolPos.x, z: navePoolPos.z, r: 0.36, color: "#05071b", alpha: "c6" });

    const stoneMain = "#4b506c";
    const stoneTrim = "#5a607e";
    const snowTopHex = "#859bc6";
    const slateHex = "#262338";

    // --- Stone Nave ---
    const naveW = 0.22;
    const naveD = 0.36;
    const naveH = 0.21;
    const naveZ = -0.23;
    addBox("stone", 0, naveH * 0.5, naveZ, naveW, naveH, naveD, stoneMain, { tileU: 0.12, tileV: 0.12, aoMin: 0.84, aoMax: 1.05 });
    addBox("stone", 0, 0.025, naveZ, naveW * 1.14, 0.05, naveD * 1.06, stoneTrim, { tileU: 0.12, tileV: 0.12, aoMin: 0.8, aoMax: 1.0 });

    for (const side of [-1, 1]) {
      for (const bz of [-0.08, -0.23, -0.38]) {
        addBox("stone", side * (naveW * 0.54), naveH * 0.36, bz, 0.032, naveH * 0.72, 0.034, stoneTrim, { aoMin: 0.84, aoMax: 1.02 });
        addBox("stone", side * (naveW * 0.52), naveH * 0.72, bz, 0.022, naveH * 0.26, 0.028, stoneTrim, { aoMin: 0.86, aoMax: 1.02 });
        addBox("snowBlanket", side * (naveW * 0.54), naveH * 0.86, bz, 0.034, 0.012, 0.038, snowTopHex, { aoMin: 0.86, aoMax: 1.08 });
      }
      for (const wz of [-0.155, -0.305]) {
        addWindow(side * naveW * 0.5, naveH * 0.56, wz, 0.038, 0.1, side > 0 ? Math.PI / 2 : -Math.PI / 2, "#ffe09c", {
          frame: true,
          sill: true,
          mullions: true,
          tile: 2,
          trimHex: "#2a2338",
        });
      }
    }

    // Glowing circular rose window on back nave gable facade
    const roseR = 0.044;
    const roseZ = naveZ - naveD * 0.5 - 0.005;
    const roseFrame = new T.TorusGeometry(roseR, 0.008, 6, 16);
    pushGeo("stone", roseFrame, 0, naveH + 0.042, roseZ, stoneTrim, { aoMin: 0.88, aoMax: 1.05 });
    const roseGlass = new T.CircleGeometry(roseR * 0.94, 16);
    setWindowTileUV(roseGlass, 2);
    pushGeo("litWindows", roseGlass, 0, naveH + 0.042, roseZ - 0.002, "#ffe4a3", { ry: Math.PI, aoMin: 1, aoMax: 1 });
    // Thin stone tracery cross inside rose window
    addBox("stone", 0, naveH + 0.042, roseZ - 0.003, roseR * 1.9, 0.005, 0.006, stoneTrim, { aoMin: 0.9, aoMax: 1.0 });
    addBox("stone", 0, naveH + 0.042, roseZ - 0.003, 0.005, roseR * 1.9, 0.006, stoneTrim, { aoMin: 0.9, aoMax: 1.0 });

    // Nave steep sculpted snow roof
    addGableRoof({
      lx: 0,
      baseH: naveH,
      lz: naveZ,
      w: naveW,
      d: naveD,
      roofH: 0.15,
      overX: 0.032,
      overZ: 0.03,
      wallHex: stoneMain,
      roofHex: slateHex,
      snowTopHex,
      timberHex: "#231c2e",
      rafters: 0,
      snowThickness: 0.017,
      isNear: true,
      withIcicles: true,
      withKneeBraces: false,
    });

    // --- Tall Square Stone Bell Tower ---
    const tw = 0.168;
    const th = 0.52;
    addBox("stone", 0, th * 0.5, 0, tw, th, tw, stoneMain, { tileU: 0.12, tileV: 0.12, aoMin: 0.82, aoMax: 1.06 });
    addBox("stone", 0, 0.038, 0, tw * 1.2, 0.076, tw * 1.2, stoneTrim, { aoMin: 0.8, aoMax: 1.02 });
    addBox("stone", 0, th * 0.44, 0, tw * 1.12, 0.024, tw * 1.12, stoneTrim, { aoMin: 0.86, aoMax: 1.04 });
    addBox("snowBlanket", 0, th * 0.44 + 0.015, 0, tw * 1.14, 0.011, tw * 1.14, snowTopHex, { aoMin: 0.86, aoMax: 1.08 });

    // 4 stepped corner buttresses w/ snow caps
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const bx = sx * (tw * 0.53);
        const bz = sz * (tw * 0.53);
        addBox("stone", bx, th * 0.24, bz, 0.042, th * 0.48, 0.042, stoneTrim, { aoMin: 0.8, aoMax: 1.02 });
        addBox("snowBlanket", bx, th * 0.48 + 0.009, bz, 0.046, 0.016, 0.046, snowTopHex, { aoMin: 0.84, aoMax: 1.08 });
        addBox("stone", sx * (tw * 0.5), th * 0.62, sz * (tw * 0.5), 0.028, th * 0.34, 0.028, stoneTrim, { aoMin: 0.86, aoMax: 1.04 });
        addBox("snowBlanket", sx * (tw * 0.5), th * 0.79 + 0.008, sz * (tw * 0.5), 0.032, 0.013, 0.032, snowTopHex, { aoMin: 0.86, aoMax: 1.08 });
      }
    }

    // Front arched wooden entrance porch with festive wreath
    addDoorPorch(0, tw * 0.5, 0.06, 0.12, 0, 0.25, { lightPool: true, wreath: true });

    // Recessed glowing lancets & arched dark belfry chamber openings on all 4 faces
    for (const face of [
      { x: 0, z: tw * 0.5, ry: 0 },
      { x: 0, z: -tw * 0.5, ry: Math.PI },
      { x: tw * 0.5, z: 0, ry: Math.PI / 2 },
      { x: -tw * 0.5, z: 0, ry: -Math.PI / 2 },
    ]) {
      const dx = Math.sin(face.ry);
      const dz = Math.cos(face.ry);
      // Recessed dark belfry opening framed by stone arch & warm interior spill
      addBox("iron", face.x + dx * 0.002, th * 0.83, face.z + dz * 0.002, 0.05, 0.105, 0.008, "#100c18", { ry: face.ry, aoMin: 1, aoMax: 1 });
      addBox("warmTrim", face.x + dx * 0.006, th * 0.78, face.z + dz * 0.006, 0.054, 0.009, 0.01, WARM_TRIM_HEX, { ry: face.ry, aoMin: 0.9, aoMax: 1 });
      // Tiny bronze bell silhouette glowing inside belfry
      const bell = new T.ConeGeometry(0.015, 0.032, 6);
      pushGeo("goldFinial", bell, face.x + dx * 0.007, th * 0.835, face.z + dz * 0.007, "#d9a252", { aoMin: 0.8, aoMax: 1.0 });
      // Lower glowing lancet window
      addWindow(face.x, th * 0.58, face.z, 0.032, 0.075, face.ry, "#ffdf9e", { sill: true, frame: true, mullions: true, tile: 2, trimHex: "#282136" });
    }

    // Belfry cornice & crisp snow ledge
    addBox("stone", 0, th - 0.01, 0, tw * 1.26, 0.03, tw * 1.26, stoneTrim, { aoMin: 0.88, aoMax: 1.06 });
    addBox("snowBlanket", 0, th + 0.014, 0, tw * 1.34, 0.026, tw * 1.34, "#8ea4ce", { aoMin: 0.84, aoMax: 1.08 });

    // Tall octagonal spire with snow ribbing
    const spireH = 0.36;
    const spireR = 0.132;
    const spire = new T.ConeGeometry(spireR, spireH, 8, 2);
    pushGeo("darkWoodRoof", spire, 0, th + 0.022 + spireH * 0.5, 0, "#292e48", { ry: Math.PI / 8, aoMin: 0.84, aoMax: 1.08 });
    for (let k = 0; k < 4; k++) {
      const ang = (k * Math.PI) / 2 + Math.PI / 8;
      const rib = new T.ConeGeometry(spireR * 0.84, spireH * 0.92, 4, 1);
      pushGeo("snowBlanket", rib, Math.sin(ang) * 0.004, th + 0.044 + spireH * 0.44, Math.cos(ang) * 0.004, "#7b91bc", { ry: ang, aoMin: 0.72, aoMax: 1.06 });
    }
    const spireSnow = new T.ConeGeometry(spireR * 1.06, spireH * 0.3, 8, 1);
    pushGeo("snowBlanket", spireSnow, 0, th + 0.078, 0, "#8aa0ca", { ry: Math.PI / 8, aoMin: 0.8, aoMax: 1.08 });

    // Radiant golden cross finial
    const finialBaseY = th + 0.022 + spireH;
    const finialOrb = unitSphere.clone().scale(0.026, 0.026, 0.026);
    pushGeo("goldFinial", finialOrb, 0, finialBaseY + 0.009, 0, "#f2cf82", { aoMin: 1, aoMax: 1 });
    addBox("goldFinial", 0, finialBaseY + 0.06, 0, 0.01, 0.102, 0.01, "#f2cf82", { aoMin: 1, aoMax: 1 });
    addBox("goldFinial", 0, finialBaseY + 0.076, 0, 0.052, 0.009, 0.009, "#f2cf82", { aoMin: 1, aoMax: 1 });

    const crossTip = toWorld(0, finialBaseY + 0.078, 0);
    lights.push(crossTip.x, crossTip.y, crossTip.z);
  }

  function addPlazaCurb() {
    const curbR = 0.58;
    const segs = 36;
    const dAng = (Math.PI * 2) / segs;
    const segLen = 2 * Math.PI * curbR * (0.91 / segs);
    for (let i = 0; i < segs; i++) {
      const a = i * dAng;
      const sx = Math.sin(a) * curbR;
      const sz = Math.cos(a) * curbR;
      setFrame(sx, sz, a);
      const h = 0.022 + rng() * 0.006;
      const w = segLen;
      const d = 0.038 + rng() * 0.006;
      addBox("stone", 0, h * 0.5, 0, w, h, d, pick(STONE_PALETTE), { tileU: 0.08, tileV: 0.08, aoMin: 0.82, aoMax: 1.04 });
      if (rng() > 0.14) {
        addBox("snowBlanket", 0, h + 0.004, (rng() - 0.5) * 0.006, w * 0.9, 0.01, d * 0.82, "#879ec8", { aoMin: 0.84, aoMax: 1.08 });
      }
      // Subtle low stone bollard every 6th segment outside front sightline
      if (i % 6 === 0 && !isInSightline(sx, sz)) {
        addBox("stone", 0, 0.032, 0, 0.024, 0.064, 0.024, "#525b78", { aoMin: 0.84, aoMax: 1.04 });
        addBox("snowBlanket", 0, 0.068, 0, 0.028, 0.012, 0.028, "#8ca2cc", { aoMin: 0.88, aoMax: 1.08 });
      }
    }
  }

  function addStreetlamps() {
    for (let i = 0; i < 22; i++) {
      const a = (i * Math.PI) / 11;
      const lx = 0.66 * Math.sin(a);
      const lz = 0.66 * Math.cos(a);
      setFrame(lx, lz, a);

      addBox("iron", 0, 0.011, 0, 0.028, 0.022, 0.028, IRON_HEX, { aoMin: 0.82, aoMax: 1.0 });
      addBox("iron", 0, 0.025, 0, 0.019, 0.012, 0.019, "#2a2338", { aoMin: 0.86, aoMax: 1.0 });
      const post = new T.CylinderGeometry(0.0036, 0.0062, 0.056, 6);
      pushGeo("iron", post, 0, 0.052, 0, IRON_HEX, { aoMin: 0.84, aoMax: 1.0 });
      const collar = unitCyl.clone().scale(0.014, 0.005, 0.014);
      pushGeo("iron", collar, 0, 0.072, 0, "#302840", { aoMin: 0.88, aoMax: 1.04 });

      const glass = unitCyl.clone().scale(0.02, 0.027, 0.02);
      setWindowTileUV(glass, 0);
      pushGeo("litWindows", glass, 0, 0.088, 0, "#ffeab0", { aoMin: 1, aoMax: 1 });

      const cap = unitCone4.clone().scale(0.042, 0.022, 0.042);
      pushGeo("iron", cap, 0, 0.111, 0, "#1c1626", { ry: Math.PI / 4, aoMin: 0.85, aoMax: 1.0 });
      const snowCap = unitCone4.clone().scale(0.034, 0.013, 0.034);
      pushGeo("snowBlanket", snowCap, 0, 0.119, 0, "#8aa0ca", { ry: Math.PI / 4, aoMin: 0.86, aoMax: 1.08 });
      const fin = unitSphere.clone().scale(0.008, 0.012, 0.008);
      pushGeo("goldFinial", fin, 0, 0.125, 0, "#f2cf82", { aoMin: 1, aoMax: 1 });

      lightPools.push({ x: lx, z: lz, r: 0.11, color: "#ffae54", alpha: "96", emitAlpha: "66" });
      lights.push(lx, 0.094 + baseY, lz);
    }
  }

  function addPlazaFurniture() {
    const benchAngles = [-2.68, -1.78, -0.92, 0.98, 1.88, 2.65];
    for (const a of benchAngles) {
      const bx = Math.sin(a) * 0.74;
      const bz = Math.cos(a) * 0.74;
      if (isInSightline(bx, bz)) continue;
      setFrame(bx, bz, a + Math.PI);
      for (const sx of [-0.038, 0.038]) {
        addBox("iron", sx, 0.016, 0, 0.008, 0.032, 0.028, IRON_HEX, { aoMin: 0.82, aoMax: 1.0 });
        addBox("iron", sx, 0.035, -0.01, 0.007, 0.029, 0.007, IRON_HEX, { rx: -0.18, aoMin: 0.84, aoMax: 1.0 });
        // Curved wrought-iron armrest
        const arm = new T.TorusGeometry(0.011, 0.0025, 4, 6, Math.PI);
        pushGeo("iron", arm, sx, 0.038, 0.002, IRON_HEX, { ry: Math.PI / 2, aoMin: 0.86, aoMax: 1.0 });
      }
      addBox("darkWoodRoof", 0, 0.031, 0.002, 0.096, 0.007, 0.028, "#342632", { aoMin: 0.86, aoMax: 1.02 });
      addBox("darkWoodRoof", 0, 0.044, -0.012, 0.096, 0.014, 0.006, "#342632", { rx: -0.18, aoMin: 0.86, aoMax: 1.02 });
      addBox("snowBlanket", 0, 0.037, 0.003, 0.088, 0.007, 0.02, "#879ec8", { aoMin: 0.86, aoMax: 1.08 });
      addBox("snowBlanket", 0, 0.052, -0.013, 0.084, 0.006, 0.008, "#8da4ce", { aoMin: 0.88, aoMax: 1.08 });
    }

    const fenceArcs = [
      [-2.42, -2.04],
      [-1.54, -1.16],
      [1.22, 1.62],
      [2.12, 2.42],
    ];
    for (const [a0, a1] of fenceArcs) {
      const steps = 3;
      const rF = 0.77;
      for (let i = 0; i <= steps; i++) {
        const a = a0 + ((a1 - a0) * i) / steps;
        const fx = Math.sin(a) * rF;
        const fz = Math.cos(a) * rF;
        if (isInSightline(fx, fz)) continue;
        setFrame(fx, fz, a);
        addBox("darkWoodRoof", 0, 0.026, 0, 0.014, 0.052, 0.014, "#312430", { aoMin: 0.82, aoMax: 1.0 });
        addBox("snowBlanket", 0, 0.054, 0, 0.017, 0.009, 0.017, "#8aa0ca", { aoMin: 0.88, aoMax: 1.08 });
        if (i < steps) {
          const aNext = a0 + ((a1 - a0) * (i + 1)) / steps;
          const aMid = (a + aNext) * 0.5;
          const mx = Math.sin(aMid) * rF;
          const mz = Math.cos(aMid) * rF;
          if (!isInSightline(mx, mz)) {
            setFrame(mx, mz, aMid);
            const railLen = rF * Math.abs(aNext - a);
            addBox("darkWoodRoof", 0, 0.038, 0, railLen, 0.007, 0.007, "#2d222c", { aoMin: 0.84, aoMax: 1.0 });
            addBox("darkWoodRoof", 0, 0.021, 0, railLen, 0.007, 0.007, "#2d222c", { aoMin: 0.82, aoMax: 1.0 });
            addBox("snowBlanket", 0, 0.043, 0, railLen * 0.96, 0.006, 0.008, "#889ec8", { aoMin: 0.88, aoMax: 1.08 });
          }
        }
      }
    }
  }

  // --- Populate Village Rings [1.08, 1.86, 2.81, 3.95] ---
  let archCounter = 0;
  for (const r of [1.08, 1.86, 2.81, 3.95]) {
    const n = Math.floor(r * 11);
    for (let i = 0; i < n; i++) {
      const a = (i * Math.PI * 2) / n + r * 0.4;
      const jitterR = r + (rng() - 0.5) * 0.09;
      const x = Math.sin(a) * jitterR;
      const z = Math.cos(a) * jitterR;

      if (r < 0.72 || isInSightline(x, z)) continue;
      if (Math.hypot(x - 0.89, z - -1.16) < 0.48) continue;

      if (rng() < 0.74) {
        const archetype = (archCounter++) % 4;
        const scale = 0.168 + rng() * 0.08;
        addCottage(x, z, a + (rng() * 0.48 - 0.24), scale, archetype, jitterR);
      } else {
        addPine(x, z, 0.28 + rng() * 0.26, jitterR);
      }

      if (rng() > 0.28) {
        const pa = a + 0.25 / r;
        const pr = r + (rng() - 0.5) * 0.12;
        const px = Math.sin(pa) * pr;
        const pz = Math.cos(pa) * pr;
        if (!isInSightline(px, pz) && Math.hypot(px - 0.89, pz - -1.16) > 0.34) {
          addPine(px, pz, 0.15 + rng() * 0.23, pr);
        }
      }
    }
  }

  // Select ~12 chimneys evenly from inner & mid rings
  chimneyCandidates.sort((a, b) => a.r - b.r);
  const poolCap = Math.min(chimneyCandidates.length, 28);
  const targetSmoke = Math.min(12, poolCap);
  if (targetSmoke > 0) {
    const stride = poolCap / targetSmoke;
    for (let i = 0; i < targetSmoke; i++) {
      const idx = Math.min(poolCap - 1, Math.floor(i * stride + rng() * Math.max(1, stride * 0.5)));
      smokeEmitters.push(chimneyCandidates[idx].emitter);
    }
  }

  addChurch();
  addPlazaCurb();
  addStreetlamps();
  addPlazaFurniture();

  unitCyl.dispose();
  unitCone4.dispose();
  unitCone8.dispose();
  unitSphere.dispose();
  unitWindow.dispose();

  const geometries = {
    terrain: buildTerrainGeometry(mobile),
    walls: safeMerge(buckets.walls, "walls"),
    stone: safeMerge(buckets.stone, "stone"),
    darkWoodRoof: safeMerge(buckets.darkWoodRoof, "darkWoodRoof"),
    snowBlanket: safeMerge(buckets.snowBlanket, "snowBlanket"),
    pineFoliage: safeMerge(buckets.pineFoliage, "pineFoliage"),
    pineSnow: safeMerge(buckets.pineSnow, "pineSnow"),
    iron: safeMerge(buckets.iron, "iron"),
    litWindows: safeMerge(buckets.litWindows, "litWindows"),
    goldFinial: safeMerge(buckets.goldFinial, "goldFinial"),
    warmTrim: safeMerge(buckets.warmTrim, "warmTrim"),
    icicles: safeMerge(buckets.icicles, "icicles"),
  };

  const bulbs = new T.BufferGeometry();
  bulbs.setAttribute("position", new T.Float32BufferAttribute(lights, 3));
  geometries.bulbs = bulbs;

  return {
    geometries,
    aoPools,
    lightPools,
    smokeEmitters,
  };
}

export function disposeGeometryBundle(geometries) {
  if (!geometries) return;
  for (const g of Object.values(geometries)) {
    if (g && g.isBufferGeometry) g.dispose();
  }
}
