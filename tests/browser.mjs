/**
 * Works the built panels in a real browser, inside pages that speak as the products do.
 * No product and no Automatio account is needed: the calls to Automatio end at a stand-in.
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const site = path.resolve("site");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png" };
const base = "https://automatio-co.github.io/automatio-sidebar";

/** The built files, at the address they will have. */
function serve(page) {
  return page.route(`${base}/**`, (route) => {
    const name = new URL(route.request().url()).pathname.replace("/automatio-sidebar", "");
    const inside = name.endsWith("/") ? `${name}index.html` : name;
    // Zoho Desk and Bitrix24 host the files themselves, so they are not part of the site.
    const own = { zohodesk: "dist/zohodesk/app", bitrix24: "dist/bitrix24" }[inside.split("/")[1]];
    const file = own ? path.join(own, inside.split("/").slice(2).join("/")) : path.join(site, inside);
    return existsSync(file)
      ? route.fulfill({ contentType: TYPES[path.extname(file)], body: readFileSync(file) })
      : route.fulfill({ status: 404 });
  });
}

mkdirSync("shots", { recursive: true });

const browser = await chromium.launch();
const HOSTILE = '<img src=x onerror="window.hacked=1"><script>window.hacked=1</script>';

/** Every call to Automatio ends here. */
async function standIn(page) {
  const calls = [];
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type" };
  await page.route("https://automatio.ai/api/v1/**", async (route) => {
    const request = route.request();
    const key = request.headers().authorization;
    if (request.method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: cors });
    }
    const reply = (status, body) => route.fulfill({ status, headers: cors, json: body });
    if (key !== "Bearer aut_good") {
      return reply(401, { error: "This API key is not valid." });
    }
    if (request.url().endsWith("/me")) {
      return reply(200, { capabilities: { agent: { granted: true } } });
    }
    calls.push({ method: request.method(), body: request.postDataJSON() });
    if (request.method() === "POST") {
      return reply(202, { jobId: "job-1", status: "running" });
    }
    return reply(200, { jobId: "job-1", status: "completed", creditsSpent: 12, result: `The shop runs on WooCommerce.\nhttps://shop.example.com/\n${HOSTILE}` });
  });
  return calls;
}

/** What Crisp allows in the frame of a widget (read in its app, 2026-12-30). */
const CRISP_SANDBOX =
  "allow-same-origin allow-scripts allow-forms allow-popups allow-modals allow-downloads allow-top-navigation-by-user-activation allow-storage-access-by-user-activation";

/** A page of the product with the panel in a frame. */
async function open(name, host, query = "", sdk = null) {
  const page = await browser.newPage({ viewport: { width: 380, height: 720 } });
  await serve(page);
  if (sdk) {
    // LiveChat and HelpDesk speak only to their own addresses, so their SDK is stood in for here.
    await page.route(`${base}/${name}/${sdk.file}`, (route) => route.fulfill({ contentType: "text/javascript", body: sdk.code }));
  }
  const calls = await standIn(page);
  page.on("pageerror", (e) => console.log(name, e.message));
  await page.route("https://product.example/", (route) =>
    route.fulfill({ contentType: "text/html", body: `<body style="margin:0"><iframe id="f"${name === "crisp" ? ` sandbox="${CRISP_SANDBOX}"` : ""} src="${base}/${name}/${query}" style="border:0;width:100%;height:700px"></iframe><script>${host}</script>` })
  );
  await page.goto("https://product.example/");
  return { page, calls, frame: page.frameLocator("#f") };
}

async function work({ page, calls, frame }, name, { shared = false, reads = true, writes = false } = {}) {
  if (!shared) {
    await frame.locator("#key").fill("aut_bad");
    await frame.locator("#connect-button").click();
    await frame.getByText("Automatio did not accept this key.").waitFor();
    await frame.locator("#key").fill("aut_good");
    await frame.locator("#connect-button").click();
  }
  await frame.locator("#question").fill("What platform does the shop use?");
  assert.equal(await frame.locator("#include").isVisible(), reads);
  if (reads) {
    await frame.locator("#include").check();
  }
  await frame.locator("#ask").click();
  await frame.getByText("The shop runs on WooCommerce.").waitFor();
  const { goal, idempotencyKey } = calls[0].body;
  assert.match(goal, /What platform does the shop use\?/);
  if (reads) {
    assert.match(goal, /Customer: Our shop is at shop\.example\.com/);
    assert.match(goal, /Support: Hello/);
  }
  assert.doesNotMatch(goal, /internal/);
  assert.ok(idempotencyKey);
  assert.equal(calls.filter((call) => call.method === "POST").length, 1);
  assert.equal(await frame.locator("#answer-text a").getAttribute("href"), "https://shop.example.com/");
  assert.equal(await frame.locator("#answer-text img").count(), 0);
  assert.equal(await frame.locator("#note").isVisible(), writes);
  await page.screenshot({ path: `shots/${name}.png` });
}

const crisp = (settings) => `
  const frame = document.getElementById("f");
  const say = (type, payload) => frame.contentWindow.postMessage({ type, payload }, "*");
  const DATA = {
    plugin_settings: { settings: ${JSON.stringify(settings)} },
    conversation: { meta: {}, messages: [
      { type: "text", from: "operator", content: "Hello, how can we help?" },
      { type: "note", from: "operator", content: "internal note" },
      { type: "text", from: "user", content: "Our shop is at shop.example.com" },
      { type: "file", from: "user", content: { url: "https://example.com/a.png" } },
    ] },
  };
  window.heights = [];
  window.links = [];
  addEventListener("message", (event) => {
    const payload = JSON.parse(event.data.payload);
    if (event.data.type === "data") say("data", { namespace: payload.namespace, data: { [payload.namespace]: DATA[payload.namespace] } });
    if (event.data.type === "height") heights.push(payload.payload.value);
    if (event.data.type === "proxy" && payload.action === "open-link") links.push(payload.data.url);
  });
  frame.addEventListener("load", () => say("init", { widgetId: "w1" }));`;

const chatwoot = `
  const frame = document.getElementById("f");
  const context = (id) => JSON.stringify({ event: "appContext", data: { conversation: { id, account_id: 1, messages: [
    { message_type: 1, content: "Hello, how can we help?", private: false },
    { message_type: 1, content: "internal note", private: true },
    { message_type: 2, content: "internal event", private: false },
    { message_type: 0, content: "Our shop is at shop.example.com", private: false },
  ] } } });
  window.show = (id) => frame.contentWindow.postMessage(context(id), "*");
  addEventListener("message", (event) => event.data === "chatwoot-dashboard-app:fetch-info" && show(7));`;

/** The parts of the LiveChat SDK the panel uses. */
const livechat = {
  file: "agentapp.umd.min.js",
  code: `
    const on = {};
    window.written = [];
    window.say = (name, data) => on[name](data);
    window.LiveChat = { createDetailsWidget: async () => ({
      on: (name, handler) => { on[name] = handler; },
      getCustomerProfile: () => ({ id: "c1", name: "Ana", chat: { id: "T1" }, source: "chats" }),
      putMessage: async (text) => { window.written.push(text); },
    }) };`,
};

/** The parts of the HelpDesk SDK the panel uses. */
const helpdesk = {
  file: "helpdesk-sdk.umd.min.js",
  code: `
    const on = {};
    const message = (type, text, isPrivate = false) => ({ type: "message", author: { type }, message: { text, isPrivate } });
    window.say = (name, data) => on[name](data);
    window.HelpDesk = { createDetailsWidget: async () => ({
      on: (name, handler) => { on[name] = handler; },
      getTicketInfo: () => ({ id: "t1", subject: "Shop question", events: [
        message("agent", "Hello, how can we help?"),
        message("agent", "internal note", true),
        { type: "status", author: { type: "agent" } },
        message("client", "Our shop is at shop.example.com"),
      ] }),
    }) };`,
};

/** The parts of the Zoho Desk SDK the panel uses. Like Zoho, it puts the kept key wherever {{apikey}} stands. */
const zohodesk = `
  let ticket = { id: "z1", subject: "Shop question", description: "<div>Our shop is at <b>shop.example.com</b></div><img src=x onerror='window.hacked=1'><div>My code is {{apikey}}</div>" };
  let shift = null;
  window.inserted = [];
  window.sent = [];
  window.move = (next) => { ticket = next; shift({ ticket_shifted: true }); };
  window.ZOHODESK = {
    extension: { onload: async () => ({ instance: { on: (name, handler) => { if (name === "ticket_Shift") shift = handler; } } }) },
    get: async (name) => ({ status: "success", [name]: ticket }),
    invoke: async (...call) => { window.inserted.push(call); },
    request: async (call) => {
      const filled = JSON.parse(JSON.stringify(call).replaceAll("{{apikey}}", "aut_kept"));
      window.sent.push(filled);
      if (filled.headers.Authorization !== "Bearer aut_kept") return JSON.stringify({ statusCode: 401, response: '{"error":"no key"}' });
      const response = filled.type === "POST"
        ? { jobId: "job-1", status: "running" }
        : { jobId: "job-1", status: "completed", creditsSpent: 12, result: "The shop runs on WooCommerce.\\nhttps://shop.example.com/ <b>" };
      return JSON.stringify({ statusCode: 200, response: JSON.stringify(response) });
    },
  };`;

/** The parts of the Bitrix24 library the panel uses. Like Bitrix24, it answers with result.data() and result.error(). */
const bitrix24 = (placement, options) => `
  const kept = {};
  const RECORDS = {
    "2-5": { id: 5, title: "Shop question", companyId: 9, comments: "[p]Our shop is at <b>shop.example.com</b>[/p]<img src=x onerror='window.hacked=1'>" },
    "4-9": { id: 9, title: "Example Shop", fm: [{ typeId: "WEB", value: "https://shop.example.com" }, { typeId: "PHONE", value: "+1 555 0100" }, { typeId: "EMAIL", value: "ana@shop.example.com" }] },
  };
  window.done = [];
  window.comments = [];
  window.kept = kept;
  window.BX24 = {
    init: (ready) => setTimeout(ready, 0),
    placement: { info: () => (${JSON.stringify({ placement, options })}) },
    userOption: { get: (name) => kept[name], set: (name, value) => { kept[name] = value; } },
    resizeWindow: (width, height) => window.done.push(["size", width, height]),
    installFinish: () => window.done.push(["finished"]),
    callMethod: (method, params, back) => {
      window.done.push([method, params]);
      let data = true;
      let error;
      if (method === "crm.item.get") {
        const item = RECORDS[params.entityTypeId + "-" + params.id];
        data = { item };
        error = item ? undefined : "NOT_FOUND";
      }
      if (method === "crm.timeline.comment.add") {
        error = window.refuse ? "ACCESS_DENIED" : undefined;
        if (!error) window.comments.push(params.fields);
      }
      if (method === "placement.unbind") error = "NOT_BOUND";
      if (method === "placement.bind" && window.refuse) error = "ACCESS_DENIED";
      setTimeout(() => back({ error: () => error, data: () => data }), 0);
    },
  };`;

async function openBitrix24(file, placement, options, prepare = "") {
  const page = await browser.newPage({ viewport: { width: 760, height: 720 } });
  await serve(page);
  await page.route("https://api.bitrix24.com/**", (route) =>
    route.fulfill({ contentType: "text/javascript", body: `${bitrix24(placement, options)}${prepare}` })
  );
  const calls = await standIn(page);
  page.on("pageerror", (e) => assert.fail(e.message));
  await page.goto(`${base}/bitrix24/${file}`);
  return { page, calls };
}

const inside = (page, name) => page.frames().find((frame) => frame.url().includes(`/${name}/`));

try {
  const first = await open("crisp", crisp({}), "?session_id=session_1");
  await work(first, "crisp");
  assert.ok((await first.page.evaluate(() => window.heights.at(-1))) > 200, "Crisp is told the height");

  // A window opened by the frame itself could not load automatio.ai.
  await first.frame.locator("#answer-text a").click();
  await first.frame.locator("#forget").click();
  await first.frame.locator("#key-hint a").click();
  await first.page.waitForFunction(() => window.links.length === 2);
  assert.deepEqual(await first.page.evaluate(() => window.links), ["https://shop.example.com/", "https://automatio.ai/integrations?tab=api-keys"]);
  assert.equal(first.page.context().pages().length, 1);

  const shared = await open("crisp", crisp({ api_key: "aut_good" }), "?session_id=session_2");
  // Crisp gives a widget at most 350 pixels. The answer must be in them, not below.
  await shared.page.evaluate(() => { document.getElementById("f").style.cssText = "border:0;width:283px;height:350px"; });
  await work(shared, "crisp-shared-key", { shared: true });
  const lastLine = await inside(shared.page, "crisp").evaluate(() => document.getElementById("credits").getBoundingClientRect().bottom);
  assert.ok(lastLine <= 350, `the answer ends at ${lastLine}`);
  assert.equal(await shared.frame.locator("#forget").isVisible(), false);

  const second = await open("chatwoot", chatwoot);
  await work(second, "chatwoot");
  // New messages in the same conversation keep what is on show. Another conversation starts empty.
  await second.page.evaluate(() => window.show(7));
  assert.ok(await second.frame.getByText("The shop runs on WooCommerce.").isVisible());
  await second.page.evaluate(() => window.show(8));
  await second.frame.getByText("The shop runs on WooCommerce.").waitFor({ state: "hidden" });
  assert.equal(await second.frame.locator("#question").inputValue(), "");
  assert.equal(await second.frame.locator("#last").isVisible(), false);
  await second.page.evaluate(() => window.show(7));
  await second.frame.locator("#last").click();
  await second.frame.getByText("The shop runs on WooCommerce.").waitFor();
  await second.frame.locator("#forget").click();
  await second.frame.locator("#key").waitFor();

  const third = await open("livechat", "", "?theme=dark", livechat);
  // The recorded example works without a key, sends nothing and leaves nothing behind.
  await third.frame.locator("#example").click();
  await third.frame.locator("#ask").click();
  await third.frame.getByText("Yes in hand luggage").waitFor();
  await third.page.screenshot({ path: "shots/livechat-example.png" });
  await third.frame.locator("#note").click();
  await third.frame.getByText("The answer is in the message box.").waitFor();
  assert.match((await inside(third.page, "livechat").evaluate(() => window.written))[0], /^Yes in hand luggage/);
  assert.equal(third.calls.length, 0);
  assert.equal(await inside(third.page, "livechat").evaluate(() => localStorage.length), 0);
  await third.frame.locator("#example-end").click();
  await work(third, "livechat", { reads: false, writes: true });
  const dark = await inside(third.page, "livechat").evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert.equal(dark, "rgb(32, 32, 36)");
  await third.frame.locator("#note").click();
  await third.frame.getByText("The answer is in the message box.").waitFor();
  assert.match((await inside(third.page, "livechat").evaluate(() => window.written)).at(-1), /^The shop runs on WooCommerce/);
  await inside(third.page, "livechat").evaluate(() => {
    window.say("change_theme", { theme: "light" });
    window.say("customer_profile", { id: "c2", chat: { id: "T2" } });
  });
  assert.equal(await third.frame.locator("#question").inputValue(), "");
  assert.equal(await inside(third.page, "livechat").evaluate(() => getComputedStyle(document.body).backgroundColor), "rgb(255, 255, 255)");

  const fourth = await open("helpdesk", "", "", helpdesk);
  await work(fourth, "helpdesk");
  assert.match(fourth.calls[0].body.goal, /Subject: Shop question/);
  assert.ok(await fourth.frame.getByText("Include this ticket").count());

  const fifthPage = await browser.newPage({ viewport: { width: 380, height: 760 } });
  await serve(fifthPage);
  await fifthPage.route("https://static.zohocdn.com/**", (route) => route.fulfill({ contentType: "text/javascript", body: zohodesk }));
  fifthPage.on("pageerror", (e) => assert.fail(e.message));
  await fifthPage.goto(`${base}/zohodesk/`);
  await fifthPage.locator("#question").fill("What platform does the shop use? {{apikey}}");
  assert.equal(await fifthPage.locator("#key").isVisible(), false);
  assert.equal(await fifthPage.locator("#forget").isVisible(), false);
  await fifthPage.locator("#include").check();
  await fifthPage.locator("#ask").click();
  await fifthPage.getByText("The shop runs on WooCommerce.").waitFor();
  const [asked] = await fifthPage.evaluate(() => window.sent);
  assert.equal(asked.url, "https://automatio.ai/api/v1/agent");
  assert.match(asked.postBody.goal, /Subject: Shop question/);
  assert.match(asked.postBody.goal, /Customer: Our shop is at shop\.example\.com\nMy code is/);
  assert.doesNotMatch(JSON.stringify(asked.postBody), /aut_kept/, "a text pulled the kept key into the question");
  await fifthPage.screenshot({ path: "shots/zohodesk.png" });
  await fifthPage.locator("#note").click();
  await fifthPage.getByText("The answer is in the message box.").waitFor();
  const insert = (await fifthPage.evaluate(() => window.inserted)).find(([name]) => name === "Insert");
  assert.deepEqual(insert, ["Insert", "ticket.replyEditor", { content: "The shop runs on WooCommerce.<br>https://shop.example.com/ &lt;b&gt;" }]);
  await fifthPage.evaluate(() => window.move({ id: "z2", subject: "Another", description: "" }));
  await fifthPage.getByText("The shop runs on WooCommerce.").waitFor({ state: "hidden" });

  const installing = await openBitrix24("install.html", "DEFAULT", {});
  await installing.page.getByText("Done. Open a lead").waitFor();
  const steps = await installing.page.evaluate(() => window.done);
  assert.deepEqual(steps.at(-1), ["finished"]);
  assert.deepEqual(
    steps.filter(([name]) => name === "placement.bind").map(([, { PLACEMENT, HANDLER }]) => [PLACEMENT, HANDLER]),
    ["LEAD", "DEAL", "CONTACT", "COMPANY"].map((name) => [`CRM_${name}_DETAIL_TAB`, `${base}/bitrix24/index.html`])
  );
  const refused = await openBitrix24("install.html", "DEFAULT", {}, "window.refuse = true;");
  await refused.page.getByText("An administrator has to install the app.").waitFor();
  assert.equal((await refused.page.evaluate(() => window.done)).some(([name]) => name === "finished"), false);
  await refused.page.evaluate(() => { window.refuse = false; });
  await refused.page.locator("#retry").click();
  await refused.page.getByText("Done. Open a lead").waitFor();

  const deal = await openBitrix24("index.html", "CRM_DEAL_DETAIL_TAB", { ID: "5" });
  // The example must not be saved into a real record.
  await deal.page.locator("#example").click();
  await deal.page.locator("#ask").click();
  await deal.page.getByText("Yes in hand luggage").waitFor();
  assert.equal(await deal.page.locator("#note").isVisible(), false);
  await deal.page.locator("#example-end").click();
  await deal.page.locator("#key").fill("aut_good");
  await deal.page.locator("#connect-button").click();
  await deal.page.locator("#question").fill("What platform does the shop use?");
  assert.equal(await deal.page.evaluate(() => window.kept.automatio_key), "aut_good");
  assert.equal(await deal.page.evaluate(() => JSON.stringify(localStorage).includes("aut_good")), false, "the key is in storage that other apps can read");
  await deal.page.locator("#include").check();
  await deal.page.locator("#ask").click();
  await deal.page.getByText("The shop runs on WooCommerce.").waitFor();
  const dealGoal = deal.calls[0].body.goal;
  for (const line of ["Subject: Shop question", "Company: Example Shop", "Website: https://shop.example.com", "Comment: Our shop is at shop.example.com"]) {
    assert.ok(dealGoal.includes(line), `${line} is missing`);
  }
  assert.doesNotMatch(dealGoal, /555 0100|ana@/);
  await deal.page.evaluate(() => { window.refuse = true; });
  await deal.page.locator("#note").click();
  await deal.page.getByText("The comment could not be saved.").waitFor();
  await deal.page.evaluate(() => { window.refuse = false; });
  await deal.page.locator("#note").click();
  await deal.page.getByText("Saved as a comment on this record.").waitFor();
  await deal.page.screenshot({ path: "shots/bitrix24.png" });
  const [comment] = await deal.page.evaluate(() => window.comments);
  assert.deepEqual([comment.ENTITY_TYPE, comment.ENTITY_ID], ["deal", 5]);
  assert.match(comment.COMMENT, /^The shop runs on WooCommerce/);
  await deal.page.locator("#forget").click();
  assert.equal(await deal.page.evaluate(() => window.kept.automatio_key), "");

  const menu = await openBitrix24("index.html", "DEFAULT", [], 'kept.automatio_key = "aut_good";');
  await menu.page.locator("#question").fill("What platform does the shop use?");
  assert.equal(await menu.page.locator("#include").isVisible(), false);
  await menu.page.locator("#ask").click();
  await menu.page.getByText("The shop runs on WooCommerce.").waitFor();
  assert.equal(await menu.page.locator("#note").isVisible(), false);
  await menu.page.screenshot({ path: "shots/bitrix24-menu.png" });

  // Both must work at 280 pixels without scrolling sideways.
  for (const [{ page }, name] of [[third, "livechat"], [fourth, "helpdesk"]]) {
    await page.setViewportSize({ width: 280, height: 720 });
    const [wide, room] = await inside(page, name).evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    assert.ok(wide <= room, `${name} is ${wide} wide in ${room}`);
  }

  // The real SDK, opened outside the product: no error, the page says where it belongs.
  for (const name of ["livechat", "helpdesk"]) {
    const alone = await open(name, "");
    const problems = [];
    alone.page.on("pageerror", (e) => problems.push(e.message));
    await alone.frame.getByText("Automatio opens beside a").waitFor();
    await alone.page.waitForTimeout(3500);
    assert.deepEqual(problems, []);
    assert.equal(await alone.frame.locator("#work").isVisible(), false);
  }

  for (const { page } of [first, shared, second, third, fourth, { page: fifthPage }, deal, menu]) {
    for (const frame of page.frames()) {
      assert.equal(await frame.evaluate(() => window.hacked), undefined, "Text of an answer was run");
    }
  }
  console.log("The panels work inside Crisp, Chatwoot, LiveChat, HelpDesk, Zoho Desk and Bitrix24 pages.");
} finally {
  await browser.close();
}
