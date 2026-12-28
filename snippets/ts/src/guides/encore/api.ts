import { run } from "@encore.dev/sdk";
import { createEndpointHandler } from "@restatedev/restate-sdk";
import express from "express";
import { createOrder } from "./orders.ts";
import { orderProcessor } from "./restate.ts";

const app = express();
const handler = createEndpointHandler({ services: [orderProcessor] });

app.use("/restate", (req, res) => handler(req, res));
app.post("/orders", express.json(), createOrder);

await run(app);
