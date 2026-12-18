// <start_agent>
import * as restate from "@restatedev/actors";
import { defineTool } from "@earendil-works/pi-durable";
import { int, obj } from "@earendil-works/pi-schema";
import { pi } from "@restatedev/agents/pi";
import { books } from "./books.ts";

const transfer = defineTool({
  name: "transfer",
  description: "Move an amount of money from one account to another.",
  parameters: obj({ from: int(), to: int(), amount: int({ minimum: 1 }) }),
  // A call that a crash interrupted runs again under the same call ID
  replay: "safe",
  execute: async (move, { callId }) => {
    // Same key on every retry of this tool call
    const idempotencyKey = `${restate.ctx.key}:${callId}`;
    const moved = await restate.ctx.rpc(books, "main", { idempotencyKey }).transfer(move);
    return { output: [{ type: "text", text: moved }] };
  },
});

const agent = pi({ model: "openai/gpt-6-sol", tools: [transfer] });

// <start_teller>
const teller = restate.actor({
  name: "teller",
  handlers: {
    chat: (ctx, message: string) => agent.ask(ctx, message),
  },
  views: {
    history: (ctx) => agent.transcript(ctx),
  },
});
// <end_teller>

await restate.serve(teller, books);
// <end_agent>
