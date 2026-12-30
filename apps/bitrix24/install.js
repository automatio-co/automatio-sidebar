/** Runs once, when an administrator installs the app. */
(function () {
  "use strict";

  const state = document.getElementById("state");
  const retry = document.getElementById("retry");
  if (!window.BX24) {
    state.textContent = "Open this page in Bitrix24.";
    return;
  }
  const { origin, pathname } = window.location;
  const page = `${origin}${pathname.replace(/[^/]*$/, "")}index.html`;

  function run() {
    retry.hidden = true;
    state.textContent = "One moment.";
    window.AutomatioBitrix24.install(window.BX24, page).then(
      () => {
        state.textContent = "Done. Open a lead, a deal, a contact or a company and choose the Automatio tab.";
      },
      (error) => {
        state.textContent = `Bitrix24 did not add the tab (${error.message}). An administrator has to install the app.`;
        retry.hidden = false;
      }
    );
  }

  retry.addEventListener("click", run);
  window.BX24.init(run);
})();
