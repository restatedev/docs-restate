import { randomUUID } from "node:crypto";
import * as restate from "@restatedev/restate-sdk-clients";
import type { NextFunction, Request, Response } from "express";
import type { OrderProcessor } from "./restate.ts";

const client = restate.connect({ url: "http://localhost:8080" });

export async function createOrder(req: Request, res: Response, next: NextFunction) {
    const item = req.body?.item;
    if (typeof item !== "string" || !item.trim()) {
        res.status(400).json({ error: "Provide an item" });
        return;
    }

    try {
        const orderId = randomUUID();
        await client
            .serviceSendClient<OrderProcessor>({ name: "OrderProcessor" })
            .process({ id: orderId, item });
        res.status(202).json({ orderId });
    } catch (error) {
        next(error);
    }
}
