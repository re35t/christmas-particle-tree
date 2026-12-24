import React, { useState, useRef, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { Canvas } from "@react-three/fiber";
import {
  TreePine,
  Snowflake,
  Rotate3D,
  Maximize,
  Plus,
  X,
  Mouse,
  Trash2,
  Mail,
} from "lucide-react";
import "@fontsource/great-vibes/latin-400.css";
import Tree, { layout, radius } from "./Tree";
import "./style.css";

const colors = ["#e22133", "#ffb62f", "#21b58c", "#49a5ef", "#ea8fbb"];
const names = ["红", "金", "绿", "蓝", "粉"];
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
function Ball({ c }) {
  return <i style={{ "--color": colors[c] }} />;
}
function App() {
  const state = useRef({ angle: 0, zoom: 1, touches: new Map() }).current;
  const [items, setItems] = useState(
    () => JSON.parse(localStorage.getItem(key)) ?? defaults,
  );
  const [snow, setSnow] = useState(true),
    [rotate, setRotate] = useState(true);
  const [edit, setEdit] = useState(null),
    [ghost, setGhost] = useState(null);
  const dialog = useRef();
  useEffect(() => {
    if (edit) dialog.current.showModal();
  }, [!!edit]);
  function close() {
    dialog.current.close();
    setEdit(null);
    state.busy = false;
  }
  function save(next) {
    localStorage.setItem(key, JSON.stringify(next));
    setItems(next);
    close();
  }
  function add(c = 0, t = 0.36 + Math.random() * 0.5, a = 0) {
    state.busy = true;
    setEdit({ c, t, a: a - state.angle, msg: "", id: "wish" + Date.now() });
  }
  function zoom(f) {
    state.zoom = Math.max(0.65, Math.min(1.8, state.zoom * f));
  }
  function distance() {
    const [a, b] = state.touches.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  function down(e, obj) {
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
      const d = distance();
      p.x = x;
      p.y = y;
      zoom(distance() / (d || 1));
      return;
    }
    if (p.obj) {
      if (Math.hypot(p.x - x, p.y - y) > 5) {
        p.moved = true;
        setGhost({ x, y, c: p.obj.c });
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
    if (!p?.obj || e.type === "pointercancel") return;
    const o = p.obj;
    if (!p.moved) {
      if (o.id) {
        state.busy = true;
        setEdit(o);
      } else add(o.c);
      return;
    }
    const { x, y, s } = layout(innerWidth, innerHeight),
      k = s * state.zoom;
    const t = 0.5 + (e.clientY - y) / k,
      dx = (e.clientX - x) / k;
    if (t < 0.04 || t > 1.05 || Math.abs(dx) > radius(t) + 0.05) return;
    const a = Math.asin(Math.max(-1, Math.min(1, dx / radius(t))));
    const height = Math.min(0.99, t - 0.085 * radius(t) * Math.cos(a));
    if (o.id)
      save(
        items.map((b) =>
          b === o ? { ...o, a: a - state.angle, t: height } : b,
        ),
      );
    else add(o.c, height, a);
  }
  const drag = { onPointerMove: move, onPointerUp: up, onPointerCancel: up };
  const existing = edit && items.some((o) => o.id === edit.id);
  function palette() {
    return colors.map((_, c) => (
      <button
        type="button"
        key={c}
        aria-label={names[c] + "色挂饰"}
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
        <Canvas
          orthographic
          camera={{ position: [0, 0, 1000], near: 0.1, far: 3000 }}
          dpr={[1, 1.6]}
        >
          <Tree {...{ items, state, snow, rotate }} />
        </Canvas>
      </main>
      <header>
        <strong>
          <TreePine /> 星愿圣诞树
        </strong>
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
        Merry <br />
        Christmas<small>愿 星 光 照 亮 你 的 心 愿</small>
      </aside>
      <div id="star">
        <svg viewBox="0 0 100 100">
          {Array.from({ length: 10 }, (_, i) => {
            function point(j) {
              let r = j % 2 ? 21 : 49;
              return [
                50 + r * Math.sin((j * Math.PI) / 5),
                50 - r * Math.cos((j * Math.PI) / 5),
              ].join(",");
            }
            return (
              <polygon
                key={i}
                points={"50,50 " + point(i) + " " + point(i + 1)}
                fill={["#fffbc0", "#f99a17", "#ffe375", "#fff6c3"][i % 4]}
              />
            );
          })}
        </svg>
      </div>
      {items.map((o) => (
        <button
          className="orb"
          key={o.id}
          id={o.id}
          aria-label="查看祝福"
          {...drag}
          onPointerDown={(e) => down(e, o)}
          onClick={(e) => {
            if (!e.detail) {
              state.busy = true;
              setEdit(o);
            }
          }}
        >
          <Ball c={o.c} />
          {o.id.startsWith("wish") && <Mail />}
        </button>
      ))}
      {ghost && (
        <div className="ghost" style={{ left: ghost.x, top: ghost.y }}>
          <Ball c={ghost.c} />
        </div>
      )}
      <footer>
        <section>
          {palette()}
          <span />
          <button className="gold" onClick={() => add()}>
            <Plus />
            写下心愿
          </button>
        </section>
        <p>
          <Mouse /> 拖动旋转 · 缩放查看 · 拖拽挂饰上树
        </p>
      </footer>
      <dialog ref={dialog} onCancel={close}>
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
            <button type="button" title="关闭" onClick={close}>
              <X />
            </button>
            <h2>{existing ? "圣诞祝福" : "写下心愿"}</h2>
            <div>{palette()}</div>
            <textarea
              required
              maxLength={120}
              placeholder="想把什么祝福挂在树上？"
              value={edit.msg}
              onChange={(e) => setEdit({ ...edit, msg: e.target.value })}
            />
            <p>心愿仅保存在当前浏览器</p>
            {existing && (
              <button
                type="button"
                title="移除挂饰"
                onClick={() => save(items.filter((o) => o.id !== edit.id))}
              >
                <Trash2 />
              </button>
            )}
            <button disabled={!edit.msg.trim()} className="gold">
              {existing ? "保存祝福" : "挂上圣诞树"}
            </button>
          </form>
        )}
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
