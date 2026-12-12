import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { TenantDatabase } from "../tenancy";
import { type Agent, bootApp, ORIGIN, signIn, signInAsNewSuperAdmin } from "../test/http";
import { issuedInvoice } from "../test/issued-invoice";

const payment = { amountMinor: 100, method: "Bank transfer", reference: "ONE-TRANSFER" };

describe.skipIf(!process.env.DATABASE_URL)("Payment idempotency", () => {
  let app: INestApplication;
  let superAdmin: Agent;
  let aircraftTypeId: string;
  let fixture: Awaited<ReturnType<typeof issuedInvoice>>;

  beforeAll(async () => {
    app = await bootApp();
    superAdmin = await signInAsNewSuperAdmin(app);
    const { body } = await superAdmin.post("/aircraft-types").set("Origin", ORIGIN)
      .send({ icaoCode: "QPID", category: "Test aircraft", mtowKg: 20000, seats: 20 }).expect(201);
    aircraftTypeId = body.id;
  });
  beforeEach(async () => { fixture = await issuedInvoice(app, superAdmin, aircraftTypeId); });
  afterAll(async () => { await app?.close(); });

  const record = (input: object, target = fixture, session = target.money) =>
    session.post(`${target.invoicePath}/payments`).set("Origin", ORIGIN).send(input);

  it("returns one Payment for simultaneous and later replays, debiting the balance once", async () => {
    const input = { ...payment, idempotencyKey: randomUUID() };
    const secondSession = await signIn(app, fixture.email);
    const [first, second] = await Promise.all([record(input).expect(201), record(input, fixture, secondSession).expect(201)]);
    expect(second.body).toEqual(first.body);
    expect((await record(input).expect(201)).body).toEqual(first.body);
    const count = await app.get(TenantDatabase).run(fixture.airportId, (tx) =>
      tx.payment.count({ where: { invoiceId: fixture.invoiceId } }));
    expect(count).toBe(1);
    const { body } = await fixture.money.get(`${fixture.invoicesPath}/balances`).expect(200);
    expect(body.invoices).toEqual([{ invoiceId: fixture.invoiceId, currency: "BDT", balanceMinor: 9900 }]);
  });

  it("refuses a reused key with a changed amount, method or reference", async () => {
    const input = { ...payment, idempotencyKey: randomUUID() };
    await record(input).expect(201);
    for (const change of [{ amountMinor: 200 }, { method: "Cash" }, { reference: "OTHER-TRANSFER" }]) {
      const { body } = await record({ ...input, ...change }).expect(409);
      expect(body.message).toMatch(/key.*different/i);
    }
  });

  it("accepts independent Payments with identical details and different keys", async () => {
    const [first, second] = await Promise.all([
      record({ ...payment, idempotencyKey: randomUUID() }).expect(201),
      record({ ...payment, idempotencyKey: randomUUID() }).expect(201),
    ]);
    expect(second.body.id).not.toBe(first.body.id);
  });

  it("records an identical Payment with a new key after success and still replays the original key", async () => {
    const input = { ...payment, idempotencyKey: randomUUID() };
    const first = await record(input).expect(201);
    const second = await record({ ...input, idempotencyKey: randomUUID() }).expect(201);
    expect(second.body.id).not.toBe(first.body.id);
    expect((await record(input).expect(201)).body).toEqual(first.body);
    const { body } = await fixture.money.get(`${fixture.invoicesPath}/balances`).expect(200);
    expect(body.invoices).toEqual([{ invoiceId: fixture.invoiceId, currency: "BDT", balanceMinor: 9800 }]);
  });

  it("scopes a key to its Airport", async () => {
    const other = await issuedInvoice(app, superAdmin, aircraftTypeId);
    const input = { ...payment, idempotencyKey: randomUUID() };
    const [first, second] = await Promise.all([record(input).expect(201), record(input, other).expect(201)]);
    expect(second.body).toMatchObject({ invoiceId: other.invoiceId, reference: payment.reference });
    expect(second.body.id).not.toBe(first.body.id);
  });

  it("requires a UUID key", async () => {
    await record(payment).expect(400);
    await record({ ...payment, idempotencyKey: "invalid" }).expect(400);
  });
});
