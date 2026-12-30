/**
 * Shows the key form until there is a key, then the panel for the open conversation.
 * `product` is one product (Crisp, Chatwoot, ...), see apps/.
 */
(function (root) {
  "use strict";

  const { AutomatioTask: Task, AutomatioPanel: Panel, AutomatioKey: Key } = root;

  /**
   * product.open(change)     calls change({ id, load }) when a conversation is opened. `load` reads its text
   *                          and is left out when the product does not give the text to a panel.
   * product.sharedKey()      the key an admin has set for everybody, if the product has such a setting
   * product.write(text)      puts an answer into the message box, if the product can do that
   * product.resized(height)  tells the product how much room the panel needs
   */
  function start(product, options = {}) {
    const document = root.document;
    const el = (id) => document.getElementById(id);
    const vault = Key.createVault(() => root.localStorage);
    const page = el("work").innerHTML;
    const own = { panel: null, record: null, latest: null, shared: "" };
    const key = () => own.shared || vault.load();

    function showKeyForm(message = "") {
      closePanel();
      el("connect").hidden = false;
      el("work").hidden = true;
      el("key-problem").textContent = message;
      el("key").value = "";
    }

    function closePanel() {
      if (own.panel) {
        own.panel.dispose();
        own.panel = null;
      }
    }

    function draw() {
      if (!own.record) {
        return;
      }
      if (!key()) {
        showKeyForm();
        return;
      }
      closePanel();
      el("connect").hidden = true;
      // The page's own markup again, so that nothing of the last conversation stays on show.
      el("work").innerHTML = page;
      el("work").hidden = false;
      const { id, load } = own.record;
      el("include-row").hidden = !load;
      el("note").hidden = !product.write;
      el("note-hint").hidden = !product.write;
      el("forget-row").hidden = Boolean(own.shared);
      el("forget").addEventListener("click", () => {
        vault.save("");
        showKeyForm();
      });
      own.panel = Panel.createPanel(document, {
        ticketId: id,
        docsUrl: "",
        words: product.words,
        delays: options.delays,
        store: Task.createStore(options.storage || storageOrNothing(), `automatio:${product.name}:`),
        request: Key.createRequest(key, options.api),
        loadTicket: load,
        addNote: (text) =>
          product.write(text).then(
            () => ({ done: true, message: "The answer is in the message box." }),
            () => ({ done: false, message: "The answer could not be put in the message box. Copy it instead." })
          ),
      });
    }

    function storageOrNothing() {
      try {
        return root.localStorage;
      } catch {
        return { length: 0, key: () => null, getItem: () => null, setItem() {}, removeItem() {} };
      }
    }

    async function connect(event) {
      event.preventDefault();
      const typed = el("key").value.trim();
      el("connect-button").disabled = true;
      const problem = await Key.checkKey(typed, options.api);
      el("connect-button").disabled = false;
      if (problem) {
        el("key-problem").textContent = problem;
        return;
      }
      vault.save(typed);
      draw();
    }

    /** The same conversation with new messages keeps the question that is being typed. */
    function open(record) {
      own.latest = record.load;
      const same = own.record && own.record.id === record.id && Boolean(own.record.load) === Boolean(record.load);
      if (same) {
        return;
      }
      own.record = { id: record.id, load: record.load && (() => own.latest()) };
      draw();
    }

    el("key-form").addEventListener("submit", connect);
    document.addEventListener("visibilitychange", () => {
      if (own.panel) {
        own.panel.runner.setSlow(document.hidden);
      }
    });
    if (product.resized && root.ResizeObserver) {
      const body = el("panel");
      new root.ResizeObserver(() => product.resized(Math.ceil(body.getBoundingClientRect().height))).observe(body);
    }
    return Promise.resolve(product.sharedKey ? product.sharedKey() : "").then((shared) => {
      own.shared = shared || "";
      product.open(open);
    });
  }

  root.AutomatioSidebar = { start };
})(window);
