import { useState, useEffect, useRef } from "react";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

// Strictly accept only publishable client keys; never allow secret/service_role keys.
export const configured = Boolean(
  url &&
    typeof key === "string" &&
    key.startsWith("sb_publishable_") &&
    !key.startsWith("sb_secret_"),
);

const client = configured
  ? import("@supabase/supabase-js").then(({ createClient }) =>
      createClient(url, key, {
        auth: {
          persistSession: true,
          detectSessionInUrl: false,
          autoRefreshToken: true,
        },
      }),
    )
  : null;

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const TWO_PI = 2 * Math.PI;

function sanitizeMessage(raw) {
  return String(raw ?? "")
    .replace(CONTROL_CHARS, "")
    .trim();
}

function wrapAngle(a) {
  if (!Number.isFinite(a)) return 0;
  let wrapped = a % TWO_PI;
  if (wrapped > Math.PI) wrapped -= TWO_PI;
  if (wrapped < -Math.PI) wrapped += TWO_PI;
  return wrapped;
}

function normalizeRow(row) {
  const isPreset = Boolean(row.is_preset || !row.owner_id);
  return {
    id: (isPreset ? "preset-" : "wish-") + row.id,
    msg: sanitizeMessage(row.msg),
    c: Number.isInteger(row.c) && row.c >= 0 && row.c <= 4 ? row.c : 0,
    a: Number.isFinite(row.a) ? row.a : 0,
    t: Number.isFinite(row.t) ? Math.max(0.03, Math.min(1, row.t)) : 0.5,
    owner_id: row.owner_id ?? null,
    isPreset,
  };
}

function toUserError(err) {
  const code = err?.code;
  const msg = String(err?.message ?? "");
  if (code === "23514") {
    if (msg.includes("上限")) return new Error("已达到单人挂饰数量上限（最多 12 个）");
    if (msg.includes("频繁")) return new Error("发送过于频繁，请稍后再试");
    if (msg.includes("字符")) return new Error("心愿内容需在 1 到 120 个字符之间");
    return new Error("心愿内容或挂饰位置不符合要求");
  }
  if (code === "42501") {
    return new Error("没有权限修改该挂饰");
  }
  return new Error("保存失败，请检查网络和权限后重试");
}

export function useWishes() {
  const [rows, setRows] = useState([]);
  const [uid, setUid] = useState();
  const [loaded, setLoaded] = useState(!configured);
  const [status, setStatus] = useState(configured ? "正在连接" : "本机模式");
  const refresh = useRef(() => {});

  useEffect(() => {
    if (!client) return;
    let active = true;
    let channel;
    let auth;
    let db;
    let version = 0;
    let timer;
    let live = false;
    let hasPresetColumn = true;

    async function read() {
      const current = ++version;
      const fields = hasPresetColumn
        ? "id,msg,c,t,a,owner_id,is_preset"
        : "id,msg,c,t,a,owner_id";

      let query = db
        .from("ornaments")
        .select(fields)
        .order("created_at", { ascending: false })
        .order("id")
        .limit(200);

      let { data, error } = await query;

      // Graceful fallback if migration 202612240003 hasn't been applied yet.
      if (error && hasPresetColumn && (error.code === "42703" || /is_preset/.test(error.message || ""))) {
        hasPresetColumn = false;
        ({ data, error } = await db
          .from("ornaments")
          .select("id,msg,c,t,a,owner_id")
          .order("created_at", { ascending: false })
          .order("id")
          .limit(200));
      }

      if (!active || current !== version) return;
      if (!error && Array.isArray(data)) {
        setRows(data.map(normalizeRow));
        setLoaded(true);
      }
      setStatus(
        error
          ? "连接失败，请检查网络或配置"
          : live
            ? "实时同步"
            : "等待实时连接",
      );
    }

    client
      .then(async (instance) => {
        if (!active) return;
        db = instance;
        refresh.current = read;
        auth = db.auth.onAuthStateChange((_, session) =>
          setUid(session?.user.id),
        ).data.subscription;
        channel = db
          .channel("tree")
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "ornaments" },
            () => {
              clearTimeout(timer);
              timer = setTimeout(read, 160);
            },
          )
          .subscribe((state) => {
            live = state === "SUBSCRIBED";
            if (active) read();
          });
        read();
      })
      .catch(() => {
        if (!active) return;
        setStatus("连接失败");
        setLoaded(true);
      });

    const resume = () => refresh.current();
    window.addEventListener("online", resume);
    return () => {
      active = false;
      clearTimeout(timer);
      auth?.unsubscribe();
      if (channel && db) db.removeChannel(channel);
      window.removeEventListener("online", resume);
    };
  }, []);

  async function write(item, remove = false) {
    const db = await client;
    const session = await db.auth.getSession();
    if (session.error) throw toUserError(session.error);
    if (!session.data.session) {
      const { error } = await db.auth.signInAnonymously();
      if (error) throw toUserError(error);
    }

    const msg = sanitizeMessage(item.msg);
    if (!remove && (msg.length < 1 || msg.length > 120)) {
      throw new Error("心愿内容需在 1 到 120 个字符之间");
    }

    const c = Number.isInteger(item.c) && item.c >= 0 && item.c <= 4 ? item.c : null;
    const t = Number.isFinite(item.t) && item.t >= 0.03 && item.t <= 1 ? item.t : null;
    const a = wrapAngle(item.a);
    if (!remove && (c === null || t === null)) {
      throw new Error("挂饰参数无效，请重试");
    }

    const table = db.from("ornaments");
    const dbId = item.id.replace(/^(wish|preset)-/, "");
    const operation = item.owner_id
      ? (remove ? table.delete() : table.update({ msg })).eq("id", dbId)
      : table.insert({ a, c, t, msg });

    const { data, error } = await operation.select("id").single();
    if (error) throw toUserError(error);
    await refresh.current();
    return "wish-" + data.id;
  }

  return { rows, uid, status, loaded, write };
}


// Subscribe only while a single ornament's dialog is open.
export function useReplies(ornamentId) {
  const [thread, setThread] = useState({ rows: [], count: null, loading: true, error: "" });
  const refresh = useRef(async () => {});
  useEffect(() => {
    if (!client || !ornamentId) return;
    let active = true;
    let db, channel, timer;
    let version = 0;
    async function read() {
      const current = ++version;
      try {
        const { data, count, error } = await db
          .from("ornament_replies")
          .select("id,msg,created_at", { count: "exact" })
          .eq("ornament_id", ornamentId)
          .order("created_at", { ascending: false })
          .order("id")
          .limit(100);
        if (error) throw error;
        if (active && current === version) {
          const rows = (data || []).map((r) => ({ ...r, msg: sanitizeMessage(r.msg) })).reverse();
          setThread({ rows, count: count ?? rows.length, loading: false, error: "" });
        }
      } catch {
        if (active && current === version) {
          setThread((previous) => ({ ...previous, loading: false, error: "回复加载失败，请重试" }));
        }
      }
    }
    client.then((instance) => {
      if (!active) return;
      db = instance;
      refresh.current = read;
      channel = db
        .channel("replies:" + ornamentId + ":" + Math.random().toString(36).slice(2))
        .on("postgres_changes", {
          event: "INSERT", schema: "public", table: "ornament_replies",
          filter: "ornament_id=eq." + ornamentId,
        }, () => {
          clearTimeout(timer);
          timer = setTimeout(read, 120);
        })
        .subscribe((status) => { if (active && status === "SUBSCRIBED") read(); });
      read();
    }).catch(() => {
      if (active) setThread((previous) => ({ ...previous, loading: false, error: "回复加载失败，请重试" }));
    });
    const resume = () => refresh.current();
    window.addEventListener("online", resume);
    return () => {
      active = false;
      clearTimeout(timer);
      refresh.current = async () => {};
      if (channel && db) db.removeChannel(channel);
      window.removeEventListener("online", resume);
    };
  }, [ornamentId]);

  async function reply(raw) {
    const msg = sanitizeMessage(raw);
    if (!msg || msg.length > 120) throw new Error("回复内容需在 1 到 120 个字符之间");
    if (!client || !ornamentId) throw new Error("云端回复暂不可用");
    const db = await client;
    const session = await db.auth.getSession();
    if (session.error) throw new Error("匿名身份验证失败，请重试");
    if (!session.data.session) {
      const { error } = await db.auth.signInAnonymously();
      if (error) throw new Error("匿名身份验证失败，请重试");
    }
    const { error } = await db.from("ornament_replies").insert({ ornament_id: ornamentId, msg });
    if (error) {
      if (error.code === "23514") {
        if (error.message.includes("上限")) throw new Error("每人每个挂饰最多回复 12 条");
        if (error.message.includes("频繁")) throw new Error("发送过于频繁，请稍后再试");
        throw new Error("回复内容需在 1 到 120 个字符之间");
      }
      if (error.code === "23503") throw new Error("这条心愿已被移除");
      throw new Error("回复发送失败，请检查网络后重试");
    }
    await refresh.current();
  }
  return { ...thread, retry: () => refresh.current(), reply };
}

export const canCreate =
  configured && !!import.meta.env.VITE_TURNSTILE_SITE_KEY;

export async function personalRequest(op, token, payload, proof) {
  if (!configured) throw Error("个人树服务尚未配置");
  const db = await client;
  let {
    data: { session },
    error,
  } = await db.auth.getSession();
  if (error) throw Error("无法读取当前浏览器身份");
  if (!session && op === "mine") return { token: null };
  if (!session && op === "create") {
    const login = await db.auth.signInAnonymously();
    session = login.data.session;
    if (!session) throw Error("无法建立匿名身份，请稍后再试");
  }
  const response = await fetch(url + "/functions/v1/trees", {
    method: "POST",
    cache: "no-store",
    referrerPolicy: "no-referrer",
    headers: {
      "Content-Type": "application/json",
      apikey: key,
      ...(session ? { Authorization: "Bearer " + session.access_token } : {}),
    },
    body: JSON.stringify({ op, token, payload, proof }),
  }).catch(() => {
    throw Error("连接失败，请检查网络");
  });
  if (!response.ok)
    throw Error(
      {
        400: "请检查输入内容和挂饰位置",
        401: "当前会话已失效，请重新打开页面",
        403: "人机验证失败，请重试",
        404: "链接已失效或没有操作权限",
        409: "当前浏览器已有一棵树，请打开「我的圣诞树」",
        422: "心愿已达 200 条上限",
        429: "操作过于频繁，请稍后重试",
        503: "个人树名额已满",
      }[response.status] || "个人树服务暂不可用",
    );
  return response.json();
}

export function watchIdentity(refresh) {
  let disposed = false,
    subscription;
  client.then((db) => {
    if (db && !disposed)
      subscription = db.auth.onAuthStateChange((event) => {
        if (event === "SIGNED_OUT" || event === "SIGNED_IN")
          setTimeout(refresh, 0);
      }).data.subscription;
  });
  return () => {
    disposed = true;
    subscription?.unsubscribe();
  };
}
export { wrapAngle };
