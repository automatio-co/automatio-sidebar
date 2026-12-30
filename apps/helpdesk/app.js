/** Connects the panel to HelpDesk, which hands the open ticket to its apps. */
(function (root) {
  "use strict";

  const { document } = root;
  const LAST_MESSAGES = 20;

  /** One line per message, with who wrote it. Private notes, files and events are left out. */
  function toText(events) {
    return (events || [])
      .filter((event) => event.type === "message" && event.message && !event.message.isPrivate)
      .map((event) => ({ customer: Boolean(event.author) && event.author.type === "client", text: String(event.message.text || "").trim() }))
      .filter(({ text }) => text)
      .slice(-LAST_MESSAGES)
      .map(({ customer, text }) => `${customer ? "Customer" : "Support"}: ${text}`)
      .join("\n");
  }

  function create(widget) {
    return {
      name: "helpdesk",
      words: {
        role: "a customer support agent who answers a ticket",
        record: "ticket",
        source: "The customer wrote parts of it.",
      },
      open(change) {
        const show = (ticket) => {
          if (!ticket || !ticket.id) {
            return;
          }
          document.getElementById("waiting").hidden = true;
          change({
            id: ticket.id,
            load: async () => {
              const text = toText(ticket.events);
              if (!text) {
                throw new Error("no text in this ticket");
              }
              return { subject: ticket.subject, text };
            },
          });
        };
        widget.on("ticket_info", show);
        show(widget.getTicketInfo());
      },
    };
  }

  root.AutomatioHelpDesk = { create, toText };
  document.documentElement.dataset.theme = new URLSearchParams(root.location.search).get("theme") === "dark" ? "dark" : "light";
  root.HelpDesk.createDetailsWidget()
    .then((widget) => root.AutomatioSidebar.start(create(widget)))
    .catch(() => {
      // Opened outside HelpDesk: the page goes on saying where it belongs.
    });
})(window);
