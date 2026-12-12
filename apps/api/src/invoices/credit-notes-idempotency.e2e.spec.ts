import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { creditNoteSchema } from "@runwayledger/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Agent, bootApp, ORIGIN, signIn, signInAsNewSuperAdmin } from "../test/http";
import { issuedInvoice } from "../test/issued-invoice";

const partial = { mode: "amount", amountMinor: 200, reason: "One credit" } as const;

describe.skipIf(!process.env.DATABASE_URL)("Credit Note idempotency", () => {
  let app: INestApplication;
  let superAdmin: Agent;
  let aircraftTypeId: string;
  let fixture: Awaited<ReturnType<typeof issuedInvoice>>;

  beforeAll(async () => {
    app = await bootApp();
    superAdmin = await signInAsNewSuperAdmin(app);
    const { body } = await superAdmin.post("/aircraft-types").set("Origin", ORIGIN)
      .send({ icaoCode: "QCNI", category: "Test aircraft", mtowKg: 20000, seats: 20 }).expect(201);
    aircraftTypeId = body.id;
  });
  beforeEach(async () => { fixture = await issuedInvoice(app, superAdmin, aircraftTypeId); });
  afterAll(async () => { await app?.close(); });

  const issue = (input: object, target = fixture, session = target.money) =>
    session.post(`${target.invoicePath}/credit-notes`).set("Origin", ORIGIN).send(input);

  it("returns the same partial Credit Note with no number gap after concurrent and later replays", async () => {
    const input = { ...partial, idempotencyKey: randomUUID() };
    const secondSession = await signIn(app, fixture.email);
    const [first, second] = await Promise.all([issue(input).expect(201), issue(input, fixture, secondSession).expect(201)]);
    const note = creditNoteSchema.parse(first.body);
    expect(second.body).toEqual(note);
    expect((await issue(input).expect(201)).body).toEqual(note);

    const next = creditNoteSchema.parse((await issue({ ...input, idempotencyKey: randomUUID() }).expect(201)).body);
    expect(next.id).not.toBe(note.id);
    expect([note.creditNoteNumber, next.creditNoteNumber]).toEqual([1, 2]);
    const { body } = await fixture.money.get(`${fixture.invoicePath}/credit-notes`).expect(200);
    expect(creditNoteSchema.array().parse(body)).toEqual([note, next]);
    const balances = await fixture.money.get(`${fixture.invoicesPath}/balances`).expect(200);
    expect(balances.body.invoices).toEqual([{ invoiceId: fixture.invoiceId, currency: "BDT", balanceMinor: 9600 }]);
  });

  it("returns the existing full Credit Note when the available credit reaches zero", async () => {
    const input = { mode: "full", reason: "Reverse the Invoice", idempotencyKey: randomUUID() };
    const [first, second] = await Promise.all([issue(input).expect(201), issue(input).expect(201)]);
    expect(first.body).toMatchObject({ amountMinor: 10000, creditNoteNumber: 1 });
    expect(second.body).toEqual(first.body);
    expect((await issue(input).expect(201)).body).toEqual(first.body);
  });

  it("issues once when two tabs confirm against the same Credit Note list with different keys", async () => {
    const secondSession = await signIn(app, fixture.email);
    const input = { ...partial, expectedLatestCreditNoteNumber: null };
    const firstInput = { ...input, idempotencyKey: randomUUID() };
    const secondInput = { ...input, idempotencyKey: randomUUID() };
    const [first, second] = await Promise.all([
      issue(firstInput), issue(secondInput, fixture, secondSession),
    ]);
    expect([first.status, second.status].sort()).toEqual([201, 409]);
    const issued = creditNoteSchema.parse((first.status === 201 ? first : second).body);
    expect((first.status === 409 ? first : second).body.message).toContain("Credit Notes changed");
    const replay = await issue(first.status === 201 ? firstInput : secondInput).expect(201);
    expect(replay.body).toEqual(issued);

    const { body } = await fixture.money.get(`${fixture.invoicePath}/credit-notes`).expect(200);
    expect(creditNoteSchema.array().parse(body)).toEqual([issued]);
    const balance = await fixture.money.get(`${fixture.invoicesPath}/balances`).expect(200);
    expect(balance.body.invoices).toEqual([{ invoiceId: fixture.invoiceId, currency: "BDT", balanceMinor: 9800 }]);

    const next = await issue({
      ...input, expectedLatestCreditNoteNumber: issued.creditNoteNumber, idempotencyKey: randomUUID(),
    }).expect(201);
    expect(next.body.creditNoteNumber).toBe(issued.creditNoteNumber + 1);
  });

  it("issues another Credit Note for an identical submission with a fresh key after success", async () => {
    const input = { ...partial, idempotencyKey: randomUUID() };
    const first = creditNoteSchema.parse((await issue(input).expect(201)).body);
    const next = creditNoteSchema.parse((await issue({ ...input, idempotencyKey: randomUUID() }).expect(201)).body);

    expect(next.id).not.toBe(first.id);
    expect(next.creditNoteNumber).toBe(first.creditNoteNumber + 1);
    expect((await issue(input).expect(201)).body).toEqual(first);
    const { body } = await fixture.money.get(`${fixture.invoicePath}/credit-notes`).expect(200);
    expect(creditNoteSchema.array().parse(body)).toEqual([first, next]);
  });

  it("refuses a reused key with a different mode, amount or reason", async () => {
    const idempotencyKey = randomUUID();
    await issue({ ...partial, idempotencyKey }).expect(201);
    for (const changed of [
      { ...partial, amountMinor: 201 },
      { ...partial, reason: "Different reason" },
      { mode: "full", reason: partial.reason },
    ]) {
      const { body } = await issue({ ...changed, idempotencyKey }).expect(409);
      expect(body.message).toMatch(/key.*different/i);
    }
  });

  it("replays a selected-line Credit Note before checking whether its lines were credited", async () => {
    const input = { mode: "lines", lineKeys: ["tariff:0"], reason: "Reverse the charge", idempotencyKey: randomUUID() };
    const { body } = await issue(input).expect(201);
    expect((await issue(input).expect(201)).body).toEqual(body);
    await issue({ ...input, lineKeys: ["tariff:1"] }).expect(409);
  });

  it("scopes a Credit Note key to its Airport", async () => {
    const other = await issuedInvoice(app, superAdmin, aircraftTypeId);
    const input = { ...partial, idempotencyKey: randomUUID() };
    const [first, second] = await Promise.all([issue(input).expect(201), issue(input, other).expect(201)]);
    expect(second.body).toMatchObject({ invoiceId: other.invoiceId, creditNoteNumber: 1 });
    expect(second.body.id).not.toBe(first.body.id);
  });

  it("requires a UUID key for both full and partial Credit Notes", async () => {
    await issue(partial).expect(400);
    await issue({ mode: "full", reason: partial.reason }).expect(400);
    await issue({ ...partial, idempotencyKey: "invalid" }).expect(400);
  });
});
