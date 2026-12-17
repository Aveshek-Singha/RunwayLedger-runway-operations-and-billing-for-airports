import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import type { AirportReport } from "@runwayledger/contracts";
import { pdfText, reportCsv, workbookCells } from "./report-evidence";
import { expect, test, type BrowserContext, type Page, type TestInfo } from "@playwright/test";

const password = process.env.DEMO_PASSWORD;
const apiOrigin = process.env.BROWSER_API_URL ?? "http://localhost:4012";
if (!password) throw new Error("Set DEMO_PASSWORD in the dedicated fixture environment.");

const accounts = {
  atc: "dac.atc@demo.runwayledger.example",
  finance: "dac.finance@demo.runwayledger.example",
  management: "dac.management@demo.runwayledger.example",
  airport_admin: "dac.airport_admin@demo.runwayledger.example",
  multi: "browser.multi@example.test",
  none: "browser.none@example.test",
  super: "browser.super@example.test",
} as const;
type Account = keyof typeof accounts;
const sessions = new Map<Account, Awaited<ReturnType<BrowserContext["storageState"]>>>();

async function signIn(page: Page, account: Account) {
  const cached = sessions.get(account);
  if (cached) {
    await page.context().addCookies(cached.cookies);
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
    return;
  }
  // The shared browser context receives the real session cookie without putting the
  // fixture password in the page or in Playwright's failure snapshots.
  const origin = process.env.BROWSER_BASE_URL ?? "http://localhost:3012";
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await page.request.post(apiOrigin + "/api/auth/sign-in/email", {
      headers: { Origin: origin }, data: { email: accounts[account], password },
    });
    if (result.status() === 429 && attempt === 0) {
      const seconds = Number(result.headers()["retry-after"] ?? "60");
      await new Promise((resolve) => setTimeout(resolve, (Math.min(seconds, 60) + 1) * 1000));
      continue;
    }
    expect(result.status()).toBe(200);
    break;
  }
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  sessions.set(account, await page.context().storageState());
}

async function saveEvidence(name: string, value: unknown) {
  const directory = process.env.BROWSER_EVIDENCE_DIR;
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, name + ".json"), JSON.stringify(value, null, 2) + "\n");
}

async function evidence(page: Page, info: TestInfo, name: string) {
  if (process.env.BROWSER_EVIDENCE !== "1") return;
  const directory = process.env.BROWSER_EVIDENCE_DIR;
  if (directory) await mkdir(directory, { recursive: true });
  await page.screenshot({
    path: directory ? join(directory, name + ".png") : info.outputPath(name + ".png"),
    mask: [page.getByText(/@/), page.locator('input[type="password"]')], maskColor: "#dce2e8", fullPage: true,
  });
}

type RequestEntry = { method: string; path: string; queryKeys: string[] };
type Trace = {
  requests: RequestEntry[];
  errors: number;
  consoleErrors: number;
  consoleKinds: Record<string, number>;
  maxSockets: number;
  sockets: number;
};
const traces = new WeakMap<Page, Trace>();
test.beforeEach(async ({ page }) => {
  const trace: Trace = {
    requests: [], errors: 0, consoleErrors: 0, consoleKinds: {}, maxSockets: 0, sockets: 0,
  };
  const activeSockets = new Set<unknown>();
  traces.set(page, trace);
  // A full navigation destroys the previous document and its sockets. Browser
  // close events can arrive later, so count subscriptions within each document.
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) {
      activeSockets.clear();
      trace.sockets = 0;
    }
  });
  page.on("request", (request) => {
    const url = new URL(request.url());
    // Exclude auth endpoints, bodies, cookies, headers and query values.
    if (url.origin !== new URL(apiOrigin).origin || url.pathname.startsWith("/api/auth")) return;
    trace.requests.push({ method: request.method(), path: url.pathname, queryKeys: [...url.searchParams.keys()].sort() });
  });
  page.on("pageerror", () => { trace.errors++; });
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    trace.consoleErrors++;
    // Retain only the error category, never console text or URLs.
    const text = message.text();
    const status = text.match(/status of (\d{3})/)?.[1];
    const network = text.match(/net::(ERR_[A-Z_]+)/)?.[1];
    const kind = status ? "http-" + status : network ?? "other-console-error";
    trace.consoleKinds[kind] = (trace.consoleKinds[kind] ?? 0) + 1;
  });
  page.on("websocket", (socket) => {
    if (new URL(socket.url()).host !== new URL(apiOrigin).host) return;
    activeSockets.add(socket);
    trace.sockets = activeSockets.size;
    trace.maxSockets = Math.max(trace.maxSockets, trace.sockets);
    socket.on("close", () => {
      activeSockets.delete(socket);
      trace.sockets = activeSockets.size;
    });
  });
});
test.afterEach(async ({ page }, info) => {
  const trace = traces.get(page);
  if (trace) {
    await info.attach("sanitized-requests", { body: JSON.stringify(trace, null, 2), contentType: "application/json" });
    await saveEvidence(info.title.toLowerCase().replace(/[^a-z0-9]+/g, "-"), trace);
    expect(trace.errors).toBe(0);
    expect(trace.maxSockets).toBeLessThanOrEqual(1);
  }
});

test("signed-out protected entry and sign-out", async ({ page }, info) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Sign in" }).first()).toBeVisible();
  await evidence(page, info, "public-home");
  await page.goto("/invoices");
  await expect(page.getByText("Sign in as Finance for the active Airport to view Invoices.")).toBeVisible();
  expect(traces.get(page)?.requests.some(({ path }) => path.includes("/invoices"))).toBe(false);
  await signIn(page, "atc");
  await page.getByRole("button", { name: "Sign out" }).click();
  sessions.delete("atc");
  await expect(page.getByRole("link", { name: "Sign in" }).first()).toBeVisible();
});

const routes: Record<Exclude<Account, "multi" | "none">, [string, string][]> = {
  atc: [
    ["/arrivals", "Landing clearance queue"], ["/movements", "History"],
    ["/reports", "Filter reports"], ["/configuration#audit-log", "Runways"],
    ["/aircraft-types", "Aircraft types"],
  ],
  finance: [
    ["/invoices", "Find Invoices"], ["/reports", "Filter reports"], ["/movements", "History"],
    ["/exchange-rates", "Look up Exchange rate"],
  ],
  management: [
    ["/arrivals", "Landing clearance queue"], ["/reports", "Filter reports"],
    ["/movements", "History"], ["/exchange-rates", "Look up Exchange rate"],
  ],
  airport_admin: [
    ["/tariffs", "Tariff timeline"], ["/configuration#audit-log", "Audit log"],
    ["/airport-registry", "Registry"], ["/admin/users", "Add user"],
    ["/exchange-rates", "Look up Exchange rate"], ["/reports", "Filter reports"],
  ],
  super: [["/admin/airports", "Create an Airport"], ["/aircraft-types", "Aircraft types"]],
};

for (const [account, entries] of Object.entries(routes) as [keyof typeof routes, [string, string][]][]) {
  test(`permitted routes for ${account}`, async ({ page }, info) => {
    await signIn(page, account);
    await evidence(page, info, `home-${account}`);
    for (const [path, heading] of entries) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: heading, exact: true }).first()).toBeVisible();
      await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
      await evidence(page, info, "route-" + path.split(/[?#]/)[0]!.slice(1).replaceAll("/", "-"));
    }
  });
}

test("no membership and global catalogue", async ({ page }) => {
  await signIn(page, "none");
  await expect(page.getByText("You are not a member of any Airport yet", { exact: true })).toBeVisible();
  await page.goto("/aircraft-types");
  await expect(page.getByRole("heading", { name: "Aircraft types", exact: true })).toBeVisible();
  await expect(page.getByRole("table", { name: "Aircraft types" }).getByText("QDEM", { exact: true })).toBeVisible();
});

test("switching Airports changes role and prevents Finance reads for ATC", async ({ page }) => {
  await signIn(page, "multi");
  const switcher = page.getByLabel("Working in");
  await switcher.selectOption({ label: "DAC, Dhaka" });
  await page.goto("/movements");
  await expect(page.getByRole("heading", { name: "Arrival, DAC101" })).toBeVisible();
  await switcher.selectOption({ label: "CXB, Cox's Bazar" });
  await expect(page.getByRole("heading", { name: "Arrival, CXB101" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Correct Movement details" })).toHaveCount(0);
  await page.goto("/invoices");
  await expect(page.getByText("Invoice 1", { exact: true }).first()).toBeVisible();
  await switcher.selectOption({ label: "DAC, Dhaka" });
  await expect(page.getByText("Sign in as Finance for the active Airport to view Invoices.")).toBeVisible();
});

test("dated history selection and restricted controls", async ({ page }, info) => {
  await signIn(page, "management");
  await page.goto("/movements");
  await expect(page.getByRole("table", { name: "DAC101 history" })).toBeVisible();
  await expect(page.getByText("16 Nov 2026, 08:45")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Correct Movement details" })).toHaveCount(0);
  await evidence(page, info, "movement-history");
  await page.getByLabel("Movement", { exact: true }).selectOption({ label: "Departure, DAC201, Departed" });
  await expect(page.getByRole("table", { name: "DAC201 history" })).toBeVisible();
  await page.goto("/invoices");
  await expect(page.getByText("Sign in as Finance for the active Airport to view Invoices.")).toBeVisible();
  expect(traces.get(page)?.requests.some(({ path }) => path.includes("/invoices"))).toBe(false);
});

test("finance shows balances and document downloads", async ({ page }, info) => {
  await signIn(page, "finance");
  await page.goto("/invoices");
  await page.getByText("Invoice 1", { exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Payments and balance" })).toBeVisible();
  await expect(page.getByText("Outstanding balance: BDT 90.00", { exact: true }).filter({ visible: true })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download Invoice PDF" }).click();
  expect((await readFile((await (await download).path())!)).subarray(0, 4).toString()).toBe("%PDF");
  await evidence(page, info, "invoice");
});

test("reports export the applied results in all formats", async ({ page }, info) => {
  await signIn(page, "management");
  await page.goto("/reports");
  test.setTimeout(240_000);
  const report = page.getByRole("combobox", { name: "Report", exact: true });
  const kinds = [
    "live-queue", "holding", "movements", "clearances", "peak-traffic",
    "daily-revenue", "date-range-revenue", "operator-revenue", "aircraft-billing",
  ];
  const comparisons: { kind: string; title: string; tables: number; rows: number; format: string; sha256: string }[] = [];
  for (const kind of kinds) {
    await report.selectOption(kind);
    const from = page.getByLabel(/^(From Airport date|Airport date)/);
    await from.fill("2026-11-16");
    if (await page.getByLabel("To Airport date").count()) await page.getByLabel("To Airport date").fill("2026-11-16");
    const response = page.waitForResponse((item) => new URL(item.url()).pathname.endsWith("/" + kind) && item.request().method() === "GET");
    await page.getByRole("button", { name: "Run report" }).click();
    const result = await response;
    expect(result.ok()).toBe(true);
    const data = await result.json() as AirportReport;
    await expect(page.getByRole("heading", { name: data.title, exact: true })).toBeVisible();
    const csv = page.getByRole("link", { name: "Download CSV" });
    await expect(csv).toBeVisible();
    await expect(csv).toHaveAttribute("href", new RegExp("/" + kind + "\\?"));
    const href = await csv.getAttribute("href");
    expect(new URL(href!).searchParams.get("from")).toBe("2026-11-16");
    // Editing a filter must not change the scope of the applied download.
    await from.fill("2026-11-17");
    expect(await csv.getAttribute("href")).toBe(href);
    for (const [label, format, signature] of [
      ["CSV", "csv", null], ["Excel", "xlsx", "PK"], ["PDF", "pdf", "%PDF"],
    ] as const) {
      const link = page.getByRole("link", { name: `Download ${label}` });
      const url = new URL((await link.getAttribute("href"))!);
      expect(url.searchParams.get("format")).toBe(format);
      expect(url.searchParams.get("from")).toBe("2026-11-16");
      const pending = page.waitForEvent("download");
      await link.click();
      const bytes = await readFile((await (await pending).path())!);
      expect(bytes.length).toBeGreaterThan(3);
      if (signature) expect(bytes.subarray(0, signature.length).toString()).toBe(signature);
      else if (kind !== "live-queue") expect(bytes.toString("utf8")).toBe(reportCsv(data));
      else expect(bytes.toString("utf8")).toContain("Requested (Airport time)");
      if (format === "xlsx") {
        const workbook = workbookCells(bytes);
        const cells = data.tables.flatMap(({ columns, rows }) => [columns, ...rows].flat())
          .filter((value) => value !== null && value !== "").map(String);
        expect(workbook.hasFormulas).toBe(false);
        if (kind === "live-queue") expect(workbook.cells).toContain("Requested (Airport time)");
        else expect(workbook.cells).toEqual(cells);
      }
      if (format === "pdf") {
        const text = pdfText(bytes);
        expect(text).toContain(data.title);
        for (const table of data.tables) {
          expect(text).toContain(table.title);
          for (const column of table.columns) expect(text).toContain(column);
          const sample = table.rows.flat().find((value) =>
            typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9 /.,:-]{3,}$/.test(value));
          if (sample) expect(text).toContain(sample);
        }
      }
      comparisons.push({ kind, title: data.title, tables: data.tables.length,
        rows: data.tables.reduce((count, table) => count + table.rows.length, 0), format,
        sha256: createHash("sha256").update(bytes).digest("hex") });
    }
  }
  await info.attach("download-comparisons", { body: JSON.stringify(comparisons, null, 2), contentType: "application/json" });
  await saveEvidence("download-comparisons", comparisons);
});

test("ATC queues retain both operational sections", async ({ page }, info) => {
  await signIn(page, "atc");
  await page.goto("/arrivals");
  for (const heading of ["Landing clearance queue", "Take-off clearance queue", "Request landing", "Request take-off"]) {
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  }
  await page.getByRole("button", { name: "Refresh board" }).click();
  await expect(page.getByRole("heading", { name: "Landing clearance queue" })).toBeVisible();
  await evidence(page, info, "tower");
});





async function releaseFixtureStand(page: Page, label: string) {
  const flight = label.split(", ")[0]!;
  const takeoff = page.getByRole("group", { name: "Take-off request details" });
  await takeoff.getByRole("combobox", { name: "Parked Arrival" }).selectOption({ label });
  await takeoff.getByLabel("Flight number").fill(flight + "D");
  await takeoff.getByLabel("Passengers").fill("13");
  await page.getByRole("button", { name: "Request take-off" }).click();
  const departure = () => page.getByRole("row").filter({ hasText: flight + "D" });
  await expect(departure()).toBeVisible();
  await departure().getByRole("combobox", { name: "Runway" }).selectOption({ label: "17/35" });
  await departure().getByRole("button", { name: "Clear for take-off" }).click();
  await departure().getByRole("button", { name: "Record departure" }).click();
  await expect(departure()).toHaveCount(0);
}

test("disposable ATC to Finance workflow with a retried payment", async ({ page }, info) => {
  test.skip(process.env.BROWSER_MUTATIONS !== "1", "Requires the disposable fixture and explicit write opt-in.");
  const hosts = [process.env.BROWSER_BASE_URL ?? "http://localhost:3012", apiOrigin].map((url) => new URL(url).hostname);
  if (hosts.some((host) => !["localhost", "127.0.0.1"].includes(host))) {
    throw new Error("Write tests require local browser and API origins.");
  }
  test.setTimeout(240_000);
  const flight = "UI" + Date.now().toString(36).toUpperCase();
  await signIn(page, "atc");
  await page.goto("/arrivals");
  const parked = page.getByRole("combobox", { name: "Parked Arrival" });
  await expect(parked).toBeVisible();
  for (const label of await parked.getByRole("option").allTextContents()) {
    if (/^UI[A-Z0-9]+, /.test(label)) await releaseFixtureStand(page, label);
  }
  const landing = page.getByRole("group", { name: "Landing request details" });
  await landing.getByLabel("Flight number").fill(flight);
  await landing.getByRole("combobox", { name: "Aircraft" }).selectOption({ label: "DEMO-DAC-1, Demo Domestic" });
  await landing.getByLabel("Passengers").fill("12");
  await page.getByRole("button", { name: "Request landing" }).click();
  const row = () => page.getByRole("row").filter({ hasText: flight });
  await expect(row()).toBeVisible();
  await row().getByRole("combobox", { name: "Runway" }).selectOption({ label: "17/35" });
  await row().getByRole("button", { name: "Clear to land" }).click();
  await row().getByRole("button", { name: "Record landing" }).click();
  await row().getByRole("combobox", { name: "Stand" }).selectOption({ label: "A02" });
  await row().getByRole("button", { name: "Assign stand" }).click();
  await expect(row()).toHaveCount(0);

  await page.goto("/movements");
  await page.getByRole("combobox", { name: "Movement" }).selectOption({ label: `Arrival, ${flight}, On stand` });
  await expect(page.getByRole("table", { name: `${flight} history` })).toBeVisible();
  await expect(page.getByLabel("Correct value")).toHaveValue("12");
  await page.getByLabel("Correct value").fill("13");
  await expect(page.getByLabel("Correct value")).toHaveValue("13");
  await page.getByLabel("Reason").fill("Disposable browser correction");
  await page.getByRole("button", { name: "Record correction" }).click();
  await expect(page.getByText("Correction recorded in Movement history.")).toBeVisible();
  await expect(page.getByText("12 → 13. Disposable browser correction")).toBeVisible();

  // Release the stand by completing a linked Departure.
  await page.goto("/arrivals");
  const takeoff = page.getByRole("group", { name: "Take-off request details" });
  await takeoff.getByRole("combobox", { name: "Parked Arrival" })
    .selectOption({ label: `${flight}, DEMO-DAC-1, Stand A02` });
  await takeoff.getByLabel("Flight number").fill(flight + "D");
  await takeoff.getByLabel("Passengers").fill("13");
  await page.getByRole("button", { name: "Request take-off" }).click();
  const departure = () => page.getByRole("row").filter({ hasText: flight + "D" });
  await expect(departure()).toBeVisible();
  await departure().getByRole("combobox", { name: "Runway" }).selectOption({ label: "17/35" });
  await departure().getByRole("button", { name: "Clear for take-off" }).click();
  await departure().getByRole("button", { name: "Record departure" }).click();
  await expect(departure()).toHaveCount(0);
  await page.getByRole("button", { name: "Sign out" }).click();
  sessions.delete("atc");
  await expect(page.getByRole("link", { name: "Sign in" }).first()).toBeVisible();

  await signIn(page, "finance");
  await page.goto("/invoices");
  await expect.poll(async () => {
    await page.getByRole("button", { name: "Refresh Invoices" }).click();
    return page.getByText(flight, { exact: true }).count();
  }, { timeout: 60_000 }).toBeGreaterThan(0);
  await page.getByText(flight, { exact: true }).first().click();
  const add = page.getByRole("form", { name: "Add manual line" });
  await add.getByLabel("Description").fill("Browser charge");
  await add.getByLabel("Amount in BDT").fill("1.00");
  await add.getByLabel("Reason").fill("Disposable test");
  await add.getByRole("button", { name: "Add manual line" }).click();
  await page.getByLabel("Removal reason").fill("Disposable removal");
  await page.getByRole("button", { name: "Remove manual line: Browser charge" }).click();
  await expect(page.getByText("Removed: Disposable removal").filter({ visible: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Issue Invoice" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Issue Invoice" }).click();
  await expect(page.getByText("Invoice issued.")).toBeVisible();
  const payment = page.getByRole("form", { name: "Record payment" });
  await payment.getByLabel("Amount in BDT").fill("1.00");
  await payment.getByLabel("Method").fill("Test transfer");
  await payment.getByLabel("Reference").fill("Browser fixture");
  const keys: string[] = [];
  await page.route("**/payments", async (route) => {
    keys.push((route.request().postDataJSON() as { idempotencyKey: string }).idempotencyKey);
    if (keys.length === 1) {
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      await route.abort("failed");
    } else await route.continue();
  });
  await payment.getByRole("button", { name: "Record payment" }).click();
  await expect.poll(() => keys.length).toBe(1);
  await payment.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText("Payment recorded.")).toBeVisible();
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBe(keys[1]);
  await page.getByText("Credit Notes", { exact: true }).first().click();
  const credit = page.getByRole("form", { name: "Issue Credit Note" });
  await credit.getByRole("combobox", { name: "Credit method" }).selectOption("amount");
  await credit.getByLabel("Amount in BDT").fill("1.00");
  await credit.getByLabel("Reason").fill("Disposable partial credit");
  await credit.getByRole("button", { name: "Issue Credit Note" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Issue Credit Note" }).click();
  await expect(page.getByText(/Credit Note \d+ issued\./)).toBeVisible();
  await credit.getByRole("combobox", { name: "Credit method" }).selectOption("full");
  await credit.getByLabel("Reason").fill("Disposable remaining credit");
  await credit.getByRole("button", { name: "Issue Credit Note" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Issue Credit Note" }).click();
  await expect(page.getByRole("link", { name: /Download Credit Note \d+ PDF/ }).first()).toBeVisible();
  const pending = page.waitForEvent("download");
  await page.getByRole("link", { name: /Download Credit Note \d+ PDF/ }).first().click();
  expect((await readFile((await (await pending).path())!)).subarray(0, 4).toString()).toBe("%PDF");
  await evidence(page, info, "credited-invoice");
});





test("pending history preserves a correction being edited", async ({ page }) => {

  await signIn(page, "atc");
  await page.goto("/movements");
  await expect(page.getByRole("table", { name: "DAC101 history" })).toBeVisible();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/movements/*/history", async (route) => {
    await gate;
    await route.continue();
  });
  try {
    await page.getByRole("combobox", { name: "Movement" }).selectOption({ label: "Departure, DAC201, Departed" });
    await expect(page.getByRole("heading", { name: "Departure, DAC201" })).toBeVisible();
    await page.getByLabel("Correct value").fill("7");
    await expect(page.getByLabel("Correct value")).toHaveValue("7");
  } finally {
    release();
  }
  await expect(page.getByRole("table", { name: "DAC201 history" }).getByText("Departed", { exact: true })).toBeVisible();
  test.fail(true, "Known baseline defect #78. Remove this marker when fixed.");
  await expect(page.getByLabel("Correct value")).toHaveValue("7");
});


test("responsive navigation and keyboard access", async ({ page }, info) => {
  await signIn(page, "atc");
  const sizes = [360, 390, 768, 1366];
  const measurements: { width: number; scrollWidth: number }[] = [];
  for (const width of sizes) {
    await page.setViewportSize({ width, height: 768 });
    await page.goto("/arrivals");
    await expect(page.getByRole("heading", { name: "Landing clearance queue" })).toBeVisible();
    const dimensions = await page.evaluate(() => ({
      width: window.innerWidth, scrollWidth: document.documentElement.scrollWidth,
    }));
    measurements.push(dimensions);
    expect(dimensions.width).toBe(width);
    expect(dimensions.scrollWidth).toBeLessThanOrEqual(width);
    await evidence(page, info, `tower-${width}`);
    if (width === 360) {
      const menu = page.getByRole("button", { name: "Menu" });
      await menu.click();
      const link = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Movement history" });
      await link.focus();
      await page.keyboard.press("Escape");
      await expect(menu).toBeFocused();
      await expect(menu).toHaveAttribute("aria-expanded", "false");
    }
  }
  await info.attach("viewport-measurements", { body: JSON.stringify(measurements), contentType: "application/json" });
});

test("measure baseline performance", async ({ page, browser }, info) => {
  test.skip(process.env.BROWSER_BENCHMARK !== "1", "Opt in for repeatable performance measurements.");
  test.setTimeout(240_000);
  await signIn(page, "management");
  const origin = new URL(page.url()).origin;
  const samples: Record<string, number[]> = {};
  const measure = async (name: string, action: () => Promise<void>) => {
    const start = performance.now();
    await action();
    (samples[name] ??= []).push(Math.round((performance.now() - start) * 10) / 10);
  };
  for (let run = 0; run < 5; run++) {
  const cold = await browser.newContext({ storageState: await page.context().storageState() });
  try {
    const tab = await cold.newPage();
    await measure("homeBrowserCold", async () => {
      await tab.goto(origin + "/");
      await expect(tab.getByText("What you can open from home")).toBeVisible();
    });
  } finally { await cold.close(); }
  }
  for (let run = 0; run < 10; run++) {
    await measure("homeWarm", async () => {
      await page.goto("/");
      await expect(page.getByText("What you can open from home")).toBeVisible();
    });
  }
  await page.goto("/arrivals");
  await expect(page.getByRole("button", { name: "Refresh board" })).toBeVisible();
  for (let run = 0; run < 10; run++) {
    await measure("queueRefresh", async () => {
      const response = page.waitForResponse((item) => new URL(item.url()).pathname.endsWith("/live-board"));
      await page.getByRole("button", { name: "Refresh board" }).click();
      const result = await response;
      expect(result.ok()).toBe(true);
      await result.finished();
    });
  }
  const listSizes: Record<string, number> = {};
  for (let run = 0; run < 5; run++) await measure("movementList", async () => {
    const response = page.waitForResponse((item) => new URL(item.url()).origin === new URL(apiOrigin).origin && new URL(item.url()).pathname.endsWith("/movements"));
    await page.goto("/movements");
    const result = await response;
    listSizes.movements = (await result.json() as unknown[]).length;
    await expect(page.getByRole("heading", { name: "History", exact: true })).toBeVisible();
  });
  await page.goto("/reports");
  const csv = page.getByRole("link", { name: "Download CSV" });
  await expect(csv).toBeVisible();
  const href = (await csv.getAttribute("href"))!;
  for (let run = 0; run < 10; run++) {
    await measure("csvExport", async () => {
      const response = await page.request.get(href);
      expect(response.ok()).toBe(true);
      await response.body();
    });
  }
  await page.getByRole("button", { name: "Sign out" }).click();
  sessions.delete("management");
  await expect(page.getByRole("link", { name: "Sign in" }).first()).toBeVisible();
  await signIn(page, "finance");
  for (let run = 0; run < 5; run++) await measure("invoiceList", async () => {
    const response = page.waitForResponse((item) => new URL(item.url()).origin === new URL(apiOrigin).origin && new URL(item.url()).pathname.endsWith("/invoices"));
    await page.goto("/invoices");
    const result = await response;
    listSizes.invoices = (await result.json() as unknown[]).length;
    await expect(page.getByRole("heading", { name: "Find Invoices" })).toBeVisible();
  });
  const summary = Object.fromEntries(Object.entries(samples).map(([name, values]) => {
    const sorted = [...values].sort((a, b) => a - b);
    const percentile = (fraction: number) => sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)];
    return [name, { medianMs: percentile(0.5), p95Ms: percentile(0.95), samplesMs: values }];
  }));
  const requests = traces.get(page)!.requests;
  const listRequests = {
    movements: requests.filter(({ path }) => /\/movements$/.test(path)).length,
    invoices: requests.filter(({ path }) => /\/invoices$/.test(path)).length,
  };
  // Bound requests by navigations, independently of the number of rows.
  expect(listRequests.movements).toBeLessThanOrEqual(10);
  expect(listRequests.invoices).toBeLessThanOrEqual(10);
  await info.attach("baseline-performance", {
    body: JSON.stringify({ node: process.version, listSizes, listRequests, summary }, null, 2), contentType: "application/json",
  });
  await saveEvidence("performance", { node: process.version, listSizes, listRequests, summary });
  console.log(JSON.stringify({ node: process.version, listSizes, listRequests, summary }));
});



test("manual sign-in errors and demo discovery remain usable", async ({ page }, info) => {
  await page.goto("/sign-in");
  await expect(page.getByRole("heading", { name: "Sign in to RunwayLedger" })).toBeVisible();
  await evidence(page, info, "sign-in");
  await page.getByLabel("Email").fill("nobody@example.test");
  await page.getByLabel("Password").fill("invalid-fixture-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  const show = page.getByRole("button", { name: "Show demo accounts" });
  test.skip(!(await show.isVisible()), "Public demo is disabled in this build.");
  await show.click();
  const airport = page.getByRole("group", { name: "Dhaka (DAC)" });
  await expect(airport.getByRole("button", { name: "ATC" })).toBeVisible();
  await airport.getByRole("button", { name: "ATC" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
});


test("confirmation restores keyboard focus on Escape", async ({ page }) => {
  await signIn(page, "airport_admin");
  await page.goto("/configuration#audit-log");
  await expect(page.getByRole("heading", { name: "Audit log" })).toBeVisible();
  const retire = page.getByRole("button", { name: "Retire runway 17/35" });
  await retire.click();
  const dialog = page.getByRole("dialog", { name: "Retire runway 17/35?" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(retire).toBeFocused();
});

test("large queue preserves priority and recovers after a disconnect", async ({ page, context }) => {
  test.skip(process.env.BROWSER_LARGE_FIXTURE !== "1", "Requires the isolated performance fixture.");
  await signIn(page, "atc");
  await page.goto("/arrivals");
  const table = page.getByRole("table", { name: "Landing clearance queue" });
  await expect(table.getByText("BENCHQ0501")).toBeVisible();
  const rows = await table.getByRole("row").allTextContents();
  const flights = rows.filter((row) => row.includes("BENCHQ")).map((row) => row.match(/BENCHQ\d+/)?.[0]);
  expect(flights).toEqual(["BENCHQ0501", "BENCHQ0502", "BENCHQ0503", "BENCHQ0504",
    "BENCHQ0505", "BENCHQ0506", "BENCHQ0507", "BENCHQ0508"]);
  await context.setOffline(true);
  await expect(page.getByText("Live updates paused")).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Refresh board" }).click();
  await expect(page.getByText("Could not refresh the live board")).toBeVisible();
  await expect(table.getByText("BENCHQ0501")).toBeVisible();
  await context.setOffline(false);
  await page.getByRole("button", { name: "Refresh board" }).click();
  await expect(page.getByText("Live", { exact: true })).toBeVisible();
});
