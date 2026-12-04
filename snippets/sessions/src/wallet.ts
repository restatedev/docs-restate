// <start_define>
import * as restate from "@restatedev/sessions";

type Payment = { id: string; amount: number };

export const wallet = restate.sessionObject({
  name: "Wallet",
  // Creates each key's database. Each step runs once per key.
  schema: [
    "CREATE TABLE payments (id TEXT PRIMARY KEY, amount INTEGER NOT NULL)",
  ],
  handlers: {
    deposit: async (ctx, payment: Payment) => {
      await ctx.db.execute(
        "INSERT OR IGNORE INTO payments (id, amount) VALUES (?, ?)",
        [payment.id, payment.amount]
      );
    },
  },
  views: {
    balance: async (ctx) => {
      const row = await ctx.db.get<{ balance: number }>(
        "SELECT coalesce(sum(amount), 0) AS balance FROM payments"
      );
      return row?.balance ?? 0;
    },
  },
});
// <end_define>

// A regular journaled service that session objects send messages to.
export const notifier = restate.service({
  name: "Notifier",
  handlers: {
    notify: async (ctx: restate.Context, message: string) => {
      ctx.console.log(message);
    },
  },
});

export const account = restate.sessionObject({
  name: "Account",
  schema: [
    "CREATE TABLE payments (id TEXT PRIMARY KEY, amount INTEGER NOT NULL)",
  ],
  handlers: {
    deposit: async (ctx, payment: Payment) => {
      await ctx.db.execute(
        "INSERT OR IGNORE INTO payments (id, amount) VALUES (?, ?)",
        [payment.id, payment.amount]
      );
    },
    // <start_transaction>
    withdraw: async (ctx, payment: Payment) => {
      return ctx.db.transaction(async (tx) => {
        const done = await tx.get("SELECT 1 FROM payments WHERE id = ?", [
          payment.id,
        ]);
        if (done) return "already processed";

        const row = await tx.get<{ balance: number }>(
          "SELECT coalesce(sum(amount), 0) AS balance FROM payments"
        );
        if ((row?.balance ?? 0) < payment.amount) {
          throw new restate.TerminalError("Insufficient funds");
        }
        await tx.execute("INSERT INTO payments (id, amount) VALUES (?, ?)", [
          payment.id,
          -payment.amount,
        ]);
        // Sent only if the transaction commits
        tx.send(notifier).notify(`${ctx.key} withdrew ${payment.amount}`);
        return "ok";
      });
    },
    // <end_transaction>
  },
});

// <start_database>
export const dbExamples = restate.sessionObject({
  name: "DbExamples",
  schema: ["CREATE TABLE notes (id INTEGER PRIMARY KEY, text TEXT NOT NULL)"],
  handlers: {
    run: async (ctx) => {
      // Run statements that return no rows
      await ctx.db.execute("INSERT INTO notes (text) VALUES (?)", ["Buy milk"]);

      // All rows, as objects keyed by column name
      const notes = await ctx.db.query<{ id: number; text: string }>(
        "SELECT id, text FROM notes ORDER BY id"
      );

      // The first row, or undefined
      const first = await ctx.db.get<{ text: string }>(
        "SELECT text FROM notes ORDER BY id LIMIT 1"
      );

      // Rows as arrays, in column order
      const rows = await ctx.db.values("SELECT id, text FROM notes");

      return { notes, first, rows };
    },
  },
});
// <end_database>

// <start_schema_evolution>
export const notes = restate.sessionObject({
  name: "Notes",
  schema: [
    "CREATE TABLE notes (text TEXT NOT NULL)",
    // Added later: runs once on each key's database, existing or new
    "ALTER TABLE notes ADD COLUMN created_at INTEGER",
  ],
  handlers: {
    add: async (ctx, text: string) => {
      await ctx.db.execute(
        "INSERT INTO notes (text, created_at) VALUES (?, ?)",
        [text, Date.now()]
      );
    },
  },
});
// <end_schema_evolution>

// <start_calls>
export const orders = restate.sessionObject({
  name: "Orders",
  schema: ["CREATE TABLE orders (id TEXT PRIMARY KEY, amount INTEGER)"],
  handlers: {
    place: async (ctx, order: { id: string; amount: number }) => {
      // A call with an idempotency key: a retry gets the result of the first call
      const status = await ctx
        .rpc(account, ctx.key, { idempotencyKey: `${ctx.request.id}:withdraw` })
        .withdraw({ id: order.id, amount: order.amount });

      await ctx.db.execute(
        "INSERT OR IGNORE INTO orders (id, amount) VALUES (?, ?)",
        [order.id, order.amount]
      );

      // A one-way message, sent again on a retry unless it has an idempotency key
      ctx
        .send(notifier, { idempotencyKey: `${ctx.request.id}:notify` })
        .notify(`Order ${order.id} placed`);

      return status;
    },
  },
});
// <end_calls>

async function callModel(prompt: string): Promise<string> {
  return `Echo: ${prompt}`;
}

// <start_working>
export const summarizer = restate.sessionObject({
  name: "Summarizer",
  schema: ["CREATE TABLE summaries (text TEXT NOT NULL)"],
  handlers: {
    summarize: async (ctx, text: string) => {
      // Keeps the attempt alive while the model call runs
      const summary = await ctx.working(() => callModel(`Summarize: ${text}`));
      await ctx.db.execute("INSERT INTO summaries (text) VALUES (?)", [summary]);
      return summary;
    },
  },
});
// <end_working>
