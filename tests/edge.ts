// Run with deno test --node-modules-dir=none --allow-env tests/edge.ts
import assert from "node:assert/strict";

Deno.test("tree gateway uses verified identity and requires a valid creation challenge", async () => {
  const originalServe = Deno.serve;
  const originalFetch = globalThis.fetch;
  let handler: (req: Request) => Promise<Response>;
  let calls = 0;
  const config = {
    SUPABASE_URL: "https://local.invalid",
    SUPABASE_SERVICE_ROLE_KEY: "mock",
    TURNSTILE_SECRET: "secret",
    TREE_HOSTNAME: "local.invalid",
    TREE_PROXY_HOPS: "1",
    TREE_IP_SALT: "salt",
  };
  const old = Object.keys(config).map((k) => [k, Deno.env.get(k)] as const);
  try {
    for (const [k, v] of Object.entries(config)) Deno.env.set(k, v);
    Object.assign(Deno, {
      serve: (fn: typeof handler) => {
        handler = fn;
      },
    });
    globalThis.fetch = async (url, init) => {
      if (String(url).endsWith("/user")) {
        return new Headers(init?.headers).get("authorization") ===
            "Bearer valid"
          ? Response.json({ id: "owner" })
          : Response.json({}, { status: 401 });
      }
      if (String(url).endsWith("siteverify")) {
        return Response.json({
          success: String(init?.body).includes("response=valid"),
          hostname: "local.invalid",
          action: "create_tree",
        });
      }
      const body = JSON.parse(String(init?.body));
      assert.equal(body.actor, body.op === "read" ? null : "owner");
      if (body.op === "create") assert.match(body.ip_hash, /^[a-f0-9]{64}$/);
      calls++;
      return Response.json({});
    };
    await import("../supabase/functions/trees/index.ts");
    const call = async (op: string, auth = "", proof = "") =>
      (await handler(
        new Request("https://local.invalid", {
          method: "POST",
          headers: {
            "x-forwarded-for": "192.0.2.1",
            ...(auth ? { Authorization: "Bearer " + auth } : {}),
          },
          body: JSON.stringify({
            op,
            actor: "forged",
            token: "a".repeat(64),
            proof,
            payload: { title: "test", greeting: "", owner_id: "forged" },
          }),
        }),
      )).status;
    assert.equal(await call("read"), 200);
    assert.equal(await call("delete"), 401);
    assert.equal(await call("delete", "invalid"), 401);
    assert.equal(await call("rotate", "valid"), 200);
    assert.equal(await call("create", "valid", "bad"), 403);
    assert.equal(await call("create", "valid", "valid"), 200);
    assert.equal(calls, 3);
  } finally {
    Object.assign(Deno, { serve: originalServe });
    globalThis.fetch = originalFetch;
    for (const [k, v] of old) {
      if (v === undefined) Deno.env.delete(k);
      else Deno.env.set(k, v);
    }
  }
});
