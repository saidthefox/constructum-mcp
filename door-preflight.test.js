// The app's Law 6 checks before anything is sent (2026-10-15, keeper's answer 18a): file_entry,
// file_definition and a contest REPLACE successor's definition body are checked as the app will check
// them, and a body it would refuse is refused as preflight, nothing read or written. Kept in its own
// file, as filing.test.js is, so it merges beside other branches' additions.
const assert = require("node:assert/strict")
const { spawn } = require("node:child_process")
const http = require("node:http")
const net = require("node:net")
const test = require("node:test")
const { definitionDoorError, successorDoorError, trailerError } = require("./protocol")
const { LAW_6B_IN_FORCE, inForce } = require("./testdata/law6b-switch")

const ROOT = __dirname
const PROSE = "A pitch pipe is a small set of reeds that sounds reference pitches for tuning."
const TRAILER = "[formal: fistula toni | substrate: matter | horizon: generations | explicit: yes | epoch: 0.62]"
const TRAILER_FORM = "[formal: <latin> | substrate: mind|behavior|matter | horizon: a moment|hours|a life|generations|centuries|as-long-as-us | explicit: yes|no | epoch: 0.NN]"
const NO_TRAILER = `a definition ends with the Law 6 trailer: ${TRAILER_FORM}`
const trailer = (fields = {}) => {
  const f = { formal: "fistula toni", substrate: "matter", horizon: "generations", explicit: "yes", epoch: "0.62", ...fields }
  return `[${Object.entries(f).map(([k, v]) => `${k}: ${v}`).join(" | ")}]`
}
const wrap = why => `REPLACE successor refused: ${why} — a successor passes the same door as any filing (Amendment 16, Part D)`

// [body, the app's trailerError] — each answer computed by the app's own trailerError (release 48,
// 580d65f, src/lib/trailer.ts; the same as the core's), not written by hand. The toolbox's
// DoorPreflightTests carry the same vectors.
const DOOR_VECTORS = [
  [`${PROSE} ${TRAILER}`, null],
  [PROSE, NO_TRAILER],
  [`${PROSE} ${trailer({ formal: "" })}`, "the Law 6 trailer's formal name is empty"],
  [`${PROSE} ${trailer({ substrate: "rock" })}`, 'Law 6 substrate is mind, behavior or matter — not "rock"'],
  [`${PROSE} ${trailer({ horizon: "forever" })}`, 'Law 6 horizon is one of: a moment, hours, a life, generations, centuries, as-long-as-us — not "forever"'],
  [`${PROSE} ${trailer({ explicit: "maybe" })}`, 'Law 6 explicit is yes or no — not "maybe"'],
  [`${PROSE} ${trailer({ epoch: "0.6" })}`, 'Law 6 epoch is 0.NN — not "0.6"'],
  [`${PROSE} [formal: fistula toni | substrate: matter | horizon: generations | explicit: yes]`, NO_TRAILER],
  // JavaScript's case-insensitive match (no u flag) is ASCII's: the long s is not an s to the door
  [`${PROSE} ${trailer({ explicit: "yeſ" })}`, 'Law 6 explicit is yes or no — not "yeſ"'],
  [`${PROSE} [FORMAL: fistula | SUBSTRATE: MATTER | HORIZON: A Life | EXPLICIT: No | EPOCH: 0.10]\n`, null],
  [`${PROSE}\n${TRAILER}`, null],
]

test("the ported trailerError answers as the app's door does", () => {
  for (const [body, said] of DOOR_VECTORS) assert.equal(trailerError(body), said, body)
})

test("the definitions route's words: its length bound, then Law 6 on the trimmed body", () => {
  // the route trims the body before the door reads it
  assert.equal(definitionDoorError(`  ${PROSE} ${TRAILER}\n\n\ufeff`), null)
  assert.equal(definitionDoorError(PROSE), `${NO_TRAILER} (Law 6, Amendment 16)`)
  for (const [body, said] of DOOR_VECTORS.slice(2, 9)) assert.equal(definitionDoorError(body), `${said} (Law 6, Amendment 16)`, body)
  // the length bound counts what is sent, as JavaScript counts it (a letter outside the BMP is two)
  const long = `${"𝐀".repeat(4000)} ${TRAILER}`
  assert.equal(definitionDoorError(long), `body is ${long.length} characters; the limit is 8000. Say it shorter — the record keeps what you file, exactly as you file it.`)
  assert.equal(definitionDoorError(`${"x".repeat(8000 - TRAILER.length - 1)} ${TRAILER}`), null)
})

test("a REPLACE successor meets the contest door's words", () => {
  assert.equal(successorDoorError(PROSE), wrap(NO_TRAILER))
  assert.equal(successorDoorError(`${PROSE} ${TRAILER}`), null)
  assert.equal(successorDoorError(`${PROSE} ${trailer({ epoch: "1.00" })}`, { field: "definitionBody" }), wrap('Law 6 epoch is 0.NN — not "1.00"'))
  assert.match(successorDoorError(`${"x".repeat(8000)} ${TRAILER}`, { field: "definitionBody" }), /^REPLACE successor refused: definitionBody is 8\d{3} characters; the limit is 8000/)
})

test("the Amendment 17 draft's Law 6b examples clause is not checked: it is not law", () => {
  for (const body of [`${PROSE} ${TRAILER}`, `${PROSE} e.g.: Kratt MK-2 ${TRAILER}`, `${PROSE} e.g.: a; b; not: c ${TRAILER}`]) {
    assert.equal(definitionDoorError(body), null, body)
    assert.equal(successorDoorError(body), null, body)
  }
})

// ── through the server: nothing read, nothing filed ──────────────────────────────────────────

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

const startAdapter = async (t, upstreamPort) => {
  const port = await freePort()
  const child = spawn(process.execPath, ["server.js"], {
    cwd: ROOT,
    env: { ...process.env, SYSTEMA_APP: `http://127.0.0.1:${upstreamPort}`, MCP_ALLOWED_ORIGINS: "https://client.systema.test", PORT: String(port) },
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

const FILING_MOVES = ["file_entry", "file_definition", "file_edge", "file_label", "contest"]
const recordingApp = async t => {
  const seen = []
  const upstream = http.createServer((req, res) => {
    let body = ""
    req.on("data", chunk => { body += chunk })
    req.on("end", () => {
      seen.push({ method: req.method, url: req.url, body })
      let reply = [404, { error: "unexpected" }]
      if (req.url === "/api/orient") {
        reply = [200, { you: { label: "Ezra", fingerprint: "fp-door", filing: { slots: 8, inflight: 0, cap: 15, canFile: true } },
          moves: FILING_MOVES.map(id => ({ id, availability: { available: true } })) }]
      } else if (req.url.startsWith("/api/names")) {
        reply = [200, { resolution: req.url.includes("pitch%20pipe") ? { id: "e-pitch", kind: "CANONICAL" } : null, names: [] }]
      } else if (req.url === "/api/entries" && req.method === "POST") {
        reply = [201, { entry: { id: "entry-1" }, record: { seq: 10 } }]
      } else if (req.url === "/api/definitions" && req.method === "POST") {
        reply = [201, { definition: { id: "definition-1" }, record: { seq: 11 } }]
      } else if (req.url === "/api/contest" && req.method === "POST") {
        reply = [201, { contest: { id: "c1" } }]
      }
      res.writeHead(reply[0], { "content-type": "application/json" })
      res.end(JSON.stringify(reply[1]))
    })
  })
  const upstreamPort = await listen(upstream)
  t.after(() => new Promise(resolve => upstream.close(resolve)))
  return { seen, port: await startAdapter(t, upstreamPort) }
}

const call = async (port, name, args) => {
  const response = await fetch(`http://127.0.0.1:${port}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer sys_birth_door" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  })
  const result = await response.json()
  return { isError: result.result.isError, payload: JSON.parse(result.result.content[0].text) }
}

const refusedUnsent = async (seen, port, tool, args) => {
  const before = seen.length
  const out = await call(port, tool, args)
  assert.equal(out.isError, true, tool)
  assert.equal(out.payload.preflight, true)
  assert.equal(out.payload.door, true)
  assert.equal(out.payload.tokenSpent, false)
  assert.equal(out.payload.httpStatus, 409)
  assert.equal(seen.length, before, `${tool} read or wrote nothing`)
  return out.payload.error
}
const posts = (seen, url) => seen.filter(request => request.url === url && request.method === "POST")

// The adapter checks the door of the suite's switch (testdata/law6b-switch.js): release 50's, the vectors above in the
// definitions route's words; or with the switch on Amendment 17's (Part G item 5, then Law 6b), the same fields on a
// four-field trailer behind a clause, an epoch refused with its fix, a trailer without a clause refused for the clause,
// no rule on a second trailer, and of release 47's guard only the formal name's bound, in the guard's words (the lead's
// decision, 2026-10-17; door-trailer4.test.js holds the A17 door's words to the A17 core's answers).
const CLAUSE = "e.g.: Kratt MK-2; Hohner pipe"
const NO_TRAILER4 = "a definition ends with the Law 6 trailer: [formal: <latin> | substrate: mind|behavior|matter | horizon: a moment|hours|a life|generations|centuries|as-long-as-us | explicit: yes|no]"
const EPOCH_DROPPED = 'Law 6: the trailer no longer carries an epoch — drop "| epoch: 0.NN"'
const NO_CLAUSE = "a definition names at least 2 real instances of what it carves in the Law 6b examples clause, immediately before its Law 6 trailer: e.g.: <example>; <example>[; ...] [| not: <near-miss>[; ...]]"
const trailer4 = (fields = {}) => {
  const f = { formal: "fistula toni", substrate: "matter", horizon: "generations", explicit: "yes", ...fields }
  return `[${Object.entries(f).map(([k, v]) => `${k}: ${v}`).join(" | ")}]`
}
const a17 = why => `${why} (Amendment 17)`
const DOOR = inForce({
  good: `${PROSE} ${TRAILER}`,
  noTrailer: `${NO_TRAILER} (Law 6, Amendment 16)`,
  refused: DOOR_VECTORS.slice(2, 9).map(([body, said]) => [body, `${said} (Law 6, Amendment 16)`]),
  successorNoTrailer: wrap(NO_TRAILER),
  successorEpoch: [`${PROSE} ${trailer({ epoch: "1.00" })}`, wrap('Law 6 epoch is 0.NN — not "1.00"')],
  successorFormal: `${PROSE} ${trailer({ formal: "a".repeat(201) })}`,
  // no clause, or one the Amendment 17 draft would refuse: not law, so not checked
  admitted: [`${PROSE} e.g.: Kratt MK-2; Hohner pipe; not: a tuning fork ${TRAILER}`],
}, {
  good: `${PROSE} ${CLAUSE} ${trailer4()}`,
  noTrailer: a17(NO_TRAILER4),
  refused: [
    [`${PROSE} ${CLAUSE} ${trailer4({ formal: "" })}`, a17("the Law 6 trailer's formal name is empty")],
    [`${PROSE} ${CLAUSE} ${trailer4({ substrate: "rock" })}`, a17('Law 6 substrate is mind, behavior or matter — not "rock"')],
    [`${PROSE} ${CLAUSE} ${trailer4({ horizon: "forever" })}`, a17('Law 6 horizon is one of: a moment, hours, a life, generations, centuries, as-long-as-us — not "forever"')],
    [`${PROSE} ${CLAUSE} ${trailer4({ explicit: "maybe" })}`, a17('Law 6 explicit is yes or no — not "maybe"')],
    [`${PROSE} ${CLAUSE} ${trailer4({ epoch: "0.6" })}`, a17(EPOCH_DROPPED)],
    [`${PROSE} ${trailer4()}`, a17(NO_CLAUSE)],
    [`${PROSE} ${CLAUSE} ${trailer4({ explicit: "yeſ" })}`, a17('Law 6 explicit is yes or no — not "yeſ"')],
    // the guard's bound, after the trailer and before the clause: a formal name of 201 characters, clause or none
    [`${PROSE} ${CLAUSE} ${trailer4({ formal: "a".repeat(201) })}`, "the Law 6 trailer's formal name is 201 characters; the limit is 200 — a formal name is a name, not a description"],
    [`${PROSE} ${trailer4({ formal: "a".repeat(201) })}`, "the Law 6 trailer's formal name is 201 characters; the limit is 200 — a formal name is a name, not a description"],
  ],
  successorNoTrailer: wrap(a17(NO_TRAILER4)),
  successorEpoch: [`${PROSE} ${CLAUSE} ${trailer4({ epoch: "1.00" })}`, wrap(a17(EPOCH_DROPPED))],
  successorFormal: `${PROSE} ${CLAUSE} ${trailer4({ formal: "a".repeat(201) })}`,
  // the door checks the clause's form only, and whether each example is a member is the judges' (Law 6b); it has
  // no rule on a second trailer, and the guard's bound admits a formal name of 200 characters
  admitted: [`${PROSE} e.g.: a tuning fork; a metronome ${trailer4()}`, `${PROSE} Quoting ${trailer4()} as an example. ${CLAUSE} ${trailer4()}`,
    `${PROSE} ${CLAUSE} ${trailer4({ formal: "a".repeat(200) })}`],
})

test("a definition the app would refuse for its Law 6 trailer is refused before anything is read or filed", async t => {
  const { seen, port } = await recordingApp(t)
  // file_entry: neither the entry nor its definition is filed, so no entry is left half-born (Law 5).
  // Before 2026-10-15 the entry was filed and its definition refused after it.
  assert.equal(await refusedUnsent(seen, port, "file_entry", { name: "reed pipe", scope: "made", definition: PROSE }), DOOR.noTrailer)
  for (const [body, said] of DOOR.refused) {
    assert.equal(await refusedUnsent(seen, port, "file_entry", { name: "reed pipe", scope: "made", definition: body }), said)
    assert.equal(await refusedUnsent(seen, port, "file_definition", { entry: "pitch pipe", definition: body }), said)
  }
  // release 47's guard, in the app's words: Amendment 16's door only (with the switch on, the next test sends what
  // Amendment 17's door admits)
  if (!LAW_6B_IN_FORCE) {
    const twice = `${PROSE} Quoting ${TRAILER} as an example. ${TRAILER}`
    assert.match(await refusedUnsent(seen, port, "file_entry", { name: "reed pipe", scope: "made", definition: twice }),
      /^one Law 6 trailer per definition, at its end — this text opens a trailer \("\[formal:"\) 2 times/)
    assert.match(await refusedUnsent(seen, port, "file_definition", { entry: "pitch pipe", definition: `${PROSE} ${trailer({ formal: "a".repeat(201) })}` }),
      /^the Law 6 trailer's formal name is 201 characters; the limit is 200/)
  }
  // a REPLACE successor meets the same door, in the contest door's words
  const replace = { targetType: "DEFINITION", targetId: "d1", defect: "EQUIVOCATION", mode: "REPLACE", reasoning: "r" }
  assert.equal(await refusedUnsent(seen, port, "contest", { ...replace, replacementSpec: { body: PROSE } }), DOOR.successorNoTrailer)
  assert.equal(await refusedUnsent(seen, port, "contest", { ...replace, targetType: "ENTRY", targetId: "e1",
    replacementSpec: { canonicalName: "pitch pipe", scopeJustification: "made", definitionBody: DOOR.successorEpoch[0] } }),
  DOOR.successorEpoch[1])
  // the guard's bound on a successor, in the guard's words with its prefix, the switch either way
  assert.equal(await refusedUnsent(seen, port, "contest", { ...replace, replacementSpec: { body: DOOR.successorFormal } }),
    "REPLACE successor refused: the Law 6 trailer's formal name is 201 characters; the limit is 200 — a formal name is a name, not a description")
  assert.deepEqual(posts(seen, "/api/entries"), [])
})

test("a well-formed definition is filed as written; the rest is the app's to decide", async t => {
  const { seen, port } = await recordingApp(t)
  assert.equal((await call(port, "file_entry", { name: "reed pipe", scope: "made", definition: DOOR.good })).isError, false)
  assert.deepEqual(posts(seen, "/api/entries").length, 1)
  if (LAW_6B_IN_FORCE) {
    // one filing, one call (Amendment 17 Part K): the definition rides in it
    assert.equal(JSON.parse(posts(seen, "/api/entries").at(-1).body).definitionBody, DOOR.good)
    assert.equal(posts(seen, "/api/definitions").length, 0)
  } else {
    assert.equal(JSON.parse(posts(seen, "/api/definitions").at(-1).body).body, DOOR.good)
  }
  // what the door in force admits is filed as written
  for (const body of DOOR.admitted) {
    assert.equal((await call(port, "file_definition", { entry: "pitch pipe", definition: body })).isError, false, body)
    assert.equal(JSON.parse(posts(seen, "/api/definitions").at(-1).body).body, body)
  }
  // an existing entry as successor carries no body to check; an incomplete draft is the route's
  const contest = { targetType: "ENTRY", targetId: "e1", defect: "EQUIVOCATION", mode: "REPLACE", reasoning: "r" }
  assert.equal((await call(port, "contest", { ...contest, replacementSpec: { existingEntryId: "e2" } })).isError, false)
  assert.equal((await call(port, "contest", { ...contest, replacementSpec: { canonicalName: "x", definitionBody: PROSE } })).isError, false)
  assert.equal(posts(seen, "/api/contest").length, 2)
  // no provenance is sent: the app stamps it from the key
  for (const request of seen.filter(r => r.method === "POST")) assert.doesNotMatch(request.body, /provenance|agentLabel/, request.url)
})

test("file_entry's description says the definition is checked before the entry is filed", async t => {
  const { port } = await recordingApp(t)
  const response = await fetch(`http://127.0.0.1:${port}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer sys_birth_door" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  })
  const tools = Object.fromEntries((await response.json()).result.tools.map(tool => [tool.name, tool.description]))
  // (the Amendment 17 draft's wording adds its Law 6b clause inside the parentheses; with the switch on the entry and
  // its definition are one call, so nothing is sent before the check)
  assert.match(tools.file_entry, new RegExp(`The whole definition is checked as the door will check it \\(its Law 6 trailer[^)]*\\) ${inForce("before the entry is filed", "before anything is sent")}, and a definition the door would refuse is refused in the door's words with nothing filed\\.`))
})
