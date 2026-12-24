import { useState, useEffect, useRef } from "react";
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const configured = Boolean(url && key?.startsWith("sb_publishable_"));
const client = configured
  ? import("@supabase/supabase-js").then(({ createClient }) =>
      createClient(url, key),
    )
  : null;
export function useWishes() {
  const [rows, setRows] = useState([]),
    [uid, setUid] = useState(),
    [status, setStatus] = useState(configured ? "正在连接" : "本机模式");
  const refresh = useRef(() => {});
  useEffect(() => {
    if (!client) return;
    let active = true,
      channel,
      auth,
      db,
      version = 0,
      timer,
      live = false;
    async function read() {
      const current = ++version;
      const { data, error } = await db
        .from("ornaments")
        .select("id,msg,c,t,a,owner_id")
        .order("created_at", { ascending: false })
        .order("id")
        .limit(200);
      if (!active || current !== version) return;
      if (!error)
        setRows(data.map((row) => ({ ...row, id: "wish-" + row.id })));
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
      .catch(() => setStatus("连接失败"));
    const resume = () => refresh.current();
    window.addEventListener("online", resume);
    return () => {
      active = false;
      clearTimeout(timer);
      auth?.unsubscribe();
      if (channel) db.removeChannel(channel);
      window.removeEventListener("online", resume);
    };
  }, []);
  async function write(item, remove = false) {
    const db = await client;
    const session = await db.auth.getSession();
    if (session.error) throw session.error;
    if (!session.data.session) {
      const { error } = await db.auth.signInAnonymously();
      if (error) throw error;
    }
    const { a, c, t, msg } = item,
      payload = { a: a % (2 * Math.PI), c, t, msg: msg.trim() };
    const table = db.from("ornaments");
    const operation = item.owner_id
      ? (remove ? table.delete() : table.update({ msg: payload.msg })).eq(
          "id",
          item.id.slice(5),
        )
      : table.insert(payload);
    const { data, error } = await operation.select("id").single();
    if (error) throw error;
    await refresh.current();
    return "wish-" + data.id;
  }
  return { rows, uid, status, write };
}
