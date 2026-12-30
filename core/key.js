/**
 * The Automatio API key and the calls that use it. The key is typed into this panel and stays in this
 * browser, in the storage this panel has inside this one product. It is sent to Automatio only.
 */
(function (root) {
  "use strict";

  const API = "https://automatio.ai/api/v1";
  const NAME = "automatio:key";
  const TIMEOUT = 30000;

  /** A browser may refuse storage to a panel. The key then lasts until the page is closed. */
  function createVault(storage) {
    let inMemory = "";
    return {
      load() {
        try {
          return storage().getItem(NAME) || inMemory;
        } catch {
          return inMemory;
        }
      },
      save(key) {
        inMemory = key;
        try {
          if (key) {
            storage().setItem(NAME, key);
          } else {
            storage().removeItem(NAME);
          }
        } catch {
          // Kept in memory only.
        }
      },
    };
  }

  /** Every answer in one form. Status 0 means that no answer came back. */
  async function call(address, key, body) {
    try {
      const response = await root.fetch(address, {
        method: body ? "POST" : "GET",
        headers: { Authorization: `Bearer ${key}`, ...(body && { "Content-Type": "application/json" }) },
        body: body && JSON.stringify(body),
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: root.AbortSignal.timeout(TIMEOUT),
      });
      return { status: response.status, body: await response.json().catch(() => null) };
    } catch {
      return { status: 0, body: null };
    }
  }

  function createRequest(getKey, api = API) {
    return (kind, { body, jobId }) =>
      kind === "start"
        ? call(`${api}/agent`, getKey(), body)
        : call(`${api}/agent/${encodeURIComponent(jobId)}`, getKey());
  }

  /** Free. Answers "" when the key can run tasks, or else what to do about it. */
  async function checkKey(key, api = API) {
    if (!/^[\x21-\x7e]+$/.test(key)) {
      return "Paste the whole key. It starts with aut_.";
    }
    const { status, body } = await call(`${api}/me`, key);
    if (status === 401 || status === 403) {
      return "Automatio did not accept this key.";
    }
    if (status !== 200 || !body) {
      return "Automatio could not be reached. Try again.";
    }
    const agent = body.capabilities && body.capabilities.agent;
    return agent && agent.granted === false ? "This key cannot run tasks. Tick \"Agent runs\" on the key." : "";
  }

  root.AutomatioKey = { API, createVault, createRequest, checkKey };
})(window);
