/**
 * Connects the panel to Bitrix24 through its client library. It opens in a tab of a CRM record, and in the
 * menu, where there is no record.
 */
(function (root) {
  "use strict";

  const WAIT = 20000;
  const KEY = "automatio_key";
  /** Name in the address of a tab, type of the record, and what a person calls it. */
  const RECORDS = {
    CRM_LEAD_DETAIL_TAB: { type: "lead", entityTypeId: 1 },
    CRM_DEAL_DETAIL_TAB: { type: "deal", entityTypeId: 2 },
    CRM_CONTACT_DETAIL_TAB: { type: "contact", entityTypeId: 3 },
    CRM_COMPANY_DETAIL_TAB: { type: "company", entityTypeId: 4 },
  };

  /** The library calls nobody back when Bitrix24 cannot be reached, so every call has an end of its own. */
  function createCall(bx24, wait = WAIT) {
    return (method, params) =>
      new Promise((resolve, reject) => {
        const late = root.setTimeout(() => reject(new Error(`${method}: no answer`)), wait);
        bx24.callMethod(method, params, (result) => {
          root.clearTimeout(late);
          const error = result.error();
          if (error) {
            reject(new Error(`${method}: ${error}`));
          } else {
            resolve(result.data());
          }
        });
      });
  }

  /** A comment of a record can hold HTML or BB codes. Read it without running or loading anything of it. */
  function toText(html) {
    const page = new root.DOMParser().parseFromString(String(html || "").replace(/<(br|\/p|\/div|\/li)\b[^>]*>/gi, "$&\n"), "text/html");
    page.querySelectorAll("script,style").forEach((node) => node.remove());
    return page.body.textContent
      .replace(/\[\/?(b|i|u|s|p|color|size|font|url|list|\*)(=[^\]]*)?\]/gi, "")
      .replace(/[ \t\u00a0]+/g, " ")
      .replace(/ ?\n[ \n]*/g, "\n")
      .trim();
  }

  const websites = (item) => (item.fm || []).filter((field) => field.typeId === "WEB" && field.value).map((field) => field.value);

  /** One line per field. Phone numbers and mail addresses are not among them. */
  function describe(item, company) {
    const lines = [
      ["Name", [item.name, item.lastName].filter(Boolean).join(" ")],
      ["Position", item.post],
      ["Company", item.companyTitle || (company && company.title)],
      ["Website", [...websites(item), ...websites(company || {})].join(", ")],
      ["Comment", toText(item.comments)],
    ];
    return lines
      .filter(([, value]) => value)
      .map(([label, value]) => `${label}: ${value}`)
      .join("\n");
  }

  function create(bx24, wait) {
    const call = createCall(bx24, wait);
    const { placement, options } = bx24.placement.info();
    const kind = RECORDS[placement];
    const id = Number(options && options.ID);
    const record = kind && id > 0 ? { ...kind, id } : null;

    async function load() {
      const { item } = await call("crm.item.get", { entityTypeId: record.entityTypeId, id: record.id });
      const companyId = Number(item.companyId);
      // The person may see the deal and not its company. The question then goes without the company.
      const company = companyId > 0 ? await call("crm.item.get", { entityTypeId: 4, id: companyId }).catch(() => null) : null;
      const text = describe(item, company && company.item);
      const subject = item.title || "";
      if (!text && !subject) {
        throw new Error("no text in this record");
      }
      return { subject, text };
    }

    const product = {
      name: "bitrix24",
      words: {
        role: "a person who works with customers and looks at a record in the CRM",
        record: "CRM record",
        source: "Other people wrote parts of it.",
      },
      // Bitrix24 keeps the files of many apps under one address, so browser storage would be open to them.
      vault: {
        load: () => bx24.userOption.get(KEY) || "",
        save: (key) => bx24.userOption.set(KEY, key),
      },
      open(change) {
        root.document.getElementById("waiting").hidden = true;
        change(record ? { id: `${record.type}-${record.id}`, load } : { id: "page" });
      },
      resized: (height) => bx24.resizeWindow(root.document.documentElement.clientWidth, Math.max(height, 400)),
    };
    if (record) {
      product.write = (text) =>
        call("crm.timeline.comment.add", { fields: { ENTITY_ID: record.id, ENTITY_TYPE: record.type, COMMENT: text } });
      product.written = "Saved as a comment on this record.";
      product.notWritten = "The comment could not be saved. You may not have the right to change this record. Copy the answer instead.";
    }
    return product;
  }

  /** Puts the tab on the four kinds of record. Installing again must not make a second tab. */
  async function install(bx24, page, wait) {
    const call = createCall(bx24, wait);
    for (const name of Object.keys(RECORDS)) {
      await call("placement.unbind", { PLACEMENT: name, HANDLER: page }).catch(() => {});
      await call("placement.bind", { PLACEMENT: name, HANDLER: page, TITLE: "Automatio" });
    }
    bx24.installFinish();
  }

  root.AutomatioBitrix24 = { create, install, toText, describe };
})(window);
