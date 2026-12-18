// <start_agent>
import type { Plugin } from "@opencode/plugin";
import * as restate from "@restatedev/actors";
import { opencode } from "@restatedev/agents/opencode";
import { z } from "zod";
import { books } from "./books.ts";

const transfer: Plugin.Plugin = {
  id: "teller.tools",
  async setup(plugin) {
    const registration = await plugin.tool.transform((editor) => {
      // Remove OpenCode's built-in tools, and add only transfer
      for (const { id } of editor.list()) editor.remove(id);
      editor.add({
        name: "transfer",
        description: "Move an amount of money from one account to another.",
        input: z.object({ from: z.number(), to: z.number(), amount: z.number().min(1) }),
        options: { codemode: false },
        execute: async (move) => {
          // OpenCode gives a resumed tool call a new ID, so build the key from the effect
          const idempotencyKey = `${restate.ctx.invocation.id}:transfer:${move.from}:${move.to}:${move.amount}`;
          const moved = await restate.ctx.rpc(books, "main", { idempotencyKey }).transfer(move);
          return { content: moved };
        },
      });
    });
    return () => registration.dispose();
  },
};

const agent = opencode({
  config: { default_agent: "build" },
  model: { providerID: "openai", id: "gpt-6-sol" },
  agent: "build",
  plugins: [transfer],
});

const teller = restate.actor({
  name: "teller",
  handlers: {
    chat: (ctx, message: string) => agent.ask(ctx, message),
  },
  views: {
    history: (ctx) => agent.transcript(ctx),
  },
});

await restate.serve(teller, books);
// <end_agent>
