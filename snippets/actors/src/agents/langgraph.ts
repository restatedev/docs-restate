// <start_agent>
import * as restate from "@restatedev/actors";
import { tool } from "@langchain/core/tools";
import { MessagesAnnotation, StateGraph } from "@langchain/langgraph";
import { ToolNode, toolsCondition } from "@langchain/langgraph/prebuilt";
import { ChatOpenAI } from "@langchain/openai";
import { z } from "zod";
import { actorContext, ask, SqlCheckpointSaver } from "@restatedev/agents/langgraph";
import { books } from "./books.ts";

const transfer = tool(
  async (move, config) => {
    const ctx = actorContext(config);
    if (!config.toolCall?.id) throw new Error("a tool call without an ID");
    // Same key on every retry of this tool call
    const idempotencyKey = `${ctx.key}:${config.toolCall.id}`;
    return ctx.rpc(books, "main", { idempotencyKey }).transfer(move);
  },
  {
    name: "transfer",
    description: "Move an amount of money from one account to another.",
    schema: z.object({ from: z.number(), to: z.number(), amount: z.number().min(1) }),
  }
);

const model = new ChatOpenAI({ model: "gpt-6-sol", useResponsesApi: true }).bindTools([transfer]);
const graph = new StateGraph(MessagesAnnotation)
  .addNode("model", async ({ messages }) => ({ messages: [await model.invoke(messages)] }))
  .addNode("tools", new ToolNode([transfer]))
  .addEdge("__start__", "model")
  .addConditionalEdges("model", toolsCondition)
  .addEdge("tools", "model")
  // Stores the graph's checkpoints in the actor's database
  .compile({ checkpointer: new SqlCheckpointSaver() });

const teller = restate.actor({
  name: "teller",
  handlers: {
    chat: (ctx, message: string) => ask(ctx, graph, message),
  },
});

await restate.serve(teller, books);
// <end_agent>
