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
