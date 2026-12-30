/** Puts one folder per product into site/: the shared panel and the part that knows the product. */
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const APPS = {
  crisp: {
    product: "Crisp",
    sdk: "https://assets.crisp.chat/widget/javascripts/sdk.min.js",
    waiting: "Automatio opens beside a conversation in Crisp.",
  },
  chatwoot: {
    product: "Chatwoot",
    waiting: "Automatio opens beside a conversation in Chatwoot. Add this address there as a dashboard app.",
  },
  livechat: {
    product: "LiveChat",
    vendor: "agentapp.umd.min.js",
    theme: "text-theme.css",
    waiting: "Automatio opens beside a chat in LiveChat.",
  },
  helpdesk: {
    product: "HelpDesk",
    vendor: "helpdesk-sdk.umd.min.js",
    theme: "text-theme.css",
    record: "ticket",
    waiting: "Automatio opens beside a ticket in HelpDesk.",
  },
  // Zoho Desk hosts the files itself: dist/zohodesk is the extension, ready to be packed.
  zohodesk: {
    product: "Zoho Desk",
    sdk: "https://static.zohocdn.com/zohodeskmarketplacesdkstatic/developer_sdk/v1/js/ZohoDeskClientSDK.min.js",
    record: "ticket",
    included: "Sends its subject and description to Automatio with your question.",
    waiting: "Automatio opens beside a ticket in Zoho Desk.",
    folder: "dist/zohodesk/app",
  },
  // Bitrix24 hosts the files itself: dist/bitrix24 is the archive. Its library calls the address of the
  // customer's own Bitrix24, which can be any, so this page may speak to every https address.
  bitrix24: {
    product: "Bitrix24",
    sdk: "https://api.bitrix24.com/api/v1/",
    record: "record",
    included: "Sends its title, name, company, website and comment to Automatio with your question. Phone numbers and mail addresses are left out, unless they stand in the comment.",
    waiting: "Automatio opens in Bitrix24, in a lead, deal, contact or company.",
    folder: "dist/bitrix24",
    connect: "https:",
    keyPlace: "Bitrix24 keeps the key in your own settings of this app. It is sent to Automatio only.",
    forget: "Remove the API key",
    write: "Save as a comment",
    writeHint: "Everyone who can open this record can read the comment.",
    files: ["open.js", "install.html", "install.js"],
  },
};
const page = readFileSync(path.join(root, "core/page.html"), "utf8");

for (const [name, app] of Object.entries(APPS)) {
  const folder = path.join(root, app.folder || `site/${name}`);
  mkdirSync(folder, { recursive: true });
  for (const file of ["task.js", "panel.js", "key.js", "example.js", "start.js", "style.css"]) {
    cpSync(path.join(root, "core", file), path.join(folder, file));
  }
  cpSync(path.join(root, "apps", name, "app.js"), path.join(folder, "app.js"));
  for (const file of app.files || []) {
    cpSync(path.join(root, "apps", name, file), path.join(folder, file));
  }
  if (app.vendor) {
    cpSync(path.join(root, "vendor", app.vendor), path.join(folder, app.vendor));
  }
  if (app.theme) {
    cpSync(path.join(root, "core", app.theme), path.join(folder, app.theme));
  }
  const sdk = app.sdk || app.vendor;
  writeFileSync(
    path.join(folder, "index.html"),
    page
      .replaceAll("{{PRODUCT}}", app.product)
      .replace("{{SDK_ORIGIN}}", app.sdk ? ` ${new URL(app.sdk).origin}` : "")
      .replace("    {{SDK}}\n", sdk ? `    <script src="${sdk}"></script>\n` : "")
      .replace("    {{THEME}}\n", app.theme ? `    <link rel="stylesheet" href="${app.theme}">\n` : "")
      .replaceAll("{{RECORD}}", app.record || "conversation")
      .replace("{{INCLUDED}}", app.included || "Sends the text of its last 20 messages to Automatio with your question.")
      .replace("{{WAITING}}", app.waiting)
      .replace("{{CONNECT}}", app.connect || "https://automatio.ai")
      .replace("{{KEY_PLACE}}", app.keyPlace || "The key stays in this browser.")
      .replace("{{FORGET}}", app.forget || "Remove the API key from this browser")
      .replace("{{WRITE}}", app.write || "Put in the message box")
      .replace("{{WRITE_HINT}}", app.writeHint || "Nothing is sent until you send it.")
      .replace("    <script src=\"app.js\"></script>\n", (line) =>
        app.files && app.files.includes("open.js") ? `${line}    <script src="open.js"></script>\n` : line
      )
  );
}
const zoho = path.join(root, "dist/zohodesk");
cpSync(path.join(root, "apps/zohodesk/plugin-manifest.json"), path.join(zoho, "plugin-manifest.json"));
cpSync(path.join(root, "apps/zohodesk/img"), path.join(zoho, "app/img"), { recursive: true });
mkdirSync(path.join(zoho, "app/translations"), { recursive: true });
writeFileSync(path.join(zoho, "app/translations/en.json"), "{}\n");
writeFileSync(path.join(zoho, "resources.json"), "{}\n");
cpSync(path.join(root, "home"), path.join(root, "site"), { recursive: true });
