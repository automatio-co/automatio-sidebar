/** Starts the panel. The library is missing when this page is opened outside Bitrix24. */
if (window.BX24) {
  window.BX24.init(() => window.AutomatioSidebar.start(window.AutomatioBitrix24.create(window.BX24)));
}
