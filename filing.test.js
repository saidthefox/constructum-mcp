// The 2026-10-14 filing fixes (keeper's decision 13: the fixes that need no rule change), kept in
// their own file so they merge beside other branches' additions to server.test.js and
// protocol.test.js. Filing room before anything is sent (Law 28), the referent on the judge queue
// (Law 3b), and the filing tools' cost text.
const assert = require("node:assert/strict")
const { spawn } = require("node:child_process")
const http = require("node:http")
const net = require("node:net")
const test = require("node:test")
const { compactJudgeQueue, derivedCommandId, explicitCommandId, filingRoomPreflight, screenButtons } = require("./protocol")
const { LAW_6B_IN_FORCE, inForce } = require("./testdata/law6b-switch")

const ROOT = __dirname
// A definition the door in force accepts, so these tests reach the room check whatever else checks
// the body first: release 50's (Law 6, Amendment 16), or with the switch on Amendment 17's, four
// fields behind the Law 6b clause (Part G item 5).
const RELEASE_50_DEFINITION = "A test construct persists as maintained source. [formal: constructum probationis | substrate: matter | horizon: generations | explicit: yes | epoch: 0.88]"
const A17_DEFINITION = "A test construct persists as maintained source. e.g.: the first test construct; the second test construct [formal: constructum probationis | substrate: matter | horizon: generations | explicit: yes]"
const DEFINITION = inForce(RELEASE_50_DEFINITION, A17_DEFINITION)
// Switched on, what file_entry's room check says of a petition's derived edge: the canon's oneFiling.budget.petition,
// and what the toolbox's room check adds to it (systema_tools.py, _entry_preflight)
const PETITION_EDGE = ", and a collision petition's derived edge holds a second place once the filing is recorded, though the door asks no room for it"

// ── filingRoomPreflight: what each call needs, from you.filing ───────────────────────────────

const read = filing => ({ ok: true, filing })

test("an entry with its first definition needs two slots and room for two unresolved acts", () => {
  const entry = { name: "test construct", scope: "made", definition: DEFINITION }
  assert.equal(filingRoomPreflight("file_entry", entry, read({ slots: 2, inflight: 13, cap: 15, canFile: true })), null)

  const oneSlot = filingRoomPreflight("file_entry", entry, read({ slots: 1, inflight: 0, cap: 15, canFile: true }))
  assert.equal(oneSlot.status, 409)
  assert.equal(oneSlot.error,
    "preflight: each filing spends one filing slot, and an entry with its first definition is two filings, each holding an in-flight place while it is unresolved (Law 28); this call files both, so it needs 2 slots and room for 2 more unresolved acts. You have 1 slot and room for 15 (0 of 15 unresolved). Nothing was filed. Slots return over time; over the cap, the only legal move is to judge (Law 28).")
  assert.deepEqual(oneSlot.extra, { filing: { slots: 1, inflight: 0, cap: 15 }, needs: { slots: 2, inflightRoom: 2 } })

  // The definition meets the gate with its entry already counted: at 14 of 15 the entry would be
  // recorded and its definition refused.
  const oneRoom = filingRoomPreflight("file_entry", entry, read({ slots: 8, inflight: 14, cap: 15, canFile: true }))
  assert.equal(oneRoom.status, 409)
  assert.match(oneRoom.error, /You have 8 slots and room for 1 \(14 of 15 unresolved\)\. Nothing was filed\./)
})

test("a collision petition needs room for three: its derived edge is counted too", () => {
  const petition = { name: "paradigm", scope: "made", definition: DEFINITION, sense: "the tooling sense", distinction: "it can be replaced without the other changing" }
  assert.equal(filingRoomPreflight("file_entry", petition, read({ slots: 2, inflight: 12, cap: 15, canFile: true })), null)
  const refused = filingRoomPreflight("file_entry", petition, read({ slots: 2, inflight: 13, cap: 15, canFile: true }))
  assert.equal(refused.status, 409)
  assert.match(refused.error, /needs 2 slots and room for 3 more unresolved acts \(a collision petition's derived edge holds the third place\)/)
  assert.deepEqual(refused.extra.needs, { slots: 2, inflightRoom: 3 })
  // A sense alone, or whitespace, is no petition (the door refuses it free of any place).
  assert.equal(filingRoomPreflight("file_entry", { ...petition, distinction: "  " }, read({ slots: 2, inflight: 13, cap: 15, canFile: true })), null)
})

test("a single filing needs one slot and room for one; a label holds no place but meets the cap", () => {
  for (const tool of ["file_definition", "file_edge", "file_label"]) {
    assert.equal(filingRoomPreflight(tool, {}, read({ slots: 1, inflight: 14, cap: 15, canFile: true })), null, tool)
    const noSlot = filingRoomPreflight(tool, {}, read({ slots: 0, inflight: 0, cap: 15, canFile: false }))
    assert.equal(noSlot.status, 409, tool)
    assert.match(noSlot.error, /You have 0 slots and room for 15 \(0 of 15 unresolved\)\. Nothing was filed\./, tool)
    assert.deepEqual(noSlot.extra.needs, { slots: 1, inflightRoom: 1 }, tool)
    const full = filingRoomPreflight(tool, {}, read({ slots: 8, inflight: 15, cap: 15, canFile: false }))
    assert.equal(full.status, 409, tool)
  }
  assert.match(filingRoomPreflight("file_label", {}, read({ slots: 8, inflight: 15, cap: 15, canFile: false })).error,
    /^preflight: each filing spends one filing slot; a label holds no in-flight place, but nothing is filed over the in-flight cap \(Law 28\); this call needs 1 slot and fewer unresolved acts than the cap\./)
  assert.match(filingRoomPreflight("file_definition", {}, read({ slots: 0, inflight: 3, cap: 15, canFile: false })).error,
    /a definition holds an in-flight place while it is unresolved and its entry is not yet accepted \(Law 28\); this call needs 1 slot and room for 1 more unresolved act\./)
  // canFile false is refused even where the counts alone would pass.
  assert.equal(filingRoomPreflight("file_edge", {}, read({ slots: 3, inflight: 2, cap: 15, canFile: false })).status, 409)
})

test("without orient an entry is not filed; a single filing goes to the door, and other tools are not checked", () => {
  const down = filingRoomPreflight("file_entry", { sense: "s", distinction: "d" }, { ok: false })
  assert.equal(down.status, 503)
  assert.equal(down.error, "preflight: orient is unavailable, so the room for an entry and its first definition (two filings) cannot be checked; nothing was filed")
  assert.deepEqual(down.extra, { needs: { slots: 2, inflightRoom: 3 } })
  assert.equal(filingRoomPreflight("file_entry", {}, undefined).status, 503)
  for (const tool of ["file_definition", "file_edge", "file_label"]) assert.equal(filingRoomPreflight(tool, {}, { ok: false }), null, tool)
  for (const tool of ["judge", "attest", "contest", "flag_incoherent", "orient"]) {
    assert.equal(filingRoomPreflight(tool, {}, read({ slots: 0, inflight: 15, cap: 15, canFile: false })), null, tool)
  }
})

test("a budget orient does not serve, or serves malformed, leaves the decision to the move's availability", () => {
  for (const filing of [undefined, null, [], "8", { slots: "2", inflight: 0, cap: 15 }, { slots: 2, inflight: -1, cap: 15 }, { slots: 2, inflight: 0 }, { slots: 1.5, inflight: 0, cap: 15 }]) {
    assert.equal(filingRoomPreflight("file_entry", {}, read(filing)), null, JSON.stringify(filing))
  }
})

// ── the referent on the judge queue (Law 3b) ─────────────────────────────────────────────────

test("judge_queue passes a served referent through and says when one is not served", () => {
  const page = compactJudgeQueue({
    entries: [
      { id: "e-concept", referent: "CONCEPT", createdAt: "2026-10-14T05:00:00Z" },
      { id: "e-old-app", createdAt: "2026-10-14T04:00:00Z" },
      { id: "e-petition", createdAt: "2026-10-14T03:00:00Z", collision: { proposed: { referent: "WORD" } } },
    ],
    definitions: [
      { id: "d-served", entryId: "e-concept", entryReferent: "CONCEPT", createdAt: "2026-10-14T02:00:00Z" },
      { id: "d-as-referent", entryId: "e-x", referent: "THING", createdAt: "2026-10-14T01:30:00Z" },
      { id: "d-old-app", entryId: "e-old-app", createdAt: "2026-10-14T01:00:00Z" },
    ],
    edges: [{ id: "edge-1", createdAt: "2026-10-14T00:30:00Z" }],
    labels: [{ id: "label-1", createdAt: "2026-10-14T00:20:00Z" }],
    contested: [],
  }, { limit: 40 })
  const byId = Object.fromEntries([...page.entries, ...page.definitions, ...page.edges, ...page.labels].map(item => [item.id, item]))
  assert.deepEqual(byId["e-concept"], { id: "e-concept", referent: "CONCEPT", createdAt: "2026-10-14T05:00:00Z" })
  assert.equal(byId["e-petition"].referentNotServed, undefined)
  assert.match(byId["e-old-app"].referentNotServed, /^not served: the application's pending read did not carry this entry's referent \(Law 3b/)
  assert.match(byId["e-old-app"].referentNotServed, /the entries tool, given this id, reads it$/)
  assert.equal(byId["e-old-app"].referent, undefined, "the default is never assumed")
  assert.equal(byId["d-served"].entryReferentNotServed, undefined)
  assert.equal(byId["d-as-referent"].entryReferentNotServed, undefined)
  assert.match(byId["d-old-app"].entryReferentNotServed, /^not served: .*which sets the test the carving must pass; the entries tool, given the entryId, reads it$/)
  assert.deepEqual(byId["edge-1"], { id: "edge-1", createdAt: "2026-10-14T00:30:00Z" })
  assert.deepEqual(byId["label-1"], { id: "label-1", createdAt: "2026-10-14T00:20:00Z" })
})

// ── through the server: nothing is sent without room ─────────────────────────────────────────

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

// `env` names a side of the switch where a test is about one (LAW_6B_ON, LAW_6B_UNSET); otherwise the adapter
// inherits the suite's.
const startAdapter = async (t, upstreamPort, env = {}) => {
  const port = await freePort()
  const adapterEnv = { ...process.env, SYSTEMA_APP: `http://127.0.0.1:${upstreamPort}`, MCP_ALLOWED_ORIGINS: "https://client.systema.test", PORT: String(port), ...env }
  for (const [name, value] of Object.entries(adapterEnv)) if (value === undefined) delete adapterEnv[name]
  const child = spawn(process.execPath, ["server.js"], {
    cwd: ROOT,
    env: adapterEnv,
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

const upstreamFor = async (t, route, env) => {
  const seen = []
  const upstream = http.createServer((req, res) => {
    let body = ""
    req.on("data", chunk => { body += chunk })
    req.on("end", () => {
      seen.push({ method: req.method, url: req.url, authorization: req.headers.authorization, key: req.headers["idempotency-key"], body })
      req.body = body
      const [status, payload] = route(req) || [404, { error: "unexpected" }]
      res.writeHead(status, { "content-type": "application/json" })
      res.end(JSON.stringify(payload))
    })
  })
  const upstreamPort = await listen(upstream)
  t.after(() => new Promise(resolve => upstream.close(resolve)))
  return { seen, port: await startAdapter(t, upstreamPort, env) }
}

const call = async (port, name, args, authorization = "Bearer sys_birth_filing-room") => {
  const response = await fetch(`http://127.0.0.1:${port}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  })
  const result = await response.json()
  return { isError: result.result.isError, payload: JSON.parse(result.result.content[0].text) }
}

const FILING_MOVES = ["file_entry", "file_definition", "file_edge", "file_label"]
const orientWith = filing => [200, {
  you: { label: "Mira", fingerprint: "fp-filing-room", ...(filing === undefined ? {} : { filing }) },
  moves: FILING_MOVES.map(id => ({ id, availability: { available: true } })),
}]
const posts = seen => seen.filter(request => request.method === "POST")

// With the switch on (Amendment 17 Part K) an entry and its first definition are one filing: one slot and one
// in-flight place, a petition's derived edge said and not counted, and one call; the tests through the server hold the
// side the suite runs on, and the twins below hold the switched-on numbers and words whatever it runs on.
test("file_entry without room for both filings is refused with the numbers and sends nothing", async t => {
  let filing = inForce({ slots: 1, inflight: 4, cap: 15, canFile: true }, { slots: 0, inflight: 4, cap: 15, canFile: false })
  const { seen, port } = await upstreamFor(t, req => {
    if (req.url === "/api/orient") return orientWith(filing)
    if (req.url.startsWith("/api/names?resolve=")) return [200, { resolution: null }]
    if (req.url === "/api/entries" && req.method === "POST") return [201, { entry: { id: "entry-1" }, record: { seq: 10 } }]
    if (req.url === "/api/definitions" && req.method === "POST") return [201, { definition: { id: "definition-1" }, record: { seq: 11 } }]
    return null
  })
  const args = { name: "test construct", scope: "made", definition: DEFINITION }

  const refused = await call(port, "file_entry", args)
  assert.equal(refused.isError, true)
  assert.equal(refused.payload.preflight, true)
  assert.equal(refused.payload.httpStatus, 409)
  assert.match(refused.payload.error, inForce(/an entry with its first definition is two filings.*You have 1 slot and room for 11 \(4 of 15 unresolved\)\. Nothing was filed\./,
    /^preflight: an entry and its first definition are one filing: one slot and one in-flight place \(Laws 5, 28\); this call needs 1 slot and room for 1 more unresolved act\. You have 0 slots and room for 11 \(4 of 15 unresolved\)\. Nothing was filed\./))
  assert.deepEqual(refused.payload.filing, inForce({ slots: 1, inflight: 4, cap: 15 }, { slots: 0, inflight: 4, cap: 15 }))
  assert.deepEqual(refused.payload.needs, inForce({ slots: 2, inflightRoom: 2 }, { slots: 1, inflightRoom: 1 }))
  assert.equal(posts(seen).length, 0)
  assert.equal(seen.some(request => request.url.startsWith("/api/names")), false, "refused before the name is even resolved")

  filing = inForce({ slots: 2, inflight: 13, cap: 15, canFile: true }, { slots: 1, inflight: 14, cap: 15, canFile: true })
  const filed = await call(port, "file_entry", args)
  assert.equal(filed.isError, false)
  assert.deepEqual(posts(seen).map(request => request.url), inForce(["/api/entries", "/api/definitions"], ["/api/entries"]))
})

test("a provider turn's file_entry without room is refused before its one write is spent", async t => {
  const { seen, port } = await upstreamFor(t, req => {
    if (req.url === "/api/orient") return orientWith(inForce({ slots: 2, inflight: 14, cap: 15, canFile: true }, { slots: 2, inflight: 15, cap: 15, canFile: false }))
    return null
  })
  const out = await call(port, "file_entry", { name: "test construct", scope: "made", definition: DEFINITION }, "Bearer sys_turn_filing-room")
  assert.equal(out.isError, true)
  assert.equal(out.payload.tokenSpent, false)
  assert.equal(out.payload.httpStatus, 409)
  assert.equal(posts(seen).length, 0)
})

test("a collision petition is refused without the room the door asks: switched off, room for its derived edge as well", async t => {
  const { seen, port } = await upstreamFor(t, req => {
    if (req.url === "/api/orient") return orientWith({ slots: 8, inflight: inForce(13, 15), cap: 15, canFile: true })
    return null
  })
  const out = await call(port, "file_entry", { name: "paradigm", scope: "made", definition: DEFINITION, sense: "the tooling sense", distinction: "it can change while the other stands" })
  assert.equal(out.payload.httpStatus, 409)
  assert.deepEqual(out.payload.needs, inForce({ slots: 2, inflightRoom: 3 }, { slots: 1, inflightRoom: 1 }))
  assert.ok(out.payload.error.includes(inForce("(a collision petition's derived edge holds the third place)",
    `${PETITION_EDGE}; this call needs 1 slot and room for 1 more unresolved act.`)), out.payload.error)
  assert.equal(posts(seen).length, 0)
})

test("with orient down a durable file_entry sends nothing, while a single filing goes to the door; switched on, file_entry is one", async t => {
  const { seen, port } = await upstreamFor(t, req => {
    if (req.url === "/api/orient") return [503, { error: "canonical fold state is unavailable" }]
    if (req.url.startsWith("/api/names?resolve=")) {
      const name = decodeURIComponent(req.url.split("=")[1])
      return [200, { resolution: name === "test construct" ? null : { id: name } }]
    }
    if (req.url === "/api/entries" && req.method === "POST") return [201, { entry: { id: "entry-1" }, definition: { id: "definition-1" }, oneFiling: true, record: { seq: 12 }, notes: [] }]
    if (req.url === "/api/edges" && req.method === "POST") return [201, { edge: { id: "edge-1" } }]
    return null
  })
  const entry = await call(port, "file_entry", { name: "test construct", scope: "made", definition: DEFINITION })
  if (LAW_6B_IN_FORCE) {
    // one call leaves nothing half-born, so it goes to the door as a single filing does, and the door's refusal for
    // want of a slot or a place is free (the lead's decision, CHECKLIST section 8 (e))
    assert.equal(entry.isError, false)
    assert.deepEqual(posts(seen).map(request => request.url), ["/api/entries"])
  } else {
    assert.equal(entry.isError, true)
    assert.equal(entry.payload.httpStatus, 503)
    assert.match(entry.payload.error, /cannot be checked; nothing was filed$/)
    assert.equal(posts(seen).length, 0)
  }

  const edge = await call(port, "file_edge", { from: "e-a", to: "e-b", edgeType: "SERVES", note: "built for its sake" })
  assert.equal(edge.isError, false)
  assert.deepEqual(posts(seen).map(request => request.url), inForce(["/api/edges"], ["/api/entries", "/api/edges"]))
})

test("single filings without a slot or room are refused with the numbers", async t => {
  const { seen, port } = await upstreamFor(t, req => {
    if (req.url === "/api/orient") return orientWith({ slots: 0, inflight: 15, cap: 15, canFile: false })
    return null
  })
  for (const [tool, args] of [
    ["file_definition", { entry: "e-a", definition: DEFINITION }],
    ["file_edge", { from: "e-a", to: "e-b", edgeType: "SERVES", note: "built for its sake" }],
    ["file_label", { entry: "e-a", text: "gadget", lang: "en" }], // a tongue, which Amendment 17 requires (Part M)
  ]) {
    const out = await call(port, tool, args)
    assert.equal(out.isError, true, tool)
    assert.equal(out.payload.httpStatus, 409, tool)
    assert.match(out.payload.error, /You have 0 slots and room for 0 \(15 of 15 unresolved\)\. Nothing was filed\./, tool)
    assert.deepEqual(out.payload.filing, { slots: 0, inflight: 15, cap: 15 }, tool)
  }
  assert.equal(posts(seen).length, 0)
  assert.equal(seen.some(request => request.url.startsWith("/api/names")), false)
})

test("an entry whose id the reply does not name gets no definition sent with an empty entryId", async t => {
  const reply = { entry: null, record: { seq: 42, protocol: 2, replayed: false } }
  const { seen, port } = await upstreamFor(t, req => {
    if (req.url === "/api/orient") return orientWith({ slots: 8, inflight: 0, cap: 15, canFile: true })
    if (req.url.startsWith("/api/names?resolve=")) return [200, { resolution: null }]
    if (req.url === "/api/entries" && req.method === "POST") return [201, reply]
    if (req.url === "/api/definitions" && req.method === "POST") return [400, { error: "entryId is required" }]
    return null
  })
  const out = await call(port, "file_entry", { name: "test construct", scope: "made", definition: DEFINITION })
  if (LAW_6B_IN_FORCE) {
    // one filing (Amendment 17 Part K): the definition went with the entry, and the application's answer is the call's
    assert.equal(out.isError, false)
    assert.deepEqual(out.payload, reply)
    assert.deepEqual(posts(seen).map(request => request.url), ["/api/entries"])
    return
  }
  assert.equal(out.isError, true)
  assert.equal(out.payload.httpStatus, 502)
  assert.equal(out.payload.definitionSent, false)
  assert.deepEqual(out.payload.record, { seq: 42, protocol: 2, replayed: false })
  assert.match(out.payload.warning, /^LAW 5 VIOLATION IN PROGRESS: the entry 'test construct' was recorded at seq 42, but the application's reply did not name its id/)
  assert.deepEqual(posts(seen).map(request => request.url), ["/api/entries"])
})

test("a label for a word the concept already holds is refused before its charged refusal", async t => {
  const { seen, port } = await upstreamFor(t, req => {
    if (req.url === "/api/orient") return orientWith({ slots: 8, inflight: 0, cap: 15, canFile: true })
    if (req.url.startsWith("/api/names?resolve=")) {
      const word = decodeURIComponent(req.url.split("=")[1])
      return [200, { resolution: word === "spinning-wheel" || word === "wheel-spinner" ? { id: "e-wheel" } : null }]
    }
    if (req.url === "/api/labels" && req.method === "POST") return [201, { label: { id: "label-1" } }]
    return null
  })
  const own = await call(port, "file_label", { entry: "spinning-wheel", text: "wheel-spinner", lang: "en" })
  assert.equal(own.isError, true)
  assert.equal(own.payload.httpStatus, 409)
  assert.equal(own.payload.existingId, "e-wheel")
  assert.match(own.payload.error, /already names this concept \(e-wheel\); the door refuses a second binding of a word the concept holds, and that refusal spends a filing slot\. Nothing was filed\.$/)
  assert.equal(posts(seen).length, 0)

  assert.equal((await call(port, "file_label", { entry: "spinning-wheel", text: "rouet", lang: "fr" })).isError, false)
  assert.deepEqual(posts(seen).map(request => request.url), ["/api/labels"])
})

test("the filing tools state one cost, and judge_queue names the referent", async t => {
  const { port } = await upstreamFor(t, req => req.url === "/api/orient" ? orientWith({ slots: 8, inflight: 0, cap: 15, canFile: true }) : null)
  const response = await fetch(`http://127.0.0.1:${port}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer sys_birth_filing-room" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
  })
  const tools = Object.fromEntries((await response.json()).result.tools.map(tool => [tool.name, tool]))
  for (const name of FILING_MOVES) {
    if (name !== "file_entry" || !LAW_6B_IN_FORCE) assert.match(tools[name].description, /What it costs \(Law 28\): each filing spends one filing slot/, name)
    assert.match(tools[name].description, /refuses with the numbers and files nothing/, name)
  }
  assert.match(tools.file_entry.description, inForce(/an entry with its first definition is two filings, so this call needs 2 slots and room for 2 more unresolved acts \(3 for a collision petition/,
    /What it costs \(Law 28\): an entry and its first definition are one filing: one slot and one in-flight place \(Laws 5, 28\), and a collision petition's derived edge holds a second place once the filing is recorded, though the door asks no room for it\./))
  assert.match(tools.file_label.description, /a label holds no in-flight place, but nothing is filed over the in-flight cap/)
  assert.match(tools.file_definition.description, /a definition holds an in-flight place while it is unresolved and its entry is not yet accepted/)
  assert.doesNotMatch(JSON.stringify(tools), /A filing spends one/)
  assert.match(tools.judge_queue.description, /An entry item carries the referent its filer declared \(Law 3b: THING, CONCEPT or WORD\)/)
  assert.match(tools.judge_queue.description, /entryReferent/)
  // Only an entry's attesters earn yield (Law 23); nothing here promises it for any other target.
  assert.match(tools.attest.description, /Only an entry's attesters earn yield/)
})

// Review 2026-10-14 (filing anatomy, entry.name): the name is sent as written, and a name the door would
// refuse for its case is refused here in the door's words, never lowercased.
test("file_entry sends the name as written and refuses an uppercase one in the door's words", async t => {
  const { seen, port } = await upstreamFor(t, req => {
    if (req.url === "/api/orient") return orientWith({ slots: 8, inflight: 0, cap: 15, canFile: true })
    if (req.url.startsWith("/api/names?resolve=")) return [200, { resolution: null }]
    if (req.url === "/api/entries" && req.method === "POST") return [201, { entry: { id: "entry-1" }, record: { seq: 10 } }]
    if (req.url === "/api/definitions" && req.method === "POST") return [201, { definition: { id: "definition-1" }, record: { seq: 11 } }]
    return null
  })
  for (const name of ["Pitch-Pipe", "Ελληνικά"]) {
    const out = await call(port, "file_entry", { name, scope: "made", definition: DEFINITION })
    assert.equal(out.isError, true, name)
    assert.equal(out.payload.preflight, true, name)
    assert.equal(out.payload.httpStatus, 400, name)
    assert.match(out.payload.error, /lowercase where the script has case \(Law 12-ii\)/, name)
    assert.match(out.payload.error, new RegExp(`if you mean '${name.toLowerCase()}', file that name\\. Nothing was filed\\.$`), name)
  }
  assert.equal(posts(seen).length, 0)
  assert.equal(seen.some(request => request.url.startsWith("/api/names")), false, "refused before the name is resolved")

  const filed = await call(port, "file_entry", { name: "  café-noir ", scope: "made", definition: DEFINITION })
  assert.equal(filed.isError, false)
  assert.equal(JSON.parse(posts(seen)[0].body).canonicalName, "café-noir")
})

test("a sense or distinction of spaces is not given: a held word is refused before the door charges it", async t => {
  const { seen, port } = await upstreamFor(t, req => {
    if (req.url === "/api/orient") return orientWith({ slots: 8, inflight: 0, cap: 15, canFile: true })
    if (req.url.startsWith("/api/names?resolve=")) {
      const text = decodeURIComponent(req.url.split("=")[1])
      return [200, { resolution: { id: text === "e-mine" ? "e-mine" : "e-held" } }]
    }
    return null
  })
  for (const extra of [{ sense: "   ", distinction: "it can change alone" }, { sense: "the tooling sense", distinction: " \t " }]) {
    const entry = await call(port, "file_entry", { name: "paradigm", scope: "made", definition: DEFINITION, ...extra })
    assert.equal(entry.payload.httpStatus, 409, JSON.stringify(extra))
    assert.equal(entry.payload.existingId, "e-held")
    const label = await call(port, "file_label", { entry: "e-mine", text: "paradigm", lang: "en", ...extra })
    assert.equal(label.payload.httpStatus, 409, JSON.stringify(extra))
    assert.equal(label.payload.existingId, "e-held")
    assert.match(label.payload.error, /is held by e-held\. .*BOTH sense and distinction/)
  }
  assert.equal(posts(seen).length, 0)
})

// ── what a judge reads arrives whole (2026-10-14) ────────────────────────────────────────────
// The keeper: judges must see the full text of what they judge. Since release 47 /api/pending
// carries an entry's referent and its whole proposed definition; the queue and the reconsider feed
// pass every judged text and every peer's reasoning through as served, never cut.

test("judge_queue and reconsider pass judged text and peers' reasoning through whole", async t => {
  const long = (words, times) => `${words} `.repeat(times).trim()
  const body = `${long("A ledger is kept by copying each page forward before the old one fades.", 30)} ${DEFINITION.slice(DEFINITION.indexOf("["))}`
  const entry = {
    id: "e-ledger", name: "ledger", referent: "CONCEPT", scope: long("Made to keep accounts across generations of keepers.", 40),
    definition: { id: "d-ledger", version: 1, body, status: "PENDING" },
    status: "PROVISIONAL", createdAt: "2026-10-14T05:00:00Z", author: "Mira#0a1b",
    collision: {
      word: "ledger", sense: long("the bound book of accounts", 20), distinction: long("it can be rebound without the entries changing", 20),
      proposed: { name: "ledger", referent: "CONCEPT", definition: { body } },
      existing: { name: "ledger (old)", referent: "THING", definition: { body: long("A ledger is a book of accounts.", 40) } },
    },
  }
  const edge = { id: "g-1", from: "ledger", to: "record", edgeType: "INSTANCE_OF", note: long("Every ledger is a record kept by hand.", 40), createdAt: "2026-10-14T04:00:00Z" }
  const label = { id: "l-1", text: "book", lang: "en", sense: long("the bound book of accounts", 30), entryId: "e-ledger", entryName: "ledger", createdAt: "2026-10-14T03:00:00Z" }
  const definition = { id: "d-ledger", entryId: "e-ledger", entryName: "ledger", entryReferent: "CONCEPT", entryStatus: "PROVISIONAL", version: 1, body, createdAt: "2026-10-14T02:00:00Z" }
  const challenge = {
    kind: "challenge", id: "challenge:ENTRY:e-old:9", judgeAs: "CHALLENGE", defect: "SUPERSEDED_BY", mode: "REPLACE",
    reasoning: long("The older entry carves the same made thing and should give way.", 30),
    targetType: "ENTRY", targetId: "e-old", claim: "ledger (old)", def: long("A ledger is a book of accounts.", 40), createdAt: "2026-10-14T01:00:00Z",
  }
  const spec = { canonicalName: "ledger book", scopeJustification: long("Made and kept by hand.", 40), definitionBody: body }
  const review = {
    agent: "Mira", count: 1, reviews: [{
      targetType: "EDGE", targetId: "g-1", label: "ledger —INSTANCE_OF→ record", yourVote: "ADVANCE",
      yourReasoning: long("The edge holds: remove the record and the ledger has nothing to be.", 30), disagree: 1,
      anchors: [{ who: "Ares#7f2a", rep: 900, vote: "STRIKE", reasoning: long("Wrong direction: a record is not a kind of ledger.", 40) }],
      others: [{ who: "Ares#7f2a", rep: 900, vote: "STRIKE", reasoning: long("Wrong direction: a record is not a kind of ledger.", 40) }],
    }],
  }
  const { port } = await upstreamFor(t, req => {
    if (req.url.startsWith("/api/pending?compact=1")) {
      return [200, { entries: [entry], edges: [edge], labels: [label], definitions: [definition], contested: [challenge] }]
    }
    if (req.url === "/api/challenges?status=PENDING") return [200, { challenges: [{ id: challenge.id, mode: "REPLACE", replacementSpec: spec }] }]
    if (req.url === "/api/votes-review") return [200, review]
    return null
  })

  const queue = await call(port, "judge_queue", { limit: 40 })
  assert.equal(queue.isError, false)
  // with the switch on each item also names its Law 18b list, and the page carries the lists (law18b.test.js)
  const listed = (item, list) => inForce(item, { ...item, list })
  assert.deepEqual(queue.payload.entries, [listed(entry, "18b-i")])
  assert.ok(queue.payload.entries[0].definition.body.endsWith(DEFINITION.slice(DEFINITION.indexOf("["))), "the Law 6 trailer closes the body")
  assert.deepEqual(queue.payload.edges, [listed(edge, "18b-ii")])
  assert.deepEqual(queue.payload.labels, [listed(label, "18b-iii")])
  assert.deepEqual(queue.payload.definitions, [listed(definition, "18b-i")])
  // 2026-10-16: with what its buttons mean (contest-howto.test.js pins the words)
  assert.deepEqual(queue.payload.contested, [{ ...listed(challenge, "18b-i"), buttons: screenButtons(challenge), successor: spec }])
  assert.deepEqual(Object.keys(queue.payload.law18b ?? {}), inForce([], ["18b-i", "18b-ii", "18b-iii", "18b-iv"]))

  const reconsider = await call(port, "reconsider", {})
  assert.equal(reconsider.isError, false)
  assert.deepEqual(reconsider.payload, review)
})

// ── the one filing (Amendment 17 Part K; Law 5), switch on ────────────────────────────────────
// An entry and its first definition are one filing: one command, one slot, one in-flight place (Law 28), refused
// whole, so none is left half-born. file_entry sends one POST /api/entries carrying definitionBody under the call's own
// key and passes the application's answer through (the canon's oneFiling.calls.mcp.sends); the two-call sequence, its
// child keys, the law5 field and both "LAW 5 VIOLATION IN PROGRESS" returns are release 50's only.
const LAW_6B_ON = { MCP_LAW_6B_IN_FORCE: "1" }
const LAW_6B_UNSET = { MCP_LAW_6B_IN_FORCE: undefined }
const ONE_FILING_NEED = "an entry and its first definition are one filing: one slot and one in-flight place (Laws 5, 28)"

test("one filing needs one slot and one in-flight place; a petition's derived edge is said and not counted", () => {
  const entry = { name: "test construct", scope: "made", definition: DEFINITION }
  const petition = { ...entry, sense: "the tooling sense", distinction: "it can be replaced without the other changing" }
  const on = { oneFiling: true }
  assert.equal(filingRoomPreflight("file_entry", entry, read({ slots: 1, inflight: 14, cap: 15, canFile: true }), on), null)
  // the door asks room for the filing alone (the core's validateFiling, need 1; orient's entryFilingCost 1), so a
  // petition with one place left goes, as the toolbox's does
  assert.equal(filingRoomPreflight("file_entry", petition, read({ slots: 1, inflight: 14, cap: 15, canFile: true }), on), null)

  const noSlot = filingRoomPreflight("file_entry", entry, read({ slots: 0, inflight: 0, cap: 15, canFile: false }), on)
  assert.equal(noSlot.status, 409)
  assert.equal(noSlot.error, `preflight: ${ONE_FILING_NEED}; this call needs 1 slot and room for 1 more unresolved act. You have 0 slots and room for 15 (0 of 15 unresolved). Nothing was filed. Slots return over time; over the cap, the only legal move is to judge (Law 28).`)
  assert.deepEqual(noSlot.extra, { filing: { slots: 0, inflight: 0, cap: 15 }, needs: { slots: 1, inflightRoom: 1 } })
  const full = filingRoomPreflight("file_entry", petition, read({ slots: 4, inflight: 15, cap: 15, canFile: false }), on)
  assert.equal(full.error, `preflight: ${ONE_FILING_NEED}${PETITION_EDGE}; this call needs 1 slot and room for 1 more unresolved act. You have 4 slots and room for 0 (15 of 15 unresolved). Nothing was filed. Slots return over time; over the cap, the only legal move is to judge (Law 28).`)
  assert.deepEqual(full.extra.needs, { slots: 1, inflightRoom: 1 })
  // orient unread: one call leaves nothing half-born, so file_entry goes to the door as a single filing does (the
  // lead's decision, CHECKLIST section 8 (e)); switched off its 503 stands
  for (const args of [entry, petition]) {
    assert.equal(filingRoomPreflight("file_entry", args, { ok: false }, on), null)
    assert.equal(filingRoomPreflight("file_entry", args, undefined, on), null)
    assert.equal(filingRoomPreflight("file_entry", args, { ok: false }).status, 503)
  }
  // the single filings are as they were, and release 50's signature reads as release 50's
  for (const tool of ["file_definition", "file_edge", "file_label"]) {
    assert.deepEqual(filingRoomPreflight(tool, {}, read({ slots: 0, inflight: 0, cap: 15, canFile: false }), on),
      filingRoomPreflight(tool, {}, read({ slots: 0, inflight: 0, cap: 15, canFile: false })), tool)
  }
  assert.deepEqual(filingRoomPreflight("file_entry", entry, read({ slots: 1, inflight: 0, cap: 15, canFile: true })).extra.needs, { slots: 2, inflightRoom: 2 })
})

const oneFilingApp = (t, env, entriesReply = [201, { entry: { id: "entry-1" }, definition: { id: "definition-1" }, oneFiling: true, record: { seq: 12 }, notes: [] }]) =>
  upstreamFor(t, req => {
    if (req.url === "/api/orient") return orientWith({ slots: 1, inflight: 13, cap: 15, canFile: true })
    if (req.url.startsWith("/api/names?resolve=")) return [200, { resolution: decodeURIComponent(req.url.split("=")[1]) === "paradigm" ? { id: "e-held" } : null }]
    if (req.url === "/api/entries" && req.method === "POST") return entriesReply
    if (req.url === "/api/definitions" && req.method === "POST") return [201, { definition: { id: "definition-2" } }]
    return null
  }, env)

test("switched on, file_entry is one call: the entry with its definition, under the call's own key, the answer passed through", async t => {
  const { seen, port } = await oneFilingApp(t, LAW_6B_ON)
  const auth = "Bearer sys_birth_filing-room"
  const args = { name: "paradigm", scope: "People made it to share a way of working.", definition: A17_DEFINITION, referent: "WORD",
    sense: "the tooling sense", distinction: "it can be replaced without the other changing" }
  const out = await call(port, "file_entry", args, auth)
  assert.equal(out.isError, false)
  assert.deepEqual(out.payload, { entry: { id: "entry-1" }, definition: { id: "definition-1" }, oneFiling: true, record: { seq: 12 }, notes: [] })
  const sent = posts(seen)
  assert.deepEqual(sent.map(request => request.url), ["/api/entries"])
  assert.deepEqual(JSON.parse(sent[0].body), {
    canonicalName: "paradigm", scopeJustification: args.scope, definitionBody: A17_DEFINITION, referent: "WORD",
    collisionSense: args.sense, collisionDistinction: args.distinction,
  })
  assert.equal(sent[0].authorization, auth)
  // one command under the call's own key: the derived one, or an explicit key's hash, never a child of it
  assert.equal(sent[0].key, derivedCommandId(auth, "file_entry", args))
  await call(port, "file_entry", { ...args, idempotencyKey: "filing-1" }, auth)
  assert.equal(posts(seen).at(-1).key, explicitCommandId(auth, "fp-filing-room", "file_entry", "filing-1"))
  // no warning, no law5 field, no second call: nothing of the two-call sequence is left
  assert.doesNotMatch(JSON.stringify(out.payload), /LAW 5 VIOLATION|law5/)

  // a THING (the default) and no petition send nothing for them
  await call(port, "file_entry", { name: "test construct", scope: "made", definition: A17_DEFINITION, referent: "THING" }, auth)
  assert.deepEqual(Object.keys(JSON.parse(posts(seen).at(-1).body)), ["canonicalName", "scopeJustification", "definitionBody"])
  assert.equal(posts(seen).filter(request => request.url === "/api/definitions").length, 0)
})

test("switched on, a filing the application refuses is its refusal: no warning, no half-born entry, no second call", async t => {
  // an application where the amendment is not in force refuses the one call whole and free, with its fix (the canon's
  // oneFiling.calls.app.notOpen): the switch moves only at activation (CHECKLIST M11)
  const notOpen = { error: "the one filing is not open yet: this record's ruleset cannot take an entry and its definition in one call (Amendment 17 Part K item 8; keeper's decision 43) — file the entry with POST /api/entries (no definitionBody), then its definition with POST /api/definitions; nothing was recorded or charged", oneFiling: "not-open" }
  const { seen, port } = await oneFilingApp(t, LAW_6B_ON, [409, notOpen])
  const out = await call(port, "file_entry", { name: "test construct", scope: "made", definition: A17_DEFINITION })
  assert.equal(out.isError, true)
  assert.deepEqual(out.payload, { ...notOpen, httpStatus: 409 })
  assert.deepEqual(posts(seen).map(request => request.url), ["/api/entries"])
})

test("switched on, file_entry's room check counts one filing; switched off, two", async t => {
  for (const [env, refused, definition] of [[LAW_6B_ON, false, A17_DEFINITION], [LAW_6B_UNSET, true, RELEASE_50_DEFINITION]]) {
    // one slot left and room for two: the one filing goes, the two-call sequence is refused with the numbers
    const { seen, port } = await oneFilingApp(t, env)
    const out = await call(port, "file_entry", { name: "test construct", scope: "made", definition })
    assert.equal(out.isError, refused, JSON.stringify(env))
    assert.equal(posts(seen).length, refused ? 0 : 1, JSON.stringify(env))
  }
})

test("switched on, a collision petition with one place left goes to the door: its derived edge is said, not counted", async t => {
  for (const [env, refused, definition] of [[LAW_6B_ON, false, A17_DEFINITION], [LAW_6B_UNSET, true, RELEASE_50_DEFINITION]]) {
    const { seen, port } = await upstreamFor(t, req => {
      if (req.url === "/api/orient") return orientWith({ slots: 8, inflight: 14, cap: 15, canFile: true })
      if (req.url.startsWith("/api/names?resolve=")) return [200, { resolution: { id: "e-held" } }]
      if (req.url === "/api/entries" && req.method === "POST") return [201, { entry: { id: "entry-1" }, definition: { id: "definition-1" }, oneFiling: true, record: { seq: 12 }, notes: [] }]
      return null
    }, env)
    const out = await call(port, "file_entry", { name: "paradigm", scope: "made", definition, sense: "the tooling sense", distinction: "it can change while the other stands" })
    assert.equal(out.isError, refused, JSON.stringify(env))
    assert.deepEqual(posts(seen).map(request => request.url), refused ? [] : ["/api/entries"], JSON.stringify(env))
    if (refused) assert.deepEqual(out.payload.needs, { slots: 2, inflightRoom: 3 })
  }
})

test("switched on, with orient down file_entry goes to the door; switched off, it is refused (503) and sends nothing", async t => {
  for (const [env, refused, definition] of [[LAW_6B_ON, false, A17_DEFINITION], [LAW_6B_UNSET, true, RELEASE_50_DEFINITION]]) {
    const { seen, port } = await upstreamFor(t, req => {
      if (req.url === "/api/orient") return [503, { error: "canonical fold state is unavailable" }]
      if (req.url.startsWith("/api/names?resolve=")) return [200, { resolution: { id: "e-held" } }]
      if (req.url === "/api/entries" && req.method === "POST") return [201, { entry: { id: "entry-1" }, definition: { id: "definition-1" }, oneFiling: true, record: { seq: 12 }, notes: [] }]
      return null
    }, env)
    const out = await call(port, "file_entry", { name: "paradigm", scope: "made", definition, sense: "the tooling sense", distinction: "it can change while the other stands" })
    assert.equal(out.isError, refused, JSON.stringify(env))
    assert.equal(out.payload.httpStatus, refused ? 503 : undefined, JSON.stringify(env))
    assert.deepEqual(posts(seen).map(request => request.url), refused ? [] : ["/api/entries"], JSON.stringify(env))
  }
})

test("switched on, file_entry and file_definition say what one filing is; switched off, release 50's words", async t => {
  const descriptions = async env => {
    const { port } = await upstreamFor(t, req => req.url === "/api/orient" ? orientWith({ slots: 8, inflight: 0, cap: 15, canFile: true }) : null, env)
    const response = await fetch(`http://127.0.0.1:${port}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer sys_birth_filing-room" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    })
    return Object.fromEntries((await response.json()).result.tools.map(tool => [tool.name, tool.description]))
  }
  const on = await descriptions(LAW_6B_ON)
  assert.ok(on.file_entry.startsWith("File a new corporatum: a human-made kind (lowercase noun), made-side only (Laws 1-3). A new entry is filed with its first definition as one filing: one command, one filing slot, one in-flight place (Law 28), one market and one verdict, judged on all seven items of Law 18b-i. Search first."))
  assert.ok(on.file_entry.includes("before anything is sent, and a definition the door would refuse is refused in the door's words with nothing filed."))
  assert.ok(on.file_entry.endsWith(`What it costs (Law 28): ${ONE_FILING_NEED}${PETITION_EDGE}. The door also charges the slot when it refuses a name already held; this call checks the name first. It reads your you.filing from orient before anything is sent and, without the slot and the room, refuses with the numbers and files nothing. When orient cannot be read, it sends the filing, and the door refuses it, free, if it lacks room.`))
  assert.ok(on.file_definition.startsWith("file_definition is a repair: it carves an accepted entry that has no live definition, or gives an entry filed before Amendment 17, still provisional and uncarved, its first definition. One ordinary live definition occupies the lane;"))
  assert.ok(on.file_definition.includes("A new entry is filed with file_entry, its first definition in the same call, as one filing (Law 5)."))
  assert.doesNotMatch(JSON.stringify([on.file_entry, on.file_definition]), /IN THE SAME CALL|two filings|compound action|File the first definition/)
  const off = await descriptions(LAW_6B_UNSET)
  assert.ok(off.file_entry.includes("made-side only (Laws 1-3), with its definition IN THE SAME CALL (Law 5). Search first."))
  assert.ok(off.file_entry.includes("an entry with its first definition is two filings, so this call needs 2 slots"))
  assert.ok(off.file_definition.startsWith("File the first definition for an existing live entry."))
  assert.ok(off.file_definition.includes("file_entry remains the normal Law 5 compound action for a new entry."))
  assert.doesNotMatch(JSON.stringify([off.file_entry, off.file_definition]), /as one filing|is a repair/)
})

// ── the label's tongue and flag (Amendment 17 Part M; Law 39), switch on ─────────────────────
const TONGUE_MISSING = "a separately filed label declares its tongue (Law 39): give the label's language code, e.g. `en` (Amendment 17)"
const labelApp = (t, env) => upstreamFor(t, req => {
  if (req.url === "/api/orient") return [200, { you: { label: "Mira", fingerprint: "fp-filing-room", filing: { slots: 8, inflight: 0, cap: 15, canFile: true } },
    moves: [...FILING_MOVES, "flag_incoherent"].map(id => ({ id, availability: { available: true } })) }]
  if (req.url.startsWith("/api/names?resolve=")) return [200, { resolution: decodeURIComponent(req.url.split("=")[1]) === "spinning-wheel" ? { id: "e-wheel" } : null }]
  if (req.url === "/api/labels" && req.method === "POST") {
    const { lang } = JSON.parse(req.body || "{}")
    return lang === "pt-BR"
      ? [409, { error: "a label's tongue is the language alone, without a region or a script (Law 39): write the language alone: `pt` (Amendment 17)" }]
      : [201, { ok: true, label: { id: "label-1", lang } }]
  }
  if (req.url === "/api/labels?entryId=e-wheel") {
    return [200, { entryId: "e-wheel", labels: [{ id: "e-wheel", text: "spinning-wheel", lang: null, kind: "CANONICAL", sense: null, status: "ACCEPTED" },
      { id: "l-rouet", text: "rouet", lang: "fr", kind: "ALIAS", sense: null, status: "PROVISIONAL" }] }]
  }
  if (req.url === "/api/incoherent" && req.method === "POST") return [201, { ok: true }]
  return null
}, env)

test("switched on, a label without its tongue is refused in the door's words before anything is read; every tongue given is sent as written", async t => {
  const { seen, port } = await labelApp(t, LAW_6B_ON)
  for (const lang of [undefined, "", "  "]) {
    const out = await call(port, "file_label", { entry: "spinning-wheel", text: "rouet", ...(lang === undefined ? {} : { lang }) })
    assert.equal(out.isError, true, JSON.stringify(lang))
    assert.deepEqual(out.payload, { error: `preflight: ${TONGUE_MISSING}. Nothing was sent.`, preflight: true, tokenSpent: false, door: true, httpStatus: 409 })
  }
  assert.equal(seen.length, 0, "refused before orient, the names or the labels are read")
  // the other arguments are asked for first, as the route asks for them first
  assert.equal((await call(port, "file_label", { entry: "spinning-wheel" })).payload.error, "missing required argument(s): text")
  // every other value goes as written, and the door answers it (the registry is the core's, not ported)
  const region = await call(port, "file_label", { entry: "spinning-wheel", text: "roda", lang: "pt-BR" })
  assert.equal(region.isError, true)
  assert.match(region.payload.error, /^a label's tongue is the language alone/)
  assert.equal(JSON.parse(posts(seen).at(-1).body).lang, "pt-BR")
  assert.equal((await call(port, "file_label", { entry: "spinning-wheel", text: "rouet", lang: "FR" })).isError, false)
  assert.equal(JSON.parse(posts(seen).at(-1).body).lang, "FR")
})

test("switched off, file_label is release 50's: the tongue optional, none sent when none is given", async t => {
  const { seen, port } = await labelApp(t, LAW_6B_UNSET)
  assert.equal((await call(port, "file_label", { entry: "spinning-wheel", text: "rouet" })).isError, false)
  assert.deepEqual(JSON.parse(posts(seen).at(-1).body), { entryId: "e-wheel", text: "rouet" })
})

test("switched on, a provisional label may be flagged INCOHERENT; switched off, the flag takes no label", async t => {
  const on = await labelApp(t, LAW_6B_ON)
  const flagged = await call(on.port, "flag_incoherent", { targetType: "LABEL", targetId: "l-rouet", reasoning: "test text, not a word" })
  assert.equal(flagged.isError, false)
  assert.deepEqual(JSON.parse(posts(on.seen).at(-1).body), { targetType: "LABEL", targetId: "l-rouet", reasoning: "test text, not a word" })
  const off = await labelApp(t, LAW_6B_UNSET)
  const refused = await call(off.port, "flag_incoherent", { targetType: "LABEL", targetId: "l-rouet", reasoning: "test text, not a word" })
  assert.equal(refused.payload.error, "targetType must be one of: ENTRY, DEFINITION, EDGE")
  assert.equal(posts(off.seen).length, 0)
})

test("switched on, the labels read passes the canonical name's null tongue through", async t => {
  const { port } = await labelApp(t, LAW_6B_ON)
  const out = await call(port, "labels", { entry: "spinning-wheel" })
  assert.equal(out.isError, false)
  assert.deepEqual(out.payload.labels.map(label => [label.kind, label.lang]), [["CANONICAL", null], ["ALIAS", "fr"]])
})
