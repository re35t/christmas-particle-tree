import * as T from "three";

// Deterministic PRNG (Mulberry32) so textures and village layout never drift.
export function createRng(seed = 2424) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(width, height = width) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  return { canvas, ctx };
}

function configureTexture(canvas, { srgb = false, repeat = false, anisotropy = 4 } = {}) {
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
  if (repeat) {
    tex.wrapS = T.RepeatWrapping;
    tex.wrapT = T.RepeatWrapping;
  } else {
    tex.wrapS = T.ClampToEdgeWrapping;
    tex.wrapT = T.ClampToEdgeWrapping;
  }
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function releaseCanvas(canvas) {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

const NOOP_GRAD = { addColorStop() {} };
function makeNoopCtx() {
  return new Proxy(
    {},
    {
      get(_, prop) {
        if (prop === "createRadialGradient" || prop === "createLinearGradient") {
          return () => NOOP_GRAD;
        }
        return () => {};
      },
      set() {
        return true;
      },
    },
  );
}

/**
 * Converts a grayscale height canvas into an OpenGL tangent-space normal map canvas
 * using a 3x3 Sobel kernel. Seamless wrapping is used for tiling textures; clamping for terrain.
 */
export function heightCanvasToNormalCanvas(heightCanvas, strength = 2.0, wrap = true) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext("2d", { willReadFrequently: true });
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const { canvas: outCanvas, ctx: outCtx } = makeCanvas(w, h);
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;
  const inv255 = 1 / 255;
  const w1 = w - 1;
  const h1 = h - 1;

  for (let y = 0; y < h; y++) {
    const yPrev = wrap ? (y === 0 ? h1 : y - 1) : y === 0 ? 0 : y - 1;
    const yNext = wrap ? (y === h1 ? 0 : y + 1) : y === h1 ? h1 : y + 1;
    const rowPrev = yPrev * w;
    const rowCurr = y * w;
    const rowNext = yNext * w;

    for (let x = 0; x < w; x++) {
      const xPrev = wrap ? (x === 0 ? w1 : x - 1) : x === 0 ? 0 : x - 1;
      const xNext = wrap ? (x === w1 ? 0 : x + 1) : x === w1 ? w1 : x + 1;

      const tl = src[(rowPrev + xPrev) << 2] * inv255;
      const t = src[(rowPrev + x) << 2] * inv255;
      const tr = src[(rowPrev + xNext) << 2] * inv255;
      const l = src[(rowCurr + xPrev) << 2] * inv255;
      const r = src[(rowCurr + xNext) << 2] * inv255;
      const bl = src[(rowNext + xPrev) << 2] * inv255;
      const b = src[(rowNext + x) << 2] * inv255;
      const br = src[(rowNext + xNext) << 2] * inv255;

      // Sobel gradient (OpenGL +Y up: canvas row decreases upward)
      const dX = tr + 2 * r + br - (tl + 2 * l + bl);
      const dY = tl + 2 * t + tr - (bl + 2 * b + br);

      let nx = -dX * strength;
      let ny = dY * strength;
      let nz = 1.0;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (rowCurr + x) << 2;
      dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

function drawRadialPool(ctx, x, z, r, hexColor, alphaHex = "ff") {
  if (r <= 0) return;
  const grad = ctx.createRadialGradient(x, z, 0, x, z, r);
  grad.addColorStop(0, hexColor + alphaHex);
  grad.addColorStop(
    0.45,
    hexColor +
      Math.round(parseInt(alphaHex, 16) * 0.45)
        .toString(16)
        .padStart(2, "0"),
  );
  grad.addColorStop(1, hexColor + "00");
  ctx.fillStyle = grad;
  ctx.fillRect(x - r, z - r, r * 2, r * 2);
}

/**
 * Generates the 1536x1536 ground terrain texture set (albedo, Sobel normal, roughness, emissive).
 * World space covers [-6, 6] x [-6, 6] with 128 px per world unit.
 */
export function createGroundTextures({
  terrainHeight,
  aoPools = [],
  lightPools = [],
  seed = 2424,
  mobile = false,
}) {
  const SIZE = mobile ? 512 : 1024;
  const EMISSIVE_SIZE = 256;
  const HALF = SIZE / 2;
  const SCALE = SIZE / 12; // px / world unit (derived from SIZE so UV stays identical)
  const rng = createRng(seed ^ 0x9e3779b9);

  const { canvas: albedoC, ctx: aCtx } = makeCanvas(SIZE);
  const { canvas: heightC, ctx: hCtx } = mobile ? { canvas: null, ctx: makeNoopCtx() } : makeCanvas(SIZE);
  const { canvas: roughC, ctx: rCtx } = mobile ? { canvas: null, ctx: makeNoopCtx() } : makeCanvas(SIZE);
  const { canvas: emitC, ctx: eCtx } = makeCanvas(EMISSIVE_SIZE);

  aCtx.save();
  aCtx.translate(HALF, HALF);
  aCtx.scale(SCALE, SCALE);
  aCtx.fillStyle = "#1d2748";
  aCtx.fillRect(-6, -6, 12, 12);

  hCtx.save();
  hCtx.translate(HALF, HALF);
  hCtx.scale(SCALE, SCALE);
  hCtx.fillStyle = "rgb(128,128,128)";
  hCtx.fillRect(-6, -6, 12, 12);

  rCtx.save();
  rCtx.translate(HALF, HALF);
  rCtx.scale(SCALE, SCALE);
  // Matte snow roughness ~0.78 -> 199
  rCtx.fillStyle = "rgb(199,199,199)";
  rCtx.fillRect(-6, -6, 12, 12);

  eCtx.save();
  eCtx.fillStyle = "#000000";
  eCtx.fillRect(0, 0, EMISSIVE_SIZE, EMISSIVE_SIZE);
  const eScale = EMISSIVE_SIZE / 12;
  eCtx.translate(EMISSIVE_SIZE / 2, EMISSIVE_SIZE / 2);
  eCtx.scale(eScale, eScale);

  // Soft twilight glow around center valley
  drawRadialPool(aCtx, 0, 0, 3.4, "#283662", "b8");
  drawRadialPool(aCtx, 0, 0, 1.25, "#344472", "98");

  // Snowdrift tonal & height modulation matching terrainHeight(x, z)
  const driftStep = 0.24;
  for (let gx = -5.0; gx < 5.0; gx += driftStep) {
    for (let gz = -5.0; gz < 5.0; gz += driftStep) {
      const r = Math.hypot(gx, gz);
      if (r < 0.72 || r > 5.2) continue;
      const h = terrainHeight(gx, gz) / 0.055;
      const delta = h - 0.45;
      if (delta > 0.03) {
        const alpha = Math.min(0.32, delta * 0.62);
        aCtx.fillStyle = `rgba(68, 88, 138, ${alpha.toFixed(3)})`;
        aCtx.beginPath();
        aCtx.arc(gx, gz, driftStep * 0.94, 0, Math.PI * 2);
        aCtx.fill();

        const hv = Math.round(128 + delta * 105);
        hCtx.fillStyle = `rgba(${hv},${hv},${hv},0.42)`;
        hCtx.beginPath();
        hCtx.arc(gx, gz, driftStep * 0.96, 0, Math.PI * 2);
        hCtx.fill();
      } else if (delta < -0.03) {
        const alpha = Math.min(0.26, -delta * 0.55);
        aCtx.fillStyle = `rgba(14, 21, 44, ${alpha.toFixed(3)})`;
        aCtx.beginPath();
        aCtx.arc(gx, gz, driftStep * 0.94, 0, Math.PI * 2);
        aCtx.fill();

        const hv = Math.round(128 + delta * 95);
        hCtx.fillStyle = `rgba(${hv},${hv},${hv},0.42)`;
        hCtx.beginPath();
        hCtx.arc(gx, gz, driftStep * 0.96, 0, Math.PI * 2);
        hCtx.fill();
      }
    }
  }

  // Winding snowy ring roads & subtle sleigh/carriage tracks
  const roadRings = [1.44, 2.24, 3.22];
  for (const baseR of roadRings) {
    aCtx.beginPath();
    hCtx.beginPath();
    rCtx.beginPath();
    const steps = 128;
    for (let i = 0; i <= steps; i++) {
      const ang = (i / steps) * Math.PI * 2;
      const wobble = Math.sin(ang * 5 + baseR * 2.1) * 0.065 + Math.cos(ang * 3 - baseR) * 0.04;
      const rr = baseR + wobble;
      const px = Math.sin(ang) * rr;
      const pz = Math.cos(ang) * rr;
      if (i === 0) {
        aCtx.moveTo(px, pz);
        hCtx.moveTo(px, pz);
        rCtx.moveTo(px, pz);
      } else {
        aCtx.lineTo(px, pz);
        hCtx.lineTo(px, pz);
        rCtx.lineTo(px, pz);
      }
    }
    aCtx.strokeStyle = "rgba(18, 24, 48, 0.52)";
    aCtx.lineWidth = 0.095;
    aCtx.stroke();

    hCtx.strokeStyle = "rgba(86, 86, 86, 0.72)";
    hCtx.lineWidth = 0.09;
    hCtx.stroke();

    rCtx.strokeStyle = "rgba(160, 160, 160, 0.75)";
    rCtx.lineWidth = 0.095;
    rCtx.stroke();

    for (const trackOffset of [-0.022, 0.022]) {
      aCtx.beginPath();
      hCtx.beginPath();
      rCtx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const ang = (i / steps) * Math.PI * 2;
        const wobble = Math.sin(ang * 5 + baseR * 2.1) * 0.065 + Math.cos(ang * 3 - baseR) * 0.04;
        const rr = baseR + wobble + trackOffset;
        const px = Math.sin(ang) * rr;
        const pz = Math.cos(ang) * rr;
        if (i === 0) {
          aCtx.moveTo(px, pz);
          hCtx.moveTo(px, pz);
          rCtx.moveTo(px, pz);
        } else {
          aCtx.lineTo(px, pz);
          hCtx.lineTo(px, pz);
          rCtx.lineTo(px, pz);
        }
      }
      aCtx.strokeStyle = "rgba(10, 14, 34, 0.45)";
      aCtx.lineWidth = 0.01;
      aCtx.stroke();

      hCtx.strokeStyle = "rgba(42, 42, 42, 0.85)";
      hCtx.lineWidth = 0.011;
      hCtx.stroke();

      rCtx.strokeStyle = "rgba(116, 116, 116, 0.88)";
      rCtx.lineWidth = 0.011;
      rCtx.stroke();
    }
  }

  // Winding radial footpaths connecting outer rings to plaza
  const spokeAngles = [-2.55, -1.78, -1.05, -0.35, 0.0, 2.38, 1.55, 0.92];
  for (const baseAng of spokeAngles) {
    aCtx.beginPath();
    hCtx.beginPath();
    rCtx.beginPath();
    const segs = 28;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const rr = 0.72 + t * 3.15;
      const sway = Math.sin(t * Math.PI * 2.4 + baseAng * 2.0) * 0.09 * t;
      const ang = baseAng + sway;
      const px = Math.sin(ang) * rr;
      const pz = Math.cos(ang) * rr;
      if (i === 0) {
        aCtx.moveTo(px, pz);
        hCtx.moveTo(px, pz);
        rCtx.moveTo(px, pz);
      } else {
        aCtx.lineTo(px, pz);
        hCtx.lineTo(px, pz);
        rCtx.lineTo(px, pz);
      }
    }
    aCtx.strokeStyle = "rgba(16, 20, 42, 0.38)";
    aCtx.lineWidth = 0.068;
    aCtx.stroke();

    hCtx.strokeStyle = "rgba(92, 92, 92, 0.58)";
    hCtx.lineWidth = 0.066;
    hCtx.stroke();

    rCtx.strokeStyle = "rgba(158, 158, 158, 0.65)";
    rCtx.lineWidth = 0.066;
    rCtx.stroke();
  }

  // Radial cobblestone plaza paving inside r < 0.76
  aCtx.beginPath();
  aCtx.arc(0, 0, 0.76, 0, Math.PI * 2);
  aCtx.fillStyle = "#19213a";
  aCtx.fill();

  hCtx.beginPath();
  hCtx.arc(0, 0, 0.76, 0, Math.PI * 2);
  hCtx.fillStyle = "rgb(38,38,38)";
  hCtx.fill();

  rCtx.beginPath();
  rCtx.arc(0, 0, 0.76, 0, Math.PI * 2);
  rCtx.fillStyle = "rgb(214,214,214)";
  rCtx.fill();

  const innerR = 0.14;
  const outerR = 0.755;
  const ringWidths = [0.056, 0.054, 0.052, 0.05, 0.05, 0.048, 0.048, 0.046, 0.046, 0.048, 0.052, 0.062];
  let currR = innerR;
  let ringIndex = 0;
  while (currR < outerR - 0.01) {
    const rw = ringWidths[ringIndex % ringWidths.length];
    const r0 = currR + 0.004;
    const r1 = Math.min(outerR, currR + rw - 0.004);
    const midR = (r0 + r1) * 0.5;
    const circum = 2 * Math.PI * midR;
    const stoneLen = 0.052 + (ringIndex % 3) * 0.008;
    const count = Math.max(10, Math.round(circum / stoneLen));
    const dAng = (Math.PI * 2) / count;
    const stagger = (ringIndex % 2) * dAng * 0.5;

    for (let i = 0; i < count; i++) {
      const a0 = stagger + i * dAng + 0.006 / Math.max(0.2, midR);
      const a1 = stagger + (i + 1) * dAng - 0.006 / Math.max(0.2, midR);
      if (a1 <= a0) continue;
      const shade = rng();
      const snowDust = midR > 0.62 && rng() > 0.44;
      let fill;
      if (snowDust) {
        fill = rng() > 0.5 ? "#3b4c76" : "#324168";
      } else if (shade < 0.25) {
        fill = "#28314e";
      } else if (shade < 0.55) {
        fill = "#343e5e";
      } else if (shade < 0.85) {
        fill = "#3e486a";
      } else {
        fill = "#4c5678";
      }

      aCtx.beginPath();
      aCtx.arc(0, 0, r1, a0, a1);
      aCtx.arc(0, 0, r0, a1, a0, true);
      aCtx.closePath();
      aCtx.fillStyle = fill;
      aCtx.fill();

      aCtx.strokeStyle = snowDust ? "rgba(135,156,204,0.28)" : "rgba(140,156,200,0.16)";
      aCtx.lineWidth = 0.0025;
      aCtx.stroke();

      // Strong raised cobblestone relief for Sobel normal map
      const hv = snowDust ? 186 + Math.round(rng() * 26) : 202 + Math.round(rng() * 46);
      hCtx.beginPath();
      hCtx.arc(0, 0, r1, a0, a1);
      hCtx.arc(0, 0, r0, a1, a0, true);
      hCtx.closePath();
      hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hCtx.fill();

      const rStone = snowDust ? 185 + Math.round(rng() * 22) : 102 + Math.round(rng() * 34);
      rCtx.beginPath();
      rCtx.arc(0, 0, r1, a0, a1);
      rCtx.arc(0, 0, r0, a1, a0, true);
      rCtx.closePath();
      rCtx.fillStyle = `rgb(${rStone},${rStone},${rStone})`;
      rCtx.fill();
    }

    currR += rw;
    ringIndex++;
  }

  // Subtle frosty concentric accent rings matching plaza geometry
  for (const ringR of [0.555, 0.585]) {
    aCtx.beginPath();
    aCtx.arc(0, 0, ringR, 0, Math.PI * 2);
    aCtx.strokeStyle = "rgba(218, 186, 138, 0.34)";
    aCtx.lineWidth = 0.0045;
    aCtx.stroke();
  }

  // Feather plaza cobblestones smoothly into surrounding snow
  const plazaFeather = aCtx.createRadialGradient(0, 0, 0.68, 0, 0, 0.8);
  plazaFeather.addColorStop(0, "rgba(29, 39, 72, 0)");
  plazaFeather.addColorStop(1, "rgba(29, 39, 72, 0.85)");
  aCtx.fillStyle = plazaFeather;
  aCtx.beginPath();
  aCtx.arc(0, 0, 0.82, 0, Math.PI * 2);
  aCtx.fill();

  // Organic fine snow grain & sparse crystalline micro-sparkle flecks
  for (let i = 0; i < 24000; i++) {
    const px = rng() * 11 - 5.5;
    const pz = rng() * 11 - 5.5;
    const sz = 0.007 + rng() * 0.007;
    if (i % 2 === 0) {
      aCtx.fillStyle = "rgba(225, 236, 255, 0.08)";
      aCtx.fillRect(px, pz, sz, sz);
    } else {
      aCtx.fillStyle = "rgba(5, 10, 32, 0.14)";
      aCtx.fillRect(px, pz, sz, sz);
    }
    if (i % 4 === 0) {
      const hv = rng() > 0.5 ? 168 : 92;
      hCtx.fillStyle = `rgba(${hv},${hv},${hv},0.36)`;
      hCtx.fillRect(px, pz, sz * 1.2, sz * 1.2);
    }
    if (i % 9 === 0) {
      // Sparse crystalline glint ~0.24 -> 62
      rCtx.fillStyle = "rgb(62,62,62)";
      rCtx.fillRect(px, pz, 0.009, 0.009);
    }
  }

  // Soft dark AO pools beneath every cottage, pine tree, church
  for (const p of aoPools) {
    drawRadialPool(aCtx, p.x, p.z, p.r, p.color || "#050819", p.alpha || "cc");
  }

  // Subtle warm golden center bounce beneath the Christmas tree
  drawRadialPool(aCtx, 0, 0, 0.64, "#f0a95b", "2e");
  drawRadialPool(eCtx, 0, 0, 0.6, "#f0a85b", "3c");

  // Warm amber light pools near cottage doors, church entry, and plaza streetlamps
  for (const lp of lightPools) {
    drawRadialPool(aCtx, lp.x, lp.z, lp.r, lp.color || "#ff9b4d", lp.alpha || "cc");
    drawRadialPool(eCtx, lp.x, lp.z, lp.r * 0.96, lp.color || "#ff9b4d", lp.emitAlpha || "96");
  }

  // Radial edge fade matching original destination-in mask (r = 2.4 .. 5.85)
  const edge = aCtx.createRadialGradient(0, 0, 2.4, 0, 0, 5.85);
  edge.addColorStop(0, "rgba(255,255,255,1)");
  edge.addColorStop(1, "rgba(255,255,255,0)");
  aCtx.globalCompositeOperation = "destination-in";
  aCtx.fillStyle = edge;
  aCtx.fillRect(-6, -6, 12, 12);
  aCtx.globalCompositeOperation = "source-over";

  // Fade emissive map cleanly to black near horizon
  const emitMask = eCtx.createRadialGradient(0, 0, 2.2, 0, 0, 4.9);
  emitMask.addColorStop(0, "rgba(0,0,0,0)");
  emitMask.addColorStop(1, "rgba(0,0,0,1)");
  eCtx.fillStyle = emitMask;
  eCtx.fillRect(-6, -6, 12, 12);

  aCtx.restore();
  hCtx.restore();
  rCtx.restore();
  eCtx.restore();

  const normalC = mobile ? null : heightCanvasToNormalCanvas(heightC, 2.4, false);
  releaseCanvas(heightC);

  return {
    albedoMap: configureTexture(albedoC, { srgb: true, anisotropy: mobile ? 1 : 4 }),
    normalMap: normalC ? configureTexture(normalC, { srgb: false, anisotropy: 4 }) : null,
    roughnessMap: roughC ? configureTexture(roughC, { srgb: false, anisotropy: 4 }) : null,
    emissiveMap: configureTexture(emitC, { srgb: true, anisotropy: mobile ? 1 : 2 }),
  };
}

/**
 * 512x512 repeating Alpine Plaster & Half-Timber texture set.
 * Keeps stucco base LIGHT & NEUTRAL (#eae4dc) so vertex colors control readable twilight hues
 * while 3D protruding Fachwerk framing supplies crisp architectural shadows.
 */
export function createWallTextures(seed = 3101, { mobile = false } = {}) {
  const S = mobile ? 128 : 256;
  const rng = createRng(seed);
  const { canvas: aC, ctx: aCtx } = makeCanvas(S);
  const { canvas: hC, ctx: hCtx } = mobile ? { canvas: null, ctx: makeNoopCtx() } : makeCanvas(S);
  const { canvas: rC, ctx: rCtx } = mobile ? { canvas: null, ctx: makeNoopCtx() } : makeCanvas(S);

  // Light neutral stucco base (#eae4dc)
  aCtx.fillStyle = "#eae4dc";
  aCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = "rgb(138,138,138)";
  hCtx.fillRect(0, 0, S, S);
  // Matte plaster roughness ~0.88 -> 224
  rCtx.fillStyle = "rgb(224,224,224)";
  rCtx.fillRect(0, 0, S, S);

  // Subtle hand-troweled stucco plaster relief
  for (let i = 0; i < 2400; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const w = 1.5 + rng() * 9;
    const h = 1.5 + rng() * 6;
    const bright = rng() > 0.48;
    aCtx.fillStyle = bright ? "rgba(255,252,248,0.08)" : "rgba(110,98,108,0.065)";
    aCtx.fillRect(x, y, w, h);

    const hv = bright ? 168 : 108;
    hCtx.fillStyle = `rgba(${hv},${hv},${hv},0.28)`;
    hCtx.fillRect(x, y, w * 0.75, h * 0.75);
  }

  // Soft vertical weathered plank / plaster seam grooves
  for (let x = 0; x < S; x += 32) {
    aCtx.fillStyle = "rgba(85,74,84,0.12)";
    aCtx.fillRect(x, 0, 1.5, S * 0.85);
    hCtx.fillStyle = "rgb(82,82,82)";
    hCtx.fillRect(x, 0, 2, S * 0.85);
    hCtx.fillStyle = "rgb(164,164,164)";
    hCtx.fillRect(x + 2, 0, 1.5, S * 0.85);
  }

  // Subtle horizontal clapboard / plaster courses
  for (let y = 0; y < S * 0.85; y += 64) {
    aCtx.fillStyle = "rgba(72,62,74,0.14)";
    aCtx.fillRect(0, y, S, 2);
    hCtx.fillStyle = "rgb(86,86,86)";
    hCtx.fillRect(0, y, S, 2.5);
  }

  // Subtle weather patina under eaves
  const topGrad = aCtx.createLinearGradient(0, 0, 0, 32);
  topGrad.addColorStop(0, "rgba(65,58,78,0.22)");
  topGrad.addColorStop(1, "rgba(65,58,78,0)");
  aCtx.fillStyle = topGrad;
  aCtx.fillRect(0, 0, S, 32);

  // Subtle neutral stone plinth band (bottom 15%)
  const bandY = Math.round(S * 0.85);
  aCtx.fillStyle = "#b8bcc8";
  aCtx.fillRect(0, bandY, S, S - bandY);
  hCtx.fillStyle = "rgb(72,72,72)";
  hCtx.fillRect(0, bandY, S, S - bandY);
  rCtx.fillStyle = "rgb(218,218,218)";
  rCtx.fillRect(0, bandY, S, S - bandY);

  const rows = 2;
  const rowH = (S - bandY) / rows;
  for (let row = 0; row < rows; row++) {
    const cols = 6;
    const colW = S / cols;
    const offset = (row % 2) * (colW * 0.5);
    for (let col = -1; col <= cols; col++) {
      const bx = col * colW + offset + 1.5;
      const by = bandY + row * rowH + 1.5;
      const shade = 192 + Math.round(rng() * 44);
      aCtx.fillStyle = `rgb(${shade},${shade + 2},${shade + 8})`;
      aCtx.fillRect(bx, by, colW - 3, rowH - 3);
      const hv = 192 + Math.round(rng() * 42);
      hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hCtx.fillRect(bx, by, colW - 3, rowH - 3);
      const rv = 175 + Math.round(rng() * 28);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(bx, by, colW - 3, rowH - 3);
    }
  }

  // Fine horizontal wood rail seam separating stucco and plinth band
  aCtx.fillStyle = "rgba(58,44,48,0.42)";
  aCtx.fillRect(0, bandY - 6, S, 6);
  hCtx.fillStyle = "rgb(208,208,208)";
  hCtx.fillRect(0, bandY - 6, S, 6);
  rCtx.fillStyle = "rgb(172,172,172)";
  rCtx.fillRect(0, bandY - 6, S, 6);

  const normalC = mobile ? null : heightCanvasToNormalCanvas(hC, 2.2, true);
  releaseCanvas(hC);

  return {
    albedoMap: configureTexture(aC, { srgb: true, repeat: true, anisotropy: mobile ? 1 : 4 }),
    normalMap: normalC ? configureTexture(normalC, { srgb: false, repeat: true, anisotropy: 4 }) : null,
    roughnessMap: rC ? configureTexture(rC, { srgb: false, repeat: true, anisotropy: 4 }) : null,
  };
}

/**
 * 512x512 repeating sculpted snow blanket normal & roughness maps
 * with wind ripples and sparse crystalline micro-glint flecks (~0.24).
 */
export function createSnowTextures(seed = 4202, { mobile = false } = {}) {
  if (mobile) {
    return { normalMap: null, roughnessMap: null };
  }
  const S = 256;
  const rng = createRng(seed);
  const { canvas: hC, ctx: hCtx } = makeCanvas(S);
  const { canvas: rC, ctx: rCtx } = makeCanvas(S);

  hCtx.fillStyle = "rgb(128,128,128)";
  hCtx.fillRect(0, 0, S, S);
  // Matte snow roughness ~0.78 -> 199
  rCtx.fillStyle = "rgb(199,199,199)";
  rCtx.fillRect(0, 0, S, S);

  // Subtle wind-sculpted horizontal snow ripples (wrapped seamlessly)
  for (let y = 0; y < S; y++) {
    const v = (y / S) * Math.PI * 2;
    const ripple = Math.sin(v * 5) * 14 + Math.cos(v * 9 + 1.2) * 7;
    const hv = Math.round(128 + ripple);
    hCtx.fillStyle = `rgba(${hv},${hv},${hv},0.35)`;
    hCtx.fillRect(0, y, S, 1);
  }

  // Soft pillowy snow lumps wrapped across tile boundaries
  for (let i = 0; i < 160; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const rad = 9 + rng() * 28;
    const bright = rng() > 0.44;
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        const cx = x + ox;
        const cy = y + oy;
        if (cx + rad < 0 || cx - rad > S || cy + rad < 0 || cy - rad > S) continue;
        const g = hCtx.createRadialGradient(cx, cy, 0, cx, cy, rad);
        g.addColorStop(0, bright ? "rgba(196,196,196,0.22)" : "rgba(68,68,68,0.18)");
        g.addColorStop(1, "rgba(128,128,128,0)");
        hCtx.fillStyle = g;
        hCtx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);

        const rg = rCtx.createRadialGradient(cx, cy, 0, cx, cy, rad);
        rg.addColorStop(0, bright ? "rgba(182,182,182,0.22)" : "rgba(222,222,222,0.22)");
        rg.addColorStop(1, "rgba(199,199,199,0)");
        rCtx.fillStyle = rg;
        rCtx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
      }
    }
  }

  // Fine crystal grain & sparse crystalline micro-glint flecks (~0.24 -> 61)
  for (let i = 0; i < 3600; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const sz = 1 + rng() * 1.2;
    const hv = rng() > 0.5 ? 166 : 94;
    hCtx.fillStyle = `rgba(${hv},${hv},${hv},0.28)`;
    hCtx.fillRect(x, y, sz, sz);
    if (i % 9 === 0) {
      const rv = 54 + Math.round(rng() * 34);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x, y, 1.2, 1.2);
    }
  }

  const normalC = heightCanvasToNormalCanvas(hC, 1.9, true);
  releaseCanvas(hC);

  return {
    normalMap: configureTexture(normalC, { srgb: false, repeat: true, anisotropy: 4 }),
    roughnessMap: configureTexture(rC, { srgb: false, repeat: true, anisotropy: 4 }),
  };
}

/**
 * 512x512 repeating coursed ashlar stonework texture set with deep mortar grooves & chiseled normals.
 */
export function createStoneTextures(seed = 5303, { mobile = false } = {}) {
  const S = mobile ? 128 : 256;
  const rng = createRng(seed);
  const { canvas: aC, ctx: aCtx } = makeCanvas(S);
  const { canvas: hC, ctx: hCtx } = mobile ? { canvas: null, ctx: makeNoopCtx() } : makeCanvas(S);
  const { canvas: rC, ctx: rCtx } = mobile ? { canvas: null, ctx: makeNoopCtx() } : makeCanvas(S);

  // Frosty mortar base
  aCtx.fillStyle = "#8a90a2";
  aCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = "rgb(32,32,32)";
  hCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = "rgb(232,232,232)";
  rCtx.fillRect(0, 0, S, S);

  const rows = 8;
  const rowH = S / rows;
  for (let row = 0; row < rows; row++) {
    const cols = row % 3 === 0 ? 4 : 5;
    const colW = S / cols;
    const offset = (row % 2) * (colW * 0.48);
    for (let col = -1; col <= cols; col++) {
      const bx = col * colW + offset + 2;
      const by = row * rowH + 2;
      const bw = colW - 4;
      const bh = rowH - 4;
      const tone = 186 + Math.round(rng() * 56);
      const warm = Math.round((rng() - 0.5) * 14);
      aCtx.fillStyle = `rgb(${tone + warm},${tone + 2},${tone + 10})`;
      aCtx.fillRect(bx, by, bw, bh);

      aCtx.strokeStyle = "rgba(248,250,255,0.28)";
      aCtx.lineWidth = 1;
      aCtx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);

      const hvOuter = 178 + Math.round(rng() * 32);
      const hvInner = Math.min(252, hvOuter + 32);
      hCtx.fillStyle = `rgb(${hvOuter},${hvOuter},${hvOuter})`;
      hCtx.fillRect(bx, by, bw, bh);
      hCtx.fillStyle = `rgb(${hvInner},${hvInner},${hvInner})`;
      hCtx.fillRect(bx + 2, by + 2, bw - 4, bh - 4);

      const rv = 148 + Math.round(rng() * 52);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(bx, by, bw, bh);

      for (let k = 0; k < 14; k++) {
        const px = bx + rng() * bw;
        const py = by + rng() * bh;
        const ps = 1 + rng() * 2.5;
        aCtx.fillStyle = rng() > 0.5 ? "rgba(255,255,255,0.12)" : "rgba(35,40,56,0.18)";
        aCtx.fillRect(px, py, ps, ps);
        hCtx.fillStyle = rng() > 0.5 ? "rgba(245,245,245,0.34)" : "rgba(85,85,85,0.36)";
        hCtx.fillRect(px, py, ps, ps);
      }
    }
  }

  const normalC = mobile ? null : heightCanvasToNormalCanvas(hC, 3.0, true);
  releaseCanvas(hC);

  return {
    albedoMap: configureTexture(aC, { srgb: true, repeat: true, anisotropy: mobile ? 1 : 4 }),
    normalMap: normalC ? configureTexture(normalC, { srgb: false, repeat: true, anisotropy: 4 }) : null,
    roughnessMap: rC ? configureTexture(rC, { srgb: false, repeat: true, anisotropy: 4 }) : null,
  };
}

/**
 * 512x512 repeating layered wood shingles / roof slate texture set with stepped row normals.
 */
export function createRoofTextures(seed = 6404, { mobile = false } = {}) {
  const S = mobile ? 128 : 256;
  const rng = createRng(seed);
  const { canvas: aC, ctx: aCtx } = makeCanvas(S);
  const { canvas: hC, ctx: hCtx } = mobile ? { canvas: null, ctx: makeNoopCtx() } : makeCanvas(S);
  const { canvas: rC, ctx: rCtx } = mobile ? { canvas: null, ctx: makeNoopCtx() } : makeCanvas(S);

  // Neutral-light shingle base so dark walnut/slate vertex colors remain richly readable
  aCtx.fillStyle = "#b8b4c4";
  aCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = "rgb(48,48,48)";
  hCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = "rgb(168,168,168)";
  rCtx.fillRect(0, 0, S, S);

  const rows = 12;
  const rowH = S / rows;
  const cols = 10;
  const colW = S / cols;
  for (let row = 0; row < rows; row++) {
    const offset = (row % 2) * (colW * 0.5);
    for (let col = -1; col <= cols; col++) {
      const bx = col * colW + offset + 1;
      const by = row * rowH;
      const bw = colW - 2;
      const tone = 186 + Math.round(rng() * 54);
      aCtx.fillStyle = `rgb(${tone},${tone - 3},${tone + 10})`;
      aCtx.fillRect(bx, by, bw, rowH - 1);
      // Bottom overlap shadow lip
      aCtx.fillStyle = "rgba(22,16,32,0.42)";
      aCtx.fillRect(bx, by + rowH - 2, bw, 2);

      // Sloped shingle ramp (higher near bottom edge, stepped drop beneath)
      const grad = hCtx.createLinearGradient(bx, by, bx, by + rowH - 1.5);
      grad.addColorStop(0, "rgb(96,96,96)");
      grad.addColorStop(1, "rgb(236,236,236)");
      hCtx.fillStyle = grad;
      hCtx.fillRect(bx, by, bw, rowH - 1.5);
      hCtx.fillStyle = "rgb(28,28,28)";
      hCtx.fillRect(bx, by + rowH - 1.5, bw, 1.5);

      aCtx.fillStyle = "rgba(40,32,48,0.12)";
      aCtx.fillRect(bx + bw * (0.25 + rng() * 0.5), by, 1, rowH - 1.5);

      const rv = 126 + Math.round(rng() * 52);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(bx, by, bw, rowH - 1);
    }
  }

  const normalC = mobile ? null : heightCanvasToNormalCanvas(hC, 3.2, true);
  releaseCanvas(hC);

  return {
    albedoMap: configureTexture(aC, { srgb: true, repeat: true, anisotropy: mobile ? 1 : 4 }),
    normalMap: normalC ? configureTexture(normalC, { srgb: false, repeat: true, anisotropy: 4 }) : null,
    roughnessMap: rC ? configureTexture(rC, { srgb: false, repeat: true, anisotropy: 4 }) : null,
  };
}

/**
 * Remaps a unit plane's UVs [0..1] into one quadrant of the 2x2 window atlas.
 * Tile indices: 0 = top-left, 1 = top-right, 2 = bottom-left, 3 = bottom-right.
 */
export function setWindowTileUV(geo, tileIndex = 0) {
  const idx = ((tileIndex % 4) + 4) % 4;
  const col = idx % 2;
  const row = Math.floor(idx / 2); // 0 = top half (v 0.5..1), 1 = bottom half (v 0..0.5)
  const u0 = col * 0.5 + 0.008;
  const u1 = (col + 1) * 0.5 - 0.008;
  const v0 = (1 - row) * 0.5 + 0.008;
  const v1 = (2 - row) * 0.5 - 0.008;
  const uv = geo.attributes.uv;
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(
      i,
      u0 + uv.getX(i) * (u1 - u0),
      v0 + uv.getY(i) * (v1 - v0),
    );
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * 512x512 2x2 window atlas of 4 distinct cozy interior vignettes:
 *  - Tile 0: warm glowing curtains & candle glow
 *  - Tile 1: mullioned bay window with warm hearth gradient
 *  - Tile 2: arched leaded stained-glass pane
 *  - Tile 3: frosted attic mullion pane
 */
export function createWindowTexture({ mobile = false } = {}) {
  const outSize = mobile ? 256 : 512;
  const S = 512;
  const Q = 256;
  const { canvas, ctx } = makeCanvas(outSize);
  if (outSize !== S) {
    ctx.scale(outSize / S, outSize / S);
  }

  const drawBaseWarm = (ox, oy, brightCenterY = 0.62) => {
    const bg = ctx.createRadialGradient(
      ox + Q * 0.5,
      oy + Q * brightCenterY,
      Q * 0.05,
      ox + Q * 0.5,
      oy + Q * 0.5,
      Q * 0.72,
    );
    bg.addColorStop(0, "#ffe4a3");
    bg.addColorStop(0.45, "#f29b4b");
    bg.addColorStop(0.84, "#8a3c1d");
    bg.addColorStop(1, "#4a1d14");
    ctx.fillStyle = bg;
    ctx.fillRect(ox, oy, Q, Q);
  };

  const drawBorder = (ox, oy, w = 16) => {
    ctx.fillStyle = "#22161c";
    ctx.fillRect(ox, oy, Q, w);
    ctx.fillRect(ox, oy + Q - w, Q, w);
    ctx.fillRect(ox, oy, w, Q);
    ctx.fillRect(ox + Q - w, oy, w, Q);
  };

  // --- Tile 0 (top-left): Warm glowing curtains & candle glow ---
  {
    const ox = 0;
    const oy = 0;
    drawBaseWarm(ox, oy, 0.68);
    // Soft draped curtains
    ctx.fillStyle = "rgba(62, 24, 18, 0.42)";
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + Q * 0.34, oy);
    ctx.quadraticCurveTo(ox + Q * 0.16, oy + Q * 0.45, ox + Q * 0.24, oy + Q);
    ctx.lineTo(ox, oy + Q);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(ox + Q, oy);
    ctx.lineTo(ox + Q * 0.66, oy);
    ctx.quadraticCurveTo(ox + Q * 0.84, oy + Q * 0.45, ox + Q * 0.76, oy + Q);
    ctx.lineTo(ox + Q, oy + Q);
    ctx.closePath();
    ctx.fill();

    // Candle flame glow on sill
    const candle = ctx.createRadialGradient(ox + Q * 0.5, oy + Q * 0.78, 3, ox + Q * 0.5, oy + Q * 0.78, 62);
    candle.addColorStop(0, "rgba(255, 248, 214, 0.82)");
    candle.addColorStop(1, "rgba(255, 190, 96, 0)");
    ctx.fillStyle = candle;
    ctx.fillRect(ox, oy, Q, Q);

    // Dark candle silhouette
    ctx.fillStyle = "#3a1b16";
    ctx.fillRect(ox + Q * 0.48, oy + Q * 0.8, 10, 42);

    // Cross mullions
    ctx.fillStyle = "#26181f";
    ctx.fillRect(ox + Q * 0.5 - 6, oy, 12, Q);
    ctx.fillRect(ox, oy + Q * 0.48 - 6, Q, 12);
    drawBorder(ox, oy, 16);
  }

  // --- Tile 1 (top-right): Mullioned bay window with warm hearth gradient ---
  {
    const ox = Q;
    const oy = 0;
    const hearth = ctx.createLinearGradient(ox, oy, ox, oy + Q);
    hearth.addColorStop(0, "#5c2418");
    hearth.addColorStop(0.38, "#d97a34");
    hearth.addColorStop(0.75, "#ffe4a3");
    hearth.addColorStop(1, "#f29b4b");
    ctx.fillStyle = hearth;
    ctx.fillRect(ox, oy, Q, Q);

    // Subtle interior warm bookshelf/paneling shadow
    ctx.fillStyle = "rgba(64, 24, 16, 0.34)";
    ctx.fillRect(ox + 16, oy + Q * 0.12, 42, Q * 0.8);
    ctx.fillRect(ox + Q - 58, oy + Q * 0.16, 42, Q * 0.76);

    // 3x2 mullion grid
    ctx.fillStyle = "#24161c";
    ctx.fillRect(ox + Q * 0.33 - 5, oy, 10, Q);
    ctx.fillRect(ox + Q * 0.67 - 5, oy, 10, Q);
    ctx.fillRect(ox, oy + Q * 0.42 - 5, Q, 10);
    ctx.fillRect(ox, oy + Q * 0.72 - 4, Q, 8);
    drawBorder(ox, oy, 14);
  }

  // --- Tile 2 (bottom-left): Arched leaded stained-glass pane ---
  {
    const ox = 0;
    const oy = Q;
    drawBaseWarm(ox, oy, 0.56);

    // Subtle stained-glass warm amber/rose/gold tint bands
    ctx.fillStyle = "rgba(255, 224, 140, 0.25)";
    ctx.beginPath();
    ctx.arc(ox + Q * 0.5, oy + Q * 0.38, 62, 0, Math.PI * 2);
    ctx.fill();

    // Diamond lead came grid
    ctx.strokeStyle = "rgba(38, 22, 28, 0.68)";
    ctx.lineWidth = 4;
    for (let i = -Q; i <= Q * 2; i += 44) {
      ctx.beginPath();
      ctx.moveTo(ox + i, oy);
      ctx.lineTo(ox + i + Q, oy + Q);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(ox + i, oy + Q);
      ctx.lineTo(ox + i + Q, oy);
      ctx.stroke();
    }

    // Dark gothic arch spandrels in upper corners
    ctx.fillStyle = "#24161e";
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + Q, oy);
    ctx.lineTo(ox + Q, oy + Q * 0.44);
    ctx.arc(ox + Q * 0.5, oy + Q * 0.44, Q * 0.44, 0, Math.PI, true);
    ctx.lineTo(ox, oy);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#24161c";
    ctx.fillRect(ox + Q * 0.5 - 5, oy, 10, Q);
    drawBorder(ox, oy, 14);
  }

  // --- Tile 3 (bottom-right): Frosted attic mullion pane ---
  {
    const ox = Q;
    const oy = Q;
    drawBaseWarm(ox, oy, 0.5);

    // Frost vignette around edges
    const frost = ctx.createRadialGradient(
      ox + Q * 0.5,
      oy + Q * 0.5,
      Q * 0.16,
      ox + Q * 0.5,
      oy + Q * 0.5,
      Q * 0.66,
    );
    frost.addColorStop(0, "rgba(255, 240, 196, 0)");
    frost.addColorStop(0.7, "rgba(220, 180, 140, 0.18)");
    frost.addColorStop(1, "rgba(185, 200, 232, 0.48)");
    ctx.fillStyle = frost;
    ctx.fillRect(ox, oy, Q, Q);

    // Fine frost stipple along lower panes
    const rng = createRng(7711);
    ctx.fillStyle = "rgba(225, 236, 255, 0.25)";
    for (let i = 0; i < 420; i++) {
      const fx = ox + rng() * Q;
      const fy = oy + Q * 0.55 + rng() * Q * 0.45;
      ctx.fillRect(fx, fy, 2 + rng() * 3, 2 + rng() * 3);
    }

    ctx.fillStyle = "#26181f";
    ctx.fillRect(ox + Q * 0.5 - 7, oy, 14, Q);
    ctx.fillRect(ox, oy + Q * 0.5 - 7, Q, 14);
    drawBorder(ox, oy, 18);
  }

  return configureTexture(canvas, { srgb: true, repeat: false, anisotropy: mobile ? 1 : 4 });
}

/**
 * 128x128 soft radial smoke puff sprite for chimney wisps.
 */
export function createSmokeTexture({ mobile = false } = {}) {
  const outSize = mobile ? 64 : 128;
  const S = 128;
  const { canvas, ctx } = makeCanvas(outSize);
  ctx.clearRect(0, 0, outSize, outSize);
  if (outSize !== S) {
    ctx.scale(outSize / S, outSize / S);
  }

  const lobes = [
    [64, 64, 54, 0.46],
    [52, 56, 36, 0.28],
    [76, 58, 34, 0.26],
    [64, 72, 32, 0.22],
  ];
  for (const [lx, ly, lr, alpha] of lobes) {
    const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, lr);
    g.addColorStop(0, `rgba(255,255,255,${alpha})`);
    g.addColorStop(0.55, `rgba(220,232,255,${alpha * 0.45})`);
    g.addColorStop(1, "rgba(200,215,245,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(lx, ly, lr, 0, Math.PI * 2);
    ctx.fill();
  }

  return configureTexture(canvas, { srgb: true, repeat: false, anisotropy: mobile ? 1 : 2 });
}

/**
 * Recursively disposes every THREE.Texture inside a nested bundle object.
 */
export function disposeTextureBundle(bundle) {
  if (!bundle) return;
  for (const value of Object.values(bundle)) {
    if (!value) continue;
    if (value.isTexture) {
      value.dispose();
    } else if (typeof value === "object") {
      disposeTextureBundle(value);
    }
  }
}
