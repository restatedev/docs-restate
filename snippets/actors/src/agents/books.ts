// <start_books>
import * as restate from "@restatedev/actors";

// An actor that records money transfers. The agents' tools call it.
export const books = restate.actor({
  name: "books",
  schema: [
    "CREATE TABLE moves (id TEXT PRIMARY KEY, from_account INTEGER, to_account INTEGER, amount INTEGER)",
  ],
  handlers: {
    transfer: async (ctx, move: { from: number; to: number; amount: number }) => {
      // The invocation ID is the same on every attempt, so a retry finds this row
      await ctx.db.execute("INSERT OR IGNORE INTO moves VALUES (?, ?, ?, ?)", [
        ctx.invocation.id,
        move.from,
        move.to,
        move.amount,
      ]);
      return `moved ${move.amount} from account ${move.from} to account ${move.to}`;
    },
  },
  views: {
    moves: (ctx) => ctx.db.query("SELECT * FROM moves ORDER BY rowid"),
  },
});
// <end_books>
