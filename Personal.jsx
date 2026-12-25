import React, { useEffect, useRef, useState, useCallback } from "react";
import {
  canCreate,
  personalRequest,
  watchIdentity,
  wrapAngle,
} from "./backend";

const go = (token) => (location.hash = "/tree/" + token);
const home = () => (location.hash = "/");

function Panel({ children, close = home }) {
  const ref = useRef();
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="personal"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <button
        type="button"
        className="modal-close"
        aria-label="关闭"
        onClick={close}
      >
        ×
      </button>
      {children}
    </dialog>
  );
}

function Captcha({ onProof }) {
  const ref = useRef();
  useEffect(() => {
    let widget;
    const script = document.createElement("script");
    function render() {
      if (!ref.current) return;
      widget = window.turnstile.render(ref.current, {
        sitekey: import.meta.env.VITE_TURNSTILE_SITE_KEY,
        action: "create_tree",
        "response-field": false,
        theme: "dark",
        size: "flexible",
        callback: onProof,
        "expired-callback": () => onProof(""),
        "error-callback": () => onProof(""),
      });
    }
    if (window.turnstile) render();
    else {
      script.src =
        "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.onload = render;
      script.onerror = () => {
        if (ref.current) ref.current.textContent = "验证加载失败，请刷新重试";
      };
      document.head.append(script);
    }
    return () => {
      if (widget !== undefined) window.turnstile.remove(widget);
      script.remove();
    };
  }, [onProof]);
  return <div ref={ref} />;
}

function Editor({ tree, close = home }) {
  const [proof, setProof] = useState("");
  const [challenge, setChallenge] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function act(op, payload) {
    if (busy) return;
    if (op === "rotate" && !confirm("重置后旧链接将失效，确定重置？")) return;
    if (
      op === "delete" &&
      !confirm("将永久删除整棵树和全部心愿，无法恢复。确定删除？")
    )
      return;
    setBusy(true);
    try {
      const data = await personalRequest(op, tree?.token, payload, proof);
      if (op === "delete") home();
      else if (data.token) go(data.token);
      else {
        await tree.refresh();
        close();
      }
    } catch (e) {
      setError(e.message);
      setProof("");
      setChallenge((x) => x + 1);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel
      close={() => {
        if (!busy) close();
      }}
    >
      <h2>{tree ? "我的圣诞树" : "创建我的圣诞树"}</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          act(
            tree ? "edit" : "create",
            Object.fromEntries(new FormData(e.currentTarget)),
          );
        }}
      >
        <label>
          圣诞树名称
          <input
            name="title"
            required
            maxLength={30}
            defaultValue={tree?.title ?? "我的星愿圣诞树"}
          />
        </label>
        <label>
          专属祝福
          <textarea
            name="greeting"
            maxLength={120}
            defaultValue={tree?.greeting ?? ""}
            placeholder="愿星光照亮你的心愿"
          />
        </label>
        {tree ? (
          <>
            <label>
              只读分享链接
              <input
                readOnly
                onFocus={(e) => e.target.select()}
                value={location.href}
              />
            </label>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(location.href);
                  setError("链接已复制");
                } catch {
                  setError("请选中上方链接手动复制");
                }
              }}
            >
              复制分享链接
            </button>
          </>
        ) : (
          <>
            <p>
              任何持有链接的人都能查看心愿。仅当前浏览器可管理，每个匿名身份限一棵。清除网站数据、换设备或丢失会话后无法找回，请勿使用无痕模式。
            </p>
            <Captcha key={challenge} onProof={setProof} />
          </>
        )}
        <button className="gold" disabled={busy || (!tree && !proof)}>
          {busy ? "请稍候…" : tree ? "保存修改" : "创建并进入"}
        </button>
      </form>
      {tree && (
        <div>
          <button disabled={busy} onClick={() => act("rotate")}>
            重置链接
          </button>
          <button disabled={busy} onClick={() => act("delete")}>
            删除整棵树
          </button>
        </div>
      )}
      {error && <p role="status">{error}</p>}
      <a href="#/">返回公共树</a>
    </Panel>
  );
}

export function Entry({ create }) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    let live = true;
    personalRequest("mine")
      .then(({ token }) => {
        if (!live) return;
        if (token) location.replace("#/tree/" + token);
        else setResult({ empty: true });
      })
      .catch((e) => {
        if (live) setResult({ error: e.message });
      });
    return () => {
      live = false;
    };
  }, []);
  if (create && canCreate && result?.empty) return <Editor />;
  return (
    <Panel>
      <h2>我的圣诞树</h2>
      {!result
        ? "正在查找…"
        : result.error ||
          (!canCreate ? (
            "个人树创建尚未开放"
          ) : (
            <>
              <p>当前浏览器还没有自己的圣诞树。</p>
              <a href="#/create">创建我的圣诞树</a>
            </>
          ))}
    </Panel>
  );
}

export function PersonalTree({ token, Scene }) {
  const [tree, setTree] = useState(null);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++generation.current;
    try {
      const data = await personalRequest("read", token);
      if (id === generation.current) {
        setTree(data);
        setError("");
      }
    } catch (e) {
      if (id === generation.current) {
        setTree(null);
        setError(e.message);
      }
    }
  }, [token]);
  useEffect(() => {
    refresh();
    const stop = watchIdentity(refresh);
    const visible = () => {
      if (!document.hidden) refresh();
    };
    document.addEventListener("visibilitychange", visible);
    return () => {
      generation.current++;
      stop();
      document.removeEventListener("visibilitychange", visible);
    };
  }, [refresh]);
  if (error)
    return (
      <Panel>
        <p>{error}</p>
        <button onClick={refresh}>重新加载</button>
        <a href="#/">返回公共树</a>
      </Panel>
    );
  if (!tree) return <div className="tree-loading">正在点亮星光…</div>;
  async function write(item, remove) {
    const existing = item.id.startsWith("wish-");
    const data = await personalRequest(
      remove ? "remove" : existing ? "update" : "add",
      token,
      existing
        ? { id: item.id.slice(5), msg: item.msg.trim() }
        : { msg: item.msg.trim(), c: item.c, t: item.t, a: wrapAngle(item.a) },
    );
    await refresh();
    return "wish-" + data.id;
  }
  return (
    <Scene
      key={String(tree.isOwner)}
      tree={{ ...tree, token, refresh }}
      source={{
        rows: tree.rows.map((o) => ({ ...o, id: "wish-" + o.id })),
        write,
      }}
    />
  );
}

export function TreeMenu({ tree }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="tree-link"
        onClick={() =>
          tree?.isOwner ? setOpen(true) : (location.hash = "/mine")
        }
      >
        {tree?.isOwner ? "管理与分享" : tree ? "创建我的树" : "我的圣诞树"}
      </button>
      {open && <Editor tree={tree} close={() => setOpen(false)} />}
    </>
  );
}
