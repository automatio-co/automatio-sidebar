/** Connects the panel to Crisp through its widget SDK. */
(function (root) {
  "use strict";

  const LAST_MESSAGES = 20;

  /** One line per message, with who wrote it. Files, notes and events are left out. */
  function toText(messages) {
    return (messages || [])
      .filter((message) => message.type === "text" && typeof message.content === "string" && message.content.trim())
      .slice(-LAST_MESSAGES)
      .map((message) => `${message.from === "user" ? "Customer" : "Support"}: ${message.content.trim()}`)
      .join("\n");
  }

  /**
   * Crisp sends { conversation: {...} } for the namespace "conversation", and its SDK puts that under `data`.
   * The documentation shows neither level.
   */
  function unwrap(answer, namespace) {
    const sent = (answer && answer.data) || {};
    return sent[namespace] || {};
  }

  function create($crisp) {
    const listeners = {};
    $crisp.onDataAcquired = (namespace) => {
      if (listeners[namespace]) {
        listeners[namespace](unwrap($crisp.data[namespace], namespace));
      }
    };

    const ask = (namespace, wait) =>
      new Promise((resolve) => {
        listeners[namespace] = resolve;
        root.setTimeout(() => resolve({}), wait);
        $crisp.acquireData(namespace);
      });

    async function loadConversation() {
      const conversation = await ask("conversation", 5000);
      const text = toText(conversation.messages);
      if (!text) {
        throw new Error("no text in this conversation");
      }
      return { subject: conversation.meta && conversation.meta.subject, text };
    }

    return {
      name: "crisp",
      words: {
        role: "a customer support agent who is in a chat with a customer",
        record: "conversation",
        source: "The customer wrote parts of it.",
      },
      /** An admin can set one key for the whole workspace in the settings of the plugin. */
      async sharedKey() {
        const { settings } = await ask("plugin_settings", 3000);
        return settings && typeof settings.api_key === "string" ? settings.api_key.trim() : "";
      },
      open(change) {
        const id = new URLSearchParams(root.location.search).get("session_id") || "conversation";
        change({ id, load: loadConversation });
      },
      resized: (height) => $crisp.setHeight(height),
    };
  }

  /**
   * A page opened straight from the frame of a widget stays under the limits of that frame, and automatio.ai and
   * others refuse to load like that. Crisp opens links itself, without them.
   */
  function openLinksInCrisp($crisp) {
    root.document.addEventListener("click", (event) => {
      const link = event.target.closest && event.target.closest("a[href^='https://']");
      if (link) {
        event.preventDefault();
        $crisp.openLink(link.href);
      }
    });
  }

  root.AutomatioCrisp = { create, toText };
  root.CRISP_READY_TRIGGER = () => {
    root.document.getElementById("waiting").hidden = true;
    openLinksInCrisp(root.$crisp);
    root.AutomatioSidebar.start(create(root.$crisp));
  };
})(window);
