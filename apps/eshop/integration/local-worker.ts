import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";

const source = process.env.SHOP_WORKER_REFERENCE;
if (!source || !isAbsolute(source)) throw new Error("Set SHOP_WORKER_REFERENCE to the private Worker reference directory.");
const wrangler = ["bun", "x", "wrangler@4.176.0"];
const transient = await mkdtemp(join(dirname(source), "anewstyle-worker-test-"));
const expiredProduct = "xxxl-51";

function sqliteLiteral(value: unknown): string {
  if (value === null) return "NULL";
  if (typeof value === "number" && Number.isSafeInteger(value)) return String(value);
  if (typeof value === "string") return "'" + value.replaceAll("'", "''") + "'";
  throw new TypeError("Unexpected value in the local catalogue seed");
}

const tableOrder = [
  "products", "product_variants", "stock_resources", "product_stock_resources",
  "shipping_rates", "mounting_kit_shipping_rates",
] as const;

let worker: ReturnType<typeof Bun.spawn> | undefined;
try {
  const schema = await Bun.file(join(source, "schema.sql")).text();
  const data = await Bun.file(join(source, "catalogue-seed.json")).json() as Record<string, Record<string, unknown>[]>;
  if (Object.keys(data).length !== tableOrder.length || tableOrder.some((table) => !Array.isArray(data[table]))) {
    throw new Error("The seed may contain only the six catalogue and freight tables");
  }
  const statements = tableOrder.flatMap((table) => data[table].map((row) => {
    const columns = Object.keys(row);
    if (columns.some((name) => !/^[a-z_]+$/.test(name) || ["held_order_id", "held_until"].includes(name))) {
      throw new Error("Unexpected column in the local catalogue seed");
    }
    return "INSERT INTO " + table + " (" + columns.join(", ") + ") VALUES (" + Object.values(row).map(sqliteLiteral).join(", ") + ");";
  }));
  statements.push("INSERT INTO cart_holds (product_id, owner, created_at, expires_at) VALUES ('" +
    expiredProduct + "', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 1, 2);");

  await Bun.write(join(transient, "bootstrap.sql"), schema + "\n" + statements.join("\n"));
  await copyFile(join(source, "index.mjs"), join(transient, "index.mjs"));

  const socket = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response(null) });
  const port = socket.port;
  await socket.stop();
  const url = "http://127.0.0.1:" + port;
  const config = {
    name: "anewstyle-eshop-next",
    main: "index.mjs",
    compatibility_date: "2026-11-10",
    compatibility_flags: ["nodejs_compat"],
    vars: {
      TEST_MODE: "true", PAYMENT_MODE: "sandbox_mock", APP_ENV: "development",
      PUBLIC_SITE_URL: url, GOPAY_CARD_TEST_ENABLED: "false",
    },
    d1_databases: [{ binding: "DB", database_name: "anewstyle-eshop-next-local", database_id: "00000000-0000-4000-8000-000000000001" }],
  };
  await Bun.write(join(transient, "wrangler.jsonc"), JSON.stringify(config));
  const env = { ...process.env, WRANGLER_SEND_METRICS: "false" };
  const seed = Bun.spawn([...wrangler, "d1", "execute", "DB", "--local", "--persist-to", "state", "--file", "bootstrap.sql"], {
    cwd: transient, env, stdout: "ignore", stderr: "pipe",
  });
  const seedExit = await seed.exited;
  if (seedExit !== 0) throw new Error(await new Response(seed.stderr).text());

  worker = Bun.spawn([...wrangler, "dev", "--local", "--ip", "127.0.0.1", "--port", String(port), "--persist-to", "state"], {
    cwd: transient, env, stdout: "ignore", stderr: "inherit",
  });
  const deadline = Date.now() + 15_000;
  while (true) {
    try {
      const response = await fetch(url + "/api/catalog", { signal: AbortSignal.timeout(1000) });
      if (response.ok && (await response.json()).testMode === true) break;
    } catch {}
    if (Date.now() > deadline || worker.exitCode !== null) throw new Error("The isolated local Worker did not start");
    await Bun.sleep(200);
  }

  const suite = Bun.spawn(["bun", "test", "integration/worker.test.ts"], {
    env: { ...process.env, SHOP_WORKER_TEST_URL: url, SHOP_TEST_EXPIRED_PRODUCT: expiredProduct },
    stdout: "inherit", stderr: "inherit",
  });
  process.exitCode = await suite.exited;
} finally {
  if (worker) {
    worker.kill();
    await worker.exited;
  }
  await rm(transient, { recursive: true, force: true });
}
