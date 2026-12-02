import * as restate from "@restatedev/restate-sdk-gen";
import {TerminalError} from "@restatedev/restate-sdk";
import {agent} from "@restatedev/harness";
import {z} from "zod";
import {model} from "./model.js";

// Stands in for a call to your payment provider
async function issueRefund(orderId: string, amountCents: number) {
  return {refundId: `re_${orderId}_${amountCents}`};
}

// <start_chain>
const extractor = agent({
  model,
  instructions: "Extract the refund claim from the customer's email.",
  output: z.object({orderId: z.string(), amountCents: z.number().int().positive()}),
});
const replyWriter = agent({model, instructions: "Write a short reply to the customer about their refund claim."});

export const refundClaims = restate.service({
  name: "RefundClaims",
  handlers: {
    *process(email: string) {
      // 1. An agent extracts the claim
      const claim = yield* extractor.run(email, {name: "extract"});
      if (claim.status !== "completed") throw new TerminalError(`Extractor ${claim.status}`);

      // 2. Your code applies the refund policy, and a journaled step calls the payment API
      const {orderId, amountCents} = claim.output;
      let decision = "escalated to a person";
      if (amountCents <= 10_000) {
        const refund = yield* restate.run(() => issueRefund(orderId, amountCents), {name: "Issue refund"});
        decision = `refunded with ID ${refund.refundId}`;
      }

      // 3. Another agent writes the reply
      const reply = yield* replyWriter.run(JSON.stringify({orderId, decision}), {name: "reply"});
      if (reply.status !== "completed") throw new TerminalError(`Reply writer ${reply.status}`);
      return reply.output;
    },
  },
});
// <end_chain>

// <start_parallel>
const securityReviewer = agent({model, instructions: "Review the change for security issues."});
const performanceReviewer = agent({model, instructions: "Review the change for performance issues."});
const testReviewer = agent({model, instructions: "Review the change for missing tests."});
const summarizer = agent({model, instructions: "Merge the reviews into one list of findings, most severe first."});

export const changeReview = restate.service({
  name: "ChangeReview",
  handlers: {
    *review(diff: string) {
      // The three reviews run at the same time
      const [security, performance, tests] = yield* restate.all([
        restate.spawn(securityReviewer.run(diff, {name: "security"})),
        restate.spawn(performanceReviewer.run(diff, {name: "performance"})),
        restate.spawn(testReviewer.run(diff, {name: "tests"})),
      ]);
      for (const review of [security, performance, tests]) {
        if (review.status !== "completed") throw new TerminalError(`Review ${review.status}`);
      }
      const reviews = {security: security.output, performance: performance.output, tests: tests.output};
      const summary = yield* summarizer.run(JSON.stringify(reviews), {name: "summary"});
      if (summary.status !== "completed") throw new TerminalError(`Summarizer ${summary.status}`);
      return summary.output;
    },
  },
});
// <end_parallel>
