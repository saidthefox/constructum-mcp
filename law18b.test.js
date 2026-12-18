// Law 18b on the judging tools (Amendment 17 Part I items 6.1 and 8, Part J; CHECKLIST M2 and M3), with
// MCP_LAW_6B_IN_FORCE on: the judge queue's page carries the lists of its acts word for word and each item names its
// list (Law 18b-v), and a STRIKE names what failed at the head of its reasoning (Law 18b-iv), which judge's strikeItems
// write and which a STRIKE on an act's own market must carry or be refused, free. Every text is held to the canon's
// copy (testdata/a17-canon.json); switched off, the queue and judge are release 50's. Kept in its own file, as
// door-preflight.test.js and contest-howto.test.js are.
const assert = require("node:assert/strict")
const { spawn } = require("node:child_process")
const { readFileSync } = require("node:fs")
const http = require("node:http")
const net = require("node:net")
const path = require("node:path")
const test = require("node:test")
const { compactJudgeQueue, derivedCommandId, screenListKind, strikeReasoning } = require("./protocol")

const canon = JSON.parse(readFileSync(path.join(__dirname, "testdata/a17-canon.json"), "utf8"))
const BLOCKS = {
  "18b-i": canon.law18b.lists.filing.block.text,
  "18b-ii": canon.law18b.lists.edge.block.text,
  "18b-iii": canon.law18b.lists.label.block.text,
}
const LAW_18B_IV = canon.law18b.strike.law.text
const WORDS = canon.law18b.strike.words
const PATTERN = new RegExp(canon.law18b.strike.pattern.text)
const MISSING = `${canon.law18b.strike.refusals.missing.text} — give strikeItems [5, 7] or open the reasoning with them`
const notOnList = (n, kind, roman, last) => canon.law18b.strike.refusals.notOnList.text
  .replace("{n}", n).replace("{kind}", kind).replace("{roman}", roman).replace("{last}", last)
const wrongWord = (n, kind, word) => canon.law18b.strike.refusals.wrongWord.text.replaceAll("{n}", n).replace("{kind}", kind).replace("{word}", word)

// ── the lists on the judge queue's page ──────────────────────────────────────────────────────────────
const PAGE = {
  quorum: { judgesNeeded: 4 },
  entries: [{ id: "e1", createdAt: "2026-10-17T06:00:00Z" }],
  definitions: [{ id: "d1", entryId: "e1", entryReferent: "THING", createdAt: "2026-10-17T05:00:00Z" }],
  edges: [{ id: "g1", createdAt: "2026-10-17T04:00:00Z" }],
  labels: [{ id: "l1", createdAt: "2026-10-17T03:00:00Z" }],
  contested: [
    { kind: "challenge", id: "challenge:EDGE:g0:9", judgeAs: "CHALLENGE", mode: "REPLACE", targetType: "EDGE", targetId: "g0", createdAt: "2026-10-17T02:00:00Z" },
    { kind: "raid", id: "raid:LABEL:l0:8", judgeAs: "RAID", targetType: "LABEL", targetId: "l0", createdAt: "2026-10-17T01:00:00Z" },
    { kind: "challenge", id: "c-old-app", judgeAs: "CHALLENGE", mode: "STRIKE", createdAt: "2026-10-17T00:30:00Z" },
    { kind: "challenge", id: "c-served", judgeAs: "CHALLENGE", mode: "CORRECT", targetType: "DEFINITION", list: "18b-i", createdAt: "2026-10-17T00:20:00Z" },
  ],
}

test("switched on, the page carries the lists of its acts word for word and 18b-iv, and each item names its list", () => {
  const page = compactJudgeQueue(PAGE, { limit: 40, amendment17: true })
  assert.deepEqual(page.law18b, { ...BLOCKS, "18b-iv": LAW_18B_IV })
  assert.deepEqual(Object.keys(page.law18b), ["18b-i", "18b-ii", "18b-iii", "18b-iv"])
  assert.equal(page.entries[0].list, "18b-i")
  assert.equal(page.definitions[0].list, "18b-i")
  assert.equal(page.edges[0].list, "18b-ii")
  assert.equal(page.labels[0].list, "18b-iii")
  const screens = Object.fromEntries(page.contested.map(item => [item.id, item]))
  // a contest screen names its target's list (the canon's law18b.whichList); one the application names keeps its own
  assert.equal(screens["challenge:EDGE:g0:9"].list, "18b-ii")
  assert.equal(screens["raid:LABEL:l0:8"].list, "18b-iii")
  assert.equal(screens["c-served"].list, "18b-i")
  // a screen served without its target names no list, rather than guess one
  assert.equal("list" in screens["c-old-app"], false)
  // the canon's which-list, by the target's kind
  for (const [type, kind] of Object.entries({ ENTRY: "filing", DEFINITION: "filing", EDGE: "edge", LABEL: "label" })) {
    assert.equal(canon.law18b.whichList[type], kind)
    assert.equal(canon.law18b.lists[kind].law, compactJudgeQueue({ contested: [{ id: "c", targetType: type }] }, { amendment17: true }).contested[0].list)
  }
})

test("the page carries only the lists its items name, and 18b-iv always", () => {
  const edges = compactJudgeQueue({ edges: PAGE.edges }, { amendment17: true })
  assert.deepEqual(edges.law18b, { "18b-ii": BLOCKS["18b-ii"], "18b-iv": LAW_18B_IV })
  assert.deepEqual(compactJudgeQueue({}, { amendment17: true }).law18b, { "18b-iv": LAW_18B_IV })
  // a page cut by its limit carries the lists of what it shows
  const first = compactJudgeQueue(PAGE, { limit: 1, amendment17: true })
  assert.deepEqual(Object.keys(first.law18b), ["18b-i", "18b-iv"])
})

test("switched off, the page is release 50's: no lists, no list on any item", () => {
  for (const options of [{ limit: 40 }, { limit: 40, amendment17: false }]) {
    const page = compactJudgeQueue(PAGE, options)
    assert.equal("law18b" in page, false)
    for (const bucket of ["entries", "definitions", "edges", "labels"]) assert.equal("list" in page[bucket][0], false, bucket)
    assert.equal(page.contested.filter(item => "list" in item).map(item => item.id).join(), "c-served")
  }
})

// ── the STRIKE prefix ─────────────────────────────────────────────────────────────────────────────────
const strike = (targetType, reasoning, strikeItems) => strikeReasoning({ targetType, vote: "STRIKE", reasoning, strikeItems })

test("strikeItems write the prefix in the list's words, ascending, each once, by the canon's grammar", () => {
  for (const [targetType, kind] of [["ENTRY", "filing"], ["DEFINITION", "filing"], ["EDGE", "edge"], ["LABEL", "label"]]) {
    for (const [n, word] of Object.entries(WORDS[kind])) {
      const out = strike(targetType, "why", [Number(n)])
      assert.equal(out.reasoning, `[${n} ${word}] why`, `${targetType} ${n}`)
      assert.match(out.reasoning, PATTERN)
    }
  }
  assert.equal(strike("DEFINITION", "why", [7, 5, 7]).reasoning, "[5 carving; 7 examples] why")
  assert.equal(strike("DEFINITION", "why", ["7", 5]).reasoning, "[5 carving; 7 examples] why")
  for (const field of canon.law18b.strike.trailerFields) {
    assert.equal(strike("DEFINITION", "why", [`6:${field}`]).reasoning, `[6 trailer: ${field}] why`)
  }
  assert.equal(strike("ENTRY", "why", [4, 3]).reasoning, "[3 name; 4 duplicate] why")
  assert.equal(strike("EDGE", "why", [4]).reasoning, "[4 object level] why")
  // the canon's own examples are what they write
  assert.equal(strike("LABEL", "x", [2]).reasoning, "[2 collision] x")
  assert.equal(strike("EDGE", "x", [2]).reasoning, "[2 direction] x")
})

test("a STRIKE on an act's own market that names none, or names an item off its list, is refused in the canon's words", () => {
  for (const targetType of ["ENTRY", "DEFINITION", "EDGE", "LABEL"]) {
    assert.deepEqual(strike(targetType, "it fails"), { error: MISSING }, targetType)
    assert.deepEqual(strike(targetType, " [1 made] a space before the prefix is no prefix"), { error: MISSING }, targetType)
    assert.deepEqual(strike(targetType, "it fails", []), { error: MISSING }, targetType)
  }
  assert.deepEqual(strike("EDGE", "x", [6]), { error: notOnList(6, "edge", "ii", 5) })
  assert.deepEqual(strike("LABEL", "x", [3]), { error: notOnList(3, "label", "iii", 2) })
  assert.deepEqual(strike("ENTRY", "x", [8]), { error: notOnList(8, "filing", "i", 7) })
  assert.deepEqual(strike("ENTRY", "x", [0]), { error: notOnList(0, "filing", "i", 7) })
  assert.deepEqual(strike("DEFINITION", "x", ["5:horizon"]), { error: wrongWord(5, "filing", "carving") })
  assert.deepEqual(strike("DEFINITION", "x", ["6:epoch"]), { error: `${wrongWord(6, "filing", "trailer")}; a field after the colon is formal, substrate, horizon or explicit` })
  assert.match(strike("DEFINITION", "x", ["6:formal", "6:horizon"]).error, /^name item 6 once: \[6 trailer\] when more than one of its fields failed/)
  for (const bad of [1.5, "five", "6: horizon", "-1", true, null]) assert.match(strike("ENTRY", "x", [bad]).error, /^strikeItems are item numbers of the act's list/, String(bad))
  assert.deepEqual(strike("ENTRY", "x", [-1]), { error: notOnList(-1, "filing", "i", 7) })
  // a prefix the judge wrote is read by the grammar and checked against the act's list
  assert.deepEqual(strike("DEFINITION", "[5 carving; 7 examples] it admits forks"), { reasoning: "[5 carving; 7 examples] it admits forks" })
  assert.deepEqual(strike("DEFINITION", "[6 trailer: horizon] a life, not hours"), { reasoning: "[6 trailer: horizon] a life, not hours" })
  assert.deepEqual(strike("EDGE", "[2 dir] backwards"), { error: wrongWord(2, "edge", "direction") })
  assert.deepEqual(strike("EDGE", "[6 sense] x"), { error: notOnList(6, "edge", "ii", 5) })
  assert.deepEqual(strike("ENTRY", "[5 carving: horizon] x"), { error: wrongWord(5, "filing", "carving") })
  // the same items twice, given and written, go once; different ones are refused
  assert.deepEqual(strike("ENTRY", "[1 made] why", [1]), { reasoning: "[1 made] why" })
  assert.match(strike("ENTRY", "[1 made] why", [2]).error, /^the reasoning opens with \[1 made\] and strikeItems write \[2 referent\]/)
})

test("on a contest screen nothing is refused, and strikeItems wait for the list of the screen's target; an ADVANCE names none", () => {
  for (const targetType of ["CHALLENGE", "RAID"]) {
    assert.deepEqual(strike(targetType, "the successor carves"), { reasoning: "the successor carves" })
    assert.deepEqual(strike(targetType, "[9 anything] as written"), { reasoning: "[9 anything] as written" })
    assert.deepEqual(strike(targetType, "x", [5]), { needsKind: true })
    assert.deepEqual(strikeReasoning({ targetType, vote: "STRIKE", reasoning: "x", strikeItems: [5, 7] }, { kind: "filing" }), { reasoning: "[5 carving; 7 examples] x" })
    assert.deepEqual(strikeReasoning({ targetType, vote: "STRIKE", reasoning: "x", strikeItems: [7] }, { kind: "edge" }), { error: notOnList(7, "edge", "ii", 5) })
  }
  assert.deepEqual(strikeReasoning({ targetType: "ENTRY", vote: "ADVANCE", reasoning: "it carves" }), { reasoning: "it carves" })
  assert.match(strikeReasoning({ targetType: "ENTRY", vote: "ADVANCE", reasoning: "it carves", strikeItems: [1] }).error, /^strikeItems name what a STRIKE finds failed/)
  assert.deepEqual(strikeReasoning({ targetType: "ENTRY", vote: "ADVANCE", reasoning: "it carves", strikeItems: [] }), { reasoning: "it carves" })
})

test("a contest screen's strikeItems take the list the page names for it: its own, else its target's", () => {
  assert.equal(screenListKind({ targetType: "ENTRY" }), "filing")
  assert.equal(screenListKind({ targetType: "EDGE" }), "edge")
  assert.equal(screenListKind({ list: "18b-iii" }), "label")
  assert.equal(screenListKind({ targetType: "EDGE", list: "18b-i" }), "filing")
  for (const item of [{}, null, { targetType: "RAID" }, { list: "18b-iv" }, { list: "constructor" }, { targetType: "constructor" }]) {
    assert.equal(screenListKind(item), null, JSON.stringify(item))
  }
})

// ── through the server ────────────────────────────────────────────────────────────────────────────────
const LAW_6B_ON = { MCP_LAW_6B_IN_FORCE: "1" }
const LAW_6B_UNSET = { MCP_LAW_6B_IN_FORCE: undefined }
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

const QUEUE = {
  quorum: { judgesNeeded: 4 },
  entries: [{ id: "e1", eligibility: { available: true }, createdAt: "2026-10-17T06:00:00Z" }],
  definitions: [], edges: [{ id: "g1", eligibility: { available: true }, createdAt: "2026-10-17T05:00:00Z" }], labels: [],
  contested: [
    { kind: "challenge", id: "challenge:EDGE:g0:9", judgeAs: "CHALLENGE", mode: "REPLACE", targetType: "EDGE", targetId: "g0", createdAt: "2026-10-17T04:00:00Z" },
    { kind: "challenge", id: "c-untyped", judgeAs: "CHALLENGE", mode: "STRIKE", createdAt: "2026-10-17T03:00:00Z" },
    { kind: "challenge", id: "challenge:DEFINITION:d0:7", judgeAs: "CHALLENGE", mode: "CORRECT", targetType: "DEFINITION", targetId: "d0", createdAt: "2026-10-17T02:00:00Z" },
  ],
}

async function judgeApp(t, env, { queue = () => QUEUE } = {}) {
  const seen = []
  const upstream = http.createServer((req, res) => {
    let body = ""
    req.on("data", chunk => { body += chunk })
    req.on("end", () => {
      seen.push({ method: req.method, url: req.url, key: req.headers["idempotency-key"], body })
      let out = [404, { error: "unexpected" }]
      if (req.url === "/api/orient") {
        out = [200, { you: { label: "Ares", fingerprint: "fp-judge", reconsider: { targets: [{ targetId: "challenge:DEFINITION:d0:7" }] } },
          moves: ["judge", "reconsider"].map(id => ({ id, availability: { available: true, maxStake: 50 } })) }]
      } else if (req.url.startsWith("/api/pending?compact=1")) out = [200, queue(Number(new URL(req.url, "http://app").searchParams.get("limit")))]
      else if (req.url.startsWith("/api/judge?")) out = [200, { sealed: { round: 1 } }]
      else if (req.url === "/api/judge" && req.method === "POST") out = [201, { ok: true }]
      res.writeHead(out[0], { "content-type": "application/json" })
      res.end(JSON.stringify(out[1]))
    })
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
  const rpc = async (method, params) => {
    const response = await fetch(`http://127.0.0.1:${port}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer sys_birth_judge" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    })
    return (await response.json()).result
  }
  const call = async (name, args) => {
    const result = await rpc("tools/call", { name, arguments: args })
    return { isError: result.isError, payload: JSON.parse(result.content[0].text) }
  }
  const tools = async () => Object.fromEntries((await rpc("tools/list", {})).tools.map(tool => [tool.name, tool]))
  const judged = () => seen.filter(request => request.url === "/api/judge" && request.method === "POST").map(request => JSON.parse(request.body))
  return { seen, call, tools, judged }
}

const judgment = (targetType, targetId, reasoning, extra = {}) => ({ targetType, targetId, vote: "STRIKE", stake: 2, reasoning, ...extra })

test("switched on, a STRIKE on an act without its items is refused before anything is read; strikeItems write them", async t => {
  const { seen, call, judged } = await judgeApp(t, LAW_6B_ON)
  const refused = await call("judge", judgment("ENTRY", "e1", "the scope recites a category"))
  assert.equal(refused.isError, true)
  assert.deepEqual(refused.payload, { error: `preflight: ${MISSING}. Nothing was sent.`, preflight: true, tokenSpent: false, httpStatus: 400 })
  assert.equal(seen.length, 0, "refused before orient or the queue is read")
  const off = await call("judge", judgment("EDGE", "g1", "x", { strikeItems: [9] }))
  assert.equal(off.payload.error, `preflight: ${notOnList(9, "edge", "ii", 5)}. Nothing was sent.`)
  assert.equal(seen.length, 0)

  const args = judgment("ENTRY", "e1", "the scope recites a category", { strikeItems: [1] })
  assert.equal((await call("judge", args)).isError, false)
  assert.equal(judged().at(-1).reasoning, "[1 made] the scope recites a category")
  // the key names the call as the caller made it, its strikeItems among it
  assert.equal(seen.filter(request => request.url === "/api/judge" && request.method === "POST").at(-1).key,
    derivedCommandId("Bearer sys_birth_judge", "judge", args, { sealedRound: 1 }))
  assert.deepEqual(Object.keys(judged().at(-1)), ["targetType", "targetId", "vote", "stake", "reasoning"])
  // a prefix written by hand goes as written
  assert.equal((await call("judge", judgment("EDGE", "g1", "[2 direction] the dependent points the other way"))).isError, false)
  assert.equal(judged().at(-1).reasoning, "[2 direction] the dependent points the other way")
  // the prefix counts toward the judge route's bound, refused in its words
  const long = await call("judge", judgment("ENTRY", "e1", "x".repeat(3995), { strikeItems: [1] }))
  assert.equal(long.payload.error, "preflight: reasoning is 4004 characters; the limit is 4000. Say it shorter — the record keeps what you file, exactly as you file it. Nothing was sent.")
  // an ADVANCE names no items, and needs none
  assert.equal((await call("judge", { ...judgment("ENTRY", "e1", "it carves"), vote: "ADVANCE" })).isError, false)
  assert.equal(judged().at(-1).reasoning, "it carves")
  assert.match((await call("judge", { ...judgment("ENTRY", "e1", "it carves", { strikeItems: [1] }), vote: "ADVANCE" })).payload.error, /^preflight: strikeItems name what a STRIKE finds failed/)
})

test("switched on, a STRIKE on a contest screen is never refused for its items, and strikeItems take the list of its target", async t => {
  const { call, judged } = await judgeApp(t, LAW_6B_ON)
  assert.equal((await call("judge", judgment("CHALLENGE", "challenge:EDGE:g0:9", "dismiss: the edge stands"))).isError, false)
  assert.equal(judged().at(-1).reasoning, "dismiss: the edge stands")
  // the screen's target is an edge: its successor is tested on 18b-ii
  assert.equal((await call("judge", judgment("CHALLENGE", "challenge:EDGE:g0:9", "the successor runs backwards", { strikeItems: [2] }))).isError, false)
  assert.equal(judged().at(-1).reasoning, "[2 direction] the successor runs backwards")
  // a re-judge (a reconsider target skips the eligibility read) reads the queue for the list
  assert.equal((await call("judge", judgment("CHALLENGE", "challenge:DEFINITION:d0:7", "the horizon is not a life", { strikeItems: ["6:horizon"] }))).isError, false)
  assert.equal(judged().at(-1).reasoning, "[6 trailer: horizon] the horizon is not a life")
  // a screen served without its target: strikeItems cannot be written, the reasoning can carry them
  const unknown = await call("judge", judgment("CHALLENGE", "c-untyped", "x", { strikeItems: [5] }))
  assert.equal(unknown.payload.httpStatus, 409)
  assert.match(unknown.payload.error, /^preflight: the judge queue does not serve this screen's target, so strikeItems cannot be written in its list's words; open the reasoning with the items yourself/)
  assert.equal((await call("judge", judgment("CHALLENGE", "c-untyped", "[5 carving] x"))).isError, false)
})

// 25 challenge screens, newest first, read as the application serves them: a read of `limit` holds the newest `limit`
// (pending/route.ts slices each kind of screen). The oldest names its list and not its target.
const SCREENS = Array.from({ length: 25 }, (_, i) => ({
  kind: "challenge", id: `challenge:EDGE:g${i}:${100 - i}`, judgeAs: "CHALLENGE", mode: "STRIKE", targetType: "EDGE", targetId: `g${i}`,
  createdAt: new Date(Date.UTC(2026, 9, 17, 4, 0, 30 - i)).toISOString(),
}))
SCREENS[24] = { kind: "challenge", id: "c-listed", judgeAs: "CHALLENGE", mode: "STRIKE", list: "18b-iii", createdAt: SCREENS[24].createdAt }
const WIDE_QUEUE = limit => ({ ...QUEUE, entries: [], edges: [], contested: SCREENS.slice(0, limit) })

test("switched on, strikeItems on a contest screen judge_queue serves past its newest 20 take that screen's list", async t => {
  const { seen, call, judged } = await judgeApp(t, LAW_6B_ON, { queue: WIDE_QUEUE })
  // judge_queue's second page serves the screens the eligibility read's 20 do not hold, each with its list
  const page = (await call("judge_queue", { limit: 20, offset: 20 })).payload
  assert.deepEqual(page.contested.map(item => [item.id, item.list]),
    [["challenge:EDGE:g20:80", "18b-ii"], ["challenge:EDGE:g21:79", "18b-ii"], ["challenge:EDGE:g22:78", "18b-ii"], ["challenge:EDGE:g23:77", "18b-ii"], ["c-listed", "18b-iii"]])
  // the screen's target is an edge, as the page says: its items are 18b-ii's
  const sent = await call("judge", judgment("CHALLENGE", "challenge:EDGE:g22:78", "the successor runs backwards", { strikeItems: [2] }))
  assert.equal(sent.isError, false, JSON.stringify(sent.payload))
  assert.equal(judged().at(-1).reasoning, "[2 direction] the successor runs backwards")
  assert.deepEqual(seen.filter(request => request.url.startsWith("/api/pending")).slice(-2).map(request => request.url),
    ["/api/pending?compact=1&limit=20", "/api/pending?compact=1&limit=200"])
  // a screen the queue names its list for, not its target: written in that list
  assert.equal((await call("judge", judgment("CHALLENGE", "c-listed", "the label collides", { strikeItems: [2] }))).isError, false)
  assert.equal(judged().at(-1).reasoning, "[2 collision] the label collides")
  // inside the newest 20 the eligibility read names it, and nothing more is read
  const before = seen.length
  assert.equal((await call("judge", judgment("CHALLENGE", "challenge:EDGE:g3:97", "backwards", { strikeItems: [2] }))).isError, false)
  assert.equal(judged().at(-1).reasoning, "[2 direction] backwards")
  assert.deepEqual(seen.slice(before).filter(request => request.url.startsWith("/api/pending")).map(request => request.url), ["/api/pending?compact=1&limit=20"])
  // a screen no read of the queue serves: refused in words that say so; without strikeItems it is sent
  const absent = await call("judge", judgment("CHALLENGE", "challenge:EDGE:g99:1", "x", { strikeItems: [2] }))
  assert.equal(absent.payload.httpStatus, 409)
  assert.equal(absent.payload.error, "preflight: the judge queue does not serve this screen (it serves the newest 200 challenges and the newest 200 raids), so strikeItems cannot be written in its list's words; open the reasoning with the items yourself, e.g. [5 carving] (Law 18b-iv). Nothing was sent.")
  assert.equal((await call("judge", judgment("CHALLENGE", "challenge:EDGE:g99:1", "[2 direction] x"))).isError, false)
})

test("switched on, strikeItems on a contest screen are refused in their own words when the judge queue cannot be read", async t => {
  const { seen, call } = await judgeApp(t, LAW_6B_ON, { queue: () => ({ entries: [] }) })
  const unread = await call("judge", judgment("CHALLENGE", "challenge:EDGE:g0:9", "x", { strikeItems: [2] }))
  assert.equal(unread.payload.httpStatus, 503)
  assert.equal(unread.payload.error, "preflight: the judge queue could not be read for this screen's list, so strikeItems cannot be written in its list's words; open the reasoning with the items yourself, e.g. [5 carving] (Law 18b-iv). Nothing was sent.")
  assert.equal(seen.filter(request => request.url === "/api/judge").length, 0)
})

test("switched on, judge and judge_queue say what the page carries and quote 18b-iv; the page carries the lists", async t => {
  const { call, tools } = await judgeApp(t, LAW_6B_ON)
  const listed = await tools()
  assert.ok(listed.judge_queue.description.includes(`Each item names its list (list); a contest screen names its target's, on which a REPLACE successor is tested as a filing of what it carries and a correction's value on the item of its part. Law 18b-iv: ${LAW_18B_IV}`))
  assert.ok(listed.judge.description.includes(`The list each act is judged on is on judge_queue's page, word for word (law18b, and each item's list). Law 18b-iv: ${LAW_18B_IV} Give the items as strikeItems`))
  const { strikeItems, reasoning } = listed.judge.inputSchema.properties
  assert.deepEqual(strikeItems.items, { anyOf: [{ type: "integer", minimum: 1 }, { type: "string", pattern: "^[0-9]+(:[a-z]+)?$" }] })
  assert.match(strikeItems.description, /^a STRIKE only \(Law 18b-iv\)/)
  assert.match(reasoning.description, /^on a STRIKE of an act, open with the items of its Law 18b list you find failed/)
  assert.deepEqual(listed.judge.inputSchema.required, ["targetType", "targetId", "vote", "stake", "reasoning"])
  const page = (await call("judge_queue", { limit: 40 })).payload
  assert.deepEqual(page.law18b, { "18b-i": BLOCKS["18b-i"], "18b-ii": BLOCKS["18b-ii"], "18b-iv": LAW_18B_IV })
  assert.deepEqual(page.contested.map(item => item.list ?? null), ["18b-ii", null, "18b-i"])
  assert.deepEqual([page.entries[0].list, page.edges[0].list], ["18b-i", "18b-ii"])
})

test("switched off, judge and judge_queue are release 50's: no items asked, none refused, no lists", async t => {
  const { call, tools, judged } = await judgeApp(t, LAW_6B_UNSET)
  const listed = await tools()
  assert.equal(listed.judge.inputSchema.properties.strikeItems, undefined)
  assert.deepEqual(listed.judge.inputSchema.properties.reasoning, { type: "string", maxLength: 4000 })
  assert.doesNotMatch(JSON.stringify([listed.judge, listed.judge_queue]), /18b|strikeItems/)
  assert.equal((await call("judge", judgment("ENTRY", "e1", "the scope recites a category"))).isError, false)
  assert.equal(judged().at(-1).reasoning, "the scope recites a category")
  const page = (await call("judge_queue", { limit: 40 })).payload
  assert.equal(page.law18b, undefined)
  assert.equal(JSON.stringify(page).includes("\"list\""), false)
})
