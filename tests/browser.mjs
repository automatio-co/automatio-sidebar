/**
 * Works the built panels in a real browser, inside pages that speak as Crisp and Chatwoot do.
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
    const file = path.join(site, name.endsWith("/") ? `${name}index.html` : name);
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

/** A page of the product with the panel in a frame. */
async function open(name, host, query = "") {
  const page = await browser.newPage({ viewport: { width: 380, height: 720 } });
  await serve(page);
  const calls = await standIn(page);
  page.on("pageerror", (e) => console.log(name, e.message));
  await page.route("https://product.example/", (route) =>
    route.fulfill({ contentType: "text/html", body: `<body style="margin:0"><iframe id="f" src="${base}/${name}/${query}" style="border:0;width:100%;height:700px"></iframe><script>${host}</script>` })
  );
  await page.goto("https://product.example/");
  return { page, calls, frame: page.frameLocator("#f") };
}

async function work({ page, calls, frame }, name, { shared = false } = {}) {
  if (!shared) {
    await frame.locator("#key").fill("aut_bad");
    await frame.locator("#connect-button").click();
    await frame.getByText("Automatio did not accept this key.").waitFor();
    await frame.locator("#key").fill("aut_good");
    await frame.locator("#connect-button").click();
  }
  await frame.locator("#question").fill("What platform does the shop use?");
  await frame.locator("#include").check();
  await frame.locator("#ask").click();
  await frame.getByText("The shop runs on WooCommerce.").waitFor();
  const { goal, idempotencyKey } = calls[0].body;
  assert.match(goal, /What platform does the shop use\?/);
  assert.match(goal, /Customer: Our shop is at shop\.example\.com/);
  assert.match(goal, /Support: Hello/);
  assert.doesNotMatch(goal, /internal/);
  assert.ok(idempotencyKey);
  assert.equal(calls.filter((call) => call.method === "POST").length, 1);
  assert.equal(await frame.locator("#answer-text a").getAttribute("href"), "https://shop.example.com/");
  assert.equal(await frame.locator("#answer-text img").count(), 0);
  assert.equal(await frame.locator("#note").isVisible(), false);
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
  addEventListener("message", (event) => {
    const payload = JSON.parse(event.data.payload);
    if (event.data.type === "data") say("data", { namespace: payload.namespace, data: DATA[payload.namespace] });
    if (event.data.type === "height") heights.push(payload.payload.value);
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

try {
  const first = await open("crisp", crisp({}), "?session_id=session_1");
  await work(first, "crisp");
  assert.ok((await first.page.evaluate(() => window.heights.at(-1))) > 200, "Crisp is told the height");

  const shared = await open("crisp", crisp({ api_key: "aut_good" }), "?session_id=session_2");
  await work(shared, "crisp-shared-key", { shared: true });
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

  for (const { page } of [first, shared, second]) {
    for (const frame of page.frames()) {
      assert.equal(await frame.evaluate(() => window.hacked), undefined, "Text of an answer was run");
    }
  }
  console.log("The panels work inside Crisp and Chatwoot pages.");
} finally {
  await browser.close();
}
