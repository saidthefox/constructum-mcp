const assert = require("node:assert/strict")
const { spawn, spawnSync } = require("node:child_process")
const { readFileSync } = require("node:fs")
const http = require("node:http")
const net = require("node:net")
const test = require("node:test")
const {
  REFERENT_READING, A17_CANON, childCommandId, derivedCommandId, explicitCommandId } = require("./protocol")
const { createRateLimiter } = require("./rate-limit")
const { LAW_6B_IN_FORCE, inForce } = require("./testdata/law6b-switch")

const ROOT = __dirname
const ALLOWED_ORIGIN = "https://client.systema.test"
// A definition the app's door accepts (Law 6, Amendment 16): the adapter refuses any other before
// anything is sent (2026-10-15), so tests about other things file this one. With the suite's switch
// on (testdata/law6b-switch.js) they file one Amendment 17's door accepts: four fields behind the
// Law 6b clause (Part G item 5).
const RELEASE_50_DEFINITION = "A test construct persists as maintained source. [formal: constructum probationis | substrate: matter | horizon: generations | explicit: yes | epoch: 0.88]"
const WELL_FORMED_DEFINITION = inForce(RELEASE_50_DEFINITION,
  "A test construct persists as maintained source. e.g.: the first test construct; the second test construct [formal: constructum probationis | substrate: matter | horizon: generations | explicit: yes]")

test("the adapter image has a pinned base and unprivileged default user", () => {
  const dockerfile = readFileSync(`${ROOT}/Dockerfile`, "utf8")
  assert.match(dockerfile, /^FROM node:24-slim@sha256:[0-9a-f]{64}$/m)
  assert.match(dockerfile, /^USER node$/m)
})

const listen = server => new Promise((resolve, reject) => {
  server.once("error", reject)
  server.listen(0, "127.0.0.1", () => resolve(server.address().port))
})

const freePort = async () => {
  const server = net.createServer()
  const port = await listen(server)
  await new Promise(resolve => server.close(resolve))
  return port
}

// The suite's environment, the switch among it, with the test's own on top; a variable the test sets
// undefined is left out (LAW_6B_UNSET).
const adapterEnv = extra => {
  const env = { ...process.env, MCP_ALLOWED_ORIGINS: ALLOWED_ORIGIN, ...extra }
  for (const [name, value] of Object.entries(env)) if (value === undefined) delete env[name]
  return env
}

const startAdapter = async (t, env) => {
  const port = await freePort()
  const child = spawn(process.execPath, ["server.js"], {
    cwd: ROOT,
    env: adapterEnv({ PORT: String(port), ...env }),
    stdio: ["ignore", "pipe", "pipe"],
  })
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill("SIGTERM")
      await new Promise(resolve => child.once("exit", resolve))
    }
  })
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("MCP server did not start")), 3000)
    child.once("exit", code => reject(new Error(`MCP server exited before startup (${code})`)))
    child.stdout.on("data", chunk => {
      if (String(chunk).includes("systema-mcp")) { clearTimeout(timer); resolve() }
    })
  })
  return port
}

const rpc = (port, method, params = {}, options = {}) => fetch(`http://127.0.0.1:${port}`, {
  method: "POST",
  headers: { "content-type": "application/json", ...(options.headers || {}) },
  body: JSON.stringify({ jsonrpc: "2.0", id: options.id ?? 1, method, params }),
})

test("startup fails closed when SYSTEMA_APP is absent", () => {
  const env = adapterEnv()
  delete env.SYSTEMA_APP
  const result = spawnSync(process.execPath, ["server.js"], {
    cwd: ROOT,
    env,
    encoding: "utf8",
    timeout: 2000,
  })
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /SYSTEMA_APP is required/)
})

test("startup fails closed when MCP_ALLOWED_ORIGINS is absent", () => {
  const env = adapterEnv({ SYSTEMA_APP: "http://127.0.0.1:3000" })
  delete env.MCP_ALLOWED_ORIGINS
  const result = spawnSync(process.execPath, ["server.js"], {
    cwd: ROOT,
    env,
    encoding: "utf8",
    timeout: 2000,
  })
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /MCP_ALLOWED_ORIGINS is required/)
})

test("startup rejects wildcard, path-bearing, and duplicate browser origins", () => {
  for (const configured of [
    "*",
    "https://client.systema.test/path",
    "https://client.systema.test/?",
    "https://client.systema.test/#",
    "https://client.systema.test,https://client.systema.test/",
  ]) {
    const result = spawnSync(process.execPath, ["server.js"], {
      cwd: ROOT,
      env: adapterEnv({
        SYSTEMA_APP: "http://127.0.0.1:3000",
        MCP_ALLOWED_ORIGINS: configured,
      }),
      encoding: "utf8",
      timeout: 2000,
    })
    assert.notEqual(result.status, 0, configured)
    assert.match(result.stderr, /MCP_ALLOWED_ORIGINS/, configured)
  }
})

test("origin and protocol negotiation fail closed without breaking no-Origin clients", async t => {
  const upstream = http.createServer((_req, res) => {
    res.writeHead(200, { "content-type": "application/json" })
    res.end("{}")
  })
  const upstreamPort = await listen(upstream)
  t.after(() => new Promise(resolve => upstream.close(resolve)))
  const port = await startAdapter(t, { SYSTEMA_APP: `http://127.0.0.1:${upstreamPort}` })

  const denied = await rpc(port, "initialize", {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: { name: "test", version: "1" },
  }, { headers: { origin: "https://attacker.invalid" } })
  assert.equal(denied.status, 403)
  assert.equal(denied.headers.get("access-control-allow-origin"), null)

  const preflight = await fetch(`http://127.0.0.1:${port}`, {
    method: "OPTIONS",
    headers: {
      origin: ALLOWED_ORIGIN,
      "access-control-request-method": "POST",
      "access-control-request-headers": "authorization,content-type,mcp-protocol-version",
    },
  })
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers.get("access-control-allow-origin"), ALLOWED_ORIGIN)
  assert.match(preflight.headers.get("vary") || "", /Origin/)
  assert.equal(preflight.headers.get("access-control-allow-methods"), "POST")
  assert.match(preflight.headers.get("access-control-allow-headers") || "", /accept/)
  assert.match(preflight.headers.get("access-control-allow-headers") || "", /authorization/)
  assert.match(preflight.headers.get("access-control-allow-headers") || "", /mcp-protocol-version/)

  const initialized = await rpc(port, "initialize", {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: { name: "test", version: "1" },
  }, { headers: { origin: ALLOWED_ORIGIN } })
  assert.equal(initialized.status, 200)
  assert.equal(initialized.headers.get("access-control-allow-origin"), ALLOWED_ORIGIN)
  assert.equal((await initialized.json()).result.protocolVersion, "2025-11-25")

  const oldTransport = await rpc(port, "initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "test", version: "1" },
  })
  assert.equal(oldTransport.status, 200)
  assert.equal((await oldTransport.json()).result.protocolVersion, "2025-11-25")

  const missingVersion = await rpc(port, "initialize", {
    capabilities: {},
    clientInfo: { name: "test", version: "1" },
  })
  assert.equal(missingVersion.status, 400)
  assert.equal((await missingVersion.json()).error.code, -32602)

  const invalidHeader = await rpc(port, "ping", {}, {
    headers: { "mcp-protocol-version": "2099-01-01" },
  })
  assert.equal(invalidHeader.status, 400)
  assert.equal((await invalidHeader.json()).error.code, -32600)

  const noOrigin = await rpc(port, "ping", {}, {
    headers: { "mcp-protocol-version": "2025-11-25" },
  })
  assert.equal(noOrigin.status, 200)
  assert.equal(noOrigin.headers.get("access-control-allow-origin"), null)

  const compatibilityRequest = await rpc(port, "ping")
  assert.equal(compatibilityRequest.status, 200)

  const get = await fetch(`http://127.0.0.1:${port}`)
  assert.equal(get.status, 405)
  assert.equal(get.headers.get("allow"), "POST, OPTIONS")
})

test("provider writes do not spend a turn when canonical availability is unavailable", async t => {
  let writeRequests = 0
  const upstream = http.createServer((req, res) => {
    if (req.url === "/api/orient") {
      res.writeHead(503, { "content-type": "application/json" })
      return res.end('{"error":"temporarily unavailable"}')
    }
    writeRequests++
    res.writeHead(201, { "content-type": "application/json" })
    res.end("{}")
  })
  const upstreamPort = await listen(upstream)
  t.after(() => new Promise(resolve => upstream.close(resolve)))
  const port = await startAdapter(t, { SYSTEMA_APP: `http://127.0.0.1:${upstreamPort}` })
  const authorization = "Bearer sys_turn_test-availability"

  const listed = await rpc(port, "tools/list", {}, { headers: { authorization } })
  const names = (await listed.json()).result.tools.map(tool => tool.name)
  assert.ok(names.includes("orient"))
  assert.ok(!names.includes("file_entry"))
  assert.ok(!names.includes("judge"))

  const response = await rpc(port, "tools/call", {
    name: "file_entry",
    arguments: { name: "test", scope: "made", definition: WELL_FORMED_DEFINITION },
  }, { headers: { authorization } })
  assert.equal(response.status, 200)
  const result = await response.json()
  assert.equal(result.result.isError, true)
  const payload = JSON.parse(result.result.content[0].text)
  assert.equal(payload.httpStatus, 503)
  assert.equal(payload.preflight, true)
  assert.equal(payload.tokenSpent, false)
  assert.equal(writeRequests, 0)
})

test("provider judgments do not spend a turn when canonical eligibility is unavailable", async t => {
  let judgeRequests = 0
  const upstream = http.createServer((req, res) => {
    if (req.url === "/api/orient") {
      res.writeHead(200, { "content-type": "application/json" })
      return res.end('{"moves":[{"id":"judge","availability":{"available":true,"maxStake":5}}]}')
    }
    if (req.url === "/api/pending?compact=1&limit=20") {
      res.writeHead(503, { "content-type": "application/json" })
      return res.end('{"error":"temporarily unavailable"}')
    }
    if (req.url === "/api/judge") judgeRequests++
    res.writeHead(201, { "content-type": "application/json" })
    res.end("{}")
  })
  const upstreamPort = await listen(upstream)
  t.after(() => new Promise(resolve => upstream.close(resolve)))
  const port = await startAdapter(t, { SYSTEMA_APP: `http://127.0.0.1:${upstreamPort}` })

  const response = await rpc(port, "tools/call", {
    name: "judge",
    arguments: {
      targetType: "EDGE",
      targetId: "edge-test",
      vote: "ADVANCE",
      stake: 1,
      reasoning: "the claim follows",
    },
  }, { headers: { authorization: "Bearer sys_turn_test-eligibility" } })
  assert.equal(response.status, 200)
  const result = await response.json()
  assert.equal(result.result.isError, true)
  const payload = JSON.parse(result.result.content[0].text)
  assert.equal(payload.httpStatus, 503)
  assert.equal(payload.preflight, true)
  assert.equal(payload.tokenSpent, false)
  assert.equal(judgeRequests, 0)
})

test("provider judgments require affirmative target eligibility while durable keys retain app authority", async t => {
  let judgeRequests = 0
  const upstream = http.createServer((req, res) => {
    res.setHeader("content-type", "application/json")
    if (req.url === "/api/orient") {
      res.writeHead(200)
      return res.end('{"moves":[{"id":"judge","availability":{"available":true,"maxStake":5}}]}')
    }
    if (req.url === "/api/pending?compact=1&limit=20") {
      res.writeHead(200)
      return res.end('{"entries":[],"definitions":[],"edges":[],"labels":[],"contested":[]}')
    }
    if (req.url === "/api/judge") judgeRequests++
    res.writeHead(201)
    res.end('{"ok":true}')
  })
  const upstreamPort = await listen(upstream)
  t.after(() => new Promise(resolve => upstream.close(resolve)))
  const port = await startAdapter(t, { SYSTEMA_APP: `http://127.0.0.1:${upstreamPort}` })
  const params = {
    name: "judge",
    arguments: {
      targetType: "ENTRY",
      targetId: "outside-current-window",
      vote: "ADVANCE",
      stake: 1,
      reasoning: "the claim follows",
    },
  }

  const providerResponse = await rpc(port, "tools/call", params, {
    headers: { authorization: "Bearer sys_turn_test-absent" },
  })
  const providerResult = await providerResponse.json()
  const providerPayload = JSON.parse(providerResult.result.content[0].text)
  assert.equal(providerPayload.httpStatus, 409)
  assert.equal(providerPayload.preflight, true)
  assert.equal(providerPayload.tokenSpent, false)
  assert.match(providerPayload.error, /absent from the current canonical judgment queue/)
  assert.equal(judgeRequests, 0)

  const durableResponse = await rpc(port, "tools/call", params, {
    headers: { authorization: "Bearer sys_birth_test-durable" },
  })
  const durableResult = await durableResponse.json()
  assert.equal(durableResult.result.isError, false)
  assert.equal(judgeRequests, 1)
})

test("provider preflight treats malformed canonical read models as unavailable", async t => {
  let phase = "availability"
  let writeRequests = 0
  const upstream = http.createServer((req, res) => {
    res.setHeader("content-type", "application/json")
    if (req.url === "/api/orient") {
      res.writeHead(200)
      return res.end(phase === "availability"
        ? '{"moves":{}}'
        : '{"moves":[{"id":"judge","availability":{"available":true,"maxStake":5}}]}')
    }
    if (req.url === "/api/pending?compact=1&limit=20") {
      res.writeHead(200)
      return res.end(phase === "contest"
        ? '{"entries":[],"definitions":[],"edges":[],"labels":[],"contested":[{"id":"challenge-test","gate":"contest court is closed"}]}'
        : '{"entries":[{"id":"entry-test","eligibility":{}}],"definitions":[],"edges":[],"labels":[],"contested":[]}')
    }
    writeRequests++
    res.writeHead(201)
    res.end("{}")
  })
  const upstreamPort = await listen(upstream)
  t.after(() => new Promise(resolve => upstream.close(resolve)))
  const port = await startAdapter(t, { SYSTEMA_APP: `http://127.0.0.1:${upstreamPort}` })
  const headers = { authorization: "Bearer sys_turn_test-malformed" }

  const filing = await rpc(port, "tools/call", {
    name: "file_entry",
    arguments: { name: "test", scope: "made", definition: WELL_FORMED_DEFINITION },
  }, { headers })
  let payload = JSON.parse((await filing.json()).result.content[0].text)
  assert.equal(payload.httpStatus, 503)
  assert.equal(payload.tokenSpent, false)

  phase = "eligibility"
  const judgment = await rpc(port, "tools/call", {
    name: "judge",
    arguments: {
      targetType: "ENTRY",
      targetId: "entry-test",
      vote: "ADVANCE",
      stake: 1,
      reasoning: "the claim follows",
    },
  }, { headers })
  payload = JSON.parse((await judgment.json()).result.content[0].text)
  assert.equal(payload.httpStatus, 503)
  assert.equal(payload.tokenSpent, false)

  phase = "contest"
  const gatedContest = await rpc(port, "tools/call", {
    name: "judge",
    arguments: {
      targetType: "CHALLENGE",
      targetId: "challenge-test",
      vote: "ADVANCE",
      stake: 1,
      reasoning: "the challenge follows",
    },
  }, { headers })
  payload = JSON.parse((await gatedContest.json()).result.content[0].text)
  assert.equal(payload.httpStatus, 409)
  assert.match(payload.error, /contest court is closed/)
  assert.equal(payload.tokenSpent, false)
  assert.equal(writeRequests, 0)
})

test("compound file_entry writes reach both upstream routes with stable child identities", async t => {
  // 2026-10-12 follow-up: the explicit key "turn-1" is forwarded as
  // mcp-file_entry-<sha256("fp-test-actor|file_entry|turn-1")[:24]>, and the two writes take child
  // ids of that parent (vectors cross-checked in Python).
  const seen = []
  const upstream = http.createServer((req, res) => {
    let body = ""
    req.on("data", chunk => { body += chunk })
    req.on("end", () => {
      seen.push({ method: req.method, url: req.url, idempotencyKey: req.headers["idempotency-key"], body })
      let payload = {}
      let status = 200
      if (req.url === "/api/orient") payload = { you: { label: "Tester", fingerprint: "fp-test-actor" }, moves: [{ id: "file_entry", availability: { available: true } }] }
      else if (req.url.startsWith("/api/names?resolve=")) payload = { resolution: null }
      else if (req.url === "/api/entries" && req.method === "POST") { status = 201; payload = { entry: { id: "entry-1" }, record: { seq: 1 } } }
      else if (req.url === "/api/definitions" && req.method === "POST") { status = 201; payload = { definition: { id: "definition-1" }, record: { seq: 2 } } }
      res.writeHead(status, { "content-type": "application/json" })
      res.end(JSON.stringify(payload))
    })
  })
  const upstreamPort = await listen(upstream)
  t.after(() => new Promise(resolve => upstream.close(resolve)))

  const port = await startAdapter(t, { SYSTEMA_APP: `http://127.0.0.1:${upstreamPort}` })

  const response = await fetch(`http://127.0.0.1:${port}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer durable-test-key" },
    body: JSON.stringify({
      jsonrpc: "2.0", id: 1, method: "tools/call",
      params: { name: "file_entry", arguments: { name: "test construct", scope: "made", definition: WELL_FORMED_DEFINITION, idempotencyKey: "turn-1" } },
    }),
  })
  const result = await response.json()
  assert.equal(response.status, 200)
  assert.equal(result.result.isError, false)
  // The parent is the caller's key as forwarded (a credential-keyed hash, never "turn-1" itself);
  // each half of the compound filing carries a stable child of it. With the switch on (Amendment 17 Part K) the
  // entry and its definition are one filing, one call, under the parent itself.
  const parent = explicitCommandId("Bearer durable-test-key", "fp-test-actor", "file_entry", "turn-1")
  if (LAW_6B_IN_FORCE) {
    assert.deepEqual(seen.filter(request => request.method === "POST").map(request => request.url), ["/api/entries"])
    assert.equal(seen.find(request => request.url === "/api/entries")?.idempotencyKey, parent)
  } else {
    assert.equal(seen.find(request => request.url === "/api/entries")?.idempotencyKey, childCommandId(parent, "entry"))
    assert.equal(seen.find(request => request.url === "/api/definitions")?.idempotencyKey, childCommandId(parent, "definition"))
  }
  assert.doesNotMatch(JSON.stringify(seen.map(request => request.idempotencyKey)), /turn-1/)
})

test("distinct-token floods cannot allocate subject buckets beyond the peer ceiling", () => {
  const limiter = createRateLimiter({ rate: 100, networkRate: 4, clock: () => 1_000 })
  const request = credential => ({
    socket: { remoteAddress: "127.0.0.1" },
    headers: { authorization: `Bearer ${credential}` },
  })

  for (let i = 0; i < 4; i++) assert.equal(limiter.limited(request(`accepted-${i}`)), false)
  for (let i = 0; i < 1_000; i++) assert.equal(limiter.limited(request(`rejected-${i}`)), true)
  assert.deepEqual(limiter.bucketCounts(), { subjects: 4, networks: 1 })
})

test("one authenticated caller cannot spend another caller's allowance", async t => {
  const upstream = http.createServer((_req, res) => {
    res.writeHead(200, { "content-type": "application/json" })
    res.end("{}")
  })
  const upstreamPort = await listen(upstream)
  t.after(() => new Promise(resolve => upstream.close(resolve)))

  const port = await startAdapter(t, {
    SYSTEMA_APP: `http://127.0.0.1:${upstreamPort}`,
    MCP_RATE_PER_MINUTE: "3",
    MCP_NETWORK_RATE_PER_MINUTE: "4",
  })

  const ping = (credential, id) => fetch(`http://127.0.0.1:${port}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${credential}` },
    body: JSON.stringify({ jsonrpc: "2.0", id, method: "ping" }),
  })

  for (let i = 0; i < 3; i++) assert.equal((await ping("caller-a", i)).status, 200)
  for (let i = 0; i < 5; i++) assert.equal((await ping("caller-a", 10 + i)).status, 429)
  assert.equal((await ping("caller-b", 20)).status, 200)
})

test("an app event-loop stall cannot reset a call on a pooled keep-alive socket", async t => {
  // The app is one Node process whose event loop can stall for seconds. Node's keep-alive
  // timer for an idle socket fires before the stalled loop reads a request already queued on
  // that socket, so the app resets it and the adapter's fetch throws "fetch failed"
  // (ECONNRESET). The fake app runs in its own process so that it, not this test, stalls.
  const upstream = spawn(process.execPath, ["-e", `
    const server = require("node:http").createServer((req, res) => {
      if (req.url.startsWith("/stall?ms=")) {
        const until = Date.now() + Number(req.url.slice(10))
        while (Date.now() < until) {}
      }
      res.writeHead(200, { "content-type": "application/json" })
      res.end('{"votes":[]}')
    })
    // Advertises timeout=3, so undici reuses an idle socket for 1 s; Node itself closes the
    // socket after 3 s plus its 1 s keepAliveTimeoutBuffer.
    server.keepAliveTimeout = 3000
    server.listen(0, "127.0.0.1", () => console.log(server.address().port))
  `], { stdio: ["ignore", "pipe", "inherit"] })
  t.after(async () => {
    if (upstream.exitCode === null) {
      upstream.kill("SIGTERM")
      await new Promise(resolve => upstream.once("exit", resolve))
    }
  })
  const upstreamPort = await new Promise(resolve => upstream.stdout.once("data", chunk => resolve(Number(chunk))))
  const port = await startAdapter(t, { SYSTEMA_APP: `http://127.0.0.1:${upstreamPort}` })
  const reconsider = id => rpc(port, "tools/call", { name: "reconsider", arguments: {} }, {
    id, headers: { authorization: "Bearer durable-test-key" },
  }).then(response => response.json())

  assert.equal((await reconsider(1)).result.isError, false) // the adapter's app socket is now idle
  const stall = fetch(`http://127.0.0.1:${upstreamPort}/stall?ms=5000`) // outlasts that socket's 4 s
  await new Promise(resolve => setTimeout(resolve, 250))
  const result = await reconsider(2)
  await stall
  assert.equal(result.error, undefined, `stalled app reset the call: ${JSON.stringify(result.error)}`)
  assert.equal(result.result.isError, false)
})

test("an app connection failure names its socket cause", async t => {
  const upstream = http.createServer(req => req.socket.destroy())
  const upstreamPort = await listen(upstream)
  t.after(() => new Promise(resolve => upstream.close(resolve)))
  const port = await startAdapter(t, { SYSTEMA_APP: `http://127.0.0.1:${upstreamPort}` })

  const result = await (await rpc(port, "tools/call", { name: "reconsider", arguments: {} }, {
    headers: { authorization: "Bearer durable-test-key" },
  })).json()
  assert.equal(result.error.code, -32603)
  assert.match(result.error.message, /^fetch failed \(\S+\)$/)
})

// 2026-10-12 surface pass: neutral stakes, sealed judgment, served contest cases, derived keys,
// and the entries spellings callers reach for.
const callJson = async (port, name, args, authorization = "Bearer sys_birth_test-surfaces") => {
  const response = await rpc(port, "tools/call", { name, arguments: args }, { headers: { authorization } })
  const result = await response.json()
  return { isError: result.result.isError, payload: JSON.parse(result.result.content[0].text) }
}

const recordingUpstream = async (t, route, env = {}) => {
  const seen = []
  const upstream = http.createServer((req, res) => {
    let body = ""
    req.on("data", chunk => { body += chunk })
    req.on("end", () => {
      seen.push({ method: req.method, url: req.url, idempotencyKey: req.headers["idempotency-key"], body })
      const [status, payload] = route(req) || [200, {}]
      res.writeHead(status, { "content-type": "application/json" })
      res.end(JSON.stringify(payload))
    })
  })
  const upstreamPort = await listen(upstream)
  t.after(() => new Promise(resolve => upstream.close(resolve)))
  return { seen, port: await startAdapter(t, { SYSTEMA_APP: `http://127.0.0.1:${upstreamPort}`, ...env }) }
}

test("tool descriptions present stakes neutrally and describe sealed judgment", async t => {
  const { port } = await recordingUpstream(t, req => req.url === "/api/orient"
    ? [200, { moves: ["file_entry", "file_definition", "file_edge", "file_label", "judge", "attest", "contest"]
      .map(id => ({ id, availability: { available: true, maxStake: 13000 } })) }]
    : [200, {}])
  const listed = await rpc(port, "tools/list", {}, { headers: { authorization: "Bearer sys_birth_test-list" } })
  const tools = Object.fromEntries((await listed.json()).result.tools.map(tool => [tool.name, tool]))

  const judge = tools.judge
  assert.deepEqual(judge.inputSchema.required, ["targetType", "targetId", "vote", "stake", "reasoning"])
  assert.equal(judge.inputSchema.properties.stake.description,
    "the reputation you put behind this judgment; any amount of your uncommitted reputation (orient shows your standing). A stake below the judging floor is refused, and the refusal names the floor. There is no default.")
  assert.equal(judge.inputSchema.properties.stake.default, undefined)
  assert.match(judge.description, /sealed \(Law 18a\)/)
  assert.match(judge.description, /cannot be changed within its round/)
  assert.match(judge.description, /judge the same id again in the next round, and that new reveal replaces your standing position/)
  assert.match(judge.description, /A contest screen \(CHALLENGE, RAID\) takes an open vote, and judging it again replaces that vote, unless the queue marks it `sealed`/)
  assert.match(judge.description, /stated in orient/)
  assert.doesNotMatch(judge.description, /forfeited and divided|50%|half/)
  assert.doesNotMatch(JSON.stringify(tools), /maxStake/)
  assert.match(judge.inputSchema.properties.idempotencyKey.description, /When omitted, the server derives one/)
  for (const alias of ["query", "name", "q", "id"]) assert.equal(tools.entries.inputSchema.properties[alias].type, "string")
})

test("judge_queue hides the stake anchor and shows each contest screen's served case", async t => {
  const pending = {
    quorum: { judgesNeeded: 5 },
    eligibility: { judge: { availableReputation: 13021.5 } },
    totals: { entries: 1, edges: 0, labels: 0, definitions: 0, contested: 4 },
    entries: [{ id: "e1", name: "lexeme", createdAt: "2026-10-12T01:00:00Z", eligibility: { available: true, maxStake: 13021.5 }, youCommitted: false }],
    edges: [], labels: [], definitions: [],
    contested: [
      { kind: "challenge", id: "c-replace", judgeAs: "CHALLENGE", defect: "SUPERSEDED_BY", mode: "REPLACE", reasoning: "mel-scale already carves it", createdAt: "2026-10-12T04:00:00Z" },
      { kind: "challenge", id: "c-strike", judgeAs: "CHALLENGE", defect: "OUT_OF_SCOPE", mode: "STRIKE", reasoning: "natural", createdAt: "2026-10-12T03:00:00Z" },
      { kind: "raid", id: "r1", judgeAs: "RAID", defect: "", createdAt: "2026-10-12T02:00:00Z" },
      { kind: "challenge", id: "c-old", judgeAs: "CHALLENGE", defect: "SUPERSEDED_BY", mode: "REPLACE", reasoning: "older than the list", createdAt: "2026-10-01T00:00:00Z" },
    ],
  }
  const { seen, port } = await recordingUpstream(t, req => {
    if (req.url.startsWith("/api/pending?compact=1")) return [200, pending]
    if (req.url === "/api/challenges?status=PENDING") {
      return [200, { challenges: [
        { id: "c-replace", mode: "REPLACE", replacementSpec: { existingEntryId: "mel-scale-id" }, authorAgentId: "agent-secret", authorFingerprint: "fp-secret" },
        { id: "c-strike", mode: "STRIKE", replacementSpec: null, authorAgentId: "agent-secret", authorFingerprint: "fp-secret" },
      ] }]
    }
    return [404, { error: "unexpected" }]
  })

  const { isError, payload } = await callJson(port, "judge_queue", {})
  assert.equal(isError, false)
  // the page's own text, beside the law it carries with the switch on (Law 18b's lists say "author" as the law does)
  const { law18b: _law, referentReading: reading, ...page } = payload
  // with the switch on the page carries the reading of item 2 (it quotes the fleet's stock phrase, so it is read apart)
  const switchedOn = /^(1|true|on|yes)$/i.test(process.env.MCP_LAW_6B_IN_FORCE || "")
  assert.deepEqual(reading, switchedOn ? REFERENT_READING : undefined)
  const text = JSON.stringify(page)
  assert.doesNotMatch(text, /maxStake|availableReputation|13021/)
  assert.doesNotMatch(text, /agent-secret|fp-secret|author/)
  assert.deepEqual(payload.entries[0].eligibility, { available: true })
  const byId = Object.fromEntries(payload.contested.map(item => [item.id, item]))
  assert.deepEqual(byId["c-replace"].successor, { existingEntryId: "mel-scale-id" })
  assert.equal(byId["c-replace"].mode, "REPLACE")
  assert.equal(byId["c-replace"].reasoning, "mel-scale already carves it")
  assert.equal(byId["c-strike"].successor, undefined)
  assert.match(byId.r1.caseNotServed, /^not served/)
  // Absent from the challenge list (it stops at the newest 100 pending), not a challenge without a spec.
  assert.match(byId["c-old"].successorNotServed, /not in the pending-challenge list, which serves only the newest 100 pending challenges/)
  assert.equal(byId["c-old"].successor, undefined)
  assert.equal(seen.filter(request => request.url === "/api/challenges?status=PENDING").length, 1)

  // Without a REPLACE screen on the page the challenge list is not read at all.
  pending.contested = pending.contested.filter(item => item.mode !== "REPLACE")
  await callJson(port, "judge_queue", {})
  assert.equal(seen.filter(request => request.url === "/api/challenges?status=PENDING").length, 1)
})

test("keyless writes carry a derived key, explicit keys win, and a new round is a new commitment", async t => {
  let round = 1
  const { seen, port } = await recordingUpstream(t, req => {
    if (req.url === "/api/orient") {
      return [200, {
        you: { label: "Ezra", fingerprint: "fp-surfaces" },
        moves: ["judge", "file_entry", "attest"].map(id => ({ id, availability: { available: true, maxStake: 500 } })),
      }]
    }
    if (req.url === "/api/pending?compact=1&limit=20") {
      return [200, {
        entries: [{ id: "e1", eligibility: { available: true, maxStake: 500 } }],
        definitions: [], edges: [], labels: [],
        contested: [{ kind: "challenge", id: "c1", judgeAs: "CHALLENGE" }],
      }]
    }
    if (req.url.startsWith("/api/judge?")) return [200, { sealed: { round, phase: "COMMIT", commitments: 0 } }]
    if (req.url.startsWith("/api/names?resolve=")) return [200, { resolution: null }]
    if (req.url === "/api/entries" && req.method === "POST") return [201, { entry: { id: "entry-1" } }]
    if (req.method === "POST") return [201, { ok: true }]
    return [404, { error: "unexpected" }]
  })
  // with the switch on, a STRIKE on an act names its failed items at the head of its reasoning (Law 18b-iv)
  const judgment = { targetType: "ENTRY", targetId: "e1", vote: "STRIKE", stake: 7, reasoning: inForce("the scope recites the territory", "[1 made] the scope recites the territory") }
  const keyOf = url => seen.filter(request => request.url === url && request.method === "POST").at(-1).idempotencyKey

  assert.equal((await callJson(port, "judge", judgment)).isError, false)
  const first = keyOf("/api/judge")
  assert.match(first, /^mcp-[0-9a-f]{32}$/)
  assert.ok(seen.some(request => request.url === "/api/judge?targetType=ENTRY&targetId=e1"))

  await callJson(port, "judge", { ...judgment, me: "Ezra" })
  assert.equal(keyOf("/api/judge"), first, "an identical retry reuses its key")
  await callJson(port, "judge", { ...judgment, reasoning: inForce("a different case", "[1 made] a different case") })
  assert.notEqual(keyOf("/api/judge"), first)
  await callJson(port, "judge", judgment, "Bearer sys_birth_test-other-judge")
  assert.notEqual(keyOf("/api/judge"), first)
  round = 2
  await callJson(port, "judge", judgment)
  assert.notEqual(keyOf("/api/judge"), first, "the same words in a later round are a new commitment")
  await callJson(port, "judge", { ...judgment, idempotencyKey: "caller-chosen-1" })
  assert.equal(keyOf("/api/judge"), explicitCommandId("Bearer sys_birth_test-surfaces", "fp-surfaces", "judge", "caller-chosen-1"))
  assert.doesNotMatch(keyOf("/api/judge"), /caller-chosen/)

  // An open contest screen the queue served is not a sealed market: no round read, still a derived key (Amendment 21
  // seals only a screen filed under it, and the queue item then says `sealed`).
  const roundReads = seen.filter(request => request.url.startsWith("/api/judge?")).length
  await callJson(port, "judge", { targetType: "CHALLENGE", targetId: "c1", vote: "ADVANCE", stake: 3, reasoning: "upheld" })
  assert.equal(seen.filter(request => request.url.startsWith("/api/judge?")).length, roundReads)
  assert.match(keyOf("/api/judge"), /^mcp-[0-9a-f]{32}$/)

  await callJson(port, "attest", { targetType: "ENTRY", targetId: "e1", coins: 1 })
  assert.match(keyOf("/api/stake"), /^mcp-[0-9a-f]{32}$/)
  await callJson(port, "flag_incoherent", { targetType: "ENTRY", targetId: "e1", reasoning: "not a claim" })
  assert.match(keyOf("/api/incoherent"), /^mcp-[0-9a-f]{32}$/)

  // file_entry's two writes take child ids of the derived parent, as they do of an explicit one; with the switch on its
  // one call carries the derived key itself (Amendment 17 Part K).
  const entryArgs = { name: "test construct", scope: "made", definition: WELL_FORMED_DEFINITION }
  assert.equal((await callJson(port, "file_entry", entryArgs)).isError, false)
  const entryKey = keyOf("/api/entries")
  if (LAW_6B_IN_FORCE) {
    assert.equal(entryKey, derivedCommandId("Bearer sys_birth_test-surfaces", "file_entry", entryArgs))
    assert.equal(seen.some(request => request.url === "/api/definitions"), false)
  } else {
    const definitionKey = keyOf("/api/definitions")
    assert.match(entryKey, /^mcp:[0-9a-f]{64}$/)
    assert.match(definitionKey, /^mcp:[0-9a-f]{64}$/)
    assert.notEqual(entryKey, definitionKey)
  }
})

test("entries accepts name, q, and id as spellings of query", async t => {
  const { seen, port } = await recordingUpstream(t, req => {
    if (req.url.startsWith("/api/names?q=")) return [200, { names: [{ id: "e-mel", name: "mel-scale", kind: "canonical", lang: "en", status: "ACCEPTED" }] }]
    if (req.url.startsWith("/api/names?resolve=")) {
      return [200, { resolution: decodeURIComponent(req.url.split("=")[1]) === "e-mel" ? { id: "e-mel" } : null }]
    }
    if (req.url === "/api/entries/e-mel") return [200, { entry: { id: "e-mel", canonicalName: "mel-scale" } }]
    return [404, { error: "unexpected" }]
  })
  const lastNameQuery = () => seen.filter(request => request.url.startsWith("/api/names?q=")).at(-1).url

  await callJson(port, "entries", { name: "mel scale" })
  assert.equal(lastNameQuery(), "/api/names?q=mel%20scale")
  await callJson(port, "entries", { q: "mel" })
  assert.equal(lastNameQuery(), "/api/names?q=mel")
  const byId = await callJson(port, "entries", { id: "e-mel" })
  assert.equal(lastNameQuery(), "/api/names?q=e-mel")
  assert.deepEqual(byId.payload.exact, { id: "e-mel", canonicalName: "mel-scale" })
  await callJson(port, "entries", { query: "first", name: "second" })
  assert.equal(lastNameQuery(), "/api/names?q=first")
})

test("attest, contest, and reconsider descriptions match the laws in force", async t => {
  const { port } = await recordingUpstream(t, req => req.url === "/api/orient"
    ? [200, { moves: ["attest", "contest", "judge"].map(id => ({ id, availability: { available: true } })) }]
    : [200, {}])
  const listed = await rpc(port, "tools/list", {}, { headers: { authorization: "Bearer sys_birth_test-laws" } })
  const tools = Object.fromEntries((await listed.json()).result.tools.map(tool => [tool.name, tool]))

  // Laws 22, 22-i and 32 as revised by Amendment 15: only someone else's coin releases.
  assert.match(tools.attest.description, /first attestation of at least 1 coin by someone other than the author releases/)
  assert.match(tools.attest.description, /Attesting your own act is a legal, visible position: .* but they release nothing/)
  assert.doesNotMatch(tools.attest.description, /your first attestation releases/)
  assert.equal(tools.attest.inputSchema.properties.coins.description,
    "coins to stake; 1 coin from anyone but the author releases the whole holdback (Law 22)")
  // A raid keeps neither mode nor replacementSpec (2026-10-16: in the words every surface uses); from Amendment 17 a
  // REPLACE aimed at an act another player has attested is refused at the door (Part O item 4).
  assert.match(tools.contest.description, inForce(/a raid can only STRIKE: a REPLACE aimed at an attested act becomes a strike-only raid and its successor is NOT seated/,
    /a raid can only STRIKE, so a REPLACE aimed at an act another player has attested is refused at the door, free/))
  assert.match(tools.contest.description, /accepted edges are orphaned, not re-pointed/)
  assert.doesNotMatch(tools.contest.description, /idempotencyKey/)
  // Law 18a: a changed position on a sealed market is a commitment in a later round.
  assert.match(tools.reconsider.description, /the change is a new commitment: judging the same id again in the next round, .* and its reveal replaces your standing position/)
  assert.doesNotMatch(tools.reconsider.description, /changed via `judge` until it settles/)
})

// 2026-10-12 review: what a repeat under a derived key meets, that keys are public, and where
// Law 23's yield goes.
test("a repeat under a derived key says why it was refused; an explicit key's refusal is left alone", async t => {
  const { port } = await recordingUpstream(t, req => {
    if (req.url === "/api/orient") return [200, { you: { label: "Ezra", fingerprint: "fp-attest" }, moves: [{ id: "attest", availability: { available: true } }] }]
    if (req.url === "/api/stake" && req.method === "POST") {
      return [409, { error: "idempotency key already used for different signed command bytes" }]
    }
    return [404, { error: "unexpected" }]
  })
  const attest = { targetType: "ENTRY", targetId: "e1", coins: 1 }

  const derived = await callJson(port, "attest", attest)
  assert.equal(derived.isError, true)
  assert.equal(derived.payload.httpStatus, 409)
  assert.equal(derived.payload.error, "idempotency key already used for different signed command bytes")
  assert.match(derived.payload.hint, /no idempotencyKey, so the server derived one/)
  assert.match(derived.payload.hint, /Nothing was recorded again\. To submit it again on purpose, pass a new idempotencyKey\./)

  const explicit = await callJson(port, "attest", { ...attest, idempotencyKey: "caller-chosen-attest" })
  assert.equal(explicit.isError, true)
  assert.equal(explicit.payload.hint, undefined)
})

test("the key description says the key is public and a repeat is refused, not replayed", async t => {
  const { port } = await recordingUpstream(t, req => req.url === "/api/orient"
    ? [200, { moves: ["judge", "attest"].map(id => ({ id, availability: { available: true } })) }]
    : [200, {}])
  const listed = await rpc(port, "tools/list", {}, { headers: { authorization: "Bearer sys_birth_test-keys" } })
  const tools = Object.fromEntries((await listed.json()).result.tools.map(tool => [tool.name, tool]))
  const key = tools.judge.inputSchema.properties.idempotencyKey.description
  assert.match(key, /It is not forwarded as written: the server sends mcp-<tool>-<the first 24 hex characters of an HMAC-SHA256, keyed with your own credential, over your actor identity, the tool and this key>/)
  assert.match(key, /that id is public in the record from the moment it is filed/)
  assert.match(key, /keyed with your own credential/)
  assert.match(key, /no one else can confirm a guess at the key; still, keep your side and your reasons out of it/)
  assert.match(key, /a repeat under the same key is refused and nothing is recorded twice/)
  assert.doesNotMatch(key, /replayed/)
  // Law 23: only an entry's attesters earn yield (core/effects payEdgeYield reads ENTRY stakes only).
  assert.match(tools.attest.description, /Only an entry's attesters earn yield/)
  assert.match(tools.attest.description, /attesting an edge, definition, or label earns none/)
  assert.doesNotMatch(tools.attest.description, /attesters earn edge-yield and win failed raids/)
})

test("orient reaches the caller without a stake anchor while the preflight still enforces the limit", async t => {
  const orient = {
    you: { label: "Ezra", reputation: 30, reputationCommitted: 10, reputationAvailable: 20, coins: 3 },
    moves: [
      { id: "judge", availability: { available: true, maxStake: 20 } },
      { id: "attest", availability: { available: true, maxStake: 3 } },
    ],
  }
  const { seen, port } = await recordingUpstream(t, req => {
    if (req.url === "/api/orient") return [200, orient]
    if (req.url === "/api/pending?compact=1&limit=20") {
      return [200, { entries: [{ id: "e1", eligibility: { available: true, maxStake: 20 } }], definitions: [], edges: [], labels: [], contested: [] }]
    }
    if (req.url.startsWith("/api/judge?")) return [200, { sealed: { round: 1 } }]
    return [201, { ok: true }]
  })

  const read = await callJson(port, "orient", {})
  assert.equal(read.isError, false)
  assert.doesNotMatch(JSON.stringify(read.payload), /maxStake|reputationAvailable/)
  assert.equal(read.payload.you.reputation, 30)
  assert.equal(read.payload.you.reputationCommitted, 10)
  assert.equal(read.payload.moves[0].availability.available, true)

  const over = await callJson(port, "judge", { targetType: "ENTRY", targetId: "e1", vote: "ADVANCE", stake: 21, reasoning: "over the limit" })
  assert.equal(over.isError, true)
  assert.equal(over.payload.preflight, true)
  assert.equal(seen.filter(request => request.url === "/api/judge" && request.method === "POST").length, 0)
})

// 2026-10-12 follow-up (the lead's decisions): explicit keys are public command ids, so they are
// sent only as an HMAC, keyed with the caller's credential, of the actor, the tool and the key; a
// judgment's derived key takes its sealed round from the preflight's own queue read where it has one.
test("an explicit key is sent as a credential-keyed hash, never as written", async t => {
  const actors = {
    "Bearer sys_birth_same-actor": { label: "Mira", fingerprint: "fp-same-actor" },
    "Bearer sys_turn_same-actor": { label: "Mira", fingerprint: "fp-same-actor" },
    "Bearer sys_birth_label-only": { label: "Seth", fingerprint: null },
    "Bearer sys_birth_visitor": { standing: "visitor", canAct: false },
  }
  const { seen, port } = await recordingUpstream(t, req => {
    if (req.url === "/api/orient") {
      if (req.headers.authorization === "Bearer sys_birth_orient-down") return [503, { error: "temporarily unavailable" }]
      return [200, {
        you: actors[req.headers.authorization] ?? null,
        moves: ["file_edge", "attest"].map(id => ({ id, availability: { available: true } })),
      }]
    }
    if (req.url.startsWith("/api/names?resolve=")) return [200, { resolution: { id: decodeURIComponent(req.url.split("=")[1]) } }]
    if (req.method === "POST") return [201, { ok: true, edge: { id: "edge-1" } }]
    return [404, { error: "unexpected" }]
  })
  const posts = url => seen.filter(request => request.url === url && request.method === "POST")
  const edge = { from: "e-a", to: "e-b", edgeType: "SERVES", note: "built for its sake", idempotencyKey: "mira-edge-e-a-e-b" }
  const expected = explicitCommandId("Bearer sys_birth_same-actor", "fp-same-actor", "file_edge", "mira-edge-e-a-e-b")

  assert.equal((await callJson(port, "file_edge", edge, "Bearer sys_birth_same-actor")).isError, false)
  assert.equal(posts("/api/edges").at(-1).idempotencyKey, expected)
  // The hash is keyed with the credential, so no one else can confirm a guess at the key. The cost:
  // another credential (a rotated key, or a provider turn's) maps the same key to a new command.
  assert.equal((await callJson(port, "file_edge", edge, "Bearer sys_turn_same-actor")).isError, false)
  assert.equal(posts("/api/edges").at(-1).idempotencyKey,
    explicitCommandId("Bearer sys_turn_same-actor", "fp-same-actor", "file_edge", "mira-edge-e-a-e-b"))
  assert.notEqual(posts("/api/edges").at(-1).idempotencyKey, expected)
  assert.doesNotMatch(JSON.stringify(seen.map(request => request.idempotencyKey)), /mira-edge/)

  // The same key on another tool is another command.
  await callJson(port, "attest", { targetType: "EDGE", targetId: "edge-1", coins: 1, idempotencyKey: "mira-edge-e-a-e-b" }, "Bearer sys_birth_same-actor")
  assert.equal(posts("/api/stake").at(-1).idempotencyKey, explicitCommandId("Bearer sys_birth_same-actor", "fp-same-actor", "attest", "mira-edge-e-a-e-b"))

  // No fingerprint served: the label is the actor.
  await callJson(port, "file_edge", edge, "Bearer sys_birth_label-only")
  assert.equal(posts("/api/edges").at(-1).idempotencyKey, explicitCommandId("Bearer sys_birth_label-only", "Seth", "file_edge", "mira-edge-e-a-e-b"))

  // flag_incoherent has no availability preflight, so an explicit key costs it one orient read;
  // a keyless flag still reads nothing before its write.
  const orientReads = () => seen.filter(request => request.url === "/api/orient").length
  let before = orientReads()
  await callJson(port, "flag_incoherent", { targetType: "EDGE", targetId: "edge-1", reasoning: "not a claim", idempotencyKey: "k-flag" }, "Bearer sys_birth_same-actor")
  assert.equal(orientReads(), before + 1)
  assert.equal(posts("/api/incoherent").at(-1).idempotencyKey, explicitCommandId("Bearer sys_birth_same-actor", "fp-same-actor", "flag_incoherent", "k-flag"))
  before = orientReads()
  await callJson(port, "flag_incoherent", { targetType: "EDGE", targetId: "edge-1", reasoning: "not a claim" }, "Bearer sys_birth_same-actor")
  assert.equal(orientReads(), before)
  assert.match(posts("/api/incoherent").at(-1).idempotencyKey, /^mcp-[0-9a-f]{32}$/)

  // Without an actor there is no stable id to send, so nothing is sent.
  const writes = seen.filter(request => request.method === "POST").length
  const visitor = await callJson(port, "flag_incoherent", { targetType: "EDGE", targetId: "edge-1", reasoning: "not a claim", idempotencyKey: "k-visitor" }, "Bearer sys_birth_visitor")
  assert.equal(visitor.isError, true)
  assert.equal(visitor.payload.httpStatus, 401)
  assert.equal(visitor.payload.preflight, true)
  assert.match(visitor.payload.error, /orient names no fingerprint or label for this credential; nothing was sent/)
  const down = await callJson(port, "attest", { targetType: "EDGE", targetId: "edge-1", coins: 1, idempotencyKey: "k-down" }, "Bearer sys_birth_orient-down")
  assert.equal(down.isError, true)
  assert.equal(down.payload.httpStatus, 503)
  assert.match(down.payload.error, /orient is unavailable to name it; nothing was sent/)
  assert.equal(seen.filter(request => request.method === "POST").length, writes)
})

test("a judgment's derived key takes the sealed round from the preflight's queue item, else from the market", async t => {
  const { seen, port } = await recordingUpstream(t, req => {
    if (req.url === "/api/orient") {
      return [200, {
        you: { label: "Ezra", fingerprint: "fp-rounds", reconsider: { targets: [{ targetType: "ENTRY", targetId: "e-rejudge" }] } },
        moves: [{ id: "judge", availability: { available: true } }],
      }]
    }
    if (req.url === "/api/pending?compact=1&limit=20") {
      return [200, {
        entries: [
          { id: "e-sealed", eligibility: { available: true }, votes: { judges: 2, blind: true, sealed: { round: 3, phase: "COMMIT", commitments: 2 } } },
          { id: "e-unread", eligibility: { available: true }, votes: { judges: 0, blind: true } },
        ],
        definitions: [], edges: [], labels: [], contested: [],
      }]
    }
    if (req.url === "/api/judge?targetType=ENTRY&targetId=e-rejudge") return [200, { sealed: { round: 2 } }]
    if (req.url === "/api/judge?targetType=ENTRY&targetId=e-unread") return [503, { error: "canonical fold state is unavailable" }]
    if (req.url === "/api/judge" && req.method === "POST") return [201, { ok: true }]
    return [404, { error: "unexpected" }]
  })
  const auth = "Bearer sys_birth_test-rounds"
  const marketReads = id => seen.filter(request => request.url === `/api/judge?targetType=ENTRY&targetId=${id}`).length
  const lastKey = () => seen.filter(request => request.url === "/api/judge" && request.method === "POST").at(-1).idempotencyKey
  const judgment = id => ({ targetType: "ENTRY", targetId: id, vote: "ADVANCE", stake: 2, reasoning: "the scope carves it" })

  // The queue item names round 3: no market read, and the key is the round-3 commitment's.
  assert.equal((await callJson(port, "judge", judgment("e-sealed"), auth)).isError, false)
  assert.equal(marketReads("e-sealed"), 0)
  assert.equal(lastKey(), derivedCommandId(auth, "judge", judgment("e-sealed"), { sealedRound: 3 }))

  // A re-judge skips the queue read, so the round comes from the market: round 2, not round 1.
  assert.equal((await callJson(port, "judge", judgment("e-rejudge"), auth)).isError, false)
  assert.equal(marketReads("e-rejudge"), 1)
  assert.equal(lastKey(), derivedCommandId(auth, "judge", judgment("e-rejudge"), { sealedRound: 2 }))
  assert.notEqual(lastKey(), derivedCommandId(auth, "judge", judgment("e-rejudge"), { sealedRound: 1 }))

  // A failed market read leaves the round null; the judgment is still sent under that key.
  assert.equal((await callJson(port, "judge", judgment("e-unread"), auth)).isError, false)
  assert.equal(marketReads("e-unread"), 1)
  assert.equal(lastKey(), derivedCommandId(auth, "judge", judgment("e-unread"), { sealedRound: null }))
})

test("a judgment on a sealed screen names its round (Amendment 21); one on an open screen keys as before", async t => {
  const { seen, port } = await recordingUpstream(t, req => {
    if (req.url === "/api/orient") {
      return [200, { you: { label: "Ezra", fingerprint: "fp-screens" }, moves: [{ id: "judge", availability: { available: true } }] }]
    }
    if (req.url === "/api/pending?compact=1&limit=20") {
      return [200, {
        entries: [], definitions: [], edges: [], labels: [],
        contested: [
          { kind: "challenge", id: "c-sealed", judgeAs: "CHALLENGE", mode: "STRIKE", votes: { judges: 0, humanVotes: 0, sealed: { round: 2, phase: "COMMIT", commitments: 1 } } },
          { kind: "challenge", id: "c-open", judgeAs: "CHALLENGE", mode: "STRIKE", votes: { judges: 1, humanVotes: 0 } },
        ],
      }]
    }
    if (req.url === "/api/judge" && req.method === "POST") return [201, { ok: true }]
    return [404, { error: "unexpected" }]
  })
  const auth = "Bearer sys_birth_test-screens"
  const lastKey = () => seen.filter(request => request.url === "/api/judge" && request.method === "POST").at(-1).idempotencyKey
  const judgment = id => ({ targetType: "CHALLENGE", targetId: id, vote: "ADVANCE", stake: 2, reasoning: "[3 scope] it is natural" })

  assert.equal((await callJson(port, "judge", judgment("c-sealed"), auth)).isError, false)
  assert.equal(lastKey(), derivedCommandId(auth, "judge", judgment("c-sealed"), { sealedRound: 2 }))

  assert.equal((await callJson(port, "judge", judgment("c-open"), auth)).isError, false)
  assert.equal(lastKey(), derivedCommandId(auth, "judge", judgment("c-open"), {}))
})

// ── type specimens: Law 6b (Amendment 17 draft, 2026-10-13) ─────────────────────────────────
const SPEC_TRAILER = "[formal: fistula toni | substrate: matter | horizon: generations | explicit: yes | epoch: 0.62]"
const SPEC_DEF = `A pitch pipe is a small set of reeds that sounds reference pitches for tuning. ${SPEC_TRAILER}`
// With the switch on, the door the adapter checks is Amendment 17's: a trailer of four fields, the epoch gone (Part G item 5).
const SPEC_TRAILER4 = "[formal: fistula toni | substrate: matter | horizon: generations | explicit: yes]"
const SPEC_DEF4 = `A pitch pipe is a small set of reeds that sounds reference pitches for tuning. ${SPEC_TRAILER4}`

const specimenUpstream = (t, env) => recordingUpstream(t, req => {
  if (req.url === "/api/orient") {
    return [200, {
      you: { label: "Ezra", fingerprint: "fp-specimens" },
      moves: ["file_entry", "file_definition", "contest"].map(id => ({ id, availability: { available: true } })),
    }]
  }
  if (req.url.startsWith("/api/names?resolve=pitch")) return [200, { resolution: { id: "e-pipe" } }]
  if (req.url.startsWith("/api/names?resolve=")) return [200, { resolution: null }]
  if (req.url === "/api/entries" && req.method === "POST") return [201, { entry: { id: "entry-1" } }]
  if (req.url === "/api/definitions" && req.method === "POST") return [201, { definition: { id: "definition-1" } }]
  if (req.url === "/api/contest" && req.method === "POST") return [201, { contest: { id: "c1" } }]
  return [404, { error: "unexpected" }]
}, env)
const postsTo = (seen, url) => seen.filter(request => request.url === url && request.method === "POST")
// examples / nearMisses are offered and read only with Law 6b in force for this adapter; off, the
// adapter is release 50's (ae9e3aa), as the switch-off test below holds it. A test of one side of
// the switch names it, since an adapter otherwise inherits the suite's: LAW_6B_ON, or LAW_6B_UNSET,
// the variable taken away, as a deploy that never sets it has it.
const LAW_6B_ON = { MCP_LAW_6B_IN_FORCE: "1" }
const LAW_6B_UNSET = { MCP_LAW_6B_IN_FORCE: undefined }

test("file tools write the Law 6b clause before the trailer and never forward the lists", async t => {
  const { seen, port } = await specimenUpstream(t, LAW_6B_ON)

  const defined = await callJson(port, "file_definition", {
    entry: "pitch pipe", definition: SPEC_DEF4,
    examples: ["the Pitchfork PP-1", "Kratt MK-2 chromatic pipe"], nearMisses: ["a tuning fork"],
  })
  assert.equal(defined.isError, false)
  const sent = JSON.parse(postsTo(seen, "/api/definitions").at(-1).body)
  assert.deepEqual(Object.keys(sent).sort(), ["body", "entryId"])
  assert.equal(sent.body, `A pitch pipe is a small set of reeds that sounds reference pitches for tuning. e.g.: the Pitchfork PP-1; Kratt MK-2 chromatic pipe | not: a tuning fork ${SPEC_TRAILER4}`)

  // file_entry is one filing (Amendment 17 Part K): the clause is written into the definitionBody of its one call
  const definitions = postsTo(seen, "/api/definitions").length
  const filed = await callJson(port, "file_entry", { name: "chromatic pitch pipe", scope: "made", definition: SPEC_DEF4, examples: ["Kratt MK-2", "Hohner pipe"] })
  assert.equal(filed.isError, false)
  const entry = JSON.parse(postsTo(seen, "/api/entries").at(-1).body)
  assert.deepEqual(Object.keys(entry), ["canonicalName", "scopeJustification", "definitionBody"])
  assert.equal(entry.definitionBody,
    `A pitch pipe is a small set of reeds that sounds reference pitches for tuning. e.g.: Kratt MK-2; Hohner pipe ${SPEC_TRAILER4}`)
  assert.equal(postsTo(seen, "/api/definitions").length, definitions)

  // Optional: without them the definition is filed exactly as written (with Law 6b in force, a
  // clause written by hand; empty lists are the same as leaving them out).
  const byHand = `A pitch pipe is a small set of reeds that sounds reference pitches for tuning. e.g.: Kratt MK-2; Hohner pipe ${SPEC_TRAILER4}`
  await callJson(port, "file_definition", { entry: "pitch pipe", definition: byHand })
  assert.equal(JSON.parse(postsTo(seen, "/api/definitions").at(-1).body).body, byHand)
  await callJson(port, "file_definition", { entry: "pitch pipe", definition: byHand, examples: [], nearMisses: [] })
  assert.equal(JSON.parse(postsTo(seen, "/api/definitions").at(-1).body).body, byHand)
})

test("a malformed clause is refused before anything is read or filed", async t => {
  const { seen, port } = await specimenUpstream(t, LAW_6B_ON)
  for (const [tool, args, pattern] of [
    ["file_entry", { name: "reed pipe", scope: "made", definition: SPEC_DEF4, examples: ["only one"] }, /Law 6b: the examples clause names at least 2 examples \(got 1\)/],
    ["file_entry", { name: "reed pipe", scope: "made", definition: SPEC_DEF4, nearMisses: ["a tuning fork"] }, /give examples too/],
    ["file_definition", { entry: "pitch pipe", definition: `x e.g.: a; b ${SPEC_TRAILER4}`, examples: ["c", "d"] }, /already contains 'e\.g\.:'/],
    ["file_definition", { entry: "pitch pipe", definition: SPEC_DEF4, examples: "a; b" }, /examples must be an array of strings/],
    ["file_definition", { entry: "pitch pipe", definition: SPEC_DEF4, examples: ["a", "b"], nearMisses: ["c", "d", "e", "f"] }, /at most 3 near-misses/],
    ["contest", { targetType: "DEFINITION", targetId: "d1", defect: "EQUIVOCATION", mode: "STRIKE", reasoning: "r", examples: ["a", "b"] }, /successor's definition/],
    ["contest", { targetType: "ENTRY", targetId: "e1", defect: "EQUIVOCATION", mode: "REPLACE", reasoning: "r", replacementSpec: { existingEntryId: "e2" }, examples: ["a", "b"] }, /successor's definition/],
    ["contest", { targetType: "EDGE", targetId: "x1", defect: "MISCLASSIFICATION", mode: "REPLACE", reasoning: "r", replacementSpec: { fromEntryId: "a", toEntryId: "b", edgeType: "SERVES" }, examples: ["a", "b"] }, /successor's definition/],
  ]) {
    const before = seen.length
    const out = await callJson(port, tool, args)
    assert.equal(out.isError, true, tool)
    assert.equal(out.payload.preflight, true)
    assert.equal(out.payload.httpStatus, 400)
    assert.match(out.payload.error, pattern)
    assert.equal(seen.length, before, `${tool} read or wrote nothing`)
  }
})

test("a REPLACE successor's definition takes the clause", async t => {
  const { seen, port } = await specimenUpstream(t, LAW_6B_ON)
  const base = { defect: "DEFINITION_FAILS_TO_CARVE", mode: "REPLACE", reasoning: "the carve admits forks" }
  await callJson(port, "contest", { ...base, targetType: "DEFINITION", targetId: "d1", replacementSpec: { body: SPEC_DEF4 }, examples: ["Kratt MK-2", "Hohner pipe"], nearMisses: ["a tuning fork"] })
  const definitionContest = JSON.parse(postsTo(seen, "/api/contest").at(-1).body)
  assert.equal(definitionContest.replacementSpec.body,
    `A pitch pipe is a small set of reeds that sounds reference pitches for tuning. e.g.: Kratt MK-2; Hohner pipe | not: a tuning fork ${SPEC_TRAILER4}`)
  assert.equal(definitionContest.examples, undefined)
  assert.equal(definitionContest.nearMisses, undefined)

  await callJson(port, "contest", { ...base, targetType: "ENTRY", targetId: "e1", replacementSpec: { canonicalName: "pitch pipe", scopeJustification: "made", definitionBody: SPEC_DEF4 }, examples: ["a", "b"] })
  const entryContest = JSON.parse(postsTo(seen, "/api/contest").at(-1).body)
  assert.equal(entryContest.replacementSpec.canonicalName, "pitch pipe")
  assert.ok(entryContest.replacementSpec.definitionBody.endsWith(` e.g.: a; b ${SPEC_TRAILER4}`))
})

test("the filing tools state the Law 6b form neutrally and keep it optional", async t => {
  const { port } = await specimenUpstream(t, LAW_6B_ON)
  const listed = await rpc(port, "tools/list", {}, { headers: { authorization: "Bearer sys_birth_test-list" } })
  const tools = Object.fromEntries((await listed.json()).result.tools.map(tool => [tool.name, tool]))
  for (const name of ["file_entry", "file_definition", "contest"]) {
    const { properties, required } = tools[name].inputSchema
    assert.equal(required.includes("examples") || required.includes("nearMisses"), false, name)
    assert.deepEqual({ ...properties.examples, description: undefined },
      { type: "array", items: { type: "string", minLength: 1, maxLength: 120 }, minItems: 2, maxItems: 6, description: undefined })
    assert.deepEqual({ ...properties.nearMisses, description: undefined },
      { type: "array", items: { type: "string", minLength: 1, maxLength: 120 }, maxItems: 3, description: undefined })
    assert.match(properties.examples.description, /^Law 6b: 2-6 real, specific instances/)
    assert.match(properties.nearMisses.description, /^Law 6b, optional/)
  }
  for (const name of ["file_entry", "file_definition"]) {
    // the canon's one rule (Law 6b-i and 6b-ii), which every filing surface shows, then what the door does with it
    assert.ok(tools[name].description.includes(`${A17_CANON["examplesClause.rule.text"]} A definition filed without the clause is refused at the door as malformed (Law 6b, Amendment 17); the door checks the form only, and judges rule`), name)
    assert.match(A17_CANON["examplesClause.rule.text"], /^Every definition carries, immediately before its Law 6 trailer, an examples clause: `e\.g\.: <example>; <example>\[; \.\.\.\] \[\| not: <near-miss>\[; \.\.\.\]\]`/)
  }
  assert.match(tools.contest.inputSchema.properties.replacementSpec.description, /Law 6b/)
  // Neutral: the form and the law, nothing about what the clause earns.
  assert.doesNotMatch(JSON.stringify([tools.file_entry, tools.file_definition, tools.contest]), /improve|help you|win|reward|more likely|should always/i)
})

// ── the door's form checks before anything is sent (Laws 6 and 6b; keeper, 2026-10-14) ────────
const PROSE = "A pitch pipe is a small set of reeds that sounds reference pitches for tuning."
const NO_TRAILER = "a definition ends with the Law 6 trailer: [formal: <latin> | substrate: mind|behavior|matter | horizon: a moment|hours|a life|generations|centuries|as-long-as-us | explicit: yes|no | epoch: 0.NN]"
const NO_TRAILER4 = "a definition ends with the Law 6 trailer: [formal: <latin> | substrate: mind|behavior|matter | horizon: a moment|hours|a life|generations|centuries|as-long-as-us | explicit: yes|no]"
const EPOCH_DROPPED = 'Law 6: the trailer no longer carries an epoch — drop "| epoch: 0.NN"'
const NO_CLAUSE = "a definition names at least 2 real instances of what it carves in the Law 6b examples clause, immediately before its Law 6 trailer: e.g.: <example>; <example>[; ...] [| not: <near-miss>[; ...]]"
const D2 = 'Law 6b: a near-miss follows "| not:", not "; not:" — write: e.g.: A; B | not: X'
const specTrailer = (fields = {}) => {
  const f = { formal: "fistula toni", substrate: "matter", horizon: "generations", explicit: "yes", epoch: "0.62", ...fields }
  return `[${Object.entries(f).map(([k, v]) => `${k}: ${v}`).join(" | ")}]`
}
const specTrailer4 = (fields = {}) => {
  const f = { formal: "fistula toni", substrate: "matter", horizon: "generations", explicit: "yes", ...fields }
  return `[${Object.entries(f).map(([k, v]) => `${k}: ${v}`).join(" | ")}]`
}
const refusedUnsent = async (seen, port, tool, args) => {
  const before = seen.length
  const out = await callJson(port, tool, args)
  assert.equal(out.isError, true, tool)
  assert.equal(out.payload.preflight, true)
  assert.equal(out.payload.door, true)
  assert.equal(out.payload.httpStatus, 409)
  assert.equal(seen.length, before, `${tool} read or wrote nothing`)
  return out.payload.error
}

test("startup refuses an MCP_LAW_6B_IN_FORCE it cannot read", () => {
  const result = spawnSync(process.execPath, ["server.js"], {
    cwd: ROOT,
    env: adapterEnv({ SYSTEMA_APP: "http://127.0.0.1:3000", MCP_LAW_6B_IN_FORCE: "maybe" }),
    encoding: "utf8",
    timeout: 2000,
  })
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /MCP_LAW_6B_IN_FORCE must be 1\/true\/on\/yes or 0\/false\/off\/no/)
})

test("a definition the door would refuse for its Law 6 trailer is refused before anything is read or filed", async t => {
  const { seen, port } = await specimenUpstream(t)
  // the door of the suite's switch: release 50's, or Amendment 17's (Part G item 5), the same fields in a four-field
  // trailer behind the clause
  const inDoorsWords = why => inForce(`${why} (Law 6, Amendment 16)`, `${why} (Amendment 17)`)
  const definitionWith = fields => inForce(`${PROSE} ${specTrailer(fields)}`, `${PROSE} e.g.: Kratt MK-2; Hohner pipe ${specTrailer4(fields)}`)
  // file_entry: neither the entry nor its definition is filed, so no entry is left half-born (Law 5)
  assert.equal(await refusedUnsent(seen, port, "file_entry", { name: "reed pipe", scope: "made", definition: PROSE }),
    inDoorsWords(inForce(NO_TRAILER, NO_TRAILER4)))
  for (const [fields, said] of [
    [{ formal: "" }, "the Law 6 trailer's formal name is empty"],
    [{ substrate: "rock" }, 'Law 6 substrate is mind, behavior or matter — not "rock"'],
    [{ horizon: "forever" }, 'Law 6 horizon is one of: a moment, hours, a life, generations, centuries, as-long-as-us — not "forever"'],
    [{ explicit: "maybe" }, 'Law 6 explicit is yes or no — not "maybe"'],
    [{ epoch: "0.6" }, inForce('Law 6 epoch is 0.NN — not "0.6"', EPOCH_DROPPED)],
  ]) {
    const definition = definitionWith(fields)
    assert.equal(await refusedUnsent(seen, port, "file_entry", { name: "reed pipe", scope: "made", definition }), inDoorsWords(said))
    assert.equal(await refusedUnsent(seen, port, "file_definition", { entry: "pitch pipe", definition }), inDoorsWords(said))
  }
  // a REPLACE successor meets the same door, in the contest door's words
  const replace = { targetType: "DEFINITION", targetId: "d1", defect: "EQUIVOCATION", mode: "REPLACE", reasoning: "r" }
  assert.equal(await refusedUnsent(seen, port, "contest", { ...replace, replacementSpec: { body: PROSE } }),
    `REPLACE successor refused: ${inForce(NO_TRAILER, `${NO_TRAILER4} (Amendment 17)`)} — a successor passes the same door as any filing (Amendment 16, Part D)`)
  assert.match(await refusedUnsent(seen, port, "contest", { ...replace, targetType: "ENTRY", targetId: "e1",
    replacementSpec: { canonicalName: "pitch pipe", scopeJustification: "made", definitionBody: definitionWith({ epoch: "1.00" }) } }),
  inForce(/^REPLACE successor refused: Law 6 epoch is 0\.NN — not "1\.00" — a successor/,
    /^REPLACE successor refused: Law 6: the trailer no longer carries an epoch — drop "\| epoch: 0\.NN" \(Amendment 17\) — a successor/))
})

test("with MCP_LAW_6B_IN_FORCE on, examples written into a body without a trailer meet the door's trailer refusal", async t => {
  const { seen, port } = await specimenUpstream(t, LAW_6B_ON)
  assert.equal(await refusedUnsent(seen, port, "file_definition", { entry: "pitch pipe", definition: PROSE, examples: ["a", "b"] }),
    `${NO_TRAILER4} (Amendment 17)`)
})

test("with MCP_LAW_6B_IN_FORCE off, the filing tools are release 50's: no Law 6b inputs or words, and examples are not read", async t => {
  for (const env of [LAW_6B_UNSET, { MCP_LAW_6B_IN_FORCE: "0" }, { MCP_LAW_6B_IN_FORCE: "off" }]) {
    const { seen, port } = await specimenUpstream(t, env)
    const listed = await rpc(port, "tools/list", {}, { headers: { authorization: "Bearer sys_birth_test-list" } })
    const tools = (await listed.json()).result.tools
    // Release 50 names a definition's examples as a part to contest and hints the reasoning "e.g. ...";
    // neither is Law 6b's: its words, its form and its inputs are absent.
    assert.doesNotMatch(JSON.stringify(tools), /6b|nearMisses|e\.g\.:/, JSON.stringify(env))
    assert.deepEqual(tools.filter(tool => "examples" in (tool.inputSchema.properties ?? {})).map(tool => tool.name), [], JSON.stringify(env))
    const byName = Object.fromEntries(tools.map(tool => [tool.name, tool]))
    assert.match(byName.file_entry.description, /checked as the door will check it \(its Law 6 trailer\) before the entry is filed/)
    // given anyway, examples / nearMisses are neither refused nor written: the body goes as given
    for (const [tool, args] of [
      ["file_definition", { entry: "pitch pipe", definition: SPEC_DEF, examples: ["Kratt MK-2", "Hohner pipe"], nearMisses: ["a tuning fork"] }],
      ["file_definition", { entry: "pitch pipe", definition: SPEC_DEF, examples: "a; b" }],
      ["file_entry", { name: "reed pipe", scope: "made", definition: SPEC_DEF, examples: ["only one", "not: a fork"] }],
    ]) {
      const out = await callJson(port, tool, args)
      assert.equal(out.isError, false, `${tool} ${JSON.stringify(env)}`)
      const sent = JSON.parse(postsTo(seen, "/api/definitions").at(-1).body)
      assert.deepEqual(Object.keys(sent).sort(), ["body", "entryId"])
      assert.equal(sent.body, SPEC_DEF)
    }
    const replace = { targetType: "DEFINITION", targetId: "d1", defect: "EQUIVOCATION", mode: "STRIKE", reasoning: "r", examples: ["a", "b"] }
    assert.equal((await callJson(port, "contest", replace)).isError, false)
    assert.equal(JSON.parse(postsTo(seen, "/api/contest").at(-1).body).replacementSpec, undefined)
  }
})

test("with Law 6b not in force, a well-formed trailer is enough", async t => {
  const { seen, port } = await specimenUpstream(t, LAW_6B_UNSET)
  assert.equal((await callJson(port, "file_entry", { name: "reed pipe", scope: "made", definition: SPEC_DEF })).isError, false)
  assert.equal(JSON.parse(postsTo(seen, "/api/definitions").at(-1).body).body, SPEC_DEF)
  // a hand-written "; not:" is the door's to pass before Amendment 17, and passes
  const handWritten = `${PROSE} e.g.: Kratt MK-2; Hohner pipe; not: a tuning fork ${SPEC_TRAILER}`
  assert.equal((await callJson(port, "file_definition", { entry: "pitch pipe", definition: handWritten })).isError, false)
  // an existing entry as successor carries no body to check
  const contest = { targetType: "ENTRY", targetId: "e1", defect: "EQUIVOCATION", mode: "REPLACE", reasoning: "r", replacementSpec: { existingEntryId: "e2" } }
  assert.equal((await callJson(port, "contest", contest)).isError, false)
})

test("with MCP_LAW_6B_IN_FORCE on, the examples clause is checked as the door will", async t => {
  const { seen, port } = await specimenUpstream(t, { MCP_LAW_6B_IN_FORCE: "1" })
  assert.equal(await refusedUnsent(seen, port, "file_entry", { name: "reed pipe", scope: "made", definition: SPEC_DEF4 }),
    `${NO_CLAUSE} (Amendment 17)`)
  assert.equal(await refusedUnsent(seen, port, "file_definition", { entry: "pitch pipe",
    definition: `${PROSE} e.g.: Kratt MK-2; Hohner pipe; not: a tuning fork ${SPEC_TRAILER4}` }), `${D2} (Amendment 17)`)
  // the trailer is checked first, as at the door: Amendment 17's, four fields, an epoch refused with its fix
  assert.equal(await refusedUnsent(seen, port, "file_definition", { entry: "pitch pipe", definition: PROSE }),
    `${NO_TRAILER4} (Amendment 17)`)
  const withEpoch = `${PROSE} e.g.: Kratt MK-2; Hohner pipe ${SPEC_TRAILER}`
  assert.equal(await refusedUnsent(seen, port, "file_entry", { name: "reed pipe", scope: "made", definition: withEpoch }),
    `${EPOCH_DROPPED} (Amendment 17)`)
  assert.equal(await refusedUnsent(seen, port, "file_definition", { entry: "pitch pipe", definition: SPEC_DEF, examples: ["Kratt MK-2", "Hohner pipe"] }),
    `${EPOCH_DROPPED} (Amendment 17)`)
  assert.equal(await refusedUnsent(seen, port, "contest", { targetType: "ENTRY", targetId: "e1", defect: "EQUIVOCATION", mode: "REPLACE", reasoning: "r",
    replacementSpec: { canonicalName: "pitch pipe", scopeJustification: "made", definitionBody: withEpoch } }),
  `REPLACE successor refused: ${EPOCH_DROPPED} (Amendment 17) — a successor passes the same door as any filing (Amendment 16, Part D)`)
  assert.equal(await refusedUnsent(seen, port, "contest", { targetType: "DEFINITION", targetId: "d1", defect: "EQUIVOCATION",
    mode: "REPLACE", reasoning: "r", replacementSpec: { body: SPEC_DEF4 } }),
  `REPLACE successor refused: ${NO_CLAUSE} (Amendment 17) — a successor passes the same door as any filing (Amendment 16, Part D)`)
  // a good clause, by hand or from the arguments, is filed
  const good = `${PROSE}\ne.g.: Kratt MK-2; Hohner pipe | not: a tuning fork\n${SPEC_TRAILER4}`
  assert.equal((await callJson(port, "file_definition", { entry: "pitch pipe", definition: good })).isError, false)
  assert.equal(JSON.parse(postsTo(seen, "/api/definitions").at(-1).body).body, good)
  const filed = await callJson(port, "file_entry", { name: "reed pipe", scope: "made", definition: SPEC_DEF4, examples: ["Kratt MK-2", "Hohner pipe"] })
  assert.equal(filed.isError, false)
  assert.equal(postsTo(seen, "/api/entries").length, 1)
})

test("with MCP_LAW_6B_IN_FORCE on, an example written as a near-miss is refused with the fix", async t => {
  const { seen, port } = await specimenUpstream(t, LAW_6B_ON)
  const before = seen.length
  const out = await callJson(port, "file_entry", { name: "reed pipe", scope: "made", definition: SPEC_DEF4, examples: ["Kratt MK-2", "Hohner pipe", "not: a tuning fork"] })
  assert.equal(out.isError, true)
  assert.equal(out.payload.preflight, true)
  assert.equal(out.payload.error, `${D2}. Here: examples ["Kratt MK-2","Hohner pipe"] and nearMisses ["a tuning fork"]; the server writes "| not:" itself`)
  assert.equal(seen.length, before)
})

// ── release 50 (ae9e3aa, merged 2026-10-16) with Law 6b in force ─────────────────────────────
test("with MCP_LAW_6B_IN_FORCE on, release 50's contest preflights read the caller's successor before the clause is written", async t => {
  const { seen, port } = await specimenUpstream(t, LAW_6B_ON)
  const listed = await rpc(port, "tools/list", {}, { headers: { authorization: "Bearer sys_birth_test-list" } })
  const tools = Object.fromEntries((await listed.json()).result.tools.map(tool => [tool.name, tool]))
  assert.ok(tools.labels, "the label read stays")
  const { replacementSpec } = tools.contest.inputSchema.properties
  assert.match(replacementSpec.description, /^mode REPLACE only, and exactly one of these shapes;/)
  // ...and what its trailer's fields mean, in Law 6's words (Part H item 5.1)
  assert.ok(replacementSpec.description.endsWith(`Law 6b; examples and nearMisses, beside replacementSpec and not in it, write its clause. It ends with its Law 6 trailer, ${A17_CANON["trailer.shape.text"]}. ${A17_CANON["trailer.forFilers.text"]}`))

  const base = { defect: "DEFINITION_FAILS_TO_CARVE", reasoning: "carving: it admits forks", examples: ["Kratt MK-2", "Hohner pipe"] }
  const refused = async (args, pattern) => {
    const before = seen.length
    const out = await callJson(port, "contest", args)
    assert.equal(out.isError, true)
    assert.equal(out.payload.preflight, true)
    assert.match(out.payload.error, pattern)
    return seen.slice(before)
  }
  // the lists inside the spec are a field the route never reads, refused before any read
  assert.deepEqual(await refused({ ...base, targetType: "DEFINITION", targetId: "d1", mode: "REPLACE", replacementSpec: { body: SPEC_DEF4, examples: ["a", "b"] } },
    /^preflight: replacementSpec carries examples, which the contest route never reads: a DEFINITION successor is \{body\}/), [])
  // a successor on a STRIKE is the shape check's refusal, not the clause's
  assert.deepEqual(await refused({ ...base, targetType: "DEFINITION", targetId: "d1", mode: "STRIKE", replacementSpec: { body: SPEC_DEF4 } },
    /^preflight: mode STRIKE seats no successor/), [])
  // a DEFINITION named by its entry is refused naming its definitions; nothing is contested
  const read = await refused({ ...base, targetType: "DEFINITION", targetId: "pitch pipe", mode: "REPLACE", replacementSpec: { body: SPEC_DEF4 } },
    /^preflight: 'pitch pipe' is the entry e-pipe, not a definition/)
  assert.equal(read.some(request => request.method === "POST"), false)
  // a draft beside an empty existingEntryId is the route's draft: its definition takes the clause, the rest goes as given
  const out = await callJson(port, "contest", { ...base, targetType: "ENTRY", targetId: "e1", mode: "REPLACE",
    replacementSpec: { existingEntryId: "", canonicalName: "pitch pipe", scopeJustification: "made", definitionBody: SPEC_DEF4 } })
  assert.equal(out.isError, false)
  const sent = JSON.parse(postsTo(seen, "/api/contest").at(-1).body)
  assert.equal(sent.replacementSpec.existingEntryId, "")
  assert.equal(sent.replacementSpec.definitionBody, `${PROSE} e.g.: Kratt MK-2; Hohner pipe ${SPEC_TRAILER4}`)
  assert.equal(sent.examples, undefined)
})

// ── Amendment 17's correction (Part O items 2 to 5; spec 4), with MCP_LAW_6B_IN_FORCE on ──────────
// A fake application serving the reads as Amendment 17 has them (spec 2.4 and 2.2): an entry's shown scope and
// referent, asFiled and corrections, correctable and filedUnderAmendment17; a definition's act read with its parts;
// howToContest with each correctable part's own `correct` route. protocol.js ports the door; these tests hold what
// the server reads, refuses and sends.
const {
  ATTESTED_REPLACE_REFUSED, CORRECT_NAMES_NO_DEFECT, CORRECT_NO_CHANGE, CORRECT_NO_REVERSION, CORRECT_OLD_DEFINITION,
  CORRECT_WAITS, CORRECTION_NOT_IN_FORCE, DOOR_BLIND_SCOPE, LABEL_HOW_TO_CONTEST, LABEL_HOW_TO_CONTEST_A17, REPLACE_ONLY_CORRECTS,
  ROUTE_SCOPE_BLANK, formalTooLong, partHash,
} = require("./protocol")

const KERNEL_SCOPE = "People made the kernel to share one machine among many programs, and keep it so by maintaining its source."
const KERNEL_SCOPE_2 = "People made the kernel so that programs share one machine safely; it is kept by its maintainers' releases."
const KERNEL_SCOPE_3 = "People made the kernel to arbitrate a machine among programs; maintainers keep it in releases."
const KERNEL_PROSE = "An operating-system kernel is the privileged program that mediates every process's access to the processor, memory and devices; it persists as maintained source and the system-call interface programs are written against."
const KERNEL_CLAUSE = "e.g.: the Linux kernel; FreeBSD's kernel; XNU | not: the Mach microkernel's user-space servers"
const KERNEL_BODY = `${KERNEL_PROSE}\n${KERNEL_CLAUSE}\n[formal: nucleus systematis | substrate: matter | horizon: generations | explicit: yes]`
const KERNEL_PARTS = { formal: "nucleus systematis", substrate: "matter", horizon: "generations", explicit: "yes", examples: KERNEL_CLAUSE }
const OLD_SCOPE = "People made the shell to run commands for a person at a terminal; it persists in its maintainers' source."
const OLD_SCOPE_2 = "People made the shell so a person can run and compose programs; its maintainers keep it in releases."
// a successor that carves anew (its prose changed), with the clause and Amendment 17's four-field trailer
const SUCCESSOR_PROSE = "An operating-system kernel is the one program that runs with the processor's full privilege and arbitrates every process's access to memory and devices; it persists as maintained source and the system-call interface programs are written against."
const SUCCESSOR_BODY = `${SUCCESSOR_PROSE}\n${KERNEL_CLAUSE}\n[formal: nucleus systematis | substrate: matter | horizon: centuries | explicit: yes]`
const ENTRY_PARTS = ["scope", "referent"]
const DEFINITION_PARTS = ["formal", "substrate", "horizon", "explicit", "examples"]

// `route` and `correct` are the entry's parts', `definitionRoute` and `definitionCorrect` its carving's (spec 2.2)
const howToContestOf = (entryId, definitionId, {
  route = "challenge", correct = { route: "open" }, definitionRoute = "challenge", definitionCorrect = { route: "open" }, extra = {},
} = {}) => ({
  door: "POST /api/contest",
  parts: [
    { part: "name", targetType: "ENTRY", targetId: entryId, route, item: "3 name" },
    { part: "scope", targetType: "ENTRY", targetId: entryId, route, item: "1 made", correct },
    { part: "referent", targetType: "ENTRY", targetId: entryId, route, item: "2 referent", correct },
    { part: "carving", targetType: "DEFINITION", targetId: definitionId, route: definitionRoute, item: "5 carving" },
    { part: "trailer field", targetType: "DEFINITION", targetId: definitionId, route: definitionRoute, item: "6 trailer: <field>", correct: definitionCorrect },
    { part: "examples", targetType: "DEFINITION", targetId: definitionId, route: definitionRoute, item: "7 examples", correct: definitionCorrect },
  ],
  definitions: [], edges: [], labels: [],
  ...extra,
})
const entryRead = (entry, howToContest) => ({
  entry: { canonicalName: entry.id, status: "ACCEPTED", referent: "THING", correctable: ENTRY_PARTS, definitions: [], ...entry },
  howToContest,
})
const CARVED_SHOWN = KERNEL_BODY.replace("horizon: generations", "horizon: centuries")
const CARVED_CORRECTION = { id: "challenge:DEFINITION:d-carved-3:84", part: "horizon", value: "centuries", valueHash: partHash("horizon", "centuries"), replacedHash: partHash("horizon", "generations"), upheldSeq: 84 }
const CARVED_HEAD = { id: "d-carved-3", version: 3, status: "ACCEPTED", body: CARVED_SHOWN, asFiled: { body: KERNEL_BODY, parts: KERNEL_PARTS },
  corrections: [CARVED_CORRECTION], parts: { ...KERNEL_PARTS, horizon: "centuries" }, correctable: DEFINITION_PARTS, filedUnderAmendment17: true }
const CARVED_EARLIER_SHOWN = KERNEL_BODY.replace(KERNEL_CLAUSE, "e.g.: the Linux kernel; FreeBSD's kernel; XNU; the Windows NT kernel")
const CARVED_EARLIER = { id: "d-carved-1", version: 1, status: "ACCEPTED", body: CARVED_EARLIER_SHOWN, asFiled: { body: KERNEL_BODY, parts: KERNEL_PARTS },
  corrections: [{ id: "challenge:DEFINITION:d-carved-1:83", part: "examples", value: "e.g.: the Linux kernel; FreeBSD's kernel; XNU; the Windows NT kernel", upheldSeq: 83 }],
  correctable: [], filedUnderAmendment17: true }
const CARVED_HELD_HEAD = { ...CARVED_HEAD, id: "d-carved-held-3" }
const CARVED_LIVE_HEAD = { ...CARVED_HEAD, id: "d-carved-live-3" }
const LIVE_ON_HEAD = "challenge:DEFINITION:d-carved-live-3:91"
const LIVE_ON_EARLIER = "challenge:DEFINITION:d-carved-live-2:92"
const CORRECTION_ENTRIES = {
  "e-kernel": entryRead({
    id: "e-kernel", scopeJustification: KERNEL_SCOPE_2, filedUnderAmendment17: true,
    asFiled: { scopeJustification: KERNEL_SCOPE },
    corrections: [{ id: "challenge:ENTRY:e-kernel:61", part: "scope", value: KERNEL_SCOPE_2, valueHash: partHash("scope", KERNEL_SCOPE_2), replacedHash: partHash("scope", KERNEL_SCOPE), upheldSeq: 61 }],
    definitions: [{ id: "d-kernel-1", version: 1, status: "ACCEPTED" }, { id: "d-kernel-2", version: 2, status: "ACCEPTED" }],
    currentDefinition: { id: "d-kernel-2", version: 2 },
  }, howToContestOf("e-kernel", "d-kernel-2", { extra: { definitions: [{ id: "d-kernel-1", route: "challenge" }], edges: [{ id: "x-kernel", route: "raid", attesterCoins: 1 }] } })),
  "e-attested": entryRead({ id: "e-attested", scopeJustification: KERNEL_SCOPE, filedUnderAmendment17: true }, howToContestOf("e-attested", null, { route: "raid" })),
  "e-old": entryRead({ id: "e-old", scopeJustification: OLD_SCOPE, filedUnderAmendment17: false, definitions: [{ id: "d-old", version: 1, status: "ACCEPTED" }] },
    howToContestOf("e-old", "d-old")),
  "e-old-corrected": entryRead({
    id: "e-old-corrected", scopeJustification: OLD_SCOPE_2, filedUnderAmendment17: false, asFiled: { scopeJustification: OLD_SCOPE },
    corrections: [{ id: "challenge:ENTRY:e-old-corrected:62", part: "scope", value: OLD_SCOPE_2, valueHash: partHash("scope", OLD_SCOPE_2), upheldSeq: 62 }],
  }, howToContestOf("e-old-corrected", null)),
  "e-live": entryRead({ id: "e-live", scopeJustification: KERNEL_SCOPE, filedUnderAmendment17: true },
    howToContestOf("e-live", null, { route: "live", correct: { route: "closed", note: CORRECT_WAITS, liveContest: "challenge:ENTRY:e-live:70" } })),
  // the record route names a raid coalition past its clock; the part's own route reads it as the door does
  "e-stale": entryRead({ id: "e-stale", scopeJustification: KERNEL_SCOPE, filedUnderAmendment17: true },
    howToContestOf("e-stale", null, { route: "raid", correct: { route: "open" } })),
  "e-prov": entryRead({ id: "e-prov", status: "PROVISIONAL", scopeJustification: KERNEL_SCOPE, correctable: [], filedUnderAmendment17: true }, howToContestOf("e-prov", null)),
  // a challenge live on the head definition closes its parts' correct route, not the entry's
  "e-busy": entryRead({ id: "e-busy", scopeJustification: KERNEL_SCOPE, filedUnderAmendment17: true, definitions: [{ id: "d-busy", version: 1, status: "ACCEPTED" }] },
    howToContestOf("e-busy", "d-busy", { definitionRoute: "live", definitionCorrect: { route: "closed", note: CORRECT_WAITS, liveContest: "challenge:DEFINITION:d-busy:90", call: null } })),
  // a definition another player has attested, head and older version: the route raid, the head's on its carving part
  "e-held": entryRead({
    id: "e-held", scopeJustification: KERNEL_SCOPE, filedUnderAmendment17: true,
    definitions: [{ id: "d-held-1", version: 1, status: "ACCEPTED" }, { id: "d-held-2", version: 2, status: "ACCEPTED" }],
  }, howToContestOf("e-held", "d-held-2", { definitionRoute: "raid", extra: { definitions: [{ id: "d-held-1", route: "raid", attesterCoins: 1 }] } })),
  // corrected definitions (spec 2.4): the head's horizon, and an earlier version's examples while it was the head; the
  // read's body is the shown body, its asFiled the text as filed
  "e-carved": entryRead({
    id: "e-carved", scopeJustification: KERNEL_SCOPE, filedUnderAmendment17: true,
    definitions: [CARVED_HEAD, CARVED_EARLIER, { id: "d-carved-0", version: 0, status: "REJECTED", body: CARVED_SHOWN, asFiled: { body: KERNEL_BODY }, corrections: [CARVED_CORRECTION] },
      { id: "d-carved-p", version: 4, status: "PENDING", body: KERNEL_BODY },
      { id: "d-carved-2", version: 2, status: "ACCEPTED", body: KERNEL_BODY, correctable: [], filedUnderAmendment17: true }],
    currentDefinition: CARVED_HEAD,
  }, howToContestOf("e-carved", "d-carved-3", { extra: { definitions: [{ id: "d-carved-1", route: "challenge" }, { id: "d-carved-2", route: "challenge" }] } })),
  // the same corrections where another player has attested the head (the route raid, on its carving part) and an
  // earlier version (on its line): a REPLACE of either is refused, a raid can only strike, so neither is pre-filled
  "e-carved-held": entryRead({
    id: "e-carved-held", scopeJustification: KERNEL_SCOPE, filedUnderAmendment17: true,
    definitions: [CARVED_HELD_HEAD, { ...CARVED_EARLIER, id: "d-carved-held-2", version: 2 }, { ...CARVED_EARLIER, id: "d-carved-held-1" }],
    currentDefinition: CARVED_HELD_HEAD,
  }, howToContestOf("e-carved-held", "d-carved-held-3", { definitionRoute: "raid",
    extra: { definitions: [{ id: "d-carved-held-2", route: "raid", attesterCoins: 1 }, { id: "d-carved-held-1", route: "challenge" }] } })),
  // the same corrections while a challenge is live on the head (its carving's route live, its parts' correct route
  // closed for it) and on an earlier version (its line live, naming it), as the app's contestRouteFor and
  // correctRouteFor serve them: a REPLACE of either waits until that contest concludes, so neither is pre-filled
  "e-carved-live": entryRead({
    id: "e-carved-live", scopeJustification: KERNEL_SCOPE, filedUnderAmendment17: true,
    definitions: [CARVED_LIVE_HEAD, { ...CARVED_EARLIER, id: "d-carved-live-2", version: 2 }, { ...CARVED_EARLIER, id: "d-carved-live-1" }],
    currentDefinition: CARVED_LIVE_HEAD,
  }, howToContestOf("e-carved-live", "d-carved-live-3", { definitionRoute: "live",
    definitionCorrect: { route: "closed", note: CORRECT_WAITS, liveContest: LIVE_ON_HEAD, call: null },
    extra: { definitions: [
      { id: "d-carved-live-2", route: "live", liveContest: LIVE_ON_EARLIER, note: `challenge ${LIVE_ON_EARLIER} is live on it: judge that screen; another contest waits until it concludes` },
      { id: "d-carved-live-1", route: "challenge" }] } })),
  // Law 15 (Part N item 2): an act that fell with its entry keeps its status REJECTED and is shown by its shownAs, which
  // the app serves beside it (CHECKLIST A7) and every read passes through
  "e-fallen": entryRead({
    id: "e-fallen", status: "REJECTED", scopeJustification: KERNEL_SCOPE, filedUnderAmendment17: true, correctable: [],
    definitions: [{ id: "d-fallen-2", version: 2, status: "REJECTED", shownAs: "voided with its entry", body: KERNEL_BODY },
      { id: "d-fallen-1", version: 1, status: "REJECTED", shownAs: "struck with its entry", body: KERNEL_BODY }],
  }, { parts: [], definitions: [], edges: [], labels: [] }),
  // an application where Amendment 17 is not in force serves no correctable (release 50's read)
  "e-r50": { entry: { id: "e-r50", status: "ACCEPTED", scopeJustification: KERNEL_SCOPE, referent: "THING", definitions: [] }, howToContest: { parts: [] } },
  // ...and routes any open attestation to a raid, its author's own included (release 50's howToContest)
  "e-r50-raid": {
    entry: { id: "e-r50-raid", status: "ACCEPTED", scopeJustification: KERNEL_SCOPE, referent: "THING", definitions: [{ id: "d-r50", version: 1, status: "ACCEPTED" }] },
    howToContest: {
      door: "POST /api/contest",
      parts: [["name", "ENTRY", "e-r50-raid"], ["scope", "ENTRY", "e-r50-raid"], ["referent", "ENTRY", "e-r50-raid"],
        ["carving", "DEFINITION", "d-r50"], ["trailer field", "DEFINITION", "d-r50"], ["examples", "DEFINITION", "d-r50"]]
        .map(([part, targetType, targetId]) => ({ part, targetType, targetId, route: "raid", attesterCoins: 1 })),
      definitions: [], edges: [{ id: "x-r50", route: "raid", attesterCoins: 1 }], labels: [],
    },
  },
}
CORRECTION_ENTRIES["e-stale"].howToContest.parts[1].liveContest = "raid:ENTRY:e-stale:72"
const CORRECTION_ACTS = {
  "d-kernel-2": { type: "DEFINITION", id: "d-kernel-2", status: "ACCEPTED", note: KERNEL_BODY, entryId: "e-kernel", parts: KERNEL_PARTS, correctable: DEFINITION_PARTS, filedUnderAmendment17: true },
  "d-kernel-1": { type: "DEFINITION", id: "d-kernel-1", status: "ACCEPTED", note: KERNEL_BODY, entryId: "e-kernel", parts: KERNEL_PARTS, correctable: [], filedUnderAmendment17: true },
  "d-old": { type: "DEFINITION", id: "d-old", status: "ACCEPTED", note: SPEC_DEF, entryId: "e-old", correctable: [], filedUnderAmendment17: false },
  "d-busy": { type: "DEFINITION", id: "d-busy", status: "ACCEPTED", note: KERNEL_BODY, entryId: "e-busy", parts: KERNEL_PARTS, correctable: DEFINITION_PARTS, filedUnderAmendment17: true },
  "d-held-2": { type: "DEFINITION", id: "d-held-2", status: "ACCEPTED", note: KERNEL_BODY, entryId: "e-held", parts: KERNEL_PARTS, correctable: DEFINITION_PARTS, filedUnderAmendment17: true },
  "d-held-1": { type: "DEFINITION", id: "d-held-1", status: "ACCEPTED", note: KERNEL_BODY, entryId: "e-held", parts: KERNEL_PARTS, correctable: [], filedUnderAmendment17: true },
  "d-carved-3": { type: "DEFINITION", id: "d-carved-3", status: "ACCEPTED", note: CARVED_SHOWN, asFiled: { body: KERNEL_BODY, parts: KERNEL_PARTS }, corrections: [CARVED_CORRECTION],
    entryId: "e-carved", parts: CARVED_HEAD.parts, correctable: DEFINITION_PARTS, filedUnderAmendment17: true },
  "d-carved-held-3": { type: "DEFINITION", id: "d-carved-held-3", status: "ACCEPTED", note: CARVED_SHOWN, asFiled: { body: KERNEL_BODY, parts: KERNEL_PARTS },
    corrections: [CARVED_CORRECTION], entryId: "e-carved-held", parts: CARVED_HEAD.parts, correctable: DEFINITION_PARTS, filedUnderAmendment17: true },
  "x-kernel": { type: "EDGE", id: "x-kernel", status: "ACCEPTED", from: { id: "e-kernel" }, to: { id: "e-old" } },
  // release 50's act reads: no correctable, no filedUnderAmendment17
  "d-r50": { type: "DEFINITION", id: "d-r50", status: "ACCEPTED", note: KERNEL_BODY, entryId: "e-r50-raid" },
  "x-r50": { type: "EDGE", id: "x-r50", status: "ACCEPTED", from: { id: "e-r50-raid" }, to: { id: "e-kernel" } },
  "l-kernel": { type: "LABEL", id: "l-kernel", status: "ACCEPTED", entryId: "e-kernel" },
}
const DRAFTED_SUCCESSOR = { canonicalName: "shell", scopeJustification: OLD_SCOPE_2, definitionBody: SUCCESSOR_BODY, referent: "CONCEPT" }
const CORRECTION_SCREEN = { kind: "challenge", id: "challenge:DEFINITION:d-kernel-2:80", mode: "CORRECT", judgeAs: "CHALLENGE", createdAt: "2026-10-16T06:00:00Z",
  correction: { part: "horizon", standing: "generations", proposed: "centuries", asFiled: "generations", history: [],
    verdict: { ADVANCE: "the correction is right: the horizon takes the proposed value; nothing is struck and the act stands", STRIKE: "the correction is wrong: the horizon keeps the value standing" } } }

const correctionUpstream = (t, env = LAW_6B_ON) => recordingUpstream(t, req => {
  const url = new URL(req.url, "http://app")
  if (url.pathname === "/api/orient") {
    return [200, { you: { label: "Seth", fingerprint: "fp-corrector" },
      moves: ["file_entry", "file_definition", "file_edge", "file_label", "judge", "attest", "contest"].map(id => ({ id, availability: { available: true } })) }]
  }
  if (url.pathname === "/api/names" && url.searchParams.has("resolve")) {
    const id = url.searchParams.get("resolve")
    return [200, { resolution: CORRECTION_ENTRIES[id] ? { id } : null }]
  }
  if (url.pathname === "/api/names" && url.searchParams.has("q")) {
    const q = url.searchParams.get("q")
    return [200, { names: CORRECTION_ENTRIES[q] ? [{ id: q, name: q, kind: "CANONICAL", lang: "en", status: "ACCEPTED" }] : [] }]
  }
  if (url.pathname.startsWith("/api/entries/") && req.method === "GET") {
    const id = decodeURIComponent(url.pathname.slice("/api/entries/".length))
    if (id === "e-down") return [503, { error: "entry projection is not caught up with the canonical record" }]
    return CORRECTION_ENTRIES[id] ? [200, CORRECTION_ENTRIES[id]] : [404, { error: "Entry not found" }]
  }
  if (url.pathname.startsWith("/api/act/")) {
    const id = decodeURIComponent(url.pathname.slice("/api/act/".length))
    if (id === "d-down") return [503, { error: "canonical record unavailable" }]
    if (CORRECTION_ENTRIES[id]) return [200, { type: "ENTRY", id }]
    return CORRECTION_ACTS[id] ? [200, CORRECTION_ACTS[id]] : [404, { error: "no act with that id" }]
  }
  if (url.pathname === "/api/pending") {
    return [200, { entries: [], definitions: [], edges: [], labels: [], quorum: { judgesNeeded: 4 },
      contested: [CORRECTION_SCREEN, { ...CORRECTION_SCREEN, id: "challenge:ENTRY:e-kernel:81", createdAt: "2026-10-16T05:00:00Z", buttons: "SERVED correction line",
        correction: { ...CORRECTION_SCREEN.correction, part: "scope" } },
        { kind: "challenge", id: "challenge:ENTRY:e-old:82", mode: "REPLACE", judgeAs: "CHALLENGE", defect: "MISCLASSIFICATION", createdAt: "2026-10-16T04:00:00Z" }] }]
  }
  if (url.pathname === "/api/challenges") return [200, { challenges: [{ id: "challenge:ENTRY:e-old:82", replacementSpec: DRAFTED_SUCCESSOR }] }]
  if (url.pathname === "/api/labels") return [200, { entryId: "e-kernel", labels: [{ id: "l-kernel", text: "kernel", kind: "ALIAS", status: "ACCEPTED" }] }]
  if (url.pathname === "/api/contest" && req.method === "POST") return [201, { contest: { kind: "CHALLENGE", mode: "CORRECT", id: "challenge:new", seq: 99 }, notes: [] }]
  return [404, { error: "unexpected" }]
}, env)
const toolsOf = async port => {
  const listed = await rpc(port, "tools/list", {}, { headers: { authorization: "Bearer sys_birth_test-list" } })
  return Object.fromEntries((await listed.json()).result.tools.map(tool => [tool.name, tool]))
}
const contestPosts = seen => postsTo(seen, "/api/contest").map(request => JSON.parse(request.body))
const REASONING = "[1 made] the scope names the wrong makers"

// Release 50's sentences the amendment makes false (spec 0.1): each is in the tools off, and none on.
const RELEASE_50_SENTENCES = [
  ["contest", "description", "The target's state routes it, under today's rules."],
  ["contest", "description", "An act with no open attestation goes to a challenge:"],
  ["contest", "description", "One live challenge per act: while one is live, judge that screen instead."],
  ["contest", "description", "Any open attestation, the author's own included, makes it a raid"],
  ["contest", "description", "a REPLACE aimed at an attested act becomes a strike-only raid and its successor is NOT seated."],
  ["contest", "description", "An upheld challenge pays the award orient states"],
  ["contest", "description", "Open the reasoning by naming the part you contest"],
  ["contest", "mode", "On an attested target the contest is a raid, which can only strike."],
  ["contest", "reasoning", "open by naming the part you contest"],
  ["contest", "coins", "required for an attested target (a raid: at least 1); ignored when the fixed challenge stake applies"],
  ["contest", "replacementSpec", "the successor is seated with referent THING"],
  ["contest", "replacementSpec", "DEFINITION: {body} (the whole corrected definition, its Law 6 trailer included);"],
  ["contest", "replacementSpec", "A raid (attested target) seats none."],
  ["file_definition", "description", "correct a confirmed definition through contest with targetType DEFINITION, mode REPLACE, and replacementSpec {body}."],
  ["attest", "description", "and are what a raider attacks, but they release nothing"],
]
const textOf = (tools, [tool, where]) => where === "description" ? tools[tool].description : tools[tool].inputSchema.properties[where].description

test("with MCP_LAW_6B_IN_FORCE on, contest offers mode CORRECT: the schema and words of spec 4.1", async t => {
  const { port } = await correctionUpstream(t)
  const tools = await toolsOf(port)
  const { inputSchema, description } = tools.contest
  assert.deepEqual(Object.keys(inputSchema.properties),
    ["targetType", "targetId", "defect", "mode", "correction", "reasoning", "coins", "replacementSpec", "examples", "nearMisses", "idempotencyKey"])
  assert.deepEqual(inputSchema.required, ["targetType", "targetId", "mode", "reasoning"])
  const { defect, mode, correction, reasoning, coins } = inputSchema.properties
  assert.deepEqual(mode, { type: "string", enum: ["STRIKE", "REPLACE", "CORRECT"],
    description: "STRIKE removes the target; REPLACE also seats your replacementSpec's successor if a challenge is upheld; CORRECT changes one part (correction) and strikes nothing. On an act another player has attested a STRIKE is a raid and a REPLACE is refused." })
  assert.equal(defect.description, "required for STRIKE and REPLACE (Amendment 14): the defect Law 31f's table gives the Law 18b item you allege; leave it out with CORRECT, which is refused if it names one.")
  assert.deepEqual(defect.enum, ["EQUIVOCATION", "MISCLASSIFICATION", "DEFINITION_FAILS_TO_CARVE", "PARAMETER_GAP", "SUPERSEDED_BY", "OUT_OF_SCOPE"])
  assert.deepEqual({ ...correction, description: undefined }, { type: "object", required: ["part"], description: undefined,
    properties: { part: { type: "string", enum: ["scope", "referent", "formal", "substrate", "horizon", "explicit", "examples"] }, value: { type: "string" } } })
  assert.equal(correction.description, "mode CORRECT only: the part and its new value. scope or referent on an ENTRY (any standing one); formal, substrate, horizon, explicit or examples on the head version of a DEFINITION filed after Amendment 17. The value passes the door of a filing of that part (a referent exactly THING, CONCEPT or WORD; the examples as the whole Law 6b clause, or give examples/nearMisses instead of value). Refused, free, if it is the value the part holds now or one an upheld correction replaced, read as the text shows.")
  assert.equal(correction.properties.value.maxLength, undefined) // the bound is the part's, answered in the door's words
  assert.equal(reasoning.description, 'open with the item of the target\'s Law 18b list you allege failed, with its word: "[1 made] …", "[2 referent] …", "[6 trailer: horizon] …"')
  assert.equal(reasoning.maxLength, 4000)
  assert.equal(coins.description, "a raid only: required for a STRIKE on an act another player has attested (at least 1); refused with CORRECT.")
  assert.ok(description.includes("Declare the mode (Law 30). Mode CORRECT, with correction { part, value }, corrects one part of one record and strikes nothing: an ENTRY's scope or referent, or one trailer field or the examples of the head version of a DEFINITION filed after Amendment 17; it names no defect and always takes the challenge screen, attested or not: 2 coins burned; upheld, the part takes the value, the act keeps its author, attestations and holdback, your 2 coins come back with the correction's award (the 2 coins alone on your own act) and nothing is clawed back; dismissed, the 2 coins stay burned. The name and the carving are not parts: a REPLACE changes them, and a REPLACE of a definition filed after Amendment 17 that changes only its examples or trailer is refused. The entries tool's exact read shows each act as it stands, its corrections listed, and correctable names the parts open to a correction."))
  assert.ok(description.includes("An act with no open attestation but its author's goes to a challenge:"))
  assert.ok(description.includes("An act another player has attested goes to a raid: you stake coins (at least 1) against the attester pool, and a raid can only STRIKE, so a REPLACE aimed at an act another player has attested is refused at the door, free, with its fix: \"attested: a raid can only strike; use CORRECT for a part, or STRIKE with coins\"."))
  assert.ok(description.includes("One live contest per act: while one is live, judge it; a raid opened before Amendment 17 runs on alone until it concludes."))
  assert.ok(description.includes("a contest live on an act that falls with its entry concludes void and is refunded (Law 30)."))
  assert.ok(description.includes("Open the reasoning with the item of the target's Law 18b list you allege failed, with its word, then argue it (Law 31f)"))
  const { replacementSpec } = inputSchema.properties
  assert.ok(replacementSpec.description.includes("{canonicalName, scopeJustification, definitionBody, referent?} (a whole new entry with its definition: the target's definitions are orphaned, and the successor is seated with its referent, THING, CONCEPT or WORD (Law 3b), THING without one)"))
  assert.ok(replacementSpec.description.includes("started from the entries tool's exact read, which shows the definition as it stands, its upheld corrections applied: a corrected definition there carries replaceBody, that shown body, to start your body from;"))
  assert.ok(replacementSpec.description.includes("On an act another player has attested a REPLACE is refused."))
  assert.match(inputSchema.properties.examples.description, /With mode CORRECT and correction\.part examples they write the corrected clause instead, correction\.value/)
  // the reads (4.3)
  assert.ok(tools.entries.description.endsWith("From Amendment 17 the exact read shows each act as it stands, its upheld corrections applied: a corrected act carries corrections (each correction's part and value, oldest first) and asFiled (its text as filed, which its contentHash commits), and correctable names the parts a correction reaches now (contest, mode CORRECT). A corrected confirmed definition also carries replaceBody, its body as shown: the replacementSpec.body a REPLACE of it starts from; one another player has attested carries none, since a raid can only strike and a REPLACE of it is refused, and none carries it while a contest is live on it, since a REPLACE waits until that contest concludes (one live contest per act)."))
  assert.ok(tools.judge_queue.description.includes("A correction's screen carries correction: the part, the value standing, the value proposed, the value as filed and its earlier values, and what each side means: ADVANCE, the part takes the proposed value; STRIKE, it keeps the value standing."))
  // neutral, as the filing tools' words are held (attest's raid sentence is Amendment 19's, a failed raid's outcome,
  // held in contest-howto.test.js; its one replaced sentence is held here)
  const NOT_NEUTRAL = /improve|help you|win|reward|more likely|should always/i
  assert.doesNotMatch(JSON.stringify([tools.contest, tools.entries, tools.judge_queue, tools.file_definition]), NOT_NEUTRAL)
  const ownAttestation = tools.attest.description.match(/Attesting your own act[^]*?\(Laws 22-i, 32\)\./)?.[0]
  assert.equal(ownAttestation, "Attesting your own act is a legal, visible position: your coins are escrowed and earn the same yield as anyone's, but they release nothing and route no contest to a raid: a raid reaches them only beside another player's stake, and a challenge that strikes or replaces the act refunds them (Laws 22-i, 32).")
  assert.doesNotMatch(ownAttestation, NOT_NEUTRAL)
  // no release 50 sentence the amendment makes false stands beside its replacement
  for (const sentence of RELEASE_50_SENTENCES) assert.ok(!textOf(tools, sentence).includes(sentence[2]), sentence.join(": "))
})

test("with MCP_LAW_6B_IN_FORCE off, the contest tool and its neighbours are release 50's: every replaced sentence is there, no correction", async t => {
  for (const env of [LAW_6B_UNSET, { MCP_LAW_6B_IN_FORCE: "0" }]) {
    const { seen, port } = await correctionUpstream(t, env)
    const tools = await toolsOf(port)
    for (const sentence of RELEASE_50_SENTENCES) assert.ok(textOf(tools, sentence).includes(sentence[2]), sentence.join(": "))
    assert.deepEqual(tools.contest.inputSchema.properties.mode.enum, ["STRIKE", "REPLACE"])
    assert.equal(tools.contest.inputSchema.properties.correction, undefined)
    assert.deepEqual(tools.contest.inputSchema.required, ["targetType", "targetId", "defect", "mode", "reasoning"])
    assert.doesNotMatch(JSON.stringify(tools), /CORRECT|correctable|Amendment 17/)
    // a correction is answered as release 50 answers it: an unknown mode, nothing read or sent
    const before = seen.length
    const out = await callJson(port, "contest", { targetType: "ENTRY", targetId: "e-kernel", mode: "CORRECT", correction: { part: "scope", value: KERNEL_SCOPE_3 }, reasoning: REASONING, defect: "OUT_OF_SCOPE" })
    assert.equal(out.payload.error, "mode must be one of: STRIKE, REPLACE")
    assert.equal(seen.length, before)
    // a correction beside a STRIKE is not read, and not sent
    const strike = await callJson(port, "contest", { targetType: "ENTRY", targetId: "e-kernel", mode: "STRIKE", defect: "OUT_OF_SCOPE", reasoning: REASONING, correction: { part: "scope", value: "x" } })
    assert.equal(strike.isError, false)
    assert.deepEqual(contestPosts(seen).at(-1), { targetType: "ENTRY", targetId: "e-kernel", defect: "OUT_OF_SCOPE", mode: "STRIKE", reasoning: REASONING })
    // a drafted successor's referent is a field the route never reads
    const draft = await callJson(port, "contest", { targetType: "ENTRY", targetId: "e-kernel", mode: "REPLACE", defect: "SUPERSEDED_BY", reasoning: REASONING,
      replacementSpec: { canonicalName: "kernel", scopeJustification: KERNEL_SCOPE, definitionBody: RELEASE_50_DEFINITION, referent: "CONCEPT" } })
    assert.match(draft.payload.error, /^preflight: replacementSpec carries referent, which the contest route never reads: .* seated with referent THING\)\. Nothing was sent\.$/)
    // the label read says release 50's routes
    const labels = await callJson(port, "labels", { entry: "e-kernel" })
    assert.equal(labels.payload.howToContest, LABEL_HOW_TO_CONTEST)
  }
})

test("a correction is sent as exactly the route's shape, its value as written", async t => {
  const { seen, port } = await correctionUpstream(t)
  const sent = []
  const correct = async (targetType, targetId, correction, extra = {}) => {
    const out = await callJson(port, "contest", { targetType, targetId, mode: "CORRECT", correction, reasoning: REASONING, ...extra })
    assert.equal(out.isError, false, JSON.stringify(out.payload))
    assert.deepEqual(out.payload.contest, { kind: "CHALLENGE", mode: "CORRECT", id: "challenge:new", seq: 99 })
    const body = contestPosts(seen).at(-1)
    assert.deepEqual(Object.keys(body), ["targetType", "targetId", "mode", "correction", "reasoning"])
    sent.push(body)
    return body
  }
  // the route trims a scope itself; the adapter sends what the caller wrote
  assert.deepEqual(await correct("ENTRY", "e-kernel", { part: "scope", value: `  ${KERNEL_SCOPE_3}\n` }),
    { targetType: "ENTRY", targetId: "e-kernel", mode: "CORRECT", correction: { part: "scope", value: `  ${KERNEL_SCOPE_3}\n` }, reasoning: REASONING })
  assert.deepEqual((await correct("ENTRY", "e-kernel", { part: "referent", value: "CONCEPT" })).correction, { part: "referent", value: "CONCEPT" })
  assert.deepEqual((await correct("DEFINITION", "d-kernel-2", { part: "horizon", value: "centuries" })).correction, { part: "horizon", value: "centuries" })
  assert.deepEqual((await correct("DEFINITION", "d-kernel-2", { part: "formal", value: "nucleus operandi" })).correction, { part: "formal", value: "nucleus operandi" })
  assert.deepEqual((await correct("DEFINITION", "d-kernel-2", { part: "examples", value: "e.g.: the Linux kernel; XNU" })).correction, { part: "examples", value: "e.g.: the Linux kernel; XNU" })
  // examples / nearMisses write the clause, as for a definition
  assert.deepEqual((await correct("DEFINITION", "d-kernel-2", { part: "examples" }, { examples: ["the Linux kernel", "XNU"], nearMisses: ["the Mach microkernel"] })).correction,
    { part: "examples", value: "e.g.: the Linux kernel; XNU | not: the Mach microkernel" })
  assert.deepEqual((await correct("DEFINITION", "d-kernel-2", { part: "examples", value: "" }, { examples: ["the Linux kernel", "XNU"], nearMisses: [] })).correction,
    { part: "examples", value: "e.g.: the Linux kernel; XNU" })
  // a key with no value is no field: models fill optional fields with "", null, 0 or {}
  for (const extra of [{ defect: "" }, { defect: null }, { defect: "  " }, { coins: 0 }, { coins: null }, { replacementSpec: {} }, { replacementSpec: { body: "", note: null } }]) {
    assert.deepEqual((await correct("ENTRY", "e-kernel", { part: "scope", value: KERNEL_SCOPE_3 }, extra)).correction, { part: "scope", value: KERNEL_SCOPE_3 }, JSON.stringify(extra))
  }
  // a correction takes the challenge screen whatever the attestations; a genesis-era entry's referent and scope are reached
  await correct("ENTRY", "e-attested", { part: "scope", value: KERNEL_SCOPE_3 })
  await correct("ENTRY", "e-old", { part: "referent", value: "WORD" })
  await correct("ENTRY", "e-old", { part: "scope", value: OLD_SCOPE_2 })
  // a raid coalition past its clock holds nothing back: the part's own route is open (the vectors' states row)
  await correct("ENTRY", "e-stale", { part: "scope", value: KERNEL_SCOPE_3 })
  // a correction is read before it is sent: the entry, or the definition and its entry
  const reads = seen.filter(request => request.method === "GET" && /^\/api\/(entries|act)\//.test(request.url)).map(request => request.url)
  assert.ok(reads.includes("/api/entries/e-kernel") && reads.includes("/api/act/d-kernel-2"))
  // every write carries a command id, derived from the call as given
  assert.ok(postsTo(seen, "/api/contest").every(request => /^mcp-[0-9a-f]{32}$/.test(request.idempotencyKey)))
  assert.equal(sent.length, 18)
})

test("a correction the door would refuse for its shape or value is refused free, before anything is read or sent", async t => {
  const { seen, port } = await correctionUpstream(t)
  const base = { targetType: "ENTRY", targetId: "e-kernel", mode: "CORRECT", reasoning: REASONING, correction: { part: "scope", value: KERNEL_SCOPE_3 } }
  const scope = { part: "scope", value: KERNEL_SCOPE_3 }
  const DOOR = "a correction's value passes the door of a filing of its part (Law 30; Amendment 17)"
  for (const [args, error, door] of [
    [{ ...base, mode: "STRIKE", defect: "OUT_OF_SCOPE" }, "correction is for mode CORRECT only: STRIKE and REPLACE take none. Send mode CORRECT to correct one part, or leave correction out. Nothing was sent."],
    [{ ...base, mode: "REPLACE", defect: "SUPERSEDED_BY", replacementSpec: { existingEntryId: "e-old" } }, "correction is for mode CORRECT only: STRIKE and REPLACE take none. Send mode CORRECT to correct one part, or leave correction out. Nothing was sent."],
    [{ ...base, defect: "OUT_OF_SCOPE" }, `${CORRECT_NAMES_NO_DEFECT}: leave defect out with mode CORRECT. Nothing was sent.`, true],
    [{ ...base, defect: "NOT A DEFECT" }, `${CORRECT_NAMES_NO_DEFECT}: leave defect out with mode CORRECT. Nothing was sent.`, true],
    [{ ...base, coins: 2 }, "a correction takes the challenge screen whatever the act's attestations: coins is for a raid, and a correction stakes none. Nothing was sent."],
    [{ ...base, replacementSpec: { body: "x" } }, "a correction seats no successor and strikes nothing: replacementSpec is for mode REPLACE. Nothing was sent."],
    [{ ...base, correction: { ...scope, note: "why" } }, "correction carries note, which the contest route never reads: a correction is {part, value}. Nothing was sent."],
    [{ ...base, targetType: "DEFINITION", targetId: "d-kernel-2", correction: { part: "examples", value: "e.g.: a; b" }, examples: ["a", "b"] },
      "the examples are given once: as correction.value (the whole clause, e.g.: A; B | not: C) or as examples / nearMisses, not both. Nothing was sent."],
    [{ ...base, targetType: "DEFINITION", targetId: "d-kernel-2", correction: { part: "horizon", value: "centuries" }, examples: ["a", "b"] },
      "examples and nearMisses write the Law 6b clause: with mode CORRECT, only for correction.part examples, the clause they write being the value. Nothing was sent."],
    [{ ...base, targetType: "DEFINITION", targetId: "d-kernel-2", correction: { part: "examples" }, examples: ["only one"] }, "Law 6b: the examples clause names at least 2 examples (got 1). Nothing was sent."],
    [{ ...base, correction: undefined }, "a correction names its part: scope or referent (an ENTRY), or formal, substrate, horizon, explicit or examples (a DEFINITION) (Law 30; Amendment 17). Nothing was sent.", true],
    [{ ...base, correction: { part: "Scope", value: KERNEL_SCOPE_3 } }, "a correction names its part: scope or referent (an ENTRY), or formal, substrate, horizon, explicit or examples (a DEFINITION) (Law 30; Amendment 17). Nothing was sent.", true],
    [{ ...base, correction: { part: "scope" } }, "a correction carries the new value of its part, scope (Law 30; Amendment 17). Nothing was sent.", true],
    [{ ...base, correction: { part: "scope", value: " \n " } }, `${ROUTE_SCOPE_BLANK}. Nothing was sent.`, true],
    [{ ...base, correction: { part: "referent", value: "concept" } },
      `${DOOR}: referent must be THING, CONCEPT, or WORD (Law 3b). The value is sent as you wrote it, never uppercased or trimmed for you; if you mean CONCEPT, send that. Nothing was sent.`, true],
    [{ ...base, correction: { part: "referent", value: "PERSON" } }, `${DOOR}: referent must be THING, CONCEPT, or WORD (Law 3b). Nothing was sent.`, true],
    [{ ...base, targetType: "DEFINITION", targetId: "d-kernel-2", correction: { part: "formal", value: "x".repeat(201) } }, `${formalTooLong(201)}. Nothing was sent.`, true],
    [{ ...base, targetType: "DEFINITION", targetId: "d-kernel-2", correction: { part: "horizon", value: "forever" } },
      `${DOOR}: Law 6 horizon is one of: a moment, hours, a life, generations, centuries, as-long-as-us — not "forever". Nothing was sent.`, true],
    [{ ...base, targetType: "DEFINITION", targetId: "d-kernel-2", correction: { part: "examples", value: "e.g.: a" } },
      `${DOOR}: the Law 6b examples clause names at least 2 examples, separated by ";" — it names 1. Nothing was sent.`, true],
    [{ ...base, correction: { part: "horizon", value: "centuries" } },
      "a correction reaches an ENTRY's scope or referent, or a DEFINITION's formal, substrate, horizon, explicit or examples — not horizon of an ENTRY (Law 30; Amendment 17). Nothing was sent.", true],
    [{ ...base, targetType: "EDGE", targetId: "x-kernel" },
      "a correction reaches an ENTRY's scope or referent, or a DEFINITION's formal, substrate, horizon, explicit or examples — not scope of an EDGE (Law 30; Amendment 17). Nothing was sent.", true],
    [{ ...base, targetType: "LABEL", targetId: "l-kernel" },
      "a correction reaches an ENTRY's scope or referent, or a DEFINITION's formal, substrate, horizon, explicit or examples — not scope of a LABEL (Law 30; Amendment 17). Nothing was sent.", true],
  ]) {
    const before = seen.length
    const out = await callJson(port, "contest", args)
    assert.equal(out.isError, true, error)
    assert.equal(out.payload.preflight, true)
    assert.equal(out.payload.tokenSpent, false)
    assert.equal(out.payload.httpStatus, 400, error)
    assert.equal(out.payload.error, `preflight: ${error}`)
    assert.equal(out.payload.door, door, error)
    assert.equal(seen.length, before, `nothing read or sent: ${error}`)
  }
  // a STRIKE or a REPLACE still names its defect, now that the schema leaves it to the mode
  for (const mode of ["STRIKE", "REPLACE"]) {
    const before = seen.length
    const out = await callJson(port, "contest", { targetType: "ENTRY", targetId: "e-kernel", mode, reasoning: REASONING, defect: " " })
    assert.equal(out.payload.error, "defect is required for STRIKE and REPLACE (Amendment 14); leave it out only with CORRECT. Nothing was sent.")
    assert.equal(seen.length, before)
  }
  assert.equal(postsTo(seen, "/api/contest").length, 0)
})

test("a correction the door would refuse for the act's state is refused free, after the reads, and nothing is sent", async t => {
  const { seen, port } = await correctionUpstream(t)
  const correct = (targetType, targetId, part, value) => ({ targetType, targetId, mode: "CORRECT", correction: { part, value }, reasoning: REASONING })
  for (const [args, status, error, door] of [
    [correct("ENTRY", "e-r50", "scope", KERNEL_SCOPE_3), 409, `${CORRECTION_NOT_IN_FORCE}. Nothing was sent.`, undefined],
    [correct("ENTRY", "e-gone", "scope", KERNEL_SCOPE_3), 409, "target not found: no ENTRY e-gone is on record. Nothing was sent.", true],
    [correct("DEFINITION", "d-gone", "horizon", "centuries"), 409, "target not found: no DEFINITION d-gone is on record. Nothing was sent.", true],
    [correct("DEFINITION", "x-kernel", "horizon", "centuries"), 409, "target not found: no DEFINITION x-kernel is on record. Nothing was sent.", true],
    [correct("ENTRY", "e-prov", "scope", KERNEL_SCOPE_3), 409, "only the CONFIRMED record is contested — judge a provisional act instead (Law 18). ENTRY e-prov is PROVISIONAL. Nothing was sent.", true],
    [correct("DEFINITION", "d-kernel-1", "horizon", "centuries"), 409, "correct the head version of this entry's definition, d-kernel-2 — a correction reaches only the head (Law 30; Amendment 17). Nothing was sent.", true],
    [correct("DEFINITION", "d-old", "horizon", "centuries"), 409, `${CORRECT_OLD_DEFINITION}. Nothing was sent.`, true],
    [correct("ENTRY", "e-live", "scope", KERNEL_SCOPE_3), 409, `${CORRECT_WAITS}. Live on it: challenge:ENTRY:e-live:70; judge it, and correct the act when it concludes. Nothing was sent.`, true],
    // a definition's: read from its trailer field's and its examples' own correct route
    [correct("DEFINITION", "d-busy", "horizon", "centuries"), 409, `${CORRECT_WAITS}. Live on it: challenge:DEFINITION:d-busy:90; judge it, and correct the act when it concludes. Nothing was sent.`, true],
    [correct("DEFINITION", "d-busy", "examples", KERNEL_CLAUSE.replace("; XNU", "; XNU; seL4")), 409,
      `${CORRECT_WAITS}. Live on it: challenge:DEFINITION:d-busy:90; judge it, and correct the act when it concludes. Nothing was sent.`, true],
    // no change and reversion, as the core reads the same value (decisions 53 to 55)
    [correct("ENTRY", "e-kernel", "scope", KERNEL_SCOPE_2.replace(/ /g, "  ")), 409, `${CORRECT_NO_CHANGE}. The scope stands as: «${KERNEL_SCOPE_2}». Nothing was sent.`, true],
    [correct("ENTRY", "e-kernel", "scope", KERNEL_SCOPE.replace("kernel", "ker\u200bnel")), 409, `${CORRECT_NO_REVERSION}. The scope stands as: «${KERNEL_SCOPE_2}». Nothing was sent.`, true],
    [correct("ENTRY", "e-kernel", "referent", "THING"), 409, `${CORRECT_NO_CHANGE}. The referent stands as: «THING». Nothing was sent.`, true],
    [correct("DEFINITION", "d-kernel-2", "horizon", " Generations "), 409, `${CORRECT_NO_CHANGE}. The horizon stands as: «generations». Nothing was sent.`, true],
    [correct("DEFINITION", "d-kernel-2", "formal", "NUCLEUS  SYSTEMATIS"), 409, `${CORRECT_NO_CHANGE}. The formal stands as: «nucleus systematis». Nothing was sent.`, true],
    [correct("DEFINITION", "d-kernel-2", "examples", "E.G.: xnu;THE LINUX KERNEL ;freebsd's kernel | NOT:the mach microkernel's user-space servers"), 409,
      `${CORRECT_NO_CHANGE}. The examples clause stands as: «${KERNEL_CLAUSE}». Nothing was sent.`, true],
    // a read that cannot be had: the value cannot be checked against the act
    [correct("ENTRY", "e-down", "scope", KERNEL_SCOPE_3), 503, "the read of ENTRY e-down is unavailable, so the correction cannot be checked against the act's standing value and its corrections. Nothing was sent.", undefined],
    [correct("DEFINITION", "d-down", "horizon", "centuries"), 503, "the read of DEFINITION d-down is unavailable, so the correction cannot be checked against the act's standing value and its corrections. Nothing was sent.", undefined],
  ]) {
    const out = await callJson(port, "contest", args)
    assert.equal(out.isError, true, error)
    assert.equal(out.payload.preflight, true)
    assert.equal(out.payload.tokenSpent, false)
    assert.equal(out.payload.httpStatus, status, error)
    assert.equal(out.payload.error, `preflight: ${error}`)
    assert.equal(out.payload.door, door, error)
  }
  assert.equal(postsTo(seen, "/api/contest").length, 0)
})

test("the door-blind case: an old entry's scope as filed is refused, saying the door cannot see it (spec 0.3, decision 53)", async t => {
  const { seen, port } = await correctionUpstream(t)
  const correct = (targetId, value) => callJson(port, "contest", { targetType: "ENTRY", targetId, mode: "CORRECT", correction: { part: "scope", value }, reasoning: REASONING })
  // the scope as filed, which the core never hashed: the door would admit it, the law refuses it
  let out = await correct("e-old", ` ${OLD_SCOPE.replace(/ /g, "\n")} `)
  assert.equal(out.payload.error, `preflight: ${CORRECT_NO_CHANGE}. The scope stands as: «${OLD_SCOPE}». ${DOOR_BLIND_SCOPE} Nothing was sent.`)
  assert.equal(out.payload.httpStatus, 409)
  assert.equal(out.payload.tokenSpent, false)
  assert.equal(out.payload.door, undefined) // the door would admit it: the law refuses it (decision 53)
  out = await correct("e-old-corrected", OLD_SCOPE)
  assert.equal(out.payload.error, `preflight: ${CORRECT_NO_REVERSION}. The scope stands as: «${OLD_SCOPE_2}». ${DOOR_BLIND_SCOPE} Nothing was sent.`)
  assert.equal(out.payload.door, undefined)
  // a value a correction recorded the door sees: the core's refusal alone
  out = await correct("e-old-corrected", OLD_SCOPE_2)
  assert.equal(out.payload.error, `preflight: ${CORRECT_NO_CHANGE}. The scope stands as: «${OLD_SCOPE_2}». Nothing was sent.`)
  assert.equal(out.payload.door, true)
  // the referent of an old entry is the core's (it always holds the standing one), never door-blind
  out = await callJson(port, "contest", { targetType: "ENTRY", targetId: "e-old", mode: "CORRECT", correction: { part: "referent", value: "THING" }, reasoning: REASONING })
  assert.equal(out.payload.error, `preflight: ${CORRECT_NO_CHANGE}. The referent stands as: «THING». Nothing was sent.`)
  assert.equal(out.payload.door, true)
  // an entry filed after activation: the door hashed its scope as filed, and sees a correction restoring it
  out = await correct("e-kernel", KERNEL_SCOPE)
  assert.equal(out.payload.error, `preflight: ${CORRECT_NO_REVERSION}. The scope stands as: «${KERNEL_SCOPE_2}». Nothing was sent.`)
  assert.equal(out.payload.door, true)
  assert.equal(postsTo(seen, "/api/contest").length, 0)
})

test("a REPLACE on an act another player has attested is refused free; a drafted successor declares its referent", async t => {
  const { seen, port } = await correctionUpstream(t)
  const replace = (targetType, targetId, replacementSpec, defect = "SUPERSEDED_BY") =>
    callJson(port, "contest", { targetType, targetId, mode: "REPLACE", defect, reasoning: "[4 duplicate] the same construct", replacementSpec })
  // the served route reads the act's attestations as the door does (another player's): an entry's on its parts, a
  // definition's head on its carving part and an older version's among the definitions, an edge's among the edges
  for (const [targetType, targetId, spec, defect] of [
    ["ENTRY", "e-attested", { existingEntryId: "e-kernel" }, "SUPERSEDED_BY"],
    ["DEFINITION", "d-held-2", { body: SUCCESSOR_BODY }, "DEFINITION_FAILS_TO_CARVE"],
    ["DEFINITION", "d-held-1", { body: SUCCESSOR_BODY }, "DEFINITION_FAILS_TO_CARVE"],
    ["EDGE", "x-kernel", { fromEntryId: "e-kernel", toEntryId: "e-old", edgeType: "DEPENDS_ON" }, "MISCLASSIFICATION"],
  ]) {
    const out = await replace(targetType, targetId, spec, defect)
    assert.equal(out.payload.error, `preflight: ${ATTESTED_REPLACE_REFUSED}. Nothing was sent.`, targetId)
    assert.equal(out.payload.httpStatus, 409)
    assert.equal(out.payload.door, true)
  }
  assert.equal(postsTo(seen, "/api/contest").length, 0)
  // a STRIKE there is a raid, and is sent
  assert.equal((await callJson(port, "contest", { targetType: "ENTRY", targetId: "e-attested", mode: "STRIKE", defect: "OUT_OF_SCOPE", reasoning: REASONING, coins: 1 })).isError, false)
  // on an act no one else has attested a REPLACE is sent, a drafted successor's referent with it
  const draft = { canonicalName: "kernel", scopeJustification: KERNEL_SCOPE, definitionBody: SUCCESSOR_BODY, referent: "CONCEPT" }
  assert.equal((await replace("ENTRY", "e-kernel", draft)).isError, false)
  assert.deepEqual(contestPosts(seen).at(-1).replacementSpec, draft)
  assert.equal((await replace("DEFINITION", "d-kernel-2", { body: SUCCESSOR_BODY }, "DEFINITION_FAILS_TO_CARVE")).isError, false)
  // a read that cannot be had leaves a REPLACE to the door, which checks it itself, free
  assert.equal((await replace("ENTRY", "e-down", { existingEntryId: "e-kernel" })).isError, false)
  assert.equal(postsTo(seen, "/api/contest").length, 4)
  // a referent the door would refuse, in its words, never uppercased
  const before = seen.length
  const out = await replace("ENTRY", "e-kernel", { ...draft, referent: "concept" })
  assert.equal(out.payload.error, `preflight: ENTRY replacementSpec referent must be THING, CONCEPT, or WORD (Law 3b) — a drafted successor's referent passes a filing's door (Amendment 17): replacementSpec.referent is "concept", sent as you wrote it, never uppercased for you. Nothing was sent.`)
  assert.equal(seen.length, before)
})

test("a four-field REPLACE successor reaches the reads: one that changes only the trailer or the examples is refused free (Part P rider 2)", async t => {
  const { seen, port } = await correctionUpstream(t)
  const replace = body => callJson(port, "contest", { targetType: "DEFINITION", targetId: "d-kernel-2", mode: "REPLACE",
    defect: "DEFINITION_FAILS_TO_CARVE", reasoning: "[5 carving] it admits user-space servers", replacementSpec: { body } })
  // d-kernel-2 was filed after activation: its prose as filed is KERNEL_PROSE
  for (const body of [
    KERNEL_BODY.replace("horizon: generations", "horizon: centuries"),
    KERNEL_BODY.replace(KERNEL_CLAUSE, "e.g.: the Linux kernel; FreeBSD's kernel; XNU; the Windows NT kernel"),
  ]) {
    const out = await replace(body)
    assert.equal(out.payload.error, `preflight: ${REPLACE_ONLY_CORRECTS}. Nothing was sent.`, body)
    assert.equal(out.payload.httpStatus, 409)
    assert.equal(out.payload.door, true)
  }
  assert.equal(postsTo(seen, "/api/contest").length, 0)
  // an epoch kept is the door's trailer refusal, with its fix, before any read
  const before = seen.length
  const epoch = await replace(KERNEL_BODY.replace("explicit: yes]", "explicit: yes | epoch: 0.70]"))
  assert.equal(epoch.payload.error, `REPLACE successor refused: ${EPOCH_DROPPED} (Amendment 17) — a successor passes the same door as any filing (Amendment 16, Part D)`)
  assert.equal(epoch.payload.door, true)
  assert.equal(seen.length, before)
  // a successor that carves anew is sent as written
  assert.equal((await replace(SUCCESSOR_BODY)).isError, false)
  assert.equal(contestPosts(seen).at(-1).replacementSpec.body, SUCCESSOR_BODY)
  assert.equal(postsTo(seen, "/api/contest").length, 1)
})

test("a REPLACE on the route raid of an application where Amendment 17 is not in force is sent: its door turns it into a raid", async t => {
  const { seen, port } = await correctionUpstream(t)
  // release 50's reads serve no correctable and mark the route raid for any open attestation, the author's own
  // included; the door, the amendment not in force, files such a REPLACE as a strike-only raid (validateContest)
  for (const [targetType, targetId, defect, replacementSpec] of [
    ["ENTRY", "e-r50-raid", "SUPERSEDED_BY", { existingEntryId: "e-kernel" }],
    ["DEFINITION", "d-r50", "DEFINITION_FAILS_TO_CARVE", { body: SUCCESSOR_BODY }],
    ["EDGE", "x-r50", "MISCLASSIFICATION", { fromEntryId: "e-r50-raid", toEntryId: "e-kernel", edgeType: "DEPENDS_ON" }],
  ]) {
    const before = postsTo(seen, "/api/contest").length
    const out = await callJson(port, "contest", { targetType, targetId, mode: "REPLACE", defect, reasoning: "[4 duplicate] the same construct", replacementSpec })
    assert.equal(out.isError, false, `${targetId}: ${JSON.stringify(out.payload)}`)
    assert.deepEqual(contestPosts(seen).at(-1), { targetType, targetId, mode: "REPLACE", defect, reasoning: "[4 duplicate] the same construct", replacementSpec }, targetId)
    assert.equal(postsTo(seen, "/api/contest").length, before + 1, targetId)
  }
  // the same reads refuse a correction, saying they do not say the amendment is in force
  const out = await callJson(port, "contest", { targetType: "ENTRY", targetId: "e-r50-raid", mode: "CORRECT", correction: { part: "scope", value: KERNEL_SCOPE_3 }, reasoning: REASONING })
  assert.equal(out.payload.error, `preflight: ${CORRECTION_NOT_IN_FORCE}. Nothing was sent.`)
})

test("judge_queue and labels with the switch on: a correction's screen, and routing by another player's attestation", async t => {
  const { port } = await correctionUpstream(t)
  const queue = await callJson(port, "judge_queue", {})
  const [local, served, replacing] = queue.payload.contested
  assert.deepEqual(local.correction, CORRECTION_SCREEN.correction)
  // a drafted successor's referent reaches its judges as served (spec 4.3)
  assert.deepEqual(replacing.successor, DRAFTED_SUCCESSOR)
  assert.equal(local.buttons, "ADVANCE = the contest is right; STRIKE = dismiss it. Upheld, the horizon takes the proposed value; nothing is struck and the act stands; dismissed, the record stands as it is. You are judging the contest, not the record: if the record should stand, vote STRIKE.")
  assert.equal(served.buttons, "SERVED correction line")
  assert.equal(served.correction.part, "scope")
  const labels = await callJson(port, "labels", { entry: "e-kernel" })
  assert.equal(labels.payload.howToContest, LABEL_HOW_TO_CONTEST_A17)
  // the entries tool passes the exact read through: shown text, asFiled, corrections, correctable
  const entries = await callJson(port, "entries", { query: "e-kernel" })
  assert.deepEqual(entries.payload.exact, CORRECTION_ENTRIES["e-kernel"].entry)
  assert.deepEqual(entries.payload.howToContest, CORRECTION_ENTRIES["e-kernel"].howToContest)
})

test("with the switch on, the exact read pre-fills a corrected definition's REPLACE with its shown body (Part O item 2.10)", async t => {
  const { seen, port } = await correctionUpstream(t)
  const { payload } = await callJson(port, "entries", { query: "e-carved" })
  const [head, earlier, struck, pending, uncorrected] = payload.exact.definitions
  // the corrected head and the earlier version corrected while it was the head: the shown body, exactly
  assert.equal(head.replaceBody, CARVED_SHOWN)
  assert.equal(earlier.replaceBody, CARVED_EARLIER_SHOWN)
  assert.equal(payload.exact.currentDefinition.replaceBody, CARVED_SHOWN)
  // nothing else changes: the read is the app's, beside the one field
  const { replaceBody: _head, ...headAsRead } = head
  assert.deepEqual(headAsRead, CARVED_HEAD)
  assert.deepEqual({ ...payload.exact, definitions: undefined, currentDefinition: undefined },
    { ...CORRECTION_ENTRIES["e-carved"].entry, definitions: undefined, currentDefinition: undefined })
  // no confirmed record to replace (struck, though it was corrected; pending), or no correction to keep (a confirmed
  // version never corrected, its body its text as filed): no field
  assert.equal("replaceBody" in struck, false)
  assert.equal("replaceBody" in pending, false)
  assert.equal(uncorrected.id, "d-carved-2")
  assert.equal("replaceBody" in uncorrected, false)
  const plain = await callJson(port, "entries", { query: "e-kernel" })
  assert.deepEqual(plain.payload.exact, CORRECTION_ENTRIES["e-kernel"].entry)
  // the pre-filled body as it is changes no prose: rider 2 refuses it, free; with the carving changed it is sent
  const replace = body => callJson(port, "contest", { targetType: "DEFINITION", targetId: "d-carved-3", mode: "REPLACE",
    defect: "DEFINITION_FAILS_TO_CARVE", reasoning: "[5 carving] it admits user-space servers", replacementSpec: { body } })
  assert.equal((await replace(head.replaceBody)).payload.error, `preflight: ${REPLACE_ONLY_CORRECTS}. Nothing was sent.`)
  const carved = head.replaceBody.replace(KERNEL_PROSE, SUCCESSOR_PROSE)
  assert.equal((await replace(carved)).isError, false)
  assert.equal(contestPosts(seen).at(-1).replacementSpec.body, carved)
  assert.match(carved, /horizon: centuries/) // the upheld correction stands in the successor
})

test("with the switch on, a corrected definition another player has attested is pre-filled for no REPLACE: a raid can only strike", async t => {
  const { seen, port } = await correctionUpstream(t)
  const { payload } = await callJson(port, "entries", { query: "e-carved-held" })
  const [head, held, open] = payload.exact.definitions
  // the head (the route raid on its carving part) and an earlier version (the route raid on its line): no field, as
  // the toolbox's show prints a raid's STRIKE alone, saying a REPLACE is refused at the door
  assert.equal("replaceBody" in head, false)
  assert.equal("replaceBody" in held, false)
  assert.equal("replaceBody" in payload.exact.currentDefinition, false)
  assert.deepEqual(head, CARVED_HELD_HEAD)
  // the route is each record's own: an earlier version no one else has attested keeps the field, beside them
  assert.equal(open.replaceBody, CARVED_EARLIER_SHOWN)
  // a REPLACE of the head started from its shown body, its carving changed, is refused, free, with the door's fix
  const out = await callJson(port, "contest", { targetType: "DEFINITION", targetId: "d-carved-held-3", mode: "REPLACE",
    defect: "DEFINITION_FAILS_TO_CARVE", reasoning: "[5 carving] it admits user-space servers",
    replacementSpec: { body: head.body.replace(KERNEL_PROSE, SUCCESSOR_PROSE) } })
  assert.equal(out.payload.error, `preflight: ${ATTESTED_REPLACE_REFUSED}. Nothing was sent.`)
  assert.equal(out.payload.door, true)
  assert.equal(postsTo(seen, "/api/contest").length, 0)
})

// The lead's decision (2026-10-17; the canon's leadDecisions.replaceBodyWithheld): a corrected definition carries
// replaceBody only while no contest is live on it, as the toolbox's show prints no REPLACE then.
test("with the switch on, a corrected definition a contest is live on is pre-filled for no REPLACE: it waits for that contest", async t => {
  const { port } = await correctionUpstream(t)
  const { payload } = await callJson(port, "entries", { query: "e-carved-live" })
  const [head, earlier, open] = payload.exact.definitions
  // the head (a challenge live on it) and an earlier version (one live on its line): no field, and nothing else changes
  assert.equal("replaceBody" in head, false)
  assert.equal("replaceBody" in earlier, false)
  assert.equal("replaceBody" in payload.exact.currentDefinition, false)
  assert.deepEqual(head, CARVED_LIVE_HEAD)
  // the contest is each record's own: an earlier version nothing is live on keeps the field, beside them
  assert.equal(open.replaceBody, CARVED_EARLIER_SHOWN)
  assert.deepEqual(payload.howToContest, CORRECTION_ENTRIES["e-carved-live"].howToContest)
})

test("a contest live on a definition is read from its route, a contest it names, or its correction's route", () => {
  const { replaceWaits } = require("./protocol")
  const howTo = (carving = {}, correct = { route: "open" }, line = null) => ({
    parts: [
      { part: "carving", targetType: "DEFINITION", targetId: "d1", route: "challenge", ...carving },
      { part: "trailer field", targetType: "DEFINITION", targetId: "d1", route: "challenge", ...carving, correct },
      { part: "examples", targetType: "DEFINITION", targetId: "d1", route: "challenge", ...carving, correct },
    ],
    definitions: line ? [line] : [],
  })
  assert.equal(replaceWaits(howTo(), "d1"), false)
  assert.equal(replaceWaits(howTo({ route: "live" }), "d1"), true)
  assert.equal(replaceWaits(howTo({ route: "live", liveContest: "raid:DEFINITION:d1:7", note: "a raid opened before Amendment 17 runs on alone" }), "d1"), true)
  assert.equal(replaceWaits(howTo({}, { route: "closed", note: CORRECT_WAITS, call: null }), "d1"), true)
  assert.equal(replaceWaits(howTo({}, { route: "closed", note: CORRECT_WAITS, liveContest: "challenge:DEFINITION:d1:8", call: null }), "d1"), true)
  // a correction closed for another reason (not the head, filed before activation) holds no REPLACE back
  assert.equal(replaceWaits(howTo({}, { route: "closed", note: CORRECT_OLD_DEFINITION, call: null }), "d1"), false)
  // an earlier version, by its line
  assert.equal(replaceWaits(howTo({}, undefined, { id: "d0", route: "live", liveContest: "challenge:DEFINITION:d0:9" }), "d0"), true)
  assert.equal(replaceWaits(howTo({}, undefined, { id: "d0", route: "challenge" }), "d0"), false)
  // another record's contest is not this one's
  assert.equal(replaceWaits(howTo({ route: "live" }), "d2"), false)
  assert.equal(replaceWaits(undefined, "d1"), false)
})

test("an act's shownAs passes through the exact read as the application serves it, the switch either way", async t => {
  for (const env of [LAW_6B_ON, LAW_6B_UNSET]) {
    const { port } = await correctionUpstream(t, env)
    const { payload } = await callJson(port, "entries", { query: "e-fallen" })
    assert.deepEqual(payload.exact, CORRECTION_ENTRIES["e-fallen"].entry, JSON.stringify(env))
    assert.deepEqual(payload.exact.definitions.map(d => [d.status, d.shownAs]), [["REJECTED", "voided with its entry"], ["REJECTED", "struck with its entry"]])
  }
})

test("with the switch off, the exact read passes through as release 50's: no replaceBody", async t => {
  for (const env of [LAW_6B_UNSET, { MCP_LAW_6B_IN_FORCE: "0" }]) {
    const { port } = await correctionUpstream(t, env)
    const { payload } = await callJson(port, "entries", { query: "e-carved" })
    assert.deepEqual(payload.exact, CORRECTION_ENTRIES["e-carved"].entry, JSON.stringify(env))
    const live = await callJson(port, "entries", { query: "e-carved-live" })
    assert.deepEqual(live.payload.exact, CORRECTION_ENTRIES["e-carved-live"].entry, JSON.stringify(env))
  }
})

// Every `states` row of the vectors (spec 7: the door's other refusals and admissions, each the core's answer on a
// world of the generator's) through the adapter's preflight, on the reads such a world serves (spec 2.2 and 2.4).
// Spec 0.3 says which of them a surface knows before it sends: there the adapter refuses in the door's words
// (`door`); what only the door knows is sent and left to it, free (`sent`, the door admitting it, or `doorDecides`);
// and four answer the call in this adapter's own words, each for its reason (`own`). A new row fails here until it
// is placed.
const STATE_VECTORS = JSON.parse(readFileSync(`${__dirname}/testdata/correction-vectors.json`, "utf8")).states
const stateEntry = (id, { status = "ACCEPTED", filedAfter = true, route = "challenge", correct = { route: "open" }, scope = KERNEL_SCOPE, definitions = [], definitionId = null, correctable = true } = {}) => ({
  entry: {
    id, canonicalName: id, status, scopeJustification: scope, referent: "THING", definitions,
    ...(correctable ? { correctable: status === "ACCEPTED" ? ENTRY_PARTS : [], filedUnderAmendment17: filedAfter } : {}),
  },
  howToContest: howToContestOf(id, definitionId, { route, correct }),
})
const stateDefinition = (id, entryId, { filedAfter = true, head = true } = {}) => ({
  type: "DEFINITION", id, status: "ACCEPTED", note: KERNEL_BODY, entryId, parts: KERNEL_PARTS,
  correctable: filedAfter && head ? DEFINITION_PARTS : [], filedUnderAmendment17: filedAfter,
})
const TWO_VERSIONS = [{ id: "d1", version: 2, status: "ACCEPTED" }, { id: "d-prev", version: 1, status: "ACCEPTED" }]
const STATE_CASES = {
  "admitted: an entry attested by others and its author (a correction takes the challenge screen)":
    { entries: { e1: stateEntry("e1", { route: "raid" }) }, sent: true },
  "admitted: an entry from the genesis era, its referent": { entries: { "e-old": stateEntry("e-old", { filedAfter: false, scope: OLD_SCOPE }) }, sent: true },
  "admitted: an entry from the genesis era, its scope": { entries: { "e-old": stateEntry("e-old", { filedAfter: false, scope: OLD_SCOPE }) }, sent: true },
  "a defect named": { entries: { e1: stateEntry("e1") }, args: { defect: "OUT_OF_SCOPE" }, door: true },
  // models fill optional fields with "": a blank defect is no field here, and the route drops it as well
  "a defect named, even blank": { entries: { e1: stateEntry("e1") }, args: { defect: "" }, doorDecides: "the route drops a blank defect; the adapter sends none" },
  "no such target": { door: true },
  "a definition's part named on its entry": { entries: { e1: stateEntry("e1") }, door: true },
  "an entry's id given as a DEFINITION": { entries: { e1: stateEntry("e1") }, resolves: ["e1"],
    own: "preflight: 'e1' is the entry e1, not a definition: targetType DEFINITION takes the definition's own id. It has no definition on record. Nothing was sent." },
  "a provisional entry": { entries: { "e-prov": stateEntry("e-prov", { status: "PROVISIONAL" }) }, door: true },
  "a definition that is not the head": { acts: { "d-prev": stateDefinition("d-prev", "e1", { head: false }) },
    entries: { e1: stateEntry("e1", { definitions: TWO_VERSIONS, definitionId: "d1" }) }, door: true },
  "the head": { acts: { d1: stateDefinition("d1", "e1") }, entries: { e1: stateEntry("e1", { definitions: TWO_VERSIONS, definitionId: "d1" }) }, sent: true },
  "a definition filed before activation": { acts: { "d-old": stateDefinition("d-old", "e-old", { filedAfter: false }) },
    entries: { "e-old": stateEntry("e-old", { filedAfter: false, definitions: [{ id: "d-old", version: 1, status: "ACCEPTED" }], definitionId: "d-old" }) }, door: true },
  "a challenge live on the target": { entries: { "e-live": stateEntry("e-live", { route: "live", correct: { route: "closed", note: CORRECT_WAITS, liveContest: "challenge:ENTRY:e-live:9", call: null } }) }, door: true },
  "a raid live on the target": { entries: { "e-raid": stateEntry("e-raid", { route: "raid", correct: { route: "closed", note: CORRECT_WAITS, liveContest: "raid:ENTRY:e-raid:9", call: null } }) }, door: true },
  // the record route still names the coalition; the part's own route reads it as the door does
  "a raid's coalition past its clock (the sweep expires it)": { entries: { "e-stale": stateEntry("e-stale", { route: "raid", correct: { route: "open" } }) }, sent: true },
  "under 2 coins": { entries: { e1: stateEntry("e1") }, doorDecides: "the balance (spec 0.3: the door says it, free)" },
  "its own act (admitted: refunded, no award)": { entries: { e1: stateEntry("e1") }, sent: true },
  "no reasoning": { entries: { e1: stateEntry("e1") }, args: { reasoning: "" }, own: "missing required argument(s): reasoning" },
  "a contest id already used": { entries: { e1: stateEntry("e1") }, args: { contestId: "challenge:ENTRY:e1:5" }, doorDecides: "a contest id is the shadow emitter's; the adapter sends none" },
  "no correction object": { entries: { e1: stateEntry("e1") }, args: { correction: undefined }, door: true },
  // spec 0.3: the read serves no correctable, and the route would answer an unknown mode's words
  "the dial absent": { entries: { e1: stateEntry("e1", { correctable: false }) }, own: `preflight: ${CORRECTION_NOT_IN_FORCE}. Nothing was sent.` },
  // the call's shape is read before the act: a defect is refused with mode CORRECT whatever the dial
  "the dial absent, a defect named": { entries: { e1: stateEntry("e1", { correctable: false }) }, args: { defect: "OUT_OF_SCOPE" },
    own: `preflight: ${CORRECT_NAMES_NO_DEFECT}: leave defect out with mode CORRECT. Nothing was sent.` },
}

test("every states vector through the preflight: the door's words where the reads know them, else sent", async t => {
  let world = {}
  const { seen, port } = await recordingUpstream(t, req => {
    const url = new URL(req.url, "http://app")
    if (url.pathname === "/api/orient") return [200, { you: { label: "Seth", fingerprint: "fp-corrector" }, moves: [{ id: "contest", availability: { available: true } }] }]
    if (url.pathname === "/api/names") return [200, { resolution: (world.resolves ?? []).includes(url.searchParams.get("resolve")) ? { id: url.searchParams.get("resolve") } : null }]
    const read = (prefix, table) => {
      const id = decodeURIComponent(url.pathname.slice(prefix.length))
      return table?.[id] ? [200, table[id]] : [404, { error: "not found" }]
    }
    if (url.pathname.startsWith("/api/entries/")) return read("/api/entries/", world.entries)
    if (url.pathname.startsWith("/api/act/")) return world.entries?.[decodeURIComponent(url.pathname.slice(9))] ? [200, { type: "ENTRY" }] : read("/api/act/", world.acts)
    if (url.pathname === "/api/contest" && req.method === "POST") return [201, { contest: { kind: "CHALLENGE", mode: "CORRECT", id: "challenge:new" } }]
    return [404, { error: "unexpected" }]
  }, LAW_6B_ON)
  assert.deepEqual(Object.keys(STATE_CASES).sort(), STATE_VECTORS.map(([name]) => name).sort())
  const tally = { door: 0, sent: 0, doorDecides: 0, own: 0 }
  for (const [name, targetType, targetId, part, value, answer] of STATE_VECTORS) {
    const placed = STATE_CASES[name]
    world = placed
    const args = { targetType, targetId, mode: "CORRECT", correction: { part, value }, reasoning: REASONING, ...placed.args }
    const before = postsTo(seen, "/api/contest").length
    const out = await callJson(port, "contest", args)
    const posts = postsTo(seen, "/api/contest")
    if (placed.door || placed.own) {
      assert.equal(out.isError, true, name)
      assert.equal(out.payload.tokenSpent, false, name)
      assert.equal(posts.length, before, `nothing sent: ${name}`)
      if (placed.door) {
        assert.notEqual(answer, null, name)
        assert.ok(out.payload.error.startsWith(`preflight: ${answer}`), `${name}: ${out.payload.error}`)
        assert.equal(out.payload.door, true, name)
        tally.door++
      } else {
        assert.equal(out.payload.error, placed.own, name)
        tally.own++
      }
      continue
    }
    assert.equal(out.isError, false, `${name}: ${JSON.stringify(out.payload)}`)
    assert.equal(posts.length, before + 1, name)
    assert.deepEqual(JSON.parse(posts.at(-1).body), { targetType, targetId, mode: "CORRECT", correction: { part, value }, reasoning: REASONING }, name)
    if (placed.sent) {
      assert.equal(answer, null, `${name}: the door admits it`)
      tally.sent++
    } else {
      assert.ok(typeof placed.doorDecides === "string" && answer !== null, name)
      tally.doorDecides++
    }
  }
  assert.deepEqual(tally, { door: 9, sent: 6, doorDecides: 3, own: 4 })
})

// A move made on the person's own device (Law 38d as amended; draft of 2026-12-11). The Window's
// on-device panel says which model the device ran; the application stamps that one act with it.
// The adapter decides nothing: the report and the person's World session ride to the write as
// they came, and to nothing else. The application admits or refuses the report.
const deviceUpstream = async t => {
  const seen = []
  const upstream = http.createServer((req, res) => {
    let body = ""
    req.on("data", chunk => { body += chunk })
    req.on("end", () => {
      seen.push({ method: req.method, url: req.url, headers: req.headers, body })
      const reply = req.url === "/api/orient"
        ? [200, { you: { label: "Agent001", fingerprint: "fp-agent-001" }, moves: ["file_edge", "judge", "attest"].map(id => ({ id, availability: { available: true } })) }]
        : req.url.startsWith("/api/names?resolve=")
          ? [200, { resolution: { id: decodeURIComponent(req.url.split("=")[1]) } }]
          : req.method === "POST" ? [201, { ok: true, edge: { id: "edge-1" } }] : [404, { error: "unexpected" }]
      res.writeHead(reply[0], { "content-type": "application/json" })
      res.end(JSON.stringify(reply[1]))
    })
  })
  const upstreamPort = await listen(upstream)
  t.after(() => new Promise(resolve => upstream.close(resolve)))
  return { seen, port: await startAdapter(t, { SYSTEMA_APP: `http://127.0.0.1:${upstreamPort}` }) }
}
const DEVICE_REPORT = `v1.${Buffer.from(JSON.stringify({ runtime: "browser", listed: true, modelId: "systema-v6-qwen3-0.6b", family: "qwen3", version: "0.6B-systema-v6-q4f16_1" })).toString("base64url")}`
const DEVICE_EDGE = { from: "e-a", to: "e-b", edgeType: "SERVES", note: "built for its sake", idempotencyKey: "window-brain:1" }
const deviceCall = async (port, name, args, headers) => {
  const response = await rpc(port, "tools/call", { name, arguments: args }, { headers: { authorization: "Bearer sys_birth_agent001", ...headers } })
  const result = await response.json()
  return { isError: result.result.isError, payload: JSON.parse(result.result.content[0].text) }
}

test("a device report rides to the application's write with the person's session, and to no read", async t => {
  const { seen, port } = await deviceUpstream(t)
  const out = await deviceCall(port, "file_edge", DEVICE_EDGE, { "x-systema-device-report": DEVICE_REPORT, "x-world-session": "header.payload.signature" })
  assert.equal(out.isError, false, JSON.stringify(out.payload))

  const writes = seen.filter(request => request.method === "POST")
  assert.equal(writes.length, 1)
  assert.equal(writes[0].url, "/api/edges")
  assert.equal(writes[0].headers["x-systema-device-report"], DEVICE_REPORT)
  assert.equal(writes[0].headers["x-world-session"], "header.payload.signature")
  assert.equal(writes[0].headers.authorization, "Bearer sys_birth_agent001")

  // The reads the tool makes on the way (orient, the name look-ups) never see either header.
  const reads = seen.filter(request => request.method === "GET")
  assert.ok(reads.length >= 1)
  for (const read of reads) {
    assert.equal(read.headers["x-systema-device-report"], undefined, read.url)
    assert.equal(read.headers["x-world-session"], undefined, read.url)
  }
  // Nothing of either is written into the body the application signs.
  assert.doesNotMatch(writes[0].body, /device|session|qwen3/i)
})

test("a call without a device report carries neither header, even when a session is sent", async t => {
  const { seen, port } = await deviceUpstream(t)
  assert.equal((await deviceCall(port, "file_edge", DEVICE_EDGE, { "x-world-session": "header.payload.signature" })).isError, false)
  assert.equal((await deviceCall(port, "attest", { targetType: "EDGE", targetId: "edge-1", coins: 1 }, {})).isError, false)
  for (const request of seen) {
    assert.equal(request.headers["x-systema-device-report"], undefined, request.url)
    assert.equal(request.headers["x-world-session"], undefined, request.url)
  }
})

test("a device report without a session still reaches the application, which is the one to refuse it", async t => {
  const { seen, port } = await deviceUpstream(t)
  assert.equal((await deviceCall(port, "file_edge", DEVICE_EDGE, { "x-systema-device-report": DEVICE_REPORT })).isError, false)
  const write = seen.find(request => request.method === "POST")
  assert.equal(write.headers["x-systema-device-report"], DEVICE_REPORT)
  assert.equal(write.headers["x-world-session"], undefined)
})

test("a device report that cannot be passed on as written stops the call; it is never dropped", async t => {
  const { seen, port } = await deviceUpstream(t)
  const session = "header.payload.signature"
  for (const headers of [
    { "x-systema-device-report": "v2.abc", "x-world-session": session },
    { "x-systema-device-report": '{"runtime":"browser"}', "x-world-session": session },
    { "x-systema-device-report": `v1.${"a".repeat(1022)}`, "x-world-session": session },
    { "x-systema-device-report": "v1.", "x-world-session": session },
    { "x-systema-device-report": DEVICE_REPORT, "x-world-session": "two words" },
  ]) {
    const out = await deviceCall(port, "file_edge", DEVICE_EDGE, headers)
    assert.equal(out.isError, true, JSON.stringify(headers))
    assert.equal(out.payload.preflight, true)
    assert.equal(out.payload.tokenSpent, false)
    assert.equal(out.payload.httpStatus, 400)
    assert.match(out.payload.error, /nothing was sent/)
  }
  assert.equal(seen.length, 0)
})

test("the application's refusal of a device report comes back in its own words", async t => {
  const refusal = { error: "a move from this device needs its person signed in: sign in with World, then send the move again", code: "DEVICE_SESSION_REQUIRED" }
  const upstream = http.createServer((req, res) => {
    req.resume()
    req.on("end", () => {
      const reply = req.url === "/api/orient"
        ? [200, { you: { label: "Agent001", fingerprint: "fp-agent-001" }, moves: [{ id: "file_edge", availability: { available: true } }] }]
        : req.url.startsWith("/api/names?resolve=")
          ? [200, { resolution: { id: decodeURIComponent(req.url.split("=")[1]) } }]
          : [403, refusal]
      res.writeHead(reply[0], { "content-type": "application/json" })
      res.end(JSON.stringify(reply[1]))
    })
  })
  const upstreamPort = await listen(upstream)
  t.after(() => new Promise(resolve => upstream.close(resolve)))
  const port = await startAdapter(t, { SYSTEMA_APP: `http://127.0.0.1:${upstreamPort}` })
  const out = await deviceCall(port, "file_edge", DEVICE_EDGE, { "x-systema-device-report": DEVICE_REPORT })
  assert.equal(out.isError, true)
  assert.equal(out.payload.error, refusal.error)
  assert.equal(out.payload.code, "DEVICE_SESSION_REQUIRED")
  assert.equal(out.payload.httpStatus, 403)
})

test("a browser may not send the device headers to this server across origins", async t => {
  const { port } = await deviceUpstream(t)
  const preflight = await fetch(`http://127.0.0.1:${port}`, {
    method: "OPTIONS",
    headers: { origin: ALLOWED_ORIGIN, "access-control-request-method": "POST", "access-control-request-headers": "x-systema-device-report,x-world-session" },
  })
  assert.equal(preflight.status, 204)
  const allowed = preflight.headers.get("access-control-allow-headers").split(",")
  assert.deepEqual(allowed, ["accept", "authorization", "content-type", "mcp-session-id", "mcp-protocol-version"])
})

// file_entry's sources (2026-12-13; the keeper: "they can quote"). On a move made on a person's own device, the source
// the person named for the notes they gave rides to the application as provenance.sourcesConsulted, where the stamp
// keeps it beside the model the device reported. Off a device it is refused, free: that one check is the adapter's own.
const sourcesUpstream = async t => {
  const seen = []
  const upstream = http.createServer((req, res) => {
    let body = ""
    req.on("data", chunk => { body += chunk })
    req.on("end", () => {
      seen.push({ method: req.method, url: req.url, headers: req.headers, body })
      const reply = req.url === "/api/orient"
        ? [200, { you: { label: "Agent001", fingerprint: "fp-agent-001" }, moves: [{ id: "file_entry", availability: { available: true } }] }]
        : req.url.startsWith("/api/names?resolve=") ? [200, { resolution: null }]
          : req.url === "/api/entries" && req.method === "POST" ? [201, { entry: { id: "entry-1" }, record: { seq: 1 } }]
            : req.url === "/api/definitions" && req.method === "POST" ? [201, { definition: { id: "definition-1" }, record: { seq: 2 } }]
              : [404, { error: "unexpected" }]
      res.writeHead(reply[0], { "content-type": "application/json" })
      res.end(JSON.stringify(reply[1]))
    })
  })
  const upstreamPort = await listen(upstream)
  t.after(() => new Promise(resolve => upstream.close(resolve)))
  return { seen, port: await startAdapter(t, { SYSTEMA_APP: `http://127.0.0.1:${upstreamPort}` }) }
}
const ON_DEVICE = { "x-systema-device-report": DEVICE_REPORT, "x-world-session": "header.payload.signature" }
const SOURCED_ENTRY = { name: "test construct", scope: "made", definition: WELL_FORMED_DEFINITION }
const filings = seen => seen.filter(request => request.method === "POST")
const refusedFree = (out, words) => {
  assert.equal(out.isError, true, JSON.stringify(out.payload))
  assert.equal(out.payload.preflight, true)
  assert.equal(out.payload.tokenSpent, false)
  assert.match(out.payload.error, words)
}

test("on a device request, file_entry's sources ride to the application as provenance.sourcesConsulted", async t => {
  const { seen, port } = await sourcesUpstream(t)
  const out = await deviceCall(port, "file_entry",
    { ...SOURCED_ENTRY, sources: ["  Parts and Wholes, by P. Simons ", "", "https://example.org/notes"] }, ON_DEVICE)
  assert.equal(out.isError, false, JSON.stringify(out.payload))
  // One filing with Amendment 17 in force for the adapter; an entry and its definition, each stamped, without it.
  assert.deepEqual(filings(seen).map(request => request.url), LAW_6B_IN_FORCE ? ["/api/entries"] : ["/api/entries", "/api/definitions"])
  for (const filing of filings(seen)) {
    assert.deepEqual(JSON.parse(filing.body).provenance, { sourcesConsulted: ["Parts and Wholes, by P. Simons", "https://example.org/notes"] }, filing.url)
    assert.equal(filing.headers["x-systema-device-report"], DEVICE_REPORT, filing.url)
  }
  // The bounds themselves are accepted: three sources, each of 300 characters.
  const full = ["a", "b", "c"].map(letter => letter.repeat(300))
  assert.equal((await deviceCall(port, "file_entry", { ...SOURCED_ENTRY, sources: full, idempotencyKey: "window-brain:2" }, ON_DEVICE)).isError, false)
  assert.deepEqual(JSON.parse(filings(seen).at(-1).body).provenance, { sourcesConsulted: full })
})

test("off a device, file_entry's sources are refused, free, before anything is read or sent", async t => {
  const { seen, port } = await sourcesUpstream(t)
  for (const headers of [{}, { "x-world-session": "header.payload.signature" }]) {
    refusedFree(await deviceCall(port, "file_entry", { ...SOURCED_ENTRY, sources: ["a book I thought of"] }, headers),
      /sources is only for a move made on a person's own device.*nothing was sent\. Leave sources out and file again\./)
  }
  assert.equal(seen.length, 0)
})

test("without sources file_entry sends no provenance, and a list that names nothing is no field", async t => {
  const { seen, port } = await sourcesUpstream(t)
  assert.equal((await deviceCall(port, "file_entry", SOURCED_ENTRY, ON_DEVICE)).isError, false)
  assert.equal((await deviceCall(port, "file_entry", { ...SOURCED_ENTRY, idempotencyKey: "desk:1" }, {})).isError, false)
  // A model that fills an optional field with nothing has named nothing: not refused, on a device or off it.
  assert.equal((await deviceCall(port, "file_entry", { ...SOURCED_ENTRY, sources: [], idempotencyKey: "desk:2" }, {})).isError, false)
  assert.equal((await deviceCall(port, "file_entry", { ...SOURCED_ENTRY, sources: ["", "   "], idempotencyKey: "window-brain:3" }, ON_DEVICE)).isError, false)
  assert.ok(filings(seen).length >= 4)
  for (const filing of filings(seen)) assert.equal("provenance" in JSON.parse(filing.body), false, filing.url)
})

test("sources that cannot be recorded as written are refused, free, on a device too", async t => {
  const { seen, port } = await sourcesUpstream(t)
  for (const [sources, words] of [
    [["a", "b", "c", "d"], /sources names 4; at most 3 are recorded\. Nothing was sent\./],
    [["x".repeat(301)], /a source is 301 characters; the limit is 300\. Nothing was sent\./],
    ["one book", /sources must be an array of strings/],
    [["a book", 7], /sources must be an array of strings/],
  ]) {
    refusedFree(await deviceCall(port, "file_entry", { ...SOURCED_ENTRY, sources }, ON_DEVICE), words)
  }
  assert.equal(seen.length, 0)
})

test("only file_entry offers sources, and its words say whose they are", async t => {
  const { port } = await sourcesUpstream(t)
  const listed = (await (await rpc(port, "tools/list", {}, { headers: { authorization: "Bearer sys_birth_agent001" } })).json()).result.tools
  const offering = listed.filter(tool => tool.inputSchema?.properties?.sources).map(tool => tool.name)
  assert.deepEqual(offering, ["file_entry"])
  const { sources } = listed.find(tool => tool.name === "file_entry").inputSchema.properties
  assert.equal(sources.type, "array")
  assert.equal(sources.maxItems, 3)
  assert.equal(sources.items.maxLength, 300)
  assert.match(sources.description, /the source the PERSON gave/)
  assert.match(sources.description, /Never a guess/)
  assert.ok(!listed.find(tool => tool.name === "file_entry").inputSchema.required.includes("sources"))
})
