/**
 * The panel beside a record: reads the form, shows the task, offers the
 * answer. The product itself is behind `host`, see app.js.
 */
(function (root) {
  "use strict";

  const Task = root.AutomatioTask;
  const ENDED_WITHOUT_ANSWER = {
    failed: "The task failed.",
    cancelled: "The task was stopped.",
    awaiting_input: "The agent needs an answer from you before it can go on. Open Automatio to give it.",
    completed: "The task ended without an answer to show here. Open Automatio to see it.",
  };

  function clockText(ms) {
    const seconds = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  }

  async function copyText(document, text) {
    try {
      await root.navigator.clipboard.writeText(text);
      return true;
    } catch {
      const box = document.createElement("textarea");
      box.value = text;
      box.className = "offscreen";
      document.body.append(box);
      box.select();
      const done = document.execCommand("copy");
      box.remove();
      return done;
    }
  }

  function createPanel(document, host) {
    const el = (id) => document.getElementById(id);
    const record = {
      load: () => host.store.load(host.ticketId),
      save: (value) => host.store.save(host.ticketId, value),
    };
    const runner = Task.createRunner({
      request: host.request,
      record,
      onChange: render,
      delays: host.delays,
    });
    const own = { answer: "", input: null, ticking: null };

    function show(id, visible) {
      el(id).hidden = !visible;
    }

    function tick() {
      el("elapsed").textContent = clockText(Date.now() - runner.getState().startedAt);
    }

    function renderBusy(state) {
      const busy = state.phase === "starting" || state.phase === "running";
      show("working", busy);
      el("ask").disabled = busy;
      root.clearInterval(own.ticking);
      if (busy) {
        el("working-text").textContent =
          state.phase === "starting" ? "Sending the question" : "Automatio is working on it";
        tick();
        own.ticking = root.setInterval(tick, 1000);
      }
    }

    function renderProblem(state) {
      const isError = state.phase === "error";
      show("problem", isError);
      if (!isError) {
        return;
      }
      el("problem-text").textContent = state.message;
      el("problem-action").textContent = state.action;
      show("problem-action", Boolean(state.action));
      show("problem-link", Boolean(state.url));
      if (state.url) {
        el("problem-link").href = state.url;
      }
      show("again", Boolean(state.again));
      el("again").textContent = state.again === "check" ? "Check again" : "Try again";
    }

    function renderText(text) {
      const nodes = Task.parts(text).map((part) => {
        if (!part.isLink) {
          return document.createTextNode(part.value);
        }
        const link = document.createElement("a");
        link.href = part.value;
        link.textContent = part.value;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        return link;
      });
      el("answer-text").replaceChildren(...nodes);
    }

    function renderAnswer(state) {
      const ended = state.phase === "ended";
      show("answer", ended);
      if (!ended) {
        return;
      }
      const good = state.status === "completed" && state.result;
      own.answer = good ? Task.plain(state.result) : "";
      const reason = ENDED_WITHOUT_ANSWER[state.status];
      renderText(own.answer || [reason, Task.plain(state.result)].filter(Boolean).join("\n\n"));
      show("answer-tools", Boolean(own.answer));
      show("answer-check", Boolean(own.answer));
      show("credits", state.credits !== null);
      el("credits").textContent = `Credits used: ${state.credits}`;
      el("note").disabled = false;
      el("done").textContent = "";
    }

    function renderLeft(state) {
      const saved = record.load();
      const canShow = Boolean(state.jobId || (saved && saved.jobId));
      const idle = state.phase === "idle" || state.phase === "left";
      show("last", idle && canShow);
      show("left", state.phase === "left");
      show("unsure", state.phase === "idle" && Boolean(saved) && !canShow);
    }

    /** Some products give the panel a few hundred pixels: what is new must not appear below them unseen. */
    function bringIntoView(state) {
      const now = { starting: "working", running: "working", error: "problem", ended: "answer" }[state.phase];
      if (now && now !== own.onShow) {
        document.documentElement.scrollTop = el(now).offsetTop - 8;
      }
      own.onShow = now;
    }

    function render(state) {
      renderBusy(state);
      renderProblem(state);
      renderAnswer(state);
      renderLeft(state);
      bringIntoView(state);
    }

    function updateForm() {
      const ready = Boolean(el("question").value.trim());
      el("ask").classList.toggle("primary", ready);
    }

    async function ask() {
      const question = el("question").value.trim();
      show("missing", !question);
      if (!question) {
        el("question").focus();
        return;
      }
      el("ask").disabled = true;
      let ticket = null;
      try {
        ticket = el("include").checked ? await host.loadTicket() : null;
        show("no-ticket", false);
      } catch {
        el("ask").disabled = false;
        show("no-ticket", true);
        return;
      }
      own.input = { question, ticket, docsUrl: host.docsUrl, words: host.words };
      await runner.start(own.input);
    }

    function showLast() {
      const saved = record.load();
      const jobId = runner.getState().jobId || (saved && saved.jobId);
      if (jobId) {
        return runner.resume(jobId, saved ? saved.startedAt : Date.now());
      }
    }

    function again() {
      return runner.getState().again === "check" ? showLast() : runner.start(own.input);
    }

    async function copy() {
      const done = await copyText(document, own.answer);
      el("done").textContent = done ? "Copied." : "Your browser did not allow copying. Select the text and copy it.";
    }

    async function addNote() {
      el("note").disabled = true;
      el("done").textContent = "";
      const result = await host.addNote(own.answer);
      el("note").disabled = result.done;
      el("done").textContent = result.message;
    }

    function useExample(event) {
      el("question").value = event.currentTarget.dataset.question;
      el("include").checked = event.currentTarget.dataset.include === "yes";
      updateForm();
      el("question").focus();
    }

    function listen() {
      el("form").addEventListener("submit", (event) => {
        event.preventDefault();
        ask();
      });
      el("question").addEventListener("input", updateForm);
      document.querySelectorAll("[data-question]").forEach((button) => {
        button.addEventListener("click", useExample);
      });
      el("stop").addEventListener("click", runner.stop);
      el("again").addEventListener("click", again);
      el("last").addEventListener("click", showLast);
      el("copy").addEventListener("click", copy);
      el("note").addEventListener("click", addNote);
    }

    host.store.prune();
    el("question").maxLength = Task.MAX_QUESTION;
    listen();
    updateForm();
    render(runner.getState());

    return {
      runner,
      dispose() {
        root.clearInterval(own.ticking);
        runner.dispose();
      },
    };
  }

  root.AutomatioPanel = { createPanel };
})(window);
