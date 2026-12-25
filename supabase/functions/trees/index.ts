import { isIP } from "node:net";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "apikey, authorization, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const reply = (status: number, data: unknown = {}) =>
  Response.json(data, { status, headers });
const env = (key: string) => Deno.env.get(key) || "";
const base = env("SUPABASE_URL");
const key = env("SUPABASE_SERVICE_ROLE_KEY");

async function createBucket(req: Request, proof: string) {
  const secret = env("TURNSTILE_SECRET");
  const host = env("TREE_HOSTNAME");
  const salt = env("TREE_IP_SALT");
  // Configure the position counted from the trusted proxy end of the chain.
  const hops = Number(env("TREE_PROXY_HOPS"));
  const ip = req.headers.get("x-forwarded-for")?.split(",").at(-hops)?.trim();
  if (
    !secret || !host || !salt || !Number.isInteger(hops) || hops < 1 || !ip ||
    !isIP(ip)
  ) throw Error();
  const result = await fetch(
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    {
      method: "POST",
      body: new URLSearchParams({ secret, response: proof, remoteip: ip }),
    },
  );
  const check = await result.json();
  if (
    !check.success || check.hostname !== host || check.action !== "create_tree"
  ) return null;
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(salt + ":" + ip),
  );
  return Array.from(
    new Uint8Array(digest),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return reply(405);
  try {
    const raw = await req.text();
    if (raw.length > 8192) return reply(413);
    const input = JSON.parse(raw);
    const { op, token = null, payload = {}, proof } = input;
    if (
      ![
        "read",
        "create",
        "mine",
        "add",
        "update",
        "remove",
        "edit",
        "delete",
        "rotate",
      ].includes(op)
    ) return reply(400);
    if (
      !["create", "mine"].includes(op) &&
      (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token))
    ) return reply(404);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return reply(400);
    }
    const valid = (v: unknown, max: number, optional = false) =>
      typeof v === "string" && (optional || !!v.trim()) && v.length <= max &&
      !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v);
    if (
      ["create", "edit"].includes(op) &&
      (!valid(payload.title, 30) || !valid(payload.greeting, 120, true))
    ) return reply(400);
    if (["update", "add"].includes(op) && !valid(payload.msg, 120)) {
      return reply(400);
    }
    if (
      op === "add" &&
      (!Number.isInteger(payload.c) || payload.c < 0 || payload.c > 4 ||
        !Number.isFinite(payload.a) || Math.abs(payload.a) > Math.PI ||
        !Number.isFinite(payload.t) || payload.t < 0.03 || payload.t > 1)
    ) return reply(400);
    if (["update", "remove"].includes(op) && !valid(payload.id, 36)) {
      return reply(400);
    }

    const auth = req.headers.get("Authorization");
    let actor = null;
    if (auth) {
      const user = await fetch(base + "/auth/v1/user", {
        headers: { apikey: key, Authorization: auth },
      });
      if (!user.ok) return reply(user.status >= 500 ? 502 : 401);
      actor = (await user.json()).id;
      if (!actor) return reply(401);
    }
    if (op !== "read" && !actor) return reply(401);
    let ip_hash = null;
    if (op === "create") {
      if (!valid(proof, 2048)) return reply(403);
      ip_hash = await createBucket(req, proof);
      if (!ip_hash) return reply(403);
    }
    const rpc = await fetch(base + "/rest/v1/rpc/personal_tree", {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ op, token, actor, payload, ip_hash }),
    });
    if (!rpc.ok) return reply(rpc.status === 400 ? 400 : 502);
    const data = await rpc.json();
    return data.status ? reply(data.status) : reply(200, data);
  } catch (e) {
    return reply(e instanceof SyntaxError ? 400 : 502);
  }
});
