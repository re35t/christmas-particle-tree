import * as T from "three";
import { village, person, orb, snowman } from "./world";

const V = T.Vector3,
  clamp = T.MathUtils.clamp;
function field(scene) {
  const size = 1024,
    scale = size / 40;
  function layer(y) {
    const sheet = document.createElement("canvas");
    sheet.width = sheet.height = size;
    const ctx = sheet.getContext("2d");
    ctx.translate(size / 2, size / 2);
    ctx.scale(scale, scale);
    const map = new T.CanvasTexture(sheet);
    map.colorSpace = T.SRGBColorSpace;
    map.generateMipmaps = false;
    map.minFilter = T.LinearFilter;
    const mesh = new T.Mesh(
      new T.PlaneGeometry(40, 40),
      new T.MeshBasicMaterial({ map, transparent: y > 0, depthWrite: !y }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = y;
    scene.add(mesh);
    return { ctx, map };
  }
  const { ctx: bg } = layer(0);
  bg.fillStyle = "#a8bedf";
  bg.fillRect(-20, -20, 40, 40);
  for (let i = 0; i < 29000; i++) {
    bg.fillStyle = i % 2 ? "#ffffff48" : "#7285be40";
    bg.fillRect(Math.random() * 40 - 20, Math.random() * 40 - 20, 0.048, 0.048);
  }
  function stain(x, z, w, d, color) {
    bg.save();
    bg.translate(x, z);
    bg.scale(w, d);
    const g = bg.createRadialGradient(0, 0, 0.06, 0, 0, 1);
    g.addColorStop(0, color);
    g.addColorStop(1, "transparent");
    bg.fillStyle = g;
    bg.fillRect(-1, -1, 2, 2);
    bg.restore();
  }
  // Wind-blown snow and the faint, packed-down edges of the lane.
  for (let i = 0; i < 110; i++) {
    stain(
      Math.random() * 28 - 14,
      Math.random() * 26 - 9,
      1 + Math.random() * 3,
      0.4 + Math.random() * 1.2,
      "#e4ebff42",
    );
  }
  for (let side of [-1, 1]) {
    for (let i = 0; i < 60; i++) {
      let z = i * 0.38 - 6;
      stain(
        side * (4.45 + 0.53 * Math.sin(z * 0.7)),
        z,
        0.62,
        0.54,
        "#5d729e3d",
      );
    }
  }
  const walls = village(
    scene,
    (x, z, w, d) => stain(x, z, w, d, "#293254ec"),
    (x, z, r) => stain(x, z, r, r, "#ffcb82f5"),
  );
  const { ctx, map } = layer(0.008);
  const strokes = [];
  function line(a, b, w, ink = false) {
    ctx.lineCap = "round";
    ctx.lineWidth = w;
    for (const offset of [0.048, 0]) {
      ctx.strokeStyle = offset ? "#f9ffffb0" : ink ? "#405785" : "#657ea98c";
      ctx.beginPath();
      ctx.moveTo(a.x, a.z + offset);
      ctx.lineTo(b.x + 0.0001, b.z + offset);
      ctx.stroke();
    }
    map.needsUpdate = true;
  }
  function mark(p, first) {
    if (first) strokes.push([]);
    const path = strokes.at(-1);
    line(path.at(-1) || p, p, 0.115, true);
    path.push(p);
  }
  // Walking is suspended during writing, so one snapshot covers all undo steps.
  let before;
  function begin() {
    before = ctx.getImageData(0, 0, size, size);
    strokes.length = 0;
  }
  function undo() {
    if (!strokes.length) return;
    strokes.pop();
    ctx.putImageData(before, 0, 0);
    for (const path of strokes)
      path.forEach((p, i) => line(path[i - 1] || p, p, 0.115, true));
    map.needsUpdate = true;
  }
  function free(p, r) {
    return (
      Math.abs(p.x) < 10.2 - r &&
      p.z > -5.8 + r &&
      p.z < 15.6 - r &&
      !walls.some(
        (b) => Math.abs(p.x - b.x) < b.w + r && Math.abs(p.z - b.z) < b.d + r,
      )
    );
  }
  return { line, mark, begin, undo, free, walls };
}

export function start(canvas, stick, { say, setMode, setScore }) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: !matchMedia("(pointer:coarse)").matches,
  });
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(43, 1, 0.08, 70);
  scene.background = new T.Color(0x293956);
  scene.fog = new T.FogExp2(0x40547d, 0.025);
  scene.add(new T.HemisphereLight(0xfff3ed, 0xadbcef, 1.68));
  const sun = new T.DirectionalLight(0xffe5c6, 1.95);
  sun.position.set(-5, 10, 6);
  scene.add(sun);
  const snow = field(scene),
    hero = person(scene),
    friend = person(scene, true);
  const p = hero.g.position,
    q = friend.g.position;
  p.set(0, 0, 2);
  q.set(2.5, 0, -0.65);
  function shade(root, r) {
    const mesh = new T.Mesh(
      new T.CircleGeometry(r, 22),
      new T.MeshBasicMaterial({
        color: 0x26376a,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.02;
    root.add(mesh);
  }
  shade(hero.g, 0.46);
  shade(friend.g, 0.46);
  const points = new Float32Array(1100 * 3);
  for (let i = 0; i < points.length; i++) points[i] = Math.random() * 26 - 13;
  const flakes = new T.Points(
    new T.BufferGeometry(),
    new T.PointsMaterial({
      size: 0.049,
      color: 0xffffff,
      transparent: true,
      opacity: 0.81,
      depthWrite: false,
    }),
  );
  flakes.geometry.setAttribute("position", new T.BufferAttribute(points, 3));
  scene.add(flakes);
  let mode = "walk",
    paused = false,
    held = null,
    score = 0,
    clock = 0,
    step = 0,
    foot = 1,
    reply = 0,
    cooldown = 0;
  let pointer = null,
    goal = null,
    hit = 0,
    ouch = 0;
  const keys = new Set(),
    stickDir = new V(),
    facing = new V(0, 0, 1),
    balls = [],
    shots = [],
    bursts = [];
  const ray = new T.Raycaster(),
    floor = new T.Plane(new V(0, 1, 0), 0);
  const events = new AbortController();
  const on = (el, type, handler) =>
    el.addEventListener(type, handler, { signal: events.signal });
  function cameraPose() {
    const portrait = camera.aspect < 0.85;
    const draw = mode === "draw";
    camera.position
      .copy(p)
      .add(
        draw
          ? new V(0, portrait ? 15 : 10, 0.05)
          : new V(0, portrait ? 9.5 : 7.4, portrait ? 11 : 9),
      );
    camera.lookAt(p.x, draw ? 0 : 0.76, p.z);
    camera.updateMatrixWorld();
  }
  let quality = 1.5;
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    renderer.setPixelRatio(
      Math.min(devicePixelRatio, quality, Math.sqrt(2300000 / (w * h))),
    );
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    cameraPose();
  }
  on(window, "resize", resize);
  resize();
  function ground(e) {
    ray.setFromCamera(
      {
        x: (e.clientX / canvas.clientWidth) * 2 - 1,
        y: 1 - (e.clientY / canvas.clientHeight) * 2,
      },
      camera,
    );
    return ray.ray.intersectPlane(floor, new V());
  }
  function reset() {
    pointer = null;
    goal = null;
    keys.clear();
    stick.hidden = true;
    stickDir.setScalar(0);
  }
  on(window, "blur", reset);
  on(canvas, "contextmenu", (e) => e.preventDefault());
  on(canvas, "pointerdown", (e) => {
    if (paused || pointer || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    goal = null;
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, drag: false };
    if (mode === "draw") snow.mark(ground(e), true);
  });
  on(canvas, "pointermove", (e) => {
    if (e.pointerId !== pointer?.id) return;
    if (mode === "draw") {
      snow.mark(ground(e), false);
      return;
    }
    const x = e.clientX - pointer.x,
      y = e.clientY - pointer.y,
      r = Math.hypot(x, y);
    if (r < 7 && !pointer.drag) return;
    pointer.drag = true;
    stick.hidden = false;
    stick.style.left = pointer.x + "px";
    stick.style.top = pointer.y + "px";
    stickDir.set(x, 0, y).divideScalar(Math.max(39, r));
    stick.firstChild.style.transform =
      "translate(" + stickDir.x * 31 + "px," + stickDir.z * 31 + "px)";
  });
  on(canvas, "pointerup", (e) => {
    if (pointer?.id !== e.pointerId) return;
    if (!pointer.drag && mode !== "draw") goal = ground(e);
    pointer = null;
    stick.hidden = true;
    stickDir.setScalar(0);
  });
  on(canvas, "pointercancel", reset);
  on(window, "keydown", (e) => {
    if (paused || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === "Space" && !e.target.matches("button:focus-visible, a")) {
      e.preventDefault();
      if (!e.repeat) action("throw");
      return;
    }
    if (e.code === "Escape") action("walk");
    if (/^(Key[ASDW]|Arrow(Up|Down|Left|Right))$/.test(e.code)) {
      e.preventDefault();
      keys.add(e.code);
      goal = null;
    }
  });
  on(window, "keyup", (e) => keys.delete(e.code));
  function change(next) {
    mode = next;
    setMode(next);
    hero.g.visible = friend.g.visible = mode !== "draw";
    reset();
    cameraPose();
  }
  function drop() {
    held = null;
    hero.arms.forEach((a) => (a.rotation.x = 0));
    change("walk");
  }
  function roll() {
    if (held) {
      drop();
      say("雪球已放下，靠近可以继续推");
      return;
    }
    held = balls.find((b) => p.distanceTo(b.base.position) < 1.7);
    if (!held) {
      const at = p.clone().addScaledVector(facing, 0.66);
      if (!snow.free(at, 0.24) || at.distanceTo(q) < 0.65) {
        say("前面太挤啦，换个方向试试");
        return;
      }
      const base = new T.Group();
      scene.add(base);
      base.position.copy(at);
      const ball = orb(base, 0xfffdff, 0, 0, 0, 1);
      shade(base, 0.84);
      held = { base, ball, r: 0.24 };
      balls.push(held);
    }
    if (held.base.position.distanceTo(p) > 0.01)
      facing.subVectors(held.base.position, p).normalize();
    hero.arms.forEach((a) => (a.rotation.x = -1.27));
    change(held.r >= 0.53 ? "ready" : "roll");
    say(held.r >= 0.53 ? "够大啦，点「堆雪人」" : "往前走，滚大了就能堆雪人");
  }
  function build() {
    if (!held) {
      roll();
      return;
    }
    if (held.r < 0.53) {
      say("再推 " + Math.ceil((0.53 - held.r) / 0.078) + " 米就够啦");
      return;
    }
    const { x, z } = held.base.position;
    if (
      !snow.free(held.base.position, 0.56) ||
      held.base.position.distanceTo(q) < 0.98 ||
      held.base.position.distanceTo(p) < 0.86
    ) {
      say("换到开阔的地方再堆吧");
      return;
    }
    const man = snowman(scene, x, z);
    shade(man, 0.65);
    scene.remove(held.base);
    held.base.children[1].geometry.dispose();
    held.base.children[1].material.dispose();
    balls.splice(balls.indexOf(held), 1);
    snow.walls.push({ x, z, w: 0.46, d: 0.46 });
    const back = p.clone().addScaledVector(facing, -0.85);
    if (snow.free(back, 0.34) && back.distanceTo(q) > 0.7) p.copy(back);
    drop();
    say("雪人堆好啦！");
  }
  function launch(enemy) {
    const from = enemy ? q : p,
      to = enemy ? p : q;
    const mesh = orb(scene, 0xffffff, 0, 0, 0, 0.155);
    mesh.position.copy(from);
    mesh.position.y = 1;
    shots.push({
      mesh,
      from: from.clone(),
      to: to.clone(),
      elapsed: 0,
      duration: 0.36 + from.distanceTo(to) * 0.066,
      enemy,
    });
  }
  function action(key) {
    if (paused) return;
    if (key === "undo") return snow.undo();
    if (key === "walk") {
      drop();
      say("继续漫步");
      return;
    }
    if (mode === "draw") return;
    if (key === "draw") {
      drop();
      snow.begin();
      change("draw");
      say("在雪地上直接写字或画画");
      return;
    }
    if (key === "roll") return roll();
    if (key === "build") return build();
    if (key === "throw" && clock >= cooldown) {
      if (held) drop();
      cooldown = clock + 0.55;
      facing.subVectors(q, p).normalize();
      hero.g.rotation.y = Math.atan2(facing.x, facing.z);
      launch(false);
      if (!reply) reply = clock + 1.28;
    }
  }
  function battle(dt) {
    if (reply && clock >= reply) {
      reply = 0;
      launch(true);
      say("快躲开，蓝帽回球啦！");
    }
    for (let i = shots.length - 1; i >= 0; i--) {
      const b = shots[i],
        t = Math.min(1, (b.elapsed += dt) / b.duration);
      const v = b.mesh.position.lerpVectors(b.from, b.to, t);
      v.y = 1 + 5 * t * (1 - t);
      if (t < 1 && !(v.y < 1.45 && !snow.free(v, 0.02))) continue;
      if (t === 1 && v.distanceTo(b.enemy ? p : q) < 1.22) {
        if (b.enemy) {
          ouch = clock + 0.38;
          say("被击中了！移动可以躲闪");
        } else {
          hit = clock + 0.4;
          setScore(++score);
          say("命中！快移动躲开回球");
        }
      } else say(b.enemy ? "躲开了！" : "雪球落空了");
      for (let j = 0; j < 14; j++) {
        const m = orb(scene, 0xffffff, v.x, v.y, v.z, 0.068);
        bursts.push({
          m,
          vel: new V(
            Math.random() * 5 - 2.5,
            Math.random() * 4,
            Math.random() * 5 - 2.5,
          ),
          life: 0.46,
        });
      }
      scene.remove(b.mesh);
      shots.splice(i, 1);
    }
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i];
      b.vel.y -= 10 * dt;
      b.m.position.addScaledVector(b.vel, dt);
      b.m.scale.setScalar(0.15 * (b.life -= dt));
      if (b.life < 0) {
        scene.remove(b.m);
        bursts.splice(i, 1);
      }
    }
  }
  function update(dt) {
    clock += dt;
    const dir = stickDir.clone();
    const down = (a, b) => Number(keys.has(a) || keys.has(b));
    if (keys.size)
      dir.set(
        down("KeyD", "ArrowRight") - down("KeyA", "ArrowLeft"),
        0,
        down("KeyS", "ArrowDown") - down("KeyW", "ArrowUp"),
      );
    if (goal) {
      dir.subVectors(goal, p);
      if (dir.length() < 0.095) {
        goal = null;
        dir.setScalar(0);
      } else dir.normalize();
    }
    dir.clampLength(0, 1);
    const old = p.clone();
    const room = (point, r) =>
      snow.free(point, r) &&
      q.distanceTo(point) > r + 0.3 &&
      !balls.some(
        (b) => b !== held && point.distanceTo(b.base.position) < b.r + r,
      );
    if (dir.lengthSq() > 0.002) {
      const travel = dir
        .clone()
        .multiplyScalar(dt * (held ? 2.55 - held.r : 3.75));
      facing.copy(dir).normalize();
      for (const axis of ["x", "z"]) {
        const next = p.clone();
        next[axis] += travel[axis];
        if (
          room(next, 0.34) &&
          (!held ||
            room(next.clone().addScaledVector(facing, held.r + 0.4), held.r))
        )
          p.copy(next);
      }
      if (old.equals(p)) goal = null;
    }
    hero.g.rotation.y = Math.atan2(facing.x, facing.z);
    const dist = p.distanceTo(old);
    step += dist;
    if (step > 0.34) {
      step -= 0.34;
      foot = -foot;
      const a = p
        .clone()
        .add(new V(facing.z, 0, -facing.x).multiplyScalar(0.135 * foot));
      snow.line(a, a.clone().addScaledVector(facing, -0.108), 0.127);
    }
    hero.body.position.y = dist
      ? Math.abs(Math.sin(clock * 10)) * 0.055
      : Math.sin(clock * 2) * 0.017;
    hero.body.rotation.z = clock < ouch ? 0.28 : 0;
    hero.legs.forEach(
      (a, i) =>
        (a.rotation.x = dist ? Math.sin(clock * 10 + i * Math.PI) * 0.68 : 0),
    );
    if (held) {
      const at = held.base.position,
        next = p.clone().addScaledVector(facing, held.r + 0.4);
      if (dist && snow.free(next, held.r)) {
        if (at.distanceTo(next) < 0.6) snow.line(at, next, held.r * 1.42);
        at.copy(next);
        held.r = Math.min(0.76, held.r + dist * 0.078);
        if (held.r >= 0.53 && mode === "roll") {
          mode = "ready";
          setMode(mode);
          say("够大啦，点「堆雪人」");
        }
      }
      held.base.scale.setScalar(held.r);
      held.ball.position.y = 1;
    }
    // Keep the sparring partner within reach when roaming down the lane.
    if (q.distanceTo(p) > 4.25) {
      const delta = p
        .clone()
        .sub(q)
        .normalize()
        .multiplyScalar(3.15 * dt);
      for (const k of ["x", "z"]) {
        const next = q.clone();
        next[k] += delta[k];
        if (
          snow.free(next, 0.34) &&
          !balls.some((b) => b.base.position.distanceTo(next) < b.r + 0.35)
        )
          q.copy(next);
      }
      friend.legs.forEach(
        (leg, i) =>
          (leg.rotation.x = 0.55 * Math.sin(clock * 10 + i * Math.PI)),
      );
    } else friend.legs.forEach((leg) => (leg.rotation.x = 0));
    friend.g.rotation.y = Math.atan2(p.x - q.x, p.z - q.z);
    friend.body.position.y =
      clock < hit
        ? 0.25 * Math.sin((hit - clock) * 7.8)
        : 0.025 * Math.sin(clock * 3);
    friend.body.rotation.z = clock < hit ? -0.23 : 0;
    battle(dt);
  }
  let last = performance.now(),
    slowFrames = 0;
  renderer.setAnimationLoop((now) => {
    const elapsed = (now - last) / 1000;
    last = now;
    if (elapsed > 0.048) slowFrames++;
    else slowFrames = Math.max(0, slowFrames - 1);
    if (slowFrames >= 12 && quality > 0.75) {
      quality -= 0.375;
      slowFrames = 0;
      resize();
    }
    const dt = clamp(elapsed, 0, 0.2);
    if (paused) return;
    if (mode !== "draw") {
      const slices = Math.ceil(dt / 0.035);
      for (let n = 0; n < slices; n++) update(dt / slices);
    }
    for (let i = 1; i < points.length; i += 3) {
      points[i] -= dt * (0.9 + (i % 7) * 0.15);
      if (points[i] < -1) points[i] += 14;
      points[i - 1] += dt * 0.24;
      if (points[i - 1] > 13) points[i - 1] -= 26;
    }
    flakes.geometry.attributes.position.needsUpdate = true;
    flakes.position.copy(p);
    cameraPose();
    renderer.render(scene, camera);
  });
  return {
    action,
    pause(value) {
      paused = value;
      reset();
    },
    stop() {
      events.abort();
      renderer.setAnimationLoop(null);
      scene.traverse((o) => {
        o.geometry?.dispose();
        o.material?.map?.dispose();
        o.material?.dispose();
        if (o.isInstancedMesh) o.dispose();
      });
      renderer.dispose();
    },
  };
}
