const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { Pool } = require("pg");
const connection = process.env.RECEIPT_SEQUENCE_TEST_DB;

test("receipt allocation is concurrent-safe and does not rewrite legacy payments", { skip: !connection }, async () => {
  const url = new URL(connection);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/receipt_sequence_fixture");
  const pool = new Pool({ connectionString: connection });
  try {
    // This test runs on a newly created disposable database with a minimal schema.
    await pool.query(`
      create schema private;
      create table shops(id uuid primary key default gen_random_uuid(), currency text);
      create table settings(shop_id uuid unique references shops, currency text);
      create table orders(id uuid primary key default gen_random_uuid(), shop_id uuid not null references shops);
      create table payments(id uuid primary key default gen_random_uuid(), order_id uuid references orders, amount numeric(12,2) not null);
    `);
    const { rows: studios } = await pool.query("insert into shops(currency) values ('GHS'),('USD') returning id");
    await pool.query("insert into settings values ($1,'GHS')", [studios[0].id]);
    const { rows: orders } = await pool.query("insert into orders(shop_id) values ($1),($2) returning id", studios.map(s => s.id));
    const { rows: [legacy] } = await pool.query("insert into payments(order_id,amount) values ($1,350.50) returning id", [orders[0].id]);
    const migration = fs.readFileSync(path.join(__dirname, "../db/migrations/20270208_payment_receipt_numbers.sql"), "utf8");
    await pool.query(migration);
    const create = oid => pool.query("insert into payments(order_id,amount) values ($1,120.75) returning receipt_number,receipt_currency", [oid]).then(r => r.rows[0]);
    const rows = await Promise.all(Array.from({ length: 12 }, () => create(orders[0].id)));
    const year = (await pool.query("select extract(year from now() at time zone 'UTC')::integer as receipt_year")).rows[0].receipt_year;
    assert.deepEqual(rows.map(row => row.receipt_number).sort(), Array.from({ length: 12 }, (_, i) => `RCPT-${year}-${String(i + 1).padStart(5, "0")}`));
    assert.ok(rows.every(row => row.receipt_currency === "GHS"));
    assert.deepEqual(await create(orders[1].id), { receipt_number: `RCPT-${year}-00001`, receipt_currency: "USD" });
    await pool.query(migration);
    await pool.query("update settings set currency='USD' where shop_id=$1", [studios[0].id]);
    assert.deepEqual(await create(orders[0].id), { receipt_number: `RCPT-${year}-00013`, receipt_currency: "USD" });
    const { rows: [post] } = await pool.query("select receipt_number,receipt_currency from payments where id=$1", [legacy.id]);
    assert.deepEqual(post, { receipt_number: null, receipt_currency: null });
  } finally {
    await pool.end();
  }
});
