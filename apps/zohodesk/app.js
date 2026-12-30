/**
 * Connects the panel to Zoho Desk through its client SDK. Zoho Desk keeps the API key as a setting of the
 * extension and puts it into each request itself, so the key never reaches this page.
 */
(function (root) {
  "use strict";

  const { document } = root;
  const API = "https://automatio.ai/api/v1";
  const KEY = "{{apikey}}";

  /** Zoho Desk fills in {{names}} anywhere in a request. A customer who writes one in a ticket gets nothing for it. */
  function harmless(value) {
    if (typeof value === "string") {
      return value.replace(/\{(?=\{)/g, "{ ");
    }
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([name, inner]) => [name, harmless(inner)]));
    }
    return value;
  }

  function asObject(value) {
    if (typeof value !== "string") {
      return value;
    }
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }

  /** Zoho Desk wraps the answer of the other side: { response, statusCode }. */
  function unwrap(answer) {
    const outer = asObject(answer);
    if (!outer || typeof outer !== "object") {
      return { status: 0, body: null };
    }
    const inner = "response" in outer ? asObject(outer.response) : outer;
    return { status: Number(outer.statusCode) || (inner ? 200 : 0), body: inner && typeof inner === "object" ? inner : null };
  }

  /** Description of a ticket is HTML. Read it without running or loading anything of it. */
  function toText(html) {
    const page = new root.DOMParser().parseFromString(String(html || "").replace(/<(br|\/p|\/div|\/li)\b[^>]*>/gi, "$&\n"), "text/html");
    page.querySelectorAll("script,style").forEach((node) => node.remove());
    return page.body.textContent.replace(/[ \t\u00a0]+/g, " ").replace(/ ?\n[ \n]*/g, "\n").trim();
  }

  function toHtml(text) {
    const box = document.createElement("div");
    box.textContent = text;
    return box.innerHTML.replace(/\n/g, "<br>");
  }

  function create(desk, app) {
    return {
      name: "zohodesk",
      words: {
        role: "a customer support agent who answers a ticket",
        record: "ticket",
        source: "The customer wrote parts of it.",
      },
      open(change) {
        const show = async () => {
          const { ticket } = await desk.get("ticket");
          if (!ticket || !ticket.id) {
            return;
          }
          document.getElementById("waiting").hidden = true;
          change({
            id: ticket.id,
            load: async () => {
              const text = toText(ticket.description);
              if (!text && !ticket.subject) {
                throw new Error("no text in this ticket");
              }
              return { subject: ticket.subject || "", text: text ? `Customer: ${text}` : "" };
            },
          });
        };
        // Opened where there is no ticket: the page goes on saying where it belongs.
        const look = () => show().catch(() => {});
        app.instance.on("ticket_Shift", look);
        look();
      },
      request: (kind, { body, jobId }) =>
        desk
          .request({
            url: kind === "start" ? `${API}/agent` : `${API}/agent/${encodeURIComponent(jobId)}`,
            type: kind === "start" ? "POST" : "GET",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${KEY}` },
            data: {},
            postBody: body ? harmless(body) : {},
          })
          .then(unwrap, unwrap),
      write: (text) => desk.invoke("Insert", "ticket.replyEditor", { content: toHtml(text) }),
      resized: () => desk.invoke("RESIZE"),
    };
  }

  root.AutomatioZohoDesk = { create, harmless, toHtml, toText, unwrap };
  if (root.ZOHODESK) {
    root.ZOHODESK.extension.onload().then((app) => root.AutomatioSidebar.start(create(root.ZOHODESK, app)));
  }
})(window);
