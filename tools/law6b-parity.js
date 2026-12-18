// Differential parity: the same MCP traffic against two adapter trees (A = the release the branch
// is held to, B = the branch with MCP_LAW_6B_IN_FORCE off), each in front of its own recording
// upstream. A was e4d8dec (release 49); since the branch merged release 50 it is ae9e3aa. Compares
// tools/list, initialize, every tools/call answer, and every request the adapter sent upstream.
// Amendment 17's correction (spec 4): the corpus also carries contests of mode CORRECT, a correction beside a
// STRIKE, a drafted successor's referent, the label read, and a judge queue holding a correction's screen and a
// REPLACE whose successor declares its referent; the stub serves the reads an adapter with the switch on would
// make (an entry's correctable, a definition's act read), so a read made with it off differs here.
// Not a test file (node --test does not collect it) and not in the image (.dockerignore).
// usage, from two exported trees (git archive ae9e3aa | tar -x -C a; git archive HEAD | tar -x -C b):
//   docker run --rm --network none -v $PWD/a:/a:ro -v $PWD/b:/b:ro -v $PWD/tools:/h:ro node:24 \
//     node /h/law6b-parity.js /a /b '{}'            # and '{"MCP_LAW_6B_IN_FORCE":"0"}'
// With '{"MCP_LAW_6B_IN_FORCE":"1"}' it must fail at tools/list (the control).
const { spawn } = require("node:child_process")
const http = require("node:http")
const net = require("node:net")
const assert = require("node:assert/strict")

const [treeA, treeB, envBJson] = process.argv.slice(2)
const envB = envBJson ? JSON.parse(envBJson) : {}
const ORIGIN = "https://client.systema.test"

const listen = server => new Promise((resolve, reject) => {
  server.once("error", reject)
  server.listen(0, "127.0.0.1", () => resolve(server.address().port))
})
const freePort = async () => { const s = net.createServer(); const p = await listen(s); await new Promise(r => s.close(r)); return p }

function upstream() {
  const seen = []
  const server = http.createServer((req, res) => {
    let body = ""
    req.on("data", c => { body += c })
    req.on("end", () => {
      seen.push({ method: req.method, url: req.url, key: req.headers["idempotency-key"] ?? null, body })
      let out = [404, { error: "unexpected" }]
      if (req.url === "/api/orient") out = [200, { you: { label: "Ezra", fingerprint: "fp-parity", filing: { remaining: 9 } },
        moves: ["file_entry", "file_definition", "file_edge", "file_label", "judge", "attest", "contest", "flag_incoherent"].map(id => ({ id, availability: { available: true, maxStake: 50 } })) }]
      else if (req.url.startsWith("/api/names?resolve=pitch")) out = [200, { resolution: { id: "e-pipe" } }]
      else if (req.url.startsWith("/api/names?resolve=")) out = [200, { resolution: null }]
      else if (req.url.startsWith("/api/names?q=")) out = [200, { names: [] }]
      else if (req.url === "/api/entries" && req.method === "POST") out = [201, { entry: { id: "entry-1" }, record: { seq: 7 } }]
      else if (req.url === "/api/definitions" && req.method === "POST") out = [201, { definition: { id: "definition-1" } }]
      else if (req.url === "/api/contest" && req.method === "POST") out = [201, { contest: { id: "c1" } }]
      else if (req.url.startsWith("/api/pending")) out = [200, { entries: [], edges: [], labels: [], definitions: [], quorum: { judgesNeeded: 4 }, contested: [
        { kind: "challenge", id: "c-correct", mode: "CORRECT", judgeAs: "CHALLENGE", createdAt: "2026-10-16T06:00:00Z",
          correction: { part: "horizon", standing: "generations", proposed: "centuries", asFiled: "generations", history: [], verdict: { ADVANCE: "a", STRIKE: "b" } } },
        { kind: "challenge", id: "c-replace", mode: "REPLACE", judgeAs: "CHALLENGE", createdAt: "2026-10-16T05:00:00Z" },
      ] }]
      else if (req.url.startsWith("/api/challenges")) out = [200, { challenges: [{ id: "c-replace", replacementSpec: { canonicalName: "n", scopeJustification: "s", definitionBody: `${P} ${T}`, referent: "CONCEPT" } }] }]
      else if (req.url.startsWith("/api/entries/e1") || req.url.startsWith("/api/entries/e-pipe")) out = [200, { entry: { id: "e1", status: "ACCEPTED", scopeJustification: "made", referent: "THING", correctable: ["scope", "referent"], filedUnderAmendment17: true, definitions: [] },
        howToContest: { parts: [{ part: "scope", targetType: "ENTRY", targetId: "e1", route: "raid", correct: { route: "open" } }] } }]
      else if (req.url.startsWith("/api/act/d1")) out = [200, { type: "DEFINITION", id: "d1", status: "ACCEPTED", entryId: "e1", note: `${P} ${T}`, correctable: [], filedUnderAmendment17: false }]
      else if (req.url.startsWith("/api/labels")) out = [200, { entryId: "e-pipe", labels: [{ id: "l1", text: "pipe", kind: "ALIAS", status: "ACCEPTED" }] }]
      res.writeHead(out[0], { "content-type": "application/json" })
      res.end(JSON.stringify(out[1]))
    })
  })
  return { seen, server }
}

async function start(tree, env) {
  const up = upstream()
  const upPort = await listen(up.server)
  const port = await freePort()
  const child = spawn(process.execPath, ["server.js"], {
    cwd: tree, stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, PORT: String(port), MCP_ALLOWED_ORIGINS: ORIGIN, SYSTEMA_APP: `http://127.0.0.1:${upPort}`, MCP_RATE_PER_MINUTE: "100000", MCP_NETWORK_RATE_PER_MINUTE: "1000000", ...env },
  })
  let startup = ""
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("no startup")), 5000)
    child.once("exit", code => reject(new Error(`exit ${code}`)))
    child.stdout.on("data", c => { startup += c; if (startup.includes("systema-mcp")) { clearTimeout(timer); resolve() } })
  })
  return { port, up, child, startup: startup.trim(), stop: () => { child.kill("SIGTERM"); up.server.close() } }
}

let rpcId = 0
async function rpc(port, method, params, auth = "Bearer sys_birth_parity") {
  const r = await fetch(`http://127.0.0.1:${port}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: auth },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
  })
  const text = await r.text()
  let json; try { json = JSON.parse(text) } catch { json = text }
  if (json && typeof json === "object") delete json.id
  return { status: r.status, json }
}

const T = "[formal: fistula toni | substrate: matter | horizon: generations | explicit: yes | epoch: 0.62]"
const P = "A pitch pipe is a small set of reeds that sounds reference pitches for tuning."
function* corpus() {
  const bodies = [
    `${P} ${T}`, P, `${P} [formal: x | substrate: rock | horizon: hours | explicit: yes | epoch: 0.10]`,
    `${P} [formal: x | substrate: mind | horizon: hours | explicit: yes | epoch: 1.00]`,
    `${P} e.g.: Kratt MK-2; Hohner pipe ${T}`, `${P} e.g.: Kratt MK-2; Hohner pipe; not: a fork ${T}`,
    `${P} e.g.: only one ${T}`, `${P}\ne.g.: a; b | not: c\n${T}`, `[formal: a] ${P} ${T}`,
    `${P} [formal: ${"x".repeat(201)} | substrate: mind | horizon: hours | explicit: yes | epoch: 0.10]`,
    `${P} ${" ".repeat(3000)} ${T}`, `${"y".repeat(8001)} ${T}`, "", "   ", `${P} ${T}   \n`,
  ]
  const lists = [undefined, [], ["Kratt MK-2", "Hohner pipe"], ["only one"], ["a", "not: b"], "a; b", ["a;b", "c"], [1, 2], ["e.g.: a", "b"]]
  const nears = [undefined, [], ["a tuning fork"], ["a", "b", "c", "d"], ["not: x"]]
  for (const definition of bodies) {
    yield ["file_definition", { entry: "pitch pipe", definition }]
    yield ["file_entry", { name: "reed pipe", scope: "made", definition }]
    yield ["contest", { targetType: "DEFINITION", targetId: "d1", defect: "EQUIVOCATION", mode: "REPLACE", reasoning: "r", replacementSpec: { body: definition } }]
    yield ["contest", { targetType: "ENTRY", targetId: "e1", defect: "EQUIVOCATION", mode: "REPLACE", reasoning: "r", replacementSpec: { canonicalName: "pitch pipe", scopeJustification: "made", definitionBody: definition } }]
    for (const examples of lists) for (const nearMisses of nears) {
      const extra = { ...(examples !== undefined ? { examples } : {}), ...(nearMisses !== undefined ? { nearMisses } : {}) }
      if (!Object.keys(extra).length) continue
      yield ["file_definition", { entry: "pitch pipe", definition, ...extra }]
      yield ["file_entry", { name: "reed pipe", scope: "made", definition, ...extra }]
      yield ["contest", { targetType: "DEFINITION", targetId: "d1", defect: "EQUIVOCATION", mode: "REPLACE", reasoning: "r", replacementSpec: { body: definition }, ...extra }]
      yield ["contest", { targetType: "DEFINITION", targetId: "d1", defect: "EQUIVOCATION", mode: "STRIKE", reasoning: "r", ...extra }]
    }
  }
  yield ["contest", { targetType: "ENTRY", targetId: "e1", defect: "EQUIVOCATION", mode: "REPLACE", reasoning: "r", replacementSpec: { existingEntryId: "e2" }, examples: ["a", "b"] }]
  // Amendment 17's correction, answered as release 50 answers it with the switch off: CORRECT is no mode of its
  // schema, a correction beside a STRIKE is neither read nor sent, a drafted successor's referent is a field the
  // route never reads, and an attested act's REPLACE is sent for the door to convert
  const corrections = [
    ["ENTRY", "e1", { part: "scope", value: "People made it to last." }], ["ENTRY", "e1", { part: "referent", value: "CONCEPT" }],
    ["ENTRY", "e1", { part: "referent", value: "concept" }], ["ENTRY", "e1", { part: "scope", value: "made" }], ["ENTRY", "e1", { part: "horizon", value: "hours" }],
    ["DEFINITION", "d1", { part: "horizon", value: "centuries" }], ["DEFINITION", "d1", { part: "examples", value: "e.g.: a; b" }], ["DEFINITION", "d1", { part: "examples" }],
    ["DEFINITION", "d1", { part: "formal", value: "x".repeat(201) }], ["EDGE", "x1", { part: "scope", value: "made" }], ["ENTRY", "e1", {}], ["ENTRY", "e1", "scope"],
  ]
  for (const [targetType, targetId, correction] of corrections) {
    for (const extra of [{}, { defect: "OUT_OF_SCOPE" }, { defect: "" }, { coins: 0 }, { coins: 2 }, { replacementSpec: {} }, { examples: ["a", "b"], nearMisses: ["c"] }]) {
      yield ["contest", { targetType, targetId, mode: "CORRECT", correction, reasoning: "[1 made] r", ...extra }]
    }
    yield ["contest", { targetType, targetId, mode: "STRIKE", defect: "OUT_OF_SCOPE", correction, reasoning: "[1 made] r" }]
  }
  yield ["contest", { targetType: "ENTRY", targetId: "e1", mode: "correct", correction: { part: "scope", value: "x" }, reasoning: "r" }]
  yield ["contest", { targetType: "ENTRY", targetId: "e1", mode: "STRIKE", reasoning: "r" }]
  yield ["contest", { targetType: "ENTRY", targetId: "e1", mode: "STRIKE", defect: " ", reasoning: "r" }]
  for (const referent of ["CONCEPT", "concept", "", null]) {
    yield ["contest", { targetType: "ENTRY", targetId: "e1", defect: "MISCLASSIFICATION", mode: "REPLACE", reasoning: "[2 referent] r", replacementSpec: { canonicalName: "pitch pipe", scopeJustification: "made", definitionBody: `${P} ${T}`, referent } }]
  }
  yield ["contest", { targetType: "DEFINITION", targetId: "d1", defect: "EQUIVOCATION", mode: "REPLACE", reasoning: "r", replacementSpec: { body: `${P} ${T}` } }]
  yield ["labels", { entry: "pitch" }]
  yield ["labels", { text: "pipe" }]
  yield ["judge_queue", {}]
  yield ["entries", { query: "pitch" }]
}

;(async () => {
  const A = await start(treeA, {})
  const B = await start(treeB, envB)
  try {
    console.log("startup A:", A.startup)
    console.log("startup B:", B.startup)
    for (const [method, params] of [["initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "parity", version: "1" } }], ["tools/list", {}]]) {
      const [a, b] = [await rpc(A.port, method, params), await rpc(B.port, method, params)]
      assert.deepEqual(b, a, method)
      console.log(`${method}: identical (${JSON.stringify(a.json).length} bytes)`)
    }
    let calls = 0, errors = 0
    for (const [name, args] of corpus()) {
      const beforeA = A.up.seen.length, beforeB = B.up.seen.length
      const [a, b] = [await rpc(A.port, "tools/call", { name, arguments: args }), await rpc(B.port, "tools/call", { name, arguments: args })]
      assert.deepEqual(b, a, `${name} ${JSON.stringify(args).slice(0, 200)}`)
      assert.deepEqual(B.up.seen.slice(beforeB), A.up.seen.slice(beforeA), `upstream for ${name} ${JSON.stringify(args).slice(0, 200)}`)
      calls++
      if (a.json?.result?.isError) errors++
    }
    assert.deepEqual(B.up.seen, A.up.seen)
    console.log(`tools/call: ${calls} calls identical (${errors} refused or errored), ${A.up.seen.length} upstream requests identical (method, url, idempotency key, body)`)
  } finally { A.stop(); B.stop() }
})().catch(e => { console.error("PARITY FAILURE:", e.message); process.exit(1) })
