import {createHmac, timingSafeEqual} from "node:crypto";
import * as restate from "@restatedev/restate-sdk-gen";
import {rpc, TerminalError} from "@restatedev/restate-sdk";
import {agent, Conversation} from "@restatedev/harness";
import {model} from "./model.js";

// Stands in for a call to the GitHub API that comments on the issue
export const postedComments: {thread: string; body: string}[] = [];
async function postComment(thread: string, body: string) {
  postedComments.push({thread, body});
}

// <start_agent>
const triager = agent({
  model,
  instructions: "Triage GitHub issues: ask for missing details, and suggest labels.",
});

export const gitHubThread = restate.object({
  name: "GitHubThread",
  handlers: {
    *onEvent(message: string) {
      // The key is the thread, such as "owner/repo#123"
      const thread = restate.handlerRequest().key!;
      const result = yield* triager.run(message, {conversation: new Conversation()});
      if (result.status !== "completed") throw new TerminalError(`Triage ${result.status}`);
      yield* restate.run(() => postComment(thread, result.output), {name: "Post comment"});
    },
  },
  // Keep idempotency keys as long as GitHub allows manual redelivery
  options: {
    idempotencyRetention: {days: 3},
    state: {preload: ["conversation/meta", "conversation/summary"]},
  },
});
// <end_agent>

// <start_webhook>
type GitHubEvent = {
  action: string;
  repository: {full_name: string};
  issue: {number: number; title: string; body: string | null};
  comment?: {body: string};
  sender: {login: string; type: string};
};

export const gitHubWebhook = restate.service({
  name: "GitHubWebhook",
  handlers: {
    // Receive the unmodified body as raw bytes, to verify its signature
    receive: restate.serdes({input: restate.serde.binary, output: restate.serde.empty}, function* (body) {
      const headers = restate.handlerRequest().headers;
      const expected =
        "sha256=" + createHmac("sha256", process.env.GITHUB_WEBHOOK_SECRET!).update(body).digest("hex");
      if (!signatureMatches(expected, headers.get("x-hub-signature-256"))) {
        throw new TerminalError("Invalid signature", {errorCode: 401});
      }

      const name = headers.get("x-github-event");
      const event: GitHubEvent = JSON.parse(new TextDecoder().decode(body));
      // Skip events from bots, such as the comments that the agent posts through its GitHub App
      if (event.sender.type === "Bot") return;
      let message: string;
      if (name === "issues" && event.action === "opened") {
        message = `${event.sender.login} opened: ${event.issue.title}\n\n${event.issue.body ?? ""}`;
      } else if (name === "issue_comment" && event.action === "created") {
        message = `${event.sender.login} commented: ${event.comment!.body}`;
      } else {
        return;
      }

      // Send the event to the issue's agent, and return without waiting for the run
      const thread = `${event.repository.full_name}#${event.issue.number}`;
      yield* restate.sendClient(gitHubThread, thread).onEvent(
        message,
        rpc.sendOpts({idempotencyKey: `github:${headers.get("x-github-delivery")}`}),
      );
    }),
  },
  options: {handlers: {receive: {accept: "*/*"}}},
});

// Compares the signatures in constant time
function signatureMatches(expected: string, received: string | undefined) {
  if (received === undefined) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  return a.length === b.length && timingSafeEqual(a, b);
}
// <end_webhook>
