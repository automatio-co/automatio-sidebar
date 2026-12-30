/**
 * One question that Automatio really answered, on 30 December 2026. It lets somebody try the panel, the message
 * box included, before they have an API key. Nothing is sent anywhere.
 */
(function (root) {
  "use strict";

  const QUESTION = "A customer asks: may I take a 27,000 mAh (99.9 Wh) power bank in my hand luggage on a flight in the EU, and may I charge my phone with it on board?";
  const ANSWER = "Yes in hand luggage: EU guidance allows power banks up to 100 Wh in carry-on without airline approval, never in checked baggage; 99.9 Wh qualifies (keep terminals protected from short circuits). Charging a phone on board: EASA advises power banks should not be connected to devices during flight, and Lufthansa Group bans using them onboard from 15 Jan 2026, so advise checking the specific airline's policy and using seat power instead. Sources: https://www.easa.europa.eu/en/downloads/20990/en and https://business.lufthansagroup.com/hu/en/program/experts/news/power-banks-on-board--updated-regulations-from-january-2026";

  function request(kind) {
    return Promise.resolve(
      kind === "start"
        ? { status: 202, body: { jobId: "example", status: "running" } }
        : { status: 200, body: { jobId: "example", status: "completed", creditsSpent: 82, result: ANSWER } }
    );
  }

  /** Lasts as long as the page, so an example is never offered later as somebody's last task. */
  function storage() {
    const kept = new Map();
    return {
      get length() {
        return kept.size;
      },
      key: (index) => [...kept.keys()][index] ?? null,
      getItem: (name) => kept.get(name) ?? null,
      setItem: (name, value) => kept.set(name, value),
      removeItem: (name) => kept.delete(name),
    };
  }

  root.AutomatioExample = { QUESTION, request, storage };
})(window);
