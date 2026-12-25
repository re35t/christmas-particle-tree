import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const db = new PGlite();
try {
  await db.exec(
    "create role anon;create role authenticated;create role service_role;",
  );
  await db.exec(
    await readFile(
      new URL(
        "../supabase/migrations/202612250005_private_trees.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const a = crypto.randomUUID(),
    b = crypto.randomUUID();
  async function call(op, user, token = null, payload = {}, ip = "ip") {
    const result = await db.query(
      "select public.personal_tree($1,$2,$3,$4,$5) as result",
      [op, user, token, JSON.stringify(payload), ip],
    );
    return result.rows[0].result;
  }
  const meta = { title: "星光", greeting: "圣诞快乐" };
  await db.exec("set role service_role");
  const x = (await call("create", a, null, meta)).token;
  const y = (await call("create", b, null, meta)).token;
  assert.match(x, /^[0-9a-f]{64}$/);
  assert.notEqual(x, y);
  assert.equal((await call("create", a, null, meta)).status, 409);
  assert.equal((await call("mine", a)).token, x);
  const wish = { msg: "平安", a: 0, t: 0.5, c: 2 };
  const { id } = await call("add", a, x, wish);
  assert.ok(id);
  assert.deepEqual(await call("read", null, x), {
    ...meta,
    rows: [{ ...wish, id }],
    isOwner: false,
  });
  assert.equal((await call("read", a, x)).isOwner, true);
  assert.equal((await call("read", b, y)).rows.length, 0);
  for (const op of ["edit", "rotate", "delete", "update", "remove", "add"]) {
    const payload = { ...meta, ...wish, id, owner_id: a };
    assert.equal((await call(op, b, x, payload)).status, 404);
    assert.equal((await call(op, null, x, payload)).status, 401);
  }
  assert.equal((await call("remove", b, y, { id })).status, 404);
  assert.equal((await call("update", b, y, { id, msg: "other" })).status, 404);
  await call("update", a, x, { id, msg: "好运", c: 4 });
  assert.deepEqual((await call("read", a, x)).rows, [
    { ...wish, id, msg: "好运" },
  ]);
  await call("edit", a, x, { ...meta, title: "新年" });
  const z = (await call("rotate", a, x)).token;
  assert.notEqual(z, x);
  assert.equal((await call("read", null, x)).status, 404);
  assert.equal((await call("read", null, z)).title, "新年");
  await call("remove", a, z, { id });
  assert.deepEqual((await call("read", a, z)).rows, []);
  await call("delete", a, z);
  assert.equal((await call("read", a, z)).status, 404);
  await db.exec("reset role");
  const tables = (
    await db.query(
      "select tablename,rowsecurity from pg_tables where schemaname='private_trees' and tablename like 'wishes_%'",
    )
  ).rows;
  assert.equal(tables.length, 1);
  assert.ok(tables[0].rowsecurity);
  for (const role of ["anon", "authenticated"]) {
    await db.exec("set role " + role);
    await assert.rejects(call("delete", b, y), /permission denied/);
    await assert.rejects(
      db.query("select * from private_trees." + tables[0].tablename),
      /permission denied/,
    );
    await db.exec("reset role");
  }
  for (let i = 0; i < 3; i++)
    assert.ok((await call("create", crypto.randomUUID(), null, meta)).token);
  assert.equal(
    (await call("create", crypto.randomUUID(), null, meta)).status,
    429,
  );
  for (let i = 0; i < 28; i++) assert.ok((await call("add", b, y, wish)).id);
  assert.equal((await call("add", b, y, wish)).status, 429);
  await db.exec(
    await readFile(
      new URL("../supabase/maintenance/upgrade.sql.example", import.meta.url),
      "utf8",
    ),
  );
  assert.equal((await call("read", null, y)).rows.length, 28);
  console.log(
    "Passed private tree isolation, grants, CRUD, rotation, and quotas",
  );
} finally {
  await db.close();
}
