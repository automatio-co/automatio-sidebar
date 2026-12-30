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
};
const page = readFileSync(path.join(root, "core/page.html"), "utf8");

for (const [name, app] of Object.entries(APPS)) {
  const folder = path.join(root, "site", name);
  mkdirSync(folder, { recursive: true });
  for (const file of ["task.js", "panel.js", "key.js", "start.js", "style.css"]) {
    cpSync(path.join(root, "core", file), path.join(folder, file));
  }
  cpSync(path.join(root, "apps", name, "app.js"), path.join(folder, "app.js"));
  writeFileSync(
    path.join(folder, "index.html"),
    page
      .replaceAll("{{PRODUCT}}", app.product)
      .replace("{{SDK_ORIGIN}}", app.sdk ? ` ${new URL(app.sdk).origin}` : "")
      .replace("    {{SDK}}\n", app.sdk ? `    <script src="${app.sdk}"></script>\n` : "")
      .replace("{{WAITING}}", app.waiting)
  );
}
cpSync(path.join(root, "home"), path.join(root, "site"), { recursive: true });
