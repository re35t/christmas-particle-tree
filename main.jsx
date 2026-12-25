import { useWishes, configured } from "./backend";
import { PersonalTree, Entry, TreeMenu } from "./Personal";
import Horizon from "./Horizon";
import ReplyThread from "./ReplyThread";
import React, { useState, useRef, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { Canvas } from "@react-three/fiber";
import {
  TreePine,
  RotateCcw,
  Snowflake,
  Rotate3D,
  Maximize,
  Plus,
  X,
  Mouse,
  Trash2,
} from "lucide-react";
import "@fontsource/cormorant-garamond/latin-400.css";
import "@fontsource/cormorant-garamond/latin-400-italic.css";
import Tree, { attachment } from "./Tree";
import "./style.css";

import { Jewels, Ball, names } from "./Ornaments";
import "@fontsource/great-vibes/latin-400.css";
const isMobile =
  typeof navigator !== "undefined" &&
  (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
    (typeof matchMedia === "function" &&
      matchMedia("(pointer: coarse)").matches));
const key = "tree-wishes-v1";
const defaults = Array.from({ length: 32 }, (_, i) => ({
  id: "ball" + i,
  a: i * 2.4,
  t: 0.15 + 0.83 * ((i + 0.5) / 32) ** 0.8,
  c: [0, 1, 3, 0, 4, 1, 2][i % 7],
  msg: [
    "平安喜乐，万事胜意",
    "愿每个冬天都有温暖相伴",
    "圣诞快乐！",
    "愿你所愿，皆能实现",
  ][i % 4],
}));
function Scene({ tree, source }) {
  const state = useRef({
    finished: matchMedia("(prefers-reduced-motion: reduce)").matches,
    angle: 0,
    zoom: 1,
    target: 1,
    touches: new Map(),
  }).current;
  const [local, setItems] = useState(() => {
    // Cloud trees must not depend on legacy data in this browser.
    if (tree || configured) return [];
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      return Array.isArray(saved) ? saved : defaults;
    } catch {
      return defaults;
    }
  });
  const { rows, uid, status, write } = source;
  const items = configured ? rows : local;
  const [landed, setLanded] = useState("");
  const [pending, setPending] = useState(false),
    [error, setError] = useState("");
  const locked = (o) =>
    tree
      ? !tree.isOwner
      : Boolean(
          o?.isPreset ||
          o?.id?.startsWith("ball") ||
          (o?.owner_id && o.owner_id !== uid),
        );
  const [snow, setSnow] = useState(
      !matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
    [rotate, setRotate] = useState(
      !matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
  const [edit, setEdit] = useState(null),
    [ghost, setGhost] = useState(null);
  const dialog = useRef();
  useEffect(() => {
    if (edit) dialog.current.showModal();
  }, [!!edit]);
  function close() {
    setError("");
    dialog.current.close();
    setEdit(null);
    state.busy = false;
  }
  async function save(next) {
    if (pending) return;
    const placed = next.find((o) => !items.includes(o));
    const target = placed || items.find((o) => !next.includes(o));
    if (!target || locked(target)) return;
    let id = target.id;
    setPending(true);
    try {
      if (
        tree ||
        target.owner_id ||
        (configured && !items.some((o) => o.id === id))
      ) {
        id = await write(target, !placed);
      } else {
        const updated = next.filter((o) => !o.owner_id);
        localStorage.setItem(key, JSON.stringify(updated));
        setItems(updated);
      }
      if (placed) {
        state.pause = performance.now() + 3200;
        setLanded(id);
      }
      close();
    } catch (err) {
      setError(err?.message || "保存失败，请检查网络和权限后重试");
    } finally {
      setPending(false);
    }
  }
  async function replay() {
    if (state.restarting || state.busy || pending) return;
    state.restarting = true;
    const root = document.getElementById("root");
    const curtain = root.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 380,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      fill: "forwards",
    });
    await curtain.finished;
    state.settled = false;
    state.finished = false;
    state.start = null;
    state.angle = 0;
    state.target = state.zoom = 1;
    // Keep the old frame covered until the reset camera has rendered.
    await new Promise((done) =>
      requestAnimationFrame(() => requestAnimationFrame(done)),
    );
    curtain.reverse();
    await curtain.finished;
    curtain.cancel();
    state.restarting = false;
  }
  function add(c = 0, t = 0.36 + Math.random() * 0.5, a = 0) {
    if (
      (tree && !tree.isOwner) ||
      !state.settled ||
      state.restarting ||
      pending
    )
      return;
    state.busy = true;
    setEdit({ c, t, a: a - state.angle, msg: "", id: "wish" + Date.now() });
  }
  function zoom(f) {
    if (!state.settled || state.restarting) return;
    state.target = Math.max(0.65, Math.min(1.8, state.target * f));
  }
  function distance() {
    const [a, b] = state.touches.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  function down(e, obj) {
    if (!state.settled || pending || state.restarting) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    state.busy = true;
    state.touches.set(e.pointerId, { x: e.clientX, y: e.clientY, obj });
  }
  function move(e) {
    const p = state.touches.get(e.pointerId);
    if (!p) return;
    const x = e.clientX,
      y = e.clientY;
    if (state.touches.size === 2) {
      for (const touch of state.touches.values()) touch.pinched = true;
      const d = distance();
      p.x = x;
      p.y = y;
      zoom(distance() / (d || 1));
      return;
    }
    if (p.obj) {
      if (Math.hypot(p.x - x, p.y - y) > 5) {
        p.moved = true;
        if (!p.obj.id) setGhost({ x, y, c: p.obj.c });
      }
    } else {
      state.angle += (x - p.x) * 0.009;
      p.x = x;
    }
  }
  function up(e) {
    const p = state.touches.get(e.pointerId);
    state.touches.delete(e.pointerId);
    state.busy = !!state.touches.size;
    setGhost(null);
    if (!p?.obj || p.pinched || e.type === "pointercancel") return;
    const o = p.obj;
    if (o.id && p.moved) return;
    if (!p.moved) {
      if (o.id) {
        state.busy = true;
        setEdit(o);
      } else add(o.c);
      return;
    }
    const hit = attachment(state.camera, e.clientX, e.clientY);
    if (hit) add(o.c, hit.t, hit.a);
  }
  const drag = { onPointerMove: move, onPointerUp: up, onPointerCancel: up };
  const existing = edit && items.some((o) => o.id === edit.id);
  function palette() {
    return names.map((_, c) => (
      <button
        type="button"
        key={c}
        aria-label={names[c]}
        title={names[c]}
        className={edit?.c === c ? "selected" : ""}
        {...(edit
          ? { onClick: () => setEdit({ ...edit, c }) }
          : {
              onPointerDown: (e) => down(e, { c }),
              onClick: (e) => !e.detail && add(c),
              ...drag,
            })}
      >
        <Ball c={c} />
      </button>
    ));
  }
  return (
    <>
      <main
        {...drag}
        onPointerDown={(e) => down(e)}
        onWheel={(e) => zoom(Math.exp(-e.deltaY * 0.001))}
      >
        <Horizon />
        <div id="shade" />
        <Canvas
          shadows={!isMobile}
          gl={{ antialias: !isMobile, powerPreference: "high-performance" }}
          camera={{ position: [-7.8, 6.8, 2.3], fov: 30, near: 0.02, far: 42 }}
          dpr={isMobile ? [1, 1.15] : [1, 1.25]}
          onCreated={({ gl }) => {
            const canvas = gl.domElement;
            const handleLost = (e) => {
              e.preventDefault();
            };
            canvas.addEventListener("webglcontextlost", handleLost, false);
          }}
        >
          <Tree {...{ items, state, snow, rotate }} />
        </Canvas>
        <div className="veil" />
      </main>
      <Jewels />
      <header>
        <strong>
          <a href="#/" aria-label={tree ? "返回公共树" : "星愿圣诞树"}>
            <TreePine aria-hidden="true" />
            <span>{tree?.isOwner ? "我的圣诞树" : "星愿圣诞树"}</span>
          </a>
        </strong>
        {configured && <TreeMenu tree={tree} />}
        <button title="重播开场" onClick={replay}>
          <RotateCcw />
        </button>
        <button title="飘雪" aria-pressed={snow} onClick={() => setSnow(!snow)}>
          <Snowflake />
        </button>
        <button
          title="自动旋转"
          aria-pressed={rotate}
          onClick={() => setRotate(!rotate)}
        >
          <Rotate3D />
        </button>
        {document.fullscreenEnabled && (
          <button
            title="切换全屏"
            onClick={() =>
              document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement.requestFullscreen()
            }
          >
            <Maximize />
          </button>
        )}
      </header>
      <aside>
        <em>✦　 CHRISTMAS EVE　 ✦</em>
        <span>Silent</span> <br />
        <b>Night</b>
        <small>愿 星 光 照 亮 你 的 心 愿</small>
      </aside>
      <div id="star">
        <svg viewBox="0 0 100 100">
          <path
            fill="#ffdfac"
            d="M50 0L55 41 82 18 59 46 100 50 59 54 82 82 55 59 50 100 45 59 18 82 41 54 0 50 41 46 18 18 45 41Z"
          />
          <path
            fill="white"
            d="M50 9L54 46 90 50 54 54 50 91 46 54 10 50 46 46Z"
          />
        </svg>
      </div>
      {items.map((o) => (
        <button
          onAnimationEnd={() => {
            if (o.id === landed) setLanded("");
          }}
          className={landed === o.id ? "orb landed" : "orb"}
          key={o.id}
          id={o.id}
          aria-label="查看祝福"
          {...drag}
          onPointerDown={(e) => down(e, o)}
          onClick={(e) => {
            if (!e.detail && state.settled && !state.restarting && !pending) {
              state.busy = true;
              setEdit(o);
            }
          }}
        >
          <Ball c={o.c} />
        </button>
      ))}
      {ghost && (
        <div className="ghost" style={{ left: ghost.x, top: ghost.y }}>
          <Ball c={ghost.c} />
        </div>
      )}
      <footer>
        {tree && (
          <div className="dedication">
            <b>{tree.title}</b>
            {tree.greeting && <div>{tree.greeting}</div>}
          </div>
        )}
        {(!tree || tree.isOwner) && (
          <>
            <section>
              {palette()}
              <span />
              <button className="gold" onClick={() => add()}>
                <Plus />
                写下心愿
              </button>
            </section>
            <p>
              <Mouse /> 拖动旋转 · 缩放查看 · 拖入新挂饰 · 点击读祝福
            </p>
          </>
        )}{" "}
      </footer>
      {error && !edit && <output role="alert">{error}</output>}
      <dialog
        ref={dialog}
        onCancel={(e) => {
          if (pending) e.preventDefault();
          else close();
        }}
      >
        {edit && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (edit.msg.trim())
                save(
                  existing
                    ? items.map((o) => (o.id === edit.id ? edit : o))
                    : [...items, edit],
                );
            }}
          >
            <button
              type="button"
              className="modal-close"
              disabled={pending}
              title="关闭"
              onClick={close}
            >
              <X />
            </button>
            <h2>{existing ? "圣诞祝福" : "写下心愿"}</h2>
            {!existing && !locked(edit) && (
              <div className="modal-palette">{palette()}</div>
            )}
            <textarea
              readOnly={!!locked(edit) || pending}
              required
              maxLength={120}
              placeholder="想把什么祝福挂在树上？"
              value={edit.msg}
              onChange={(e) => setEdit({ ...edit, msg: e.target.value })}
            />
            <div
              className={locked(edit) ? "modal-meta is-locked" : "modal-meta"}
            >
              <p className={error ? "modal-status is-error" : "modal-status"}>
                {error ||
                  (pending
                    ? "正在保存…"
                    : tree
                      ? tree.isOwner
                        ? "持链接可见 · 仅你可编辑"
                        : "来自树主的祝福"
                      : locked(edit)
                        ? edit.owner_id
                          ? "来自另一位访客"
                          : "圣诞树上的祝福"
                        : configured && (!existing || edit.owner_id)
                          ? "所有访客可见 · " + status
                          : "心愿仅保存在当前浏览器")}
              </p>
              {!locked(edit) && (
                <span className="modal-count" aria-live="polite">
                  {edit.msg.length}/120
                </span>
              )}
            </div>
            {!locked(edit) && (
              <div className="modal-actions">
                {existing && (
                  <button
                    type="button"
                    className="modal-delete"
                    disabled={pending}
                    title="移除挂饰"
                    onClick={() => save(items.filter((o) => o.id !== edit.id))}
                  >
                    <Trash2 />
                  </button>
                )}
                <button disabled={pending || !edit.msg.trim()} className="gold">
                  {existing ? "保存祝福" : "挂上圣诞树"}
                </button>
              </div>
            )}
          </form>
        )}
        {!tree && existing && configured && /^(wish|preset)-/.test(edit.id) && (
          <ReplyThread
            key={edit.id}
            ornamentId={edit.id.replace(/^(wish|preset)-/, "")}
          />
        )}
      </dialog>
    </>
  );
}
function PublicTree() {
  const source = useWishes();
  return <Scene source={source} />;
}

function App() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    if (!hash.startsWith("#/tree/")) return;
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex,nofollow";
    document.head.append(robots);
    return () => robots.remove();
  }, [hash]);
  useEffect(() => {
    const change = () => setHash(location.hash);
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  if (hash.startsWith("#/tree/"))
    return <PersonalTree key={hash} token={hash.slice(7)} Scene={Scene} />;
  if (hash === "#/mine" || hash === "#/create")
    return <Entry key={hash} create={hash === "#/create"} />;
  return <PublicTree />;
}
createRoot(document.getElementById("root")).render(<App />);
