// <start_agent>
import type { Plugin } from "@opencode/plugin";
import * as restate from "@restatedev/actors";
import { ask, type OpenCodeOptions } from "@restatedev/agents/opencode";
import { z } from "zod";
import { books } from "./books.ts";

const transfer = (ctx: restate.ActorContext): Plugin.Plugin => ({
  id: "teller.tools",
  async setup(plugin) {
    const reg = await plugin.tool.transform((editor) => {
      for (const { id } of editor.list()) editor.remove(id);
      editor.add({
        name: "transfer",
        description: "Move an amount of money from one account to another.",
        input: z.object({ from: z.number(), to: z.number(), amount: z.number().min(1) }),
        options: { codemode: false },
        execute: async (move) => {
          // OpenCode gives a resumed tool call a new ID, so build the key from the effect
          const idempotencyKey = `${ctx.invocation.id}:transfer:${move.from}:${move.to}:${move.amount}`;
          const moved = await ctx.rpc(books, "main", { idempotencyKey }).transfer(move);
          return { content: moved };
        },
      });
    });
    return () => reg.dispose();
  },
});

const options: OpenCodeOptions = {
  config: {
    default_agent: "build",
    provider: { openai: { options: { apiKey: "{env:OPENAI_API_KEY}" } } },
  },
  model: { providerID: "openai", id: "gpt-6-sol" },
  agent: "build",
  plugins: (ctx) => [transfer(ctx)],
};

const teller = restate.actor({
  name: "teller",
  handlers: {
    chat: (ctx, message: string) => ask(ctx, options, message),
  },
});

await restate.serve(teller, books);
// <end_agent>
