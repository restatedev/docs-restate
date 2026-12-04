// Serves every example, for testing.
import * as restate from "@restatedev/sessions";
import { account, dbExamples, notes, notifier, orders, summarizer, wallet } from "./wallet.ts";

await restate.serve(wallet, account, notifier, dbExamples, notes, orders, summarizer);
