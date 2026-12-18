// Amendment 17's surface canon (systema-amendment-17-surface-canon): the one source of the texts every Amendment 17
// surface shows identically. Its copy is testdata/a17-canon.json, byte for byte the canon's, pinned here by its
// sha256; the adapter carries the texts it shows inline (protocol.js, A17_CANON), so the image's files stay release
// 50's roster, and each is held here to the canon. A change to the canon is one pass: regenerate it, then replace
// this copy, this pin and every inline text in the same sitting, as every other surface's copy is replaced.
const assert = require("node:assert/strict")
const { spawn } = require("node:child_process")
const { createHash } = require("node:crypto")
const { readFileSync } = require("node:fs")
const http = require("node:http")
const net = require("node:net")
const path = require("node:path")
const test = require("node:test")
const protocol = require("./protocol")

const CANON_FILE = path.join(__dirname, "testdata/a17-canon.json")
const CANON_SHA256 = "241b82fa76309d9b445d7e67eee99247584f2c4a66d9489e38693cdcab45f6e5"
const canon = JSON.parse(readFileSync(CANON_FILE, "utf8"))
// a canon path, its array indices written as numbers ("labels.refusals.cases.0.text")
const at = key => key.split(".").reduce((node, step) => {
  assert.ok(node && typeof node === "object" && Object.hasOwn(node, step), `the canon has no ${key}`)
  return node[step]
}, canon)

test("the canon's copy is the canon, byte for byte", () => {
  assert.equal(createHash("sha256").update(readFileSync(CANON_FILE)).digest("hex"), CANON_SHA256)
  assert.equal(canon.canon, "systema-amendment-17-surface-canon")
  assert.equal(canon.version, "2026-10-17.3")
})

test("every text the adapter carries inline is the canon's, under the canon's own path", () => {
  const { A17_CANON } = protocol
  assert.ok(Object.keys(A17_CANON).length > 0)
  for (const [key, value] of Object.entries(A17_CANON)) assert.deepEqual(value, at(key), key)
  // frozen, so no caller can change a text the law fixes
  assert.ok(Object.isFrozen(A17_CANON))
  assert.ok(Object.isFrozen(A17_CANON["law18b.strike.words"].filing))
})

test("the door's words the adapter already carried are the canon's", () => {
  const { EXAMPLES_SHAPE, NEAR_MISS_AFTER_SEMICOLON, TRAILER_EPOCH_DROPPED, TRAILER_SHAPE_A17, examplesError, trailerError } = protocol
  assert.equal(TRAILER_SHAPE_A17, at("trailer.shape.text"))
  assert.equal(`${TRAILER_EPOCH_DROPPED} (Amendment 17)`, at("trailer.epochRefused.text"))
  assert.equal(EXAMPLES_SHAPE, at("examplesClause.shape.text"))
  assert.equal(`${NEAR_MISS_AFTER_SEMICOLON} (Amendment 17)`, at("examplesClause.nearMissFix.text"))
  // as the door gives them
  assert.equal(trailerError("A body. [formal: res | substrate: mind | horizon: hours | explicit: yes | epoch: 0.10]", 4), TRAILER_EPOCH_DROPPED)
  assert.equal(examplesError("A body. e.g.: a; b; not: c [formal: res | substrate: mind | horizon: hours | explicit: yes]", 4), NEAR_MISS_AFTER_SEMICOLON)
})

// The lead's decision on whitespace: every client reads it exactly as the core does, the canon's cases deciding.
test("a no-change or reversion refusal's tail reads the value standing as the core reads whitespace: every canon case", () => {
  const { standsAs } = protocol
  const cases = at("correction.standsAs.cases")
  assert.equal(cases.length, 12)
  for (const row of cases) assert.equal(standsAs(row.part, row.standing), row.text, row.case)
})

// The lead's decision: the app's guard bounds the formal name in four-field mode too, as its correction route does.
test("switched on, the door preflight bounds the formal name in the lead's words, after the trailer and before the clause", () => {
  const { definitionDoorError, formalTooLong, successorDoorError } = protocol
  const bound = n => at("leadDecisions.formalBound.text").replace("{n}", String(n))
  assert.equal(formalTooLong(201), bound(201))
  const body = (formal, clause = " e.g.: Kratt MK-2; Hohner pipe") =>
    `A pitch pipe sounds reference pitches.${clause} [formal: ${formal} | substrate: matter | horizon: generations | explicit: yes]`
  const on = { law6b: true }
  assert.equal(definitionDoorError(body("a".repeat(200)), on), null)
  assert.equal(definitionDoorError(body("a".repeat(201)), on), bound(201))
  assert.equal(successorDoorError(body("a".repeat(201)), on), `REPLACE successor refused: ${bound(201)}`)
  // after the trailer's own refusal, before the clause's
  assert.match(definitionDoorError(body("a".repeat(201)).replace("generations", "forever"), on), /^Law 6 horizon is one of/)
  assert.equal(definitionDoorError(body("a".repeat(201), ""), on), bound(201))
  assert.match(definitionDoorError(body("a".repeat(200), ""), on), /^a definition names at least 2 real instances/)
  // the length is counted as the app counts it (UTF-16 code units, String.prototype.length)
  assert.equal(definitionDoorError(body("𝔞".repeat(101)), on), bound(202))
})

// ── the tools as a caller lists them: switched on, the canon's texts where they belong; switched off, none ─────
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
const LAW_6B_ON = { MCP_LAW_6B_IN_FORCE: "1" }
const LAW_6B_UNSET = { MCP_LAW_6B_IN_FORCE: undefined }
const MOVES = ["file_entry", "file_definition", "file_edge", "file_label", "judge", "attest", "contest", "flag_incoherent"]

async function toolsUnder(t, env) {
  const upstream = http.createServer((req, res) => {
    res.writeHead(req.url === "/api/orient" ? 200 : 404, { "content-type": "application/json" })
    res.end(JSON.stringify(req.url === "/api/orient"
      ? { you: { label: "Ezra", fingerprint: "fp-canon" }, moves: MOVES.map(id => ({ id, availability: { available: true } })) }
      : { error: "unexpected" }))
  })
  const upstreamPort = await listen(upstream)
  t.after(() => new Promise(resolve => upstream.close(resolve)))
  const port = await freePort()
  const adapterEnv = { ...process.env, SYSTEMA_APP: `http://127.0.0.1:${upstreamPort}`, MCP_ALLOWED_ORIGINS: "https://client.systema.test", PORT: String(port), ...env }
  for (const [name, value] of Object.entries(adapterEnv)) if (value === undefined) delete adapterEnv[name]
  const child = spawn(process.execPath, ["server.js"], { cwd: __dirname, env: adapterEnv, stdio: ["ignore", "pipe", "pipe"] })
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill("SIGTERM")
      await new Promise(resolve => child.once("exit", resolve))
    }
  })
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("MCP server did not start")), 3000)
    child.once("exit", code => reject(new Error(`MCP server exited before startup (${code})`)))
    child.stdout.on("data", chunk => { if (String(chunk).includes("systema-mcp")) { clearTimeout(timer); resolve() } })
  })
  const response = await fetch(`http://127.0.0.1:${port}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer sys_birth_canon" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
  })
  return Object.fromEntries((await response.json()).result.tools.map(tool => [tool.name, tool]))
}

test("switched on, the filing tools show the canon's words: Part H's meanings, Law 6b's rule, Law 3c's scope, Law 39's tongue", async t => {
  const tools = await toolsUnder(t, LAW_6B_ON)
  const meanings = `${at("trailer.shape.text")}. ${at("trailer.forFilers.text")}`
  for (const name of ["file_entry", "file_definition"]) {
    const { definition } = tools[name].inputSchema.properties
    assert.equal(definition.description, `what it IS, its parameters, and the mechanism by which it persists, then its Law 6b examples clause (or give examples) and its Law 6 trailer, ${meanings}`, name)
    assert.ok(tools[name].description.includes(at("examplesClause.rule.text")), name)
  }
  assert.ok(tools.contest.inputSchema.properties.replacementSpec.description.endsWith(`It ends with its Law 6 trailer, ${meanings}`))
  assert.equal(tools.file_entry.inputSchema.properties.scope.description, at("scope.oneWording.text"))
  assert.ok(tools.file_entry.description.includes(at("oneFiling.law.oneFiling.text")))
  assert.ok(tools.file_definition.description.startsWith(at("oneFiling.calls.mcp.fileDefinition.text")))
  // the label's tongue (Part M items 3 and 5) and the canonical name's (decision 37)
  assert.deepEqual(tools.file_label.inputSchema.required, ["entry", "text", "lang"])
  assert.deepEqual(tools.file_label.inputSchema.properties.lang, { type: "string", description: at("labels.field.text") })
  assert.deepEqual(tools.flag_incoherent.inputSchema.properties.targetType.enum, ["ENTRY", "DEFINITION", "EDGE", "LABEL"])
  assert.ok(tools.flag_incoherent.description.endsWith(at("labels.flagDraft.text")))
  assert.ok(tools.labels.description.includes(at("labels.canonicalName.text")))
  // Law 15: everything awaiting judgment is PROVISIONAL, and no description calls an act pending
  assert.match(tools.judge_queue.description, /^A compact, newest-first page of provisional acts awaiting judgment/)
  assert.doesNotMatch(JSON.stringify(tools), /pending acts|PENDING/)
  // the retired edge types stay out of the filing enum (Part N item 5)
  for (const retired of at("retiredEdgeTypes.types")) assert.ok(!tools.file_edge.inputSchema.properties.edgeType.enum.includes(retired), retired)
})

test("switched off, the tools carry none of the canon's Amendment 17 texts: release 50's words", async t => {
  const tools = await toolsUnder(t, LAW_6B_UNSET)
  const text = JSON.stringify(tools)
  for (const [key, value] of Object.entries(protocol.A17_CANON)) {
    if (typeof value === "string" && value.length > 40) assert.ok(!text.includes(JSON.stringify(value).slice(1, -1)), key)
  }
  assert.equal(tools.file_entry.inputSchema.properties.scope.description, "one sentence: why it is human-made and built to persist")
  assert.equal(tools.file_entry.inputSchema.properties.definition.description, "what it IS, its parameters, and the mechanism by which it persists")
  assert.deepEqual(tools.file_label.inputSchema.required, ["entry", "text"])
  assert.deepEqual(tools.file_label.inputSchema.properties.lang, { type: "string", description: "BCP-47 language code, default en" })
  assert.deepEqual(tools.flag_incoherent.inputSchema.properties.targetType.enum, ["ENTRY", "DEFINITION", "EDGE"])
  assert.match(tools.judge_queue.description, /^A compact, newest-first page of pending acts awaiting judgment/)
})
