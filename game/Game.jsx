import React, { useRef, useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowLeft,
  PenLine,
  Target,
  Snowflake,
  Undo2,
  HelpCircle,
  X,
  Check,
  CircleDashed,
  Footprints,
} from "lucide-react";
import { start } from "./play";
import "./winter.css";

document.title = "雪夜小镇 · Winter Village";
function Game() {
  const canvas = useRef(),
    game = useRef(),
    stick = useRef();
  const [mode, setMode] = useState("walk"),
    [help, setHelp] = useState(false),
    [hint, setHint] = useState("点地面走过去，按住拖动也能走"),
    [score, setScore] = useState(0);
  useEffect(() => {
    let timer;
    function say(msg) {
      clearTimeout(timer);
      setHint(msg);
      timer = setTimeout(() => setHint(""), 4200);
    }
    try {
      game.current = start(canvas.current, stick.current, {
        say,
        setMode,
        setScore,
      });
      say(
        matchMedia("(pointer:coarse)").matches
          ? "点地面走过去，按住拖动也能走"
          : "点击地面或按 WASD 移动",
      );
    } catch (e) {
      console.error(e);
      setHint("无法启动 3D 场景，请开启浏览器硬件加速后刷新");
    }
    return () => {
      clearTimeout(timer);
      game.current?.stop();
    };
  }, []);
  function toggle() {
    game.current?.pause(!help);
    setHelp(!help);
  }
  function action(key, label, Icon, active = false) {
    return (
      <button
        key={key}
        aria-pressed={active}
        onClick={() => game.current?.action(key)}
      >
        <Icon />
        {label}
      </button>
    );
  }
  return (
    <>
      <canvas ref={canvas} aria-label="雪夜小镇游戏场景" />
      <div className="top">
        <a href="#/" aria-label="返回圣诞树">
          <ArrowLeft />
        </a>
        <div>
          <strong>雪夜小镇</strong>
          <small>WINTER VILLAGE</small>
        </div>
        {score > 0 && (
          <span>
            <Target size={16} /> 命中 {score}
          </span>
        )}
        <button aria-label="玩法说明" onClick={toggle}>
          <HelpCircle />
        </button>
      </div>
      <div className="stick" ref={stick} hidden>
        <i />
      </div>
      <div className="controls">
        <div role="status">{hint}</div>
        <nav>
          {mode === "draw" ? (
            <>
              {action("undo", "撤一笔", Undo2)}
              {action("walk", "写好了", Check, true)}
            </>
          ) : (
            <>
              {action("draw", "写字", PenLine)}
              {action(
                "roll",
                ["roll", "ready"].includes(mode) ? "放下" : "推雪球",
                CircleDashed,
                ["roll", "ready"].includes(mode),
              )}
              {action("build", "堆雪人", Snowflake, mode === "ready")}
              {action("throw", "打雪仗", Target)}
            </>
          )}
        </nav>
      </div>
      {help && (
        <div className="shade" onClick={toggle}>
          <section
            role="dialog"
            aria-modal="true"
            aria-label="玩法说明"
            onClick={(e) => e.stopPropagation()}
          >
            <button aria-label="关闭" autoFocus onClick={toggle}>
              <X />
            </button>
            <h2>冬日漫游</h2>
            <p>
              <Footprints /> 点地面或在任意空地拖动。电脑也可以用方向键或 WASD。
            </p>
            <p>
              <PenLine /> 选「写字」，直接在雪地上画。写好后点「写好了」。
            </p>
            <p>
              <Snowflake />{" "}
              选「推雪球」后移动，滚大后点「堆雪人」。放下的雪球可以靠近再推。
            </p>
            <p>
              <Target /> 点「打雪仗」或按空格，自动瞄准蓝帽伙伴。记得躲开回球！
            </p>
            <small>单人游玩 · 离开小镇后雪地重置</small>
          </section>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<Game />);
