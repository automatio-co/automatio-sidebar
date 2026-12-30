/** Connects the panel to LiveChat through its Agent App SDK. LiveChat gives an app the open chat, not its messages. */
(function (root) {
  "use strict";

  const { document } = root;

  function paint(theme) {
    document.documentElement.dataset.theme = theme === "dark" ? "dark" : "light";
  }

  function create(widget) {
    return {
      name: "livechat",
      words: { role: "a customer support agent who is in a chat with a customer", record: "chat", source: "" },
      open(change) {
        const show = (profile) => {
          if (!profile || !profile.id) {
            return;
          }
          document.getElementById("waiting").hidden = true;
          change({ id: (profile.chat && profile.chat.id) || `customer:${profile.id}` });
        };
        widget.on("customer_profile", show);
        show(widget.getCustomerProfile());
      },
      write: (text) => widget.putMessage(text),
    };
  }

  root.AutomatioLiveChat = { create };
  paint(new URLSearchParams(root.location.search).get("theme"));
  root.LiveChat.createDetailsWidget()
    .then((widget) => {
      widget.on("change_theme", ({ theme }) => paint(theme));
      return root.AutomatioSidebar.start(create(widget));
    })
    .catch(() => {
      // Opened outside LiveChat: the page goes on saying where it belongs.
    });
})(window);
