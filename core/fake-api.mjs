/** A local stand-in for the Automatio task API. A real task is never started from a test. */
import http from "node:http";

const REPLIES = {
  bad_key: [401, { error: "Missing or invalid API key.", remedy: { action: "Create a new key.", url: "https://automatio.ai/integrations?tab=api-keys" } }],
  no_credits: [402, { error: "Not enough credits.", remedy: { action: "Add credits to your account." } }],
  too_many: [429, { error: "Too many requests." }],
  wrong_scope: [403, { error: "This API key does not have permission to run agents." }],
  down: [503, null],
};

export async function startFakeApi() {
  const jobs = new Map();
  const byKey = new Map();
  const calls = [];
  /** What the next calls do, one word each: a reply above, "drop" or "drop_after_start". */
  const script = { start: [], get: [] };
  const plan = { checksBeforeEnd: 1, end: { status: "completed", result: "The site runs on Shopify.\nhttps://shop.example.com/", creditsSpent: 12 } };

  function send(res, [status, body]) {
    res.writeHead(status, { "content-type": body ? "application/json" : "text/html" });
    res.end(body ? JSON.stringify(body) : "<h1>Bad gateway</h1>");
  }

  function startJob({ goal, idempotencyKey }) {
    const known = byKey.get(idempotencyKey);
    if (known && known.goal !== goal) {
      return [409, { error: "This idempotencyKey was already used for a different goal." }];
    }
    if (known) {
      return [200, { jobId: known.jobId, status: "running", idempotent: true }];
    }
    const jobId = `job-${jobs.size + 1}`;
    jobs.set(jobId, { jobId, goal, checks: 0 });
    byKey.set(idempotencyKey, { jobId, goal });
    return [202, { jobId, status: "running" }];
  }

  function readJob(jobId) {
    const job = jobs.get(jobId);
    if (!job) {
      return [404, { error: "Task not found." }];
    }
    job.checks += 1;
    const ended = job.checks > plan.checksBeforeEnd;
    return [200, { jobId, creditsSpent: 1, result: null, status: "running", ...(ended ? plan.end : {}) }];
  }

  const server = http.createServer(async (req, res) => {
    let raw = "";
    for await (const piece of req) {
      raw += piece;
    }
    const kind = req.method === "POST" ? "start" : "get";
    const body = raw ? JSON.parse(raw) : null;
    calls.push({ kind, path: req.url, body, key: req.headers.authorization });
    const order = script[kind].shift();
    if (order === "drop") {
      req.socket.destroy();
      return;
    }
    if (REPLIES[order]) {
      send(res, REPLIES[order]);
      return;
    }
    const reply = kind === "start" ? startJob(body) : readJob(req.url.split("/").pop());
    if (order === "drop_after_start") {
      req.socket.destroy();
      return;
    }
    send(res, reply);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}/api/v1/agent`;

  async function request(kind, { body, jobId }) {
    try {
      const response = await fetch(kind === "start" ? url : `${url}/${jobId}`, {
        method: kind === "start" ? "POST" : "GET",
        headers: { "content-type": "application/json", authorization: "Bearer fake" },
        body: body && JSON.stringify(body),
      });
      return { status: response.status, body: await response.json().catch(() => null) };
    } catch {
      return { status: 0, body: null };
    }
  }

  return {
    url,
    jobs,
    calls,
    script,
    plan,
    request,
    close: () => new Promise((resolve) => {
      server.closeAllConnections();
      server.close(resolve);
    }),
  };
}
