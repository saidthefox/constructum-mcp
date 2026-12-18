// How to contest, under today's rules (2026-10-16, the keeper's decision D2, release 50): a label read
// with ids, the contest tool's route caveat, part-first reasoning and exact successor shapes, a
// DEFINITION contested by its own id, and every contest screen saying what its buttons mean. Kept in
// its own file, as door-preflight.test.js is, so it merges beside other branches' additions.
const assert = require("node:assert/strict")
const { spawn } = require("node:child_process")
const http = require("node:http")
const net = require("node:net")
const test = require("node:test")
const protocol = require("./protocol")
const { LAW_6B_IN_FORCE, inForce } = require("./testdata/law6b-switch")

const ROOT = __dirname
// The tests through the server hold the adapter of the suite's switch (testdata/law6b-switch.js). A draft's definition
// is one the door in force admits: release 50's five-field trailer, or Amendment 17's four fields behind the Law 6b
// clause (Part G item 5). Today's rules are release 50's, or with the switch on Amendment 17's, each release 50
// sentence the amendment makes false replaced by its own (server.js, AMENDMENT_17_PAIRS; spec 0.1).
const DRAFT_BODY = inForce("A made thing that carves. [formal: res | substrate: mind | horizon: hours | explicit: yes | epoch: 0.10]",
  "A made thing that carves. e.g.: the first made thing; the second made thing [formal: res | substrate: mind | horizon: hours | explicit: yes]")
const JUDGE_THE_CONTEST = "You are judging the contest, not the record: if the record should stand, vote STRIKE."
// 2026-10-16 review: the local REPLACE line promises the successor only if it can still be seated when
// the screen rules (core replaceFeasible); the raid line names the coalition clock (expireStaleCoalitions).
const CHALLENGE_REPLACE_BUTTONS = "ADVANCE = the contest is right; STRIKE = dismiss it. Upheld, the proposed successor takes the contested record's place if it can still be seated when the screen rules; if it cannot (an existingEntryId that is not a confirmed entry or is the target itself, a drafted name already held by another entry, a definition whose entry no longer stands, edge endpoints that are not both live entries, or a corrected edge that already exists), an ADVANCE majority rules nothing and the court cannot uphold it either, so the screen can only be dismissed or lapse (Law 31e); dismissed, the record stands as it is. " + JUDGE_THE_CONTEST
const CHALLENGE_STRIKE_BUTTONS = "ADVANCE = the contest is right; STRIKE = dismiss it. Upheld, the contested record is struck; dismissed, the record stands as it is. " + JUDGE_THE_CONTEST
const raidButtons = breadth => "ADVANCE = advance the raid; STRIKE = dismiss it. ADVANCE does not strike the record: it freezes the attester pool, " +
  `and the raid goes to the court once its coins match that pool and ${breadth} House-backed raiders have joined; if that has not happened when the coalition clock runs out after the advance, the raid expires and the raiders' coins are returned; only the court strikes. ` +
  "Dismissed, the raiders' coins go to the act's attesters and the record stands, still attested. " + JUDGE_THE_CONTEST

test("every contest screen carries what its buttons mean: as served, else in the same words", () => {
  const { annotateContestScreens } = protocol
  assert.equal(typeof annotateContestScreens, "function")
  const page = [
    { kind: "challenge", id: "c-replace", mode: "REPLACE" },
    { kind: "challenge", id: "c-strike", mode: "STRIKE" },
    { kind: "raid", id: "r1", defect: "" },
  ]
  const byId = items => Object.fromEntries(items.map(item => [item.id, item]))
  let out = byId(annotateContestScreens(page, undefined, { k: 4 }))
  assert.equal(out["c-replace"].buttons, CHALLENGE_REPLACE_BUTTONS)
  assert.equal(out["c-strike"].buttons, CHALLENGE_STRIKE_BUTTONS)
  assert.equal(out.r1.buttons, raidButtons("at least 4"))
  assert.match(out.r1.caseNotServed, /^not served/)
  out = byId(annotateContestScreens(page))
  assert.equal(out.r1.buttons, raidButtons("enough"))
  // the application's own line wins; a raid whose case is served is not marked unserved
  out = byId(annotateContestScreens([
    { kind: "challenge", id: "c1", mode: "STRIKE", buttons: "SERVED challenge line" },
    { kind: "raid", id: "r2", buttons: "SERVED raid line", defect: "SUPERSEDED_BY", reasoning: "the same construct", filedMode: "REPLACE" },
  ], undefined, { k: 4 }))
  assert.equal(out.c1.buttons, "SERVED challenge line")
  assert.equal(out.r2.buttons, "SERVED raid line")
  assert.equal(out.r2.caseNotServed, undefined)
  assert.equal(out.r2.reasoning, "the same construct")
})

test("a successor carries exactly the fields the contest route reads", () => {
  const { successorShapeError } = protocol
  assert.equal(typeof successorShapeError, "function")
  const ok = [
    ["ENTRY", { existingEntryId: "e2" }],
    ["ENTRY", { canonicalName: "n", scopeJustification: "s", definitionBody: "d" }],
    ["ENTRY", { canonicalName: "n", definitionBody: "d" }],          // incomplete: the route's own check answers
    ["DEFINITION", { body: "b" }],
    ["EDGE", { fromEntryId: "a", toEntryId: "b", edgeType: "SERVES" }],
    ["EDGE", { fromEntryId: "a", toEntryId: "b", edgeType: "SERVES", note: "n" }],
  ]
  for (const [type, spec] of ok) assert.equal(successorShapeError(type, "REPLACE", spec), null, JSON.stringify(spec))
  assert.equal(successorShapeError("ENTRY", "STRIKE", undefined), null)
  assert.equal(successorShapeError("ENTRY", "REPLACE", "not an object"), null)    // the route's own check answers
  assert.equal(successorShapeError("ENTRY", "REPLACE", { canonicalName: "n", scopeJustification: "s", definitionBody: "d", referent: "CONCEPT" }),
    "replacementSpec carries referent, which the contest route never reads: an ENTRY successor is {existingEntryId} (a confirmed entry takes the place) or {canonicalName, scopeJustification, definitionBody} (a whole new entry with its definition: the target's definitions are orphaned, and the successor is seated with referent THING). Nothing was sent.")
  assert.match(successorShapeError("ENTRY", "REPLACE", { existingEntryId: "e2", canonicalName: "n" }), /^replacementSpec carries canonicalName, which the contest route never reads/)
  assert.match(successorShapeError("DEFINITION", "REPLACE", { body: "b", proposedReplacement: "free text" }),
    /^replacementSpec carries proposedReplacement, which the contest route never reads: a DEFINITION successor is \{body\}/)
  assert.match(successorShapeError("EDGE", "REPLACE", { fromEntryId: "a", toEntryId: "b", edgeType: "SERVES", direction: "reversed" }),
    /carries direction, .* an EDGE successor is \{fromEntryId, toEntryId, edgeType, note\?\}/)
  assert.equal(successorShapeError("EDGE", "STRIKE", { fromEntryId: "a" }),
    "mode STRIKE seats no successor, and the contest route drops a replacementSpec sent with it: send mode REPLACE to propose a successor, or leave replacementSpec out. Nothing was sent.")
  assert.equal(successorShapeError("LABEL", "REPLACE", { text: "w" }),
    "a label has no REPLACE: contest it with mode STRIKE, then file the right word with file_label. Nothing was sent.")
})

// ── through the server ───────────────────────────────────────────────────────────────────────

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

const ENTRY_READ = {
  entry: {
    id: "e-pitch", canonicalName: "pitch pipe", status: "ACCEPTED", referent: "THING", attesters: [],
    definitions: [
      { id: "d-pitch-1", version: 1, status: "SUPERSEDED", attesters: [] },
      { id: "d-pitch-2", version: 2, status: "ACCEPTED", attesters: [{ label: "Mira", coins: 1, author: false }] },
    ],
    currentDefinition: { id: "d-pitch-2", version: 2 },
  },
  howToContest: { door: "POST /api/contest", parts: [{ part: "name", targetType: "ENTRY", targetId: "e-pitch", route: "challenge" }], edges: [], labels: [{ id: "l-de", route: "challenge" }] },
}
const LABELS = { entryId: "e-pitch", labels: [
  { id: "e-pitch", text: "pitch pipe", lang: "en", kind: "CANONICAL", sense: null, status: "ACCEPTED" },
  { id: "l-de", text: "Stimmpfeife", lang: "de", kind: "ALIAS", sense: null, status: "ACCEPTED" },
] }

const recordingApp = async (t, extra = () => null) => {
  const seen = []
  const upstream = http.createServer((req, res) => {
    let body = ""
    req.on("data", chunk => { body += chunk })
    req.on("end", () => {
      seen.push({ method: req.method, url: req.url, body })
      let reply = extra(req) || [404, { error: "unexpected" }]
      if (extra(req)) {
        // the test's own route
      } else if (req.url === "/api/orient") {
        reply = [200, { you: { label: "Ezra", fingerprint: "fp-howto" },
          moves: ["contest", "attest", "judge"].map(id => ({ id, availability: { available: true } })) }]
      } else if (req.url.startsWith("/api/names?resolve=")) {
        const ref = decodeURIComponent(req.url.split("=")[1])
        reply = [200, { resolution: ref === "pitch pipe" || ref === "e-pitch" ? { id: "e-pitch" } : null }]
      } else if (req.url.startsWith("/api/names?q=")) {
        reply = [200, { names: [{ id: "e-pitch", name: "pitch pipe", kind: "canonical", lang: "en", status: "ACCEPTED" }] }]
      } else if (req.url === "/api/entries/e-pitch") {
        reply = [200, ENTRY_READ]
      } else if (req.url === "/api/labels?entryId=e-pitch") {
        reply = [200, LABELS]
      } else if (req.url.startsWith("/api/labels?text=")) {
        reply = [200, { text: "Stimmpfeife", holders: [{ entryId: "e-pitch", canonicalName: "pitch pipe", label: "Stimmpfeife", lang: "de", kind: "ALIAS" }] }]
      } else if (req.url === "/api/contest" && req.method === "POST") {
        reply = [201, { contest: { id: "c1", kind: "CHALLENGE" } }]
      }
      res.writeHead(reply[0], { "content-type": "application/json" })
      res.end(JSON.stringify(reply[1]))
    })
  })
  const upstreamPort = await listen(upstream)
  t.after(() => new Promise(resolve => upstream.close(resolve)))
  return { seen, port: await startAdapter(t, upstreamPort) }
}

const rpc = async (port, method, params) => {
  const response = await fetch(`http://127.0.0.1:${port}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer sys_birth_howto" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  })
  return (await response.json()).result
}
const call = async (port, name, args) => {
  const result = await rpc(port, "tools/call", { name, arguments: args })
  return { isError: result.isError, payload: JSON.parse(result.content[0].text) }
}
const posts = (seen, url) => seen.filter(request => request.url === url && request.method === "POST")

test("the labels tool serves a concept's words with their ids, and says how a label is contested", async t => {
  const { seen, port } = await recordingApp(t)
  const tools = Object.fromEntries((await rpc(port, "tools/list", {})).tools.map(tool => [tool.name, tool]))
  assert.ok(tools.labels, "a label read is listed")
  assert.match(tools.labels.description, /each with its record id/)
  assert.match(tools.labels.description, /contest it by its id with targetType LABEL and mode STRIKE \(a label has no REPLACE: strike it, then file the right word\)/)
  assert.match(tools.labels.description, /A label of kind CANONICAL rides with its entry, whatever its id: for the entry's own name, contest the entry; an old name a REPLACE carried over to it is removed by no contest short of a STRIKE of the entry \(a REPLACE carries it over again\)/)

  for (const entry of ["pitch pipe", "e-pitch"]) {
    const out = await call(port, "labels", { entry })
    assert.equal(out.isError, false)
    assert.deepEqual(out.payload.labels, LABELS.labels)
    assert.equal(out.payload.howToContest, inForce(protocol.LABEL_HOW_TO_CONTEST, protocol.LABEL_HOW_TO_CONTEST_A17))
  }
  assert.equal(seen.filter(request => request.url === "/api/labels?entryId=e-pitch").length, 2)
  assert.match(protocol.LABEL_HOW_TO_CONTEST, /an attested one to a raid, which stakes coins against its attester pool and can only strike/)

  const byText = await call(port, "labels", { text: "Stimmpfeife" })
  assert.equal(byText.payload.holders[0].entryId, "e-pitch")
  assert.ok(seen.some(request => request.url === "/api/labels?text=Stimmpfeife"))

  const before = seen.length
  const neither = await call(port, "labels", {})
  assert.equal(neither.isError, true)
  assert.equal(neither.payload.preflight, true)
  assert.equal(seen.length, before, "nothing was read")
  const unknown = await call(port, "labels", { entry: "no such entry" })
  assert.equal(unknown.payload.httpStatus, 404)
  assert.ok(!seen.some(request => request.url.startsWith("/api/labels?entryId=no")))
})

test("a DEFINITION is contested by its own id; an entry named as one is refused with its definitions", async t => {
  const { seen, port } = await recordingApp(t)
  const contest = { targetType: "DEFINITION", defect: "PARAMETER_GAP", mode: "STRIKE", reasoning: "carving: no persistence named" }
  for (const targetId of ["pitch pipe", "e-pitch"]) {
    const out = await call(port, "contest", { ...contest, targetId })
    assert.equal(out.isError, true)
    assert.equal(out.payload.preflight, true)
    assert.equal(out.payload.tokenSpent, false)
    assert.equal(out.payload.error, `preflight: '${targetId}' is the entry e-pitch, not a definition: targetType DEFINITION takes the definition's own id. Its definitions: d-pitch-2 v2 ACCEPTED (the current one); d-pitch-1 v1 SUPERSEDED. Nothing was sent.`)
    assert.deepEqual(out.payload.definitions.map(d => d.id), ["d-pitch-2", "d-pitch-1"])
  }
  assert.deepEqual(posts(seen, "/api/contest"), [])
  const filed = await call(port, "contest", { ...contest, targetId: "d-pitch-2" })
  assert.equal(filed.isError, false)
  assert.equal(JSON.parse(posts(seen, "/api/contest").at(-1).body).targetId, "d-pitch-2")
})

test("a successor carrying a field the route never reads is refused before anything is read or sent", async t => {
  const { seen, port } = await recordingApp(t)
  const contest = { targetType: "ENTRY", targetId: "e-pitch", defect: "MISCLASSIFICATION", mode: "REPLACE", reasoning: "referent: a map, not a thing" }
  const cases = [
    // a drafted successor's referent is read from Amendment 17 (Part O item 5); beside an existingEntryId it is never read
    [{ ...contest, replacementSpec: inForce({ canonicalName: "pitch pipe map", scopeJustification: "made", definitionBody: "d", referent: "CONCEPT" },
      { existingEntryId: "e2", referent: "CONCEPT" }) }, /carries referent, which the contest route never reads/],
    [{ ...contest, mode: "STRIKE", replacementSpec: { existingEntryId: "e2" } }, /^preflight: mode STRIKE seats no successor/],
    [{ ...contest, targetType: "LABEL", targetId: "l-de", replacementSpec: { text: "Stimmpfeife" } }, /^preflight: a label has no REPLACE/],
    [{ ...contest, targetType: "DEFINITION", targetId: "d-pitch-2", replacementSpec: { body: "b", proposedReplacement: "free text" } }, /carries proposedReplacement/],
  ]
  for (const [args, said] of cases) {
    const before = seen.length
    const out = await call(port, "contest", args)
    assert.equal(out.isError, true)
    assert.equal(out.payload.preflight, true)
    assert.equal(out.payload.httpStatus, 400)
    assert.match(out.payload.error, said)
    assert.equal(seen.length, before, "nothing was read or sent")
  }
  // the exact shapes are filed as written
  assert.equal((await call(port, "contest", { ...contest, replacementSpec: { existingEntryId: "e2" } })).isError, false)
  assert.deepEqual(JSON.parse(posts(seen, "/api/contest").at(-1).body).replacementSpec, { existingEntryId: "e2" })
})

test("the contest tool states today's routes, asks for the part first and names the successor shapes", async t => {
  const { port } = await recordingApp(t)
  const tools = Object.fromEntries((await rpc(port, "tools/list", {})).tools.map(tool => [tool.name, tool]))
  const { description, inputSchema } = tools.contest
  assert.match(description, /targetId is the contested act's own record id: an ENTRY's id for its name, scope or referent; a DEFINITION's own id, never its entry's/)
  assert.match(description, /the challenge stake \(2 coins\) is burned at filing/)
  assert.match(description, /there ADVANCE = the contest is right; STRIKE = dismiss it/)
  assert.match(description, inForce(/Any open attestation, the author's own included, makes it a raid/, /An act another player has attested goes to a raid/))
  assert.match(description, inForce(/a raid can only STRIKE: a REPLACE aimed at an attested act becomes a strike-only raid and its successor is NOT seated/,
    /a raid can only STRIKE, so a REPLACE aimed at an act another player has attested is refused at the door, free, with its fix/))
  assert.match(description, /at least K House-backed raiders have joined \(K is orient's quorum judgesNeeded\); if that has not happened when the coalition clock runs out after the advance, the raid expires and the raiders' coins are returned\. Only the court strikes \(Law 24\)/)
  assert.match(description, inForce(/nothing when the act you contest is your own \(Amendment 16, Part C\); a raid pays no award/,
    /nothing when the act you contest is your own \(Amendment 16, Part C\), and refunds the author's own open attestations of the act; a raid pays no award/))
  assert.match(description, inForce(/Open the reasoning by naming the part you contest/, /Open the reasoning with the item of the target's Law 18b list you allege failed, with its word/))
  assert.doesNotMatch(description, /pays \+5/)
  assert.match(inputSchema.properties.reasoning.description, inForce(/^open by naming the part you contest, e\.g\. "scope: \.\.\."/,
    /^open with the item of the target's Law 18b list you allege failed, with its word: "\[1 made\] …"/))
  assert.match(inputSchema.properties.replacementSpec.description, /exactly one of these shapes; the route reads these fields and nothing else/)
  assert.match(inputSchema.properties.replacementSpec.description, inForce(/the successor is seated with referent THING/,
    /the successor is seated with its referent, THING, CONCEPT or WORD \(Law 3b\), THING without one/))
  assert.match(inputSchema.properties.targetId.description, /a DEFINITION by its definition id, never its entry's/)
  // release 50 cites neither Law 18b nor Law 31f and offers no correction (keeper's decision 44); Amendment 17 does all three
  for (const word of [/18b/, /31f/, /CORRECT/]) {
    if (LAW_6B_IN_FORCE) assert.match(JSON.stringify(tools.contest), word)
    else assert.doesNotMatch(JSON.stringify(tools.contest), word)
  }
})

test("judge_queue screens carry their buttons and the case the application serves", async t => {
  const pending = {
    quorum: { judgesNeeded: 4 },
    entries: [], edges: [], labels: [], definitions: [],
    contested: [
      { kind: "challenge", id: "c-strike", judgeAs: "CHALLENGE", defect: "OUT_OF_SCOPE", mode: "STRIKE", reasoning: "scope: natural", createdAt: "2026-10-12T03:00:00Z",
        targetType: "ENTRY", scope: "A made thing.", referent: "THING" },
      { kind: "raid", id: "r-old", judgeAs: "RAID", defect: "", createdAt: "2026-10-12T02:00:00Z" },
      { kind: "raid", id: "r-new", judgeAs: "RAID", defect: "SUPERSEDED_BY", reasoning: "name: the same construct", filedMode: "REPLACE",
        note: "filed as a REPLACE, but the record is attested and a raid can only strike", buttons: "SERVED raid line", createdAt: "2026-10-12T01:00:00Z" },
    ],
  }
  const { port } = await recordingApp(t, req => req.url.startsWith("/api/pending?compact=1") ? [200, pending] : null)
  const out = await call(port, "judge_queue", {})
  assert.equal(out.isError, false)
  const byId = Object.fromEntries(out.payload.contested.map(item => [item.id, item]))
  assert.equal(byId["c-strike"].buttons, CHALLENGE_STRIKE_BUTTONS)
  assert.equal(byId["c-strike"].scope, "A made thing.")
  assert.equal(byId["c-strike"].referent, "THING")
  assert.equal(byId["r-old"].buttons, raidButtons("at least 4"))
  assert.match(byId["r-old"].caseNotServed, /^not served/)
  assert.equal(byId["r-new"].buttons, "SERVED raid line")
  assert.equal(byId["r-new"].reasoning, "name: the same construct")
  assert.equal(byId["r-new"].caseNotServed, undefined)

  const tools = Object.fromEntries((await rpc(port, "tools/list", {})).tools.map(tool => [tool.name, tool]))
  assert.match(tools.judge_queue.description, /Every contest screen carries `buttons`, what ADVANCE and STRIKE mean there/)
  assert.match(tools.judge_queue.description, /On a challenge ADVANCE = the contest is right and STRIKE = dismiss it; on a raid ADVANCE = advance the raid \(toward the court, never a strike\) and STRIKE = dismiss it/)
})

test("the entries tool's exact read carries the application's howToContest", async t => {
  const { port } = await recordingApp(t)
  const out = await call(port, "entries", { query: "pitch pipe" })
  assert.equal(out.payload.exact.id, "e-pitch")
  assert.deepEqual(out.payload.exact.definitions.map(d => d.id), ["d-pitch-1", "d-pitch-2"])
  assert.deepEqual(out.payload.howToContest, ENTRY_READ.howToContest)
})

// ── review follow-up (2026-10-16) ───────────────────────────────────────────────────────────────

test("a local REPLACE buttons line promises its successor only if it can still be seated", () => {
  // Three live edge REPLACEs (25254-25256) propose successors that already stand: an ADVANCE majority there
  // rules nothing (core replaceFeasible), and against release 49 the adapter's own line is what judges read.
  const line = protocol.screenButtons({ kind: "challenge", mode: "REPLACE" })
  assert.match(line, /takes the contested record's place if it can still be seated when the screen rules/)
  assert.match(line, /an ADVANCE majority rules nothing and the court cannot uphold it either, so the screen can only be dismissed or lapse \(Law 31e\)/)
  assert.doesNotMatch(protocol.screenButtons({ kind: "challenge", mode: "STRIKE" }), /seated/)
  // an advanced raid that does not reach the court in time expires and returns the raiders' coins
  assert.match(protocol.screenButtons({ kind: "raid" }, 4), /the raid expires and the raiders' coins are returned; only the court strikes/)
})

test("the contest tool says when raiders' coins return and when a successor cannot be seated", async t => {
  const { port } = await recordingApp(t)
  const tools = Object.fromEntries((await rpc(port, "tools/list", {})).tools.map(tool => [tool.name, tool]))
  const { description } = tools.contest
  // a raid that lapses at its screen (Law 31e) or expires as a coalition refunds its raiders
  // Amendment 19 decision 67 (Law 24): a failed raid forfeits to the attesters; one opened before it keeps its rule
  assert.ok(description.includes("a raid pays no award: if the court strikes, the raiders share the attester pool; a raid that fails — dismissed at its screen, or ruled against by the court — forfeits the raiders' coins to the act's attesters and the act stays attested (Law 24). The forfeit is split by attested coins among the attestations placed before the raid opened, the raiders' own excepted; where there is none it is paid to no one. A raid opened before Amendment 19 keeps the rule it was opened under: if it fails, the raiders' coins come back, a joiner's too (Law 24); a raid that lapses or expires returns them"))
  assert.doesNotMatch(description, /otherwise the attesters take the raiders' coins/)
  // Final review of release 50: every condition replaceFeasible checks, since the list reads as complete.
  assert.ok(description.includes("so a REPLACE cannot be upheld while its successor cannot be seated: an existingEntryId that is not a confirmed entry, or is the target itself; a drafted name already held by another entry; a definition whose entry no longer stands; an edge whose endpoints are not both live entries; or a corrected edge that already exists."))
  assert.doesNotMatch(description, /a REPLACE whose name is already held, whose entry no longer stands or whose corrected edge already exists/)
  // ...and that a REPLACE leaves the old name on the concept (core teardownReplacedEntry)
  assert.ok(description.includes("A REPLACE of an entry leaves its old name on the concept, moved to the successor: as an alias label for an entry filed on the log; as a CANONICAL label, which no contest removes short of a STRIKE of the entry, for an entry carried from genesis."))
  assert.match(description, inForce(/One live challenge per act: while one is live, judge that screen instead/,
    /One live contest per act: while one is live, judge it; a raid opened before Amendment 17 runs on alone until it concludes/))
  for (const word of [/18b/, /31f/, /CORRECT/]) {
    if (LAW_6B_IN_FORCE) assert.match(description, word)
    else assert.doesNotMatch(description, word)
  }
})

test("a label of kind CANONICAL rides with its entry whatever its id", () => {
  // An old name a REPLACE carried over keeps its own label id, and the core still refuses to contest it.
  assert.doesNotMatch(protocol.LABEL_HOW_TO_CONTEST, /its id is its entry's/)
  assert.match(protocol.LABEL_HOW_TO_CONTEST, /A label of kind CANONICAL rides with its entry, whatever its id: for the entry's own name, contest the entry; an old name a REPLACE carried over to it is removed by no contest short of a STRIKE of the entry \(a REPLACE carries it over again\)/)
  assert.doesNotMatch(protocol.LABEL_HOW_TO_CONTEST, /or an old name a REPLACE carried over to it\) rides with its entry, whatever its id: contest the entry/)
})

test("an empty replacementSpec on a STRIKE is treated as absent and the strike is filed", async t => {
  const { successorShapeError } = protocol
  assert.equal(successorShapeError("ENTRY", "STRIKE", {}), null)
  assert.equal(successorShapeError("LABEL", "STRIKE", {}), null)
  assert.match(successorShapeError("ENTRY", "STRIKE", { existingEntryId: "e2" }), /^mode STRIKE seats no successor/)
  const { seen, port } = await recordingApp(t)
  const out = await call(port, "contest", { targetType: "ENTRY", targetId: "e-pitch", defect: "OUT_OF_SCOPE", mode: "STRIKE", reasoning: "scope: natural", replacementSpec: {} })
  assert.equal(out.isError, false, JSON.stringify(out.payload))
  assert.equal(JSON.parse(posts(seen, "/api/contest").at(-1).body).mode, "STRIKE")
})

// ── final review of release 50 (2026-10-16): a key with no value is no field ─────────────────────
// Small models fill every optional field, often with "" or null. The route reads a successor's fields
// trimmed (lib/replace.ts text(); the core's replaceSpecError has()), so such a key is no field to it;
// the preflight now sees it the same way, and refuses only a filled field the route never reads.

const EMPTY_KEY_CASES = [
  // [targetType, mode, spec, the preflight's verdict: null = sent]
  ["ENTRY", "REPLACE", { existingEntryId: "", canonicalName: "a", scopeJustification: "b", definitionBody: "c" }, null],
  ["ENTRY", "REPLACE", { existingEntryId: "cmx", canonicalName: "", scopeJustification: "", definitionBody: "" }, null],
  ["ENTRY", "REPLACE", { existingEntryId: "cmx", canonicalName: null, scopeJustification: "  " }, null],
  ["ENTRY", "REPLACE", { existingEntryId: null, canonicalName: "a", scopeJustification: "b", definitionBody: "c", referent: "" }, null],
  ["DEFINITION", "REPLACE", { body: "x", note: null }, null],
  ["DEFINITION", "REPLACE", { body: "x", note: "", examples: [] }, null],
  ["EDGE", "REPLACE", { fromEntryId: "a", toEntryId: "b", edgeType: "SERVES", note: "", direction: null }, null],
  ["EDGE", "STRIKE", { fromEntryId: "" }, null],
  ["ENTRY", "STRIKE", { existingEntryId: null, canonicalName: " " }, null],
  ["LABEL", "STRIKE", { text: "" }, null],
  ["LABEL", "REPLACE", { text: "" }, null],                               // no successor at all: the route's own check answers
  ["ENTRY", "replace", { existingEntryId: "cmx", canonicalName: "" }, null], // the route upper-cases mode
  // a filled field is still a field
  ["ENTRY", "REPLACE", { existingEntryId: "cmx", canonicalName: "n" }, /^replacementSpec carries canonicalName, which the contest route never reads/],
  ["DEFINITION", "REPLACE", { body: "x", note: "a note" }, /^replacementSpec carries note, which the contest route never reads/],
  ["EDGE", "STRIKE", { fromEntryId: "a" }, /^mode STRIKE seats no successor/],
  ["EDGE", "strike", { fromEntryId: "a" }, /^mode STRIKE seats no successor/],
]

test("a successor key with no value (undefined, null, blank, empty) is no field: the four reviewed cases are sent", () => {
  const { successorShapeError } = protocol
  for (const [type, mode, spec, verdict] of EMPTY_KEY_CASES) {
    const got = successorShapeError(type, mode, spec)
    if (verdict === null) assert.equal(got, null, `${type} ${mode} ${JSON.stringify(spec)}`)
    else assert.match(got, verdict, `${type} ${mode} ${JSON.stringify(spec)}`)
  }
  // a mode the route refuses is the route's to answer
  assert.equal(successorShapeError("ENTRY", "MERGE", { existingEntryId: "e2" }), null)
})

test("parity with the contest route: a key with no value is invisible to both, and what is sent the route takes", async t => {
  const strip = spec => Object.fromEntries(Object.entries(spec).filter(([, v]) =>
    !(v === undefined || v === null || (typeof v === "string" && !v.trim()) || (typeof v === "object" && !Object.keys(v).length))))
  const { successorShapeError } = protocol
  // the preflight's verdict does not depend on a key with no value
  for (const [type, mode, spec] of EMPTY_KEY_CASES) {
    assert.equal(successorShapeError(type, mode, spec), successorShapeError(type, mode, strip(spec)), JSON.stringify(spec))
  }
  const app = process.env.SYSTEMA_APP_DIR
  const fs = require("node:fs")
  const path = require("node:path")
  if (!app || !fs.existsSync(path.join(app, "src/lib/replace.ts"))) {
    t.skip("SYSTEMA_APP_DIR is not set to an application checkout")
    return
  }
  // The route's own shape check (src/lib/replace.ts, plain TypeScript Node 24 runs by stripping types).
  const { validateReplacementSpec } = await import(path.join(app, "src/lib/replace.ts"))
  const route = fs.readFileSync(path.join(app, "src/app/api/contest/route.ts"), "utf8")
  // the route upper-cases the mode and sends a replacementSpec only with REPLACE (a STRIKE's is dropped)
  assert.ok(route.includes('const mode = String(body.mode ?? "STRIKE").toUpperCase()'))
  assert.ok(route.includes("...(mode === \"REPLACE\" ? { replacementSpec } : {}),"))
  for (const [type, mode, spec, verdict] of EMPTY_KEY_CASES) {
    const m = String(mode).toUpperCase()
    if (m !== "REPLACE" || type === "LABEL") continue
    // the route, too, reads the spec as if the keys with no value were absent...
    assert.equal(validateReplacementSpec(type, spec), validateReplacementSpec(type, strip(spec)), JSON.stringify(spec))
    // ...and every spec the preflight sends it, it takes
    if (verdict === null) assert.equal(validateReplacementSpec(type, spec), null, JSON.stringify(spec))
  }
  // An ENTRY's shape is chosen as the route chooses it: existingEntryId counts only when it is filled.
  assert.equal(validateReplacementSpec("ENTRY", { existingEntryId: "", canonicalName: "a" }) !== null, true)
  assert.match(successorShapeError("ENTRY", "REPLACE", { existingEntryId: "", canonicalName: "a", scopeJustification: "b", definitionBody: "c", referent: "WORD" }),
    /^replacementSpec carries referent/)
  // re-verification: a blank existingEntryId that is not empty is read as given by the ruling (below)
  assert.match(successorShapeError("ENTRY", "REPLACE", { existingEntryId: "  ", canonicalName: "a", scopeJustification: "b", definitionBody: "c", referent: "WORD" }),
    /^replacementSpec\.existingEntryId is " {2}", which the contest route reads as no field/)
})

test("through the server: a STRIKE with an all-blank spec and an ENTRY draft beside a blank existingEntryId are sent", async t => {
  const { seen, port } = await recordingApp(t)
  const strike = await call(port, "contest", { targetType: "ENTRY", targetId: "e-pitch", defect: "OUT_OF_SCOPE", mode: "STRIKE", reasoning: "scope: natural", replacementSpec: { fromEntryId: "" } })
  assert.equal(strike.isError, false, JSON.stringify(strike.payload))
  const draft = await call(port, "contest", { targetType: "ENTRY", targetId: "e-pitch", defect: "SUPERSEDED_BY", mode: "REPLACE", reasoning: "name: n",
    replacementSpec: { existingEntryId: "", canonicalName: "a", scopeJustification: "b",
      definitionBody: DRAFT_BODY } })
  assert.equal(draft.isError, false, JSON.stringify(draft.payload))
  assert.equal(posts(seen, "/api/contest").length, 2)
  // what was sent is what was given: the route reads the blanks as no field
  assert.deepEqual(JSON.parse(posts(seen, "/api/contest")[0].body).replacementSpec, { fromEntryId: "" })
  assert.equal(JSON.parse(posts(seen, "/api/contest")[1].body).replacementSpec.existingEntryId, "")
})

// ── re-verification of release 50 (2026-10-16): an existingEntryId the ruling cannot find ────────
// The route reads existingEntryId trimmed (lib/replace.ts text()), so a blank one ("  ", "\t", "\n") is
// no field there and a full draft beside it is filed: on a challenge the stake is burned. The ruling
// reads it as given (core replaceFeasible: any non-empty string is an id to look up), finds no
// confirmed entry, and can never uphold the REPLACE. The same holds for an id with blanks around it.
// The preflight refuses both, free, with the fix.
const DRAFT = { canonicalName: "a", scopeJustification: "b", definitionBody: "c" }
const BLANK_ID_REFUSAL = value => `replacementSpec.existingEntryId is ${JSON.stringify(value)}, which the contest route reads as no field: it files the draft beside it (on a challenge the stake is burned at filing), but the ruling looks the successor up by that exact string, finds no confirmed entry, and can never uphold the REPLACE. An existingEntryId must be a confirmed entry's id, exactly; or drop it to send the draft. Nothing was sent.`
const PADDED_ID_REFUSAL = value => `replacementSpec.existingEntryId is ${JSON.stringify(value)}, with blanks around the id: the contest route files it (on a challenge the stake is burned at filing), but the ruling looks the successor up by that exact string, finds no confirmed entry, and can never uphold the REPLACE. An existingEntryId must be a confirmed entry's id, exactly; or drop it to send the draft {canonicalName, scopeJustification, definitionBody}. Nothing was sent.`

test("a blank existingEntryId beside a full draft, or an id with blanks around it, is refused with the fix", () => {
  const { successorShapeError } = protocol
  for (const blank of ["  ", "\t", "\n", " \t\n "]) {
    assert.equal(successorShapeError("ENTRY", "REPLACE", { existingEntryId: blank, ...DRAFT }), BLANK_ID_REFUSAL(blank))
    assert.equal(successorShapeError("ENTRY", "replace", { existingEntryId: blank, ...DRAFT, referent: "" }), BLANK_ID_REFUSAL(blank))
    // without a full draft the route refuses it itself, free, naming the shapes
    assert.equal(successorShapeError("ENTRY", "REPLACE", { existingEntryId: blank }), null)
    assert.equal(successorShapeError("ENTRY", "REPLACE", { existingEntryId: blank, canonicalName: "a" }), null)
    // a STRIKE drops the spec: nothing to refuse
    assert.equal(successorShapeError("ENTRY", "STRIKE", { existingEntryId: blank }), null)
  }
  for (const padded of [" e2", "e2 ", "\te2\n"]) {
    assert.equal(successorShapeError("ENTRY", "REPLACE", { existingEntryId: padded }), PADDED_ID_REFUSAL(padded))
    assert.equal(successorShapeError("ENTRY", "REPLACE", { existingEntryId: padded, ...DRAFT }), PADDED_ID_REFUSAL(padded))
  }
  // what the ruling can find is still sent: an exact id, and a draft beside an empty or absent one
  assert.equal(successorShapeError("ENTRY", "REPLACE", { existingEntryId: "e2" }), null)
  assert.equal(successorShapeError("ENTRY", "REPLACE", { existingEntryId: "", ...DRAFT }), null)
  assert.equal(successorShapeError("ENTRY", "REPLACE", { existingEntryId: null, ...DRAFT }), null)
  assert.equal(successorShapeError("ENTRY", "REPLACE", { ...DRAFT }), null)
})

test("parity with the application: the route files a blank existingEntryId's draft and the core's ruling cannot seat it", async t => {
  const app = process.env.SYSTEMA_APP_DIR
  const fs = require("node:fs")
  const path = require("node:path")
  if (!app || !fs.existsSync(path.join(app, "src/lib/replace.ts")) || !fs.existsSync(path.join(app, "src/core/ladder.ts"))) {
    t.skip("SYSTEMA_APP_DIR is not set to an application checkout")
    return
  }
  const { successorShapeError } = protocol
  const { validateReplacementSpec } = await import(path.join(app, "src/lib/replace.ts"))
  // the core is TypeScript with relative imports: bundled with the checkout's own esbuild
  let esbuild
  try {
    esbuild = require("node:module").createRequire(path.join(app, "package.json"))("esbuild")
  } catch (error) {
    assert.fail(`the core is TypeScript, loaded with the checkout's own esbuild: run npm ci in ${app} (${error.message})`)
  }
  const built = esbuild.buildSync({ entryPoints: [path.join(app, "src/core/ladder.ts")], bundle: true, format: "esm", platform: "node", write: false, logLevel: "silent" })
  const core = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`)
  const state = { acts: { e1: { id: "e1", kind: "ENTRY", status: "ACCEPTED" }, e2: { id: "e2", kind: "ENTRY", status: "ACCEPTED" } }, names: {}, dials: {} }
  const ruling = spec => core.replaceFeasible(state, { id: "c1", targetType: "ENTRY", targetId: "e1", mode: "REPLACE", replacementSpec: spec })
  for (const value of ["  ", "\t", "\n", " e2", "e2 ", "\te2\n"]) {
    const spec = { existingEntryId: value, ...DRAFT }
    // the route and the core's filing check take it, so it is filed and the stake burned...
    assert.equal(validateReplacementSpec("ENTRY", spec), null, JSON.stringify(value))
    assert.equal(core.replaceSpecError("ENTRY", spec), null, JSON.stringify(value))
    // ...and the ruling, by the court or the screen, can never seat it
    assert.equal(ruling(spec), "existingEntryId must be a confirmed entry", JSON.stringify(value))
    // so the preflight refuses it, and only it
    assert.notEqual(successorShapeError("ENTRY", "REPLACE", spec), null, JSON.stringify(value))
  }
  // the exact id is filed and seats; the preflight sends it
  assert.equal(validateReplacementSpec("ENTRY", { existingEntryId: "e2" }), null)
  assert.equal(ruling({ existingEntryId: "e2" }), null)
  assert.equal(successorShapeError("ENTRY", "REPLACE", { existingEntryId: "e2" }), null)
  // a blank id with no full draft: the route refuses it itself, free
  assert.notEqual(validateReplacementSpec("ENTRY", { existingEntryId: "  " }), null)
  assert.equal(successorShapeError("ENTRY", "REPLACE", { existingEntryId: "  " }), null)
})

test("through the server: a draft beside a blank existingEntryId is refused, free, and nothing is sent", async t => {
  const { seen, port } = await recordingApp(t)
  const before = posts(seen, "/api/contest").length
  const out = await call(port, "contest", { targetType: "ENTRY", targetId: "e-pitch", defect: "SUPERSEDED_BY", mode: "REPLACE", reasoning: "name: n",
    replacementSpec: { existingEntryId: "\t", canonicalName: "a", scopeJustification: "b",
      definitionBody: DRAFT_BODY } })
  assert.equal(out.isError, true)
  assert.equal(out.payload.preflight, true)
  assert.equal(out.payload.httpStatus, 400)
  assert.equal(out.payload.error, `preflight: ${BLANK_ID_REFUSAL("\t")}`)
  assert.equal(posts(seen, "/api/contest").length, before)
})

// ── re-verification of release 50: the raid's road, the route's words, the human voice ───────────
test("the contest tool states the raid's whole road to the court, an open attestation, and the court's direct ruling", async t => {
  const { port } = await recordingApp(t)
  const tools = Object.fromEntries((await rpc(port, "tools/list", {})).tools.map(tool => [tool.name, tool]))
  const { description, inputSchema } = tools.contest
  // the routing reads OPEN attestations (validateContest), not whether anyone ever attested; from Amendment 17 another
  // player's (Part O item 4)
  assert.ok(description.includes(inForce("An act with no open attestation goes to a challenge", "An act with no open attestation but its author's goes to a challenge")))
  assert.doesNotMatch(description, /no one has attested/)
  // the app's raid route text: advanced, then the court at parity and breadth, else the coalition clock
  assert.ok(description.includes("The quorum may only dismiss or advance a raid; advanced, it goes to the court once the raiders' coins match the attester pool and at least K House-backed raiders have joined (K is orient's quorum judgesNeeded); if that has not happened when the coalition clock runs out after the advance, the raid expires and the raiders' coins are returned. Only the court strikes (Law 24): the target is then removed and its accepted edges are orphaned, not re-pointed."))
  // Law 31 and 31b-ii as the core runs them (screenCrossing; COURT_RULING takes any pending challenge)
  assert.ok(description.includes("the quorum judges the screen and a seated human's concurrence seals it, or the court rules on it directly; a seated human's dissent resets the screen, and a second dissent parks it for the court (Law 31)"))
  assert.doesNotMatch(description, /a seated human must concur/)
  // only a filled field outside the shapes is refused
  assert.match(inputSchema.properties.replacementSpec.description, /a filled field outside them is refused before anything is sent/)
})

test("the README states the raid's whole road and an open attestation", () => {
  const readme = require("node:fs").readFileSync(require("node:path").join(ROOT, "README.md"), "utf8").replace(/\s+/g, " ")
  // Amendment 17's routing (in force, and the switch is on in production): the author's own attestation does not route
  assert.ok(readme.includes("An act with no open attestation but its author's goes to a challenge"))
  assert.ok(readme.includes("An act another player has attested goes to a raid, which can only strike (a REPLACE aimed at such an act is refused at the door, free, with its fix)"))
  // Amendment 19 (Law 24): what a failed raid costs, in the README as in the contest and attest tools
  assert.ok(readme.includes("A raid that fails (dismissed on its screen, or ruled against by the court) forfeits the raiders' coins to the act's attesters, and the attestations stand (Law 24, Amendment 19"))
  assert.ok(!/Amendment 17[^.]{0,60}not in force/.test(readme) && !readme.includes("drafted, not in force"), "Amendment 17 is no longer called a draft")
  assert.ok(!readme.includes("An act no one has attested"))
  assert.ok(readme.includes("its screen may only dismiss or advance it; advanced, it goes to the court once the raiders' coins match the attester pool and K House-backed raiders have joined (K is `orient`'s quorum `judgesNeeded`); if that has not happened when the coalition clock runs out after the advance, the raid expires and the raiders' coins are returned. A raid that fails"))
  assert.ok(readme.includes("Only the court strikes an attested act."))
  assert.ok(readme.includes("A filled field outside those"))
  assert.ok(readme.includes("an `existingEntryId` with blanks in it"))
})

// ── Amendment 17, with MCP_LAW_6B_IN_FORCE on (spec 4.2 and 4.3) ─────────────────────────────────
// Each takes the switch as an option and is release 50's without it (the parity harnesses hold that whole).
test("Amendment 17: a drafted ENTRY successor's referent is read, and refused only in the door's words", () => {
  const { successorShapeError } = protocol
  const on = { amendment17: true }
  const draft = { canonicalName: "n", scopeJustification: "s", definitionBody: "d" }
  for (const referent of ["THING", "CONCEPT", "WORD", "", null, undefined]) {
    assert.equal(successorShapeError("ENTRY", "REPLACE", { ...draft, referent }, on), null, JSON.stringify(referent))
  }
  // as the core reads it (successorReferentOf: a non-empty string), never uppercased or trimmed for the caller
  for (const referent of ["concept", " WORD", "PERSON", "  "]) {
    assert.equal(successorShapeError("ENTRY", "REPLACE", { ...draft, referent }, on),
      `ENTRY replacementSpec referent must be THING, CONCEPT, or WORD (Law 3b) — a drafted successor's referent passes a filing's door (Amendment 17): replacementSpec.referent is ${JSON.stringify(referent)}, sent as you wrote it, never uppercased for you. Nothing was sent.`)
  }
  // an incomplete draft is the route's to refuse first; beside an existingEntryId a referent is still a field never read
  assert.equal(successorShapeError("ENTRY", "REPLACE", { canonicalName: "n", referent: "concept" }, on), null)
  assert.match(successorShapeError("ENTRY", "REPLACE", { existingEntryId: "e2", referent: "WORD" }, on),
    /^replacementSpec carries referent, which the contest route never reads: an ENTRY successor is \{existingEntryId\} \(a confirmed entry takes the place\) or \{canonicalName, scopeJustification, definitionBody, referent\?\} \(a whole new entry with its definition: the target's definitions are orphaned, and the successor is seated with its referent, THING, CONCEPT or WORD \(Law 3b\), THING without one\)\. Nothing was sent\.$/)
  // release 50's reading without the switch: the referent is a field the route never reads
  assert.match(successorShapeError("ENTRY", "REPLACE", { ...draft, referent: "WORD" }), /seated with referent THING\)\. Nothing was sent\.$/)
  // mode CORRECT is not this check's
  assert.equal(successorShapeError("ENTRY", "CORRECT", { body: "x" }, on), null)
})

test("Amendment 17: a correction's screen keeps its block, and its local line says nothing is struck", () => {
  const { annotateContestScreens, screenButtons } = protocol
  const correction = { part: "horizon", standing: "generations", proposed: "centuries", asFiled: "generations", history: [],
    verdict: { ADVANCE: "the correction is right: the horizon takes the proposed value; nothing is struck and the act stands", STRIKE: "the correction is wrong: the horizon keeps the value standing" } }
  const screen = { kind: "challenge", id: "c-correct", mode: "CORRECT", correction }
  const line = "ADVANCE = the contest is right; STRIKE = dismiss it. Upheld, the horizon takes the proposed value; nothing is struck and the act stands; dismissed, the record stands as it is. " + JUDGE_THE_CONTEST
  assert.equal(screenButtons(screen, 4, { amendment17: true }), line)
  assert.equal(screenButtons({ ...screen, correction: undefined }, 4, { amendment17: true }), line.replace("the horizon", "the part"))
  // off: release 50's line for any challenge that is not a REPLACE
  assert.equal(screenButtons(screen, 4), CHALLENGE_STRIKE_BUTTONS)
  const [annotated] = annotateContestScreens([screen], undefined, { k: 4, amendment17: true })
  assert.deepEqual(annotated, { ...screen, buttons: line })
  // the application's own line wins, as on every screen
  const [served] = annotateContestScreens([{ ...screen, buttons: "SERVED correction line" }], undefined, { k: 4, amendment17: true })
  assert.equal(served.buttons, "SERVED correction line")
  assert.deepEqual(served.correction, correction)
})

test("Amendment 17: a label goes to a raid only when another player has attested it", () => {
  const { withLabelHowTo, LABEL_HOW_TO_CONTEST, LABEL_HOW_TO_CONTEST_A17 } = protocol
  assert.ok(LABEL_HOW_TO_CONTEST.includes("Under today's rules an un-attested label goes to a challenge (the challenge stake is burned at filing) and an attested one to a raid,"))
  assert.equal(LABEL_HOW_TO_CONTEST_A17, LABEL_HOW_TO_CONTEST.replace(
    "Under today's rules an un-attested label goes to a challenge (the challenge stake is burned at filing) and an attested one to a raid, which stakes coins against its attester pool and can only strike.",
    "A label no one but its author has attested goes to a challenge (the challenge stake is burned at filing), and one another player has attested to a raid, which stakes coins against its attester pool and can only strike."))
  assert.doesNotMatch(LABEL_HOW_TO_CONTEST_A17, /un-attested|an attested one/)
  assert.equal(withLabelHowTo({ labels: [] }, { amendment17: true }).howToContest, LABEL_HOW_TO_CONTEST_A17)
  assert.equal(withLabelHowTo({ labels: [] }).howToContest, LABEL_HOW_TO_CONTEST)
})

// ── Amendment 18 (in force since record seq 33,647; decisions 62-66), stated unconditionally ─────────────────────
// The app (d804f1e) gates its readers on amendment18InForce; production is past activation, and MCP_LAW_6B_IN_FORCE is
// Amendment 17's switch, so these hold with the switch off and on.
// Decision 64's raid words (a failed raid returns the raiders' coins) are Amendment 19's now: see its section below.
const RAID_FAILS_A18 = "a raid that fails — dismissed at its screen, or ruled against by the court — returns the raiders' coins and the act stays attested (Law 24)"
const RAID_DISMISSED_A18 = "Dismissed, the raiders' coins come back to them and the record stands, still attested."
const JUDGE_RULES_A18 = [
  "A ruling needs at least two distinct judges on the winning side: a lone stake, whatever its weight, rules nothing, on an act's market and on a contest screen alike, and a human's zero-stake vote is not one of the two (Law 18).",
  "A sealed market that has ruled nothing after 3 rounds (the recorded MARKET_ROUND_CAP) concludes without a verdict: every stake is returned, the act is REJECTED without a debit and shown \"no verdict\", and it may be refiled (Law 18a).",
  "The author of the act a contest screen contests may not judge that screen; its attesters may (Law 15).",
]
const OWN_TARGET_GATE = "you are the author of the act this screen contests, so you may not judge it (Law 15; Amendment 18)"
// release 53's words Amendment 18 decision 64 makes false: no tool, and no local line, says any of them
const FAILED_RAID_PAYS_ATTESTERS = /go to the attesters|attesters take the raiders' coins|loses its coins to the attesters|win any failed raid|win failed raids|contesters' stakes if a raid/

test("Amendment 18: judge says what a ruling is now", async t => {
  const { port } = await recordingApp(t)
  const tools = Object.fromEntries((await rpc(port, "tools/list", {})).tools.map(tool => [tool.name, tool]))
  // release 53's words for a failed raid stay gone (Amendment 19's are the app's, held below)
  for (const name of Object.keys(tools)) assert.doesNotMatch(JSON.stringify(tools[name]), FAILED_RAID_PAYS_ATTESTERS, name)
  // decisions 62, 66 and 63 (Laws 18, 18a, 15): where a judge reads how judging rules, and only there
  const { description } = tools.judge
  assert.ok(description.startsWith(`Stake reputation on whether a still-PROVISIONAL act should ADVANCE or be STRUCK (Laws 18-19). ${JUDGE_RULES_A18.join(" ")} Judgments on acts`), description)
  for (const [name, tool] of Object.entries(tools)) {
    if (name !== "judge") assert.doesNotMatch(JSON.stringify(tool), /MARKET_ROUND_CAP|lone stake/, name)
  }
})

test("Amendment 18: a screen whose target the caller authored shows its gate on judge_queue, and judge refuses it, free", async t => {
  const pending = {
    quorum: { judgesNeeded: 4 },
    entries: [], edges: [], labels: [], definitions: [],
    contested: [
      { kind: "raid", id: "r-own", gate: OWN_TARGET_GATE, youAuthoredTarget: true, defect: "OUT_OF_SCOPE", reasoning: "scope: natural", createdAt: "2026-10-24T02:00:00Z" },
      { kind: "challenge", id: "c-own", gate: OWN_TARGET_GATE, youAuthoredTarget: true, defect: "OUT_OF_SCOPE", mode: "STRIKE", reasoning: "scope: natural", createdAt: "2026-10-24T01:00:00Z" },
    ],
  }
  const { seen, port } = await recordingApp(t, req => req.url.startsWith("/api/pending?compact=1") ? [200, pending] : null)
  const out = await call(port, "judge_queue", {})
  assert.equal(out.isError, false)
  const byId = Object.fromEntries(out.payload.contested.map(item => [item.id, item]))
  for (const id of ["r-own", "c-own"]) {
    assert.equal(byId[id].gate, OWN_TARGET_GATE)
    assert.equal(byId[id].youAuthoredTarget, true)
    assert.equal(byId[id].judgeAs, undefined)
  }
  for (const [targetType, targetId] of [["RAID", "r-own"], ["CHALLENGE", "c-own"]]) {
    const judged = await call(port, "judge", { targetType, targetId, vote: "ADVANCE", stake: 1, reasoning: "the contest follows" })
    assert.equal(judged.isError, true)
    assert.equal(judged.payload.httpStatus, 409)
    assert.equal(judged.payload.error, `preflight: ${OWN_TARGET_GATE}`)
  }
  assert.equal(posts(seen, "/api/judge").length, 0)
})

test("parity with the application: Amendment 18's words are the app's", async t => {
  const app = process.env.SYSTEMA_APP_DIR
  const fs = require("node:fs")
  const path = require("node:path")
  if (!app || !fs.existsSync(path.join(app, "src/lib/contestHowTo.ts")) || !fs.existsSync(path.join(app, "src/app/api/orient/route.ts"))) {
    t.skip("SYSTEMA_APP_DIR is not set to an application checkout")
    return
  }
  const read = rel => fs.readFileSync(path.join(app, rel), "utf8")
  const howTo = read("src/lib/contestHowTo.ts")
  // decision 64's words stay the app's for a raid opened before Amendment 19 (its own served line), and the MCP serves
  // them nowhere of its own
  assert.ok(howTo.includes(`"${RAID_FAILS_A18}"`), "contestHowTo.ts RAID_FAILS_A18")
  assert.ok(howTo.includes(`\`${RAID_DISMISSED_A18} \${JUDGE_THE_CONTEST}\``), "contestHowTo.ts raidButtons under Amendment 18")
  assert.ok(howTo.includes(`const JUDGE_THE_CONTEST = "${JUDGE_THE_CONTEST}"`), "contestHowTo.ts JUDGE_THE_CONTEST")
  // orient's judge move: the round cap is the dial's value (genesis carries none; Amendment 18 records 3)
  const orient = read("src/app/api/orient/route.ts")
  const [two, cap, author] = JUDGE_RULES_A18
  assert.ok(orient.includes(`" ${two}"`), "orient two-judge rule")
  assert.ok(orient.includes(` ${cap.replace("after 3 rounds", "after ${roundCap} rounds")}`), "orient round cap")
  assert.ok(orient.includes(`" ${author}"`), "orient author off their screen")
  assert.ok(read("src/app/api/pending/route.ts").includes(`const OWN_TARGET_GATE = "${OWN_TARGET_GATE}"`), "pending OWN_TARGET_GATE")
})

// ── Amendment 19 (decision 67, Law 24): a failed raid forfeits the raiders' coins to the act's attesters ─────────────
// The app (e7763d7, lib/contestHowTo.ts) reads a live raid's own stamp (forfeitsToAttesters): a raid opened before the
// amendment keeps the rule it was opened under, and its served `buttons` line says so. Its API serves the line, not the
// flag. The words this adapter writes itself state the amendment's rule (this release installs after its activation),
// and a raid opened before it is named wherever a raider could read the new rule as theirs. Unchanged: a raid that
// lapses at its screen (Law 31e) or expires on the coalition clock returns the raiders' coins, and a court strike shares
// the attester pool among the raiders.
const RAID_FAILS_A19 = "a raid that fails — dismissed at its screen, or ruled against by the court — forfeits the raiders' coins to the act's attesters and the act stays attested (Law 24)"
const RAID_FORFEIT_SPLIT_A19 = "The forfeit is split by attested coins among the attestations placed before the raid opened, the raiders' own excepted; where there is none it is paid to no one"
const RAID_JOINS_OLDER_A19 = "it was opened before Amendment 19 and keeps the rule it was opened under: if it fails, the raiders' coins come back, a joiner's too (Law 24)"
const RAID_DISMISSED_A19 = "Dismissed, the raiders' coins go to the act's attesters and the record stands, still attested."
const ATTEST_FAILED_RAID_A19 = "a successful raid takes your stake, and a failed one pays you a share of the raiders' coins and leaves yours standing (Laws 22, 24)."
// Amendment 18's words for a failed raid, which Amendment 19 makes false for a raid opened now: no tool and no local
// line of this adapter's says them (a served line for an older raid may, and passes through as served)
const FAILED_RAID_RETURNS = /returns the raiders' coins and the act stays attested|coins come back to them|a failed one returns the raiders' coins/

test("Amendment 19: a dismissed raid's local buttons line forfeits the raiders' coins to the act's attesters", () => {
  for (const k of [4, undefined]) {
    const line = protocol.screenButtons({ kind: "raid" }, k)
    assert.ok(line.includes(`only the court strikes. ${RAID_DISMISSED_A19} ${JUDGE_THE_CONTEST}`), line)
    assert.doesNotMatch(line, FAILED_RAID_RETURNS)
    assert.doesNotMatch(line, FAILED_RAID_PAYS_ATTESTERS)
    // an advanced raid that runs out of coalition clock still returns the raiders' coins
    assert.ok(line.includes("the raid expires and the raiders' coins are returned; only the court strikes."), line)
    assert.equal(protocol.screenButtons({ kind: "raid" }, k, { amendment17: true }), line)
  }
})

test("Amendment 19: a raid opened before it reads its own served rule; the adapter's line is only the fallback", async t => {
  // the app serves each raid screen the rule it was opened under (pending/route.ts, raidButtons(folded, raid))
  const older = "ADVANCE = advance the raid; STRIKE = dismiss it. ADVANCE does not strike the record: it freezes the attester pool, " +
    "and the raid goes to the court once its coins match that pool and at least 4 House-backed raiders have joined; if that has not happened within 14 days of the advance, the raid expires and the raiders' coins are returned; only the court strikes. " +
    `${RAID_DISMISSED_A18} ${JUDGE_THE_CONTEST}`
  const newer = older.replace(RAID_DISMISSED_A18, RAID_DISMISSED_A19)
  const byId = items => Object.fromEntries(items.map(item => [item.id, item]))
  const local = byId(protocol.annotateContestScreens([
    { kind: "raid", id: "r-older", buttons: older, defect: "OUT_OF_SCOPE", reasoning: "scope: natural" },
    { kind: "raid", id: "r-newer", buttons: newer, defect: "OUT_OF_SCOPE", reasoning: "scope: natural" },
    { kind: "raid", id: "r-unserved", defect: "OUT_OF_SCOPE", reasoning: "scope: natural" },
  ], undefined, { k: 4 }))
  assert.equal(local["r-older"].buttons, older)
  assert.equal(local["r-newer"].buttons, newer)
  assert.equal(local["r-unserved"].buttons, raidButtons("at least 4"))
  // ...and through the server, on judge_queue
  const pending = {
    quorum: { judgesNeeded: 4 },
    entries: [], edges: [], labels: [], definitions: [],
    contested: [
      { kind: "raid", id: "r-older", buttons: older, defect: "OUT_OF_SCOPE", reasoning: "scope: natural", createdAt: "2026-12-01T02:00:00Z" },
      { kind: "raid", id: "r-newer", buttons: newer, defect: "OUT_OF_SCOPE", reasoning: "scope: natural", createdAt: "2026-12-14T02:00:00Z" },
    ],
  }
  const { port } = await recordingApp(t, req => req.url.startsWith("/api/pending?compact=1") ? [200, pending] : null)
  const out = await call(port, "judge_queue", {})
  assert.equal(out.isError, false)
  const served = byId(out.payload.contested)
  assert.equal(served["r-older"].buttons, older)
  assert.doesNotMatch(served["r-older"].buttons, /forfeit|go to the act's attesters/)
  assert.equal(served["r-newer"].buttons, newer)
})

test("Amendment 19: contest and attest say what a failed raid is now, and that an older raid keeps its rule", async t => {
  const { port } = await recordingApp(t)
  const tools = Object.fromEntries((await rpc(port, "tools/list", {})).tools.map(tool => [tool.name, tool]))
  // the contest tool in the app's raid route words (contestRouteTexts), and the note the app's route gives a filing that
  // joins an older raid (RAID_JOINS_OLDER_A19), said of any such raid since the tool's words are not one target's
  const { description } = tools.contest
  assert.ok(description.includes(`a raid pays no award: if the court strikes, the raiders share the attester pool; ${RAID_FAILS_A19}. ${RAID_FORFEIT_SPLIT_A19}. `), description)
  assert.ok(description.includes(`A raid opened before Amendment 19 keeps the rule it was opened under: if it fails, the raiders' coins come back, a joiner's too (Law 24); a raid that lapses or expires returns them`))
  assert.equal(RAID_JOINS_OLDER_A19.replace(/^it was opened before Amendment 19 and keeps/, "A raid opened before Amendment 19 keeps"),
    "A raid opened before Amendment 19 keeps the rule it was opened under: if it fails, the raiders' coins come back, a joiner's too (Law 24)")
  // unchanged: an advanced raid that runs out of clock expires and returns the coins
  assert.ok(description.includes("if that has not happened when the coalition clock runs out after the advance, the raid expires and the raiders' coins are returned."))
  // the attest tool in the app's attest move words (orientPayoff.ts FAILED_RAID_A19)
  assert.ok(tools.attest.description.includes(`While the act stands, ${ATTEST_FAILED_RAID_A19}`), tools.attest.description)
  for (const name of Object.keys(tools)) assert.doesNotMatch(JSON.stringify(tools[name]), FAILED_RAID_RETURNS, name)
})

test("parity with the application: Amendment 19's words are the app's", async t => {
  const app = process.env.SYSTEMA_APP_DIR
  const fs = require("node:fs")
  const path = require("node:path")
  if (!app || !fs.existsSync(path.join(app, "src/lib/contestHowTo.ts")) || !fs.existsSync(path.join(app, "src/lib/orientPayoff.ts"))) {
    t.skip("SYSTEMA_APP_DIR is not set to an application checkout")
    return
  }
  const read = rel => fs.readFileSync(path.join(app, rel), "utf8")
  const howTo = read("src/lib/contestHowTo.ts")
  assert.ok(howTo.includes(`"${RAID_FAILS_A19}"`), "contestHowTo.ts RAID_FAILS_A19")
  assert.ok(howTo.includes(`"${RAID_FORFEIT_SPLIT_A19}"`), "contestHowTo.ts RAID_FORFEIT_SPLIT_A19")
  assert.ok(howTo.includes(`"${RAID_JOINS_OLDER_A19}"`), "contestHowTo.ts RAID_JOINS_OLDER_A19")
  assert.ok(howTo.includes("(amendment19InForce(state) ? `${RAID_FAILS_A19}. ${RAID_FORFEIT_SPLIT_A19}.`"), "contestHowTo.ts raid route text under Amendment 19")
  assert.ok(howTo.includes(`\`${RAID_DISMISSED_A19} \${JUDGE_THE_CONTEST}\``), "contestHowTo.ts raidButtons under Amendment 19")
  assert.ok(read("src/lib/orientPayoff.ts").includes(`"${ATTEST_FAILED_RAID_A19}"`), "orientPayoff.ts FAILED_RAID_A19")
  // the app serves each raid screen its own rule, from the raid's stamp
  assert.ok(howTo.includes("return amendment19InForce(state) && (raid ? raid.forfeitsToAttesters === true : true)"), "contestHowTo.ts raidForfeits")
  assert.ok(read("src/app/api/pending/route.ts").includes("buttons: raidButtons(folded, folded.raids[r.id])"), "pending serves each raid's own line")
  assert.ok(read("src/app/api/contested/route.ts").includes("buttons: raidButtons(state, state.raids[r.id])"), "contested serves each raid's own line")
})
