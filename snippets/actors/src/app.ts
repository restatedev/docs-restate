import * as restate from "@restatedev/actors";
import { notifier, wallet } from "./wallet.ts";

// <start_serve>
await restate.serve(wallet, notifier);
// <end_serve>
