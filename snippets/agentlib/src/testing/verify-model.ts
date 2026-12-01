// A fixture model for snippets.test.ts. It picks a response from the tools and instructions in the request.
import {TerminalError} from "@restatedev/restate-sdk";
import {journaledModel, type ModelResponse} from "@restatedev/agentlib";

export const verifyModel = journaledModel(async (request): Promise<ModelResponse> => {
  const names = request.tools.map((tool) => tool.name);
  const toolMessages = request.messages.filter((message) => message.role === "tool");
  const users = request.messages.filter((message) => message.role === "user");
  const input = users.at(-1)?.content ?? "";
  if (input === "unanswerable") throw new TerminalError("The model is unavailable");
  if (request.name === "Compact context") {
    // compaction.instructions replaces the default guidance in the summary request
    const custom = JSON.stringify(request).includes("promises made to the customer");
    return {type: "final", text: custom ? "Open requests and order IDs" : "Earlier turns, summarized"};
  }
  // Tool results since the last user message, so earlier turns of a conversation don't count
  const lastUser = request.messages.map((message) => message.role).lastIndexOf("user");
  const current = request.messages.slice(lastUser + 1).flatMap((message) => (message.role === "tool" ? [message.result] : []));
  if (names.includes("writeFile")) {
    if (current.length > 0) return {type: "final", text: JSON.stringify(current.at(-1))};
    if (input.startsWith("save ")) {
      return {type: "tool_calls", calls: [{id: "w1", name: "writeFile", input: {path: "notes.txt", content: input.slice(5)}}]};
    }
    return {type: "tool_calls", calls: [{id: "r1", name: "readFile", input: {path: "notes.txt"}}]};
  }
  if (names.includes("load_skill")) {
    if (current.length === 0) {
      return {type: "tool_calls", calls: [{id: "s1", name: "load_skill", input: {name: "release-notes"}}]};
    }
    if (current.length === 1) {
      return {type: "tool_calls", calls: [{id: "s2", name: "read_skill_file", input: {name: "release-notes", path: "template.md"}}]};
    }
    const listed = JSON.stringify(request).includes("release-notes: Write release notes from a list of changes.");
    return {type: "final", text: JSON.stringify({listed, results: current})};
  }
  if (request.outputSchema) {
    if (request.instructions?.startsWith("Choose the one specialist")) {
      return {type: "final", text: "", output: {specialist: "billing"}};
    }
    if (request.instructions?.startsWith("Extract the refund claim")) {
      return {type: "final", text: "", output: {orderId: "O-7", amountCents: input.includes("laptop") ? 120_000 : 2_500}};
    }
    return {type: "final", text: "", output: {category: "billing", summary: input}};
  }
  if (toolMessages.length === 0) {
    if (names.includes("closeTicket")) {
      const ticketIds = input.match(/T-\d+/g) ?? ["T-42"];
      return {type: "tool_calls", calls: ticketIds.map((ticketId, i) => ({id: `c${i + 1}`, name: "closeTicket", input: {ticketId}}))};
    }
    if (names.includes("bookHotel")) {
      return {type: "tool_calls", calls: [{id: "b1", name: "bookHotel", input: {hotelId: input}}]};
    }
    if (names.includes("refund")) {
      return {type: "tool_calls", calls: [{id: "r1", name: "refund", input: {orderId: input}}]};
    }
  }
  if (toolMessages.length > 0) {
    if (names.includes("closeTicket")) {
      return {type: "final", text: JSON.stringify(toolMessages.map((message) => message.result))};
    }
    const last = toolMessages.at(-1)!;
    return {type: "final", text: last.role === "tool" ? JSON.stringify(last.result) : ""};
  }
  return {type: "final", text: `${request.instructions?.split(" ")[1] ?? ""}|users:${users.length}|${input}`};
});
