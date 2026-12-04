import asyncio

# <start_define>
import restate
from restate import sessions

wallet = sessions.SessionObject(
    "Wallet",
    # Creates each key's database. Each migration runs once per key.
    migrations=["CREATE TABLE payments (id TEXT PRIMARY KEY, amount INTEGER NOT NULL)"],
)


@wallet.handler
async def deposit(ctx: sessions.SessionContext, payment: dict) -> None:
    await ctx.db.execute(
        "INSERT OR IGNORE INTO payments (id, amount) VALUES (?, ?)",
        [payment["id"], payment["amount"]],
    )


@wallet.view
async def balance(ctx: sessions.ViewContext) -> int:
    row = await ctx.db.get("SELECT coalesce(sum(amount), 0) AS balance FROM payments")
    return int(row["balance"] or 0) if row else 0
# <end_define>


# A regular journaled service that session objects send messages to.
notifier = restate.Service("Notifier")


@notifier.handler()
async def notify(ctx: restate.Context, message: str) -> None:
    print(message)


account = sessions.SessionObject(
    "Account",
    migrations=["CREATE TABLE payments (id TEXT PRIMARY KEY, amount INTEGER NOT NULL)"],
)


@account.handler(name="deposit")
async def account_deposit(ctx: sessions.SessionContext, payment: dict) -> None:
    await ctx.db.execute(
        "INSERT OR IGNORE INTO payments (id, amount) VALUES (?, ?)",
        [payment["id"], payment["amount"]],
    )


# <start_transaction>
@account.handler
async def withdraw(ctx: sessions.SessionContext, payment: dict) -> str:
    async with ctx.db.transaction() as tx:
        if await tx.get("SELECT 1 FROM payments WHERE id = ?", [payment["id"]]):
            return "already processed"

        row = await tx.get("SELECT coalesce(sum(amount), 0) AS balance FROM payments")
        if row is None or row["balance"] < payment["amount"]:
            raise restate.TerminalError("Insufficient funds")

        await tx.execute(
            "INSERT INTO payments (id, amount) VALUES (?, ?)",
            [payment["id"], -payment["amount"]],
        )
        # Sent only if the transaction commits
        tx.send(notify, f"{ctx.key} withdrew {payment['amount']}")
    return "ok"
# <end_transaction>


# <start_database>
db_examples = sessions.SessionObject(
    "DbExamples",
    migrations=["CREATE TABLE notes (id INTEGER PRIMARY KEY, text TEXT NOT NULL)"],
)


@db_examples.handler
async def run(ctx: sessions.SessionContext) -> dict:
    # Run statements that return no rows
    await ctx.db.execute("INSERT INTO notes (text) VALUES (?)", ["Buy milk"])

    # All rows, as dicts keyed by column name
    notes = await ctx.db.query("SELECT id, text FROM notes ORDER BY id")

    # The first row, or None
    first = await ctx.db.get("SELECT text FROM notes ORDER BY id LIMIT 1")

    # Rows as lists, in column order
    rows = await ctx.db.values("SELECT id, text FROM notes")

    return {"notes": notes, "first": first, "rows": rows}
# <end_database>


# <start_schema_evolution>
notes = sessions.SessionObject(
    "Notes",
    migrations=[
        "CREATE TABLE notes (text TEXT NOT NULL)",
        # Added later: runs once on each key's database, existing or new
        "ALTER TABLE notes ADD COLUMN created_at INTEGER",
    ],
)


@notes.handler
async def add(ctx: sessions.SessionContext, text: str) -> None:
    await ctx.db.execute(
        "INSERT INTO notes (text, created_at) VALUES (?, unixepoch())", [text]
    )
# <end_schema_evolution>


# <start_calls>
orders = sessions.SessionObject(
    "Orders",
    migrations=["CREATE TABLE orders (id TEXT PRIMARY KEY, amount INTEGER)"],
)


@orders.handler
async def place(ctx: sessions.SessionContext, order: dict) -> str:
    # A call with an idempotency key: a retry gets the result of the first call
    status = await ctx.call(
        withdraw,
        {"id": order["id"], "amount": order["amount"]},
        key=ctx.key,
        idempotency_key=f"{ctx.request.id}:withdraw",
    )

    await ctx.db.execute(
        "INSERT OR IGNORE INTO orders (id, amount) VALUES (?, ?)",
        [order["id"], order["amount"]],
    )

    # A one-way message, sent again on a retry unless it has an idempotency key
    ctx.send(
        notify,
        f"Order {order['id']} placed",
        idempotency_key=f"{ctx.request.id}:notify",
    )
    return status
# <end_calls>


async def call_model(prompt: str) -> str:
    return f"Echo: {prompt}"


# <start_working>
summarizer = sessions.SessionObject(
    "Summarizer",
    migrations=["CREATE TABLE summaries (text TEXT NOT NULL)"],
)


@summarizer.handler
async def summarize(ctx: sessions.SessionContext, text: str) -> str:
    # Keeps the attempt alive while the model call runs
    async with ctx.working():
        summary = await call_model(f"Summarize: {text}")
    await ctx.db.execute("INSERT INTO summaries (text) VALUES (?)", [summary])
    return summary
# <end_working>


# <start_serve>
app = restate.app([wallet, notifier])
# <end_serve>

all_examples = restate.app([wallet, account, notifier, db_examples, notes, orders, summarizer])

if __name__ == "__main__":
    import hypercorn.asyncio
    import hypercorn.config

    conf = hypercorn.config.Config()
    conf.bind = ["0.0.0.0:19080"]
    asyncio.run(hypercorn.asyncio.serve(all_examples, conf))  # type: ignore[arg-type]
