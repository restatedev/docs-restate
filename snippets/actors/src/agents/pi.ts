// <start_agent>
import * as restate from "@restatedev/actors";
import { createModels } from "@earendil-works/pi-ai/models";
import { openaiProvider } from "@earendil-works/pi-ai/providers/openai";
import { defineTool } from "@earendil-works/pi-durable";
import { int, obj } from "@earendil-works/pi-schema";
import { ask } from "@restatedev/agents/pi";
import { books } from "./books.ts";

const transfer = (ctx: restate.ActorContext) =>
  defineTool({
    name: "transfer",
    description: "Move an amount of money from one account to another.",
    parameters: obj({ from: int(), to: int(), amount: int({ minimum: 1 }) }),
    replay: "safe",
    execute: async (move, { callId }) => {
      // Same key on every retry of this tool call
      const idempotencyKey = `${ctx.key}:${callId}`;
      const moved = await ctx.rpc(books, "main", { idempotencyKey }).transfer(move);
      return { output: [{ type: "text", text: moved }] };
    },
  });

const models = createModels();
models.setProvider(openaiProvider());
const model = { provider: "openai", modelId: "gpt-6-sol" };

// <start_teller>
const teller = restate.actor({
  name: "teller",
  handlers: {
    chat: (ctx, message: string) =>
      ask(ctx, { models, agent: { model }, tools: [transfer(ctx)] }, message),
  },
});
// <end_teller>

await restate.serve(teller, books);
// <end_agent>
