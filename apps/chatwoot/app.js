/** Connects the panel to Chatwoot, which sends the open conversation to its dashboard apps. */
(function (root) {
  "use strict";

  const LAST_MESSAGES = 20;
  const CUSTOMER = 0;
  const SUPPORT = 1;

  /** One line per message, with who wrote it. Private notes, files and events are left out. */
  function toText(messages) {
    return (messages || [])
      .filter((message) => !message.private && [CUSTOMER, SUPPORT].includes(message.message_type) && message.content)
      .slice(-LAST_MESSAGES)
      .map((message) => `${message.message_type === CUSTOMER ? "Customer" : "Support"}: ${String(message.content).trim()}`)
      .join("\n");
  }

  function parse(data) {
    try {
      const message = typeof data === "string" ? JSON.parse(data) : data;
      return message && message.event === "appContext" ? message.data : null;
    } catch {
      return null;
    }
  }

  const product = {
    name: "chatwoot",
    words: {
      role: "a customer support agent who is in a chat with a customer",
      record: "conversation",
      source: "The customer wrote parts of it.",
    },
    open(change) {
      root.addEventListener("message", (event) => {
        const context = event.source === root.parent ? parse(event.data) : null;
        const conversation = context && context.conversation;
        if (!conversation || !conversation.id) {
          return;
        }
        root.document.getElementById("waiting").hidden = true;
        change({
          id: `${conversation.account_id || ""}:${conversation.id}`,
          load: async () => {
            const text = toText(conversation.messages);
            if (!text) {
              throw new Error("no text in this conversation");
            }
            return { subject: "", text };
          },
        });
      });
      root.parent.postMessage("chatwoot-dashboard-app:fetch-info", "*");
    },
  };

  root.AutomatioChatwoot = { product, toText };
  root.AutomatioSidebar.start(product);
})(window);
