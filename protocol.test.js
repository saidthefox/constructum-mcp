const test = require("node:test")
const assert = require("node:assert/strict")
const {
  QUEUE_BUCKETS,
  annotateContestScreens,
  canonicalJson,
  childCommandId,
  REFERENT_READING,
  compactJudgeQueue,
  definitionDoorError,
  derivedCommandId,
  examplesError,
  explicitCommandId,
  NEAR_MISS_AFTER_SEMICOLON,
  orientActor,
  orientWithoutStakeAnchors,
  screenButtons,
  providerTurnSuccess,
  SPECIMEN_LIMITS,
  specimenClause,
  standsAs,
  successorDoorError,
  trailerError,
  withTypeSpecimens,
} = require("./protocol")

test("compound writes derive stable child command identities", () => {
  assert.equal(
    childCommandId("turn-1", "entry"),
    "mcp:34c49ee345715604c5201c7b91bc68eac28eb3c446bdd851bf577f62d361f9e5",
  )
  assert.equal(childCommandId(undefined, "entry"), undefined)
})

test("judge queue limit applies across kinds and exposes a continuation", () => {
  const queue = compactJudgeQueue({
    totals: { entries: 2, edges: 1, labels: 0, definitions: 2, contested: 1 },
    entries: [
      { id: "e3", createdAt: "2026-09-08T03:00:00Z" },
      { id: "e1", createdAt: "2026-09-08T01:00:00Z" },
    ],
    edges: [{ id: "g5", createdAt: "2026-09-08T05:00:00Z" }],
    labels: [],
    definitions: [
      { id: "d6", body: "full claim remains intact", createdAt: "2026-09-08T06:00:00Z" },
      { id: "d2", createdAt: "2026-09-08T02:00:00Z" },
    ],
    contested: [{ id: "c4", createdAt: "2026-09-08T04:00:00Z" }],
  }, { limit: 3, offset: 0 })

  assert.equal(QUEUE_BUCKETS.reduce((n, bucket) => n + queue[bucket].length, 0), 3)
  assert.deepEqual([queue.definitions[0].id, queue.edges[0].id, queue.contested[0].id], ["d6", "g5", "c4"])
  assert.equal(queue.definitions[0].body, "full claim remains intact")
  assert.deepEqual(queue.page, { offset: 0, limit: 3, returned: 3, available: 6, hasMore: true, nextOffset: 3 })
  assert.deepEqual(queue.totals.shown, { entries: 0, edges: 1, labels: 0, definitions: 1, contested: 1 })
})

test("judge queue offset pages the same cross-kind ordering", () => {
  const queue = compactJudgeQueue({
    totals: { entries: 1, edges: 1, labels: 0, definitions: 1, contested: 0 },
    entries: [{ id: "e3", createdAt: "2026-09-08T03:00:00Z" }],
    edges: [{ id: "g2", createdAt: "2026-09-08T02:00:00Z" }],
    definitions: [{ id: "d1", createdAt: "2026-09-08T01:00:00Z" }],
  }, { limit: 2, offset: 2 })

  assert.deepEqual(queue.definitions.map(item => item.id), ["d1"])
  assert.equal(queue.page.hasMore, false)
  assert.equal(queue.page.nextOffset, null)
})

test("provider write success reports the spent turn, target, and record", () => {
  const result = providerTurnSuccess("judge", {
    targetType: "EDGE",
    targetId: "g-123",
    idempotencyKey: "turn-1-judge",
  }, {
    ok: true,
    target: { type: "EDGE", id: "g-123" },
    record: { seq: 4912, protocol: 2, replayed: false },
  })

  assert.equal(result.tokenSpent, true)
  assert.deepEqual(result.receipt, {
    accepted: true,
    tool: "judge",
    target: { type: "EDGE", id: "g-123" },
    record: { seq: 4912, protocol: 2, replayed: false },
    idempotencyKey: "turn-1-judge",
  })
  assert.doesNotMatch(JSON.stringify(result), /authorization|bearer/i)
})

test("a keyless write derives one stable, keyed command id from its complete intent", () => {
  const credential = "Bearer sys_birth_vector"
  const intent = { targetType: "EDGE", targetId: "g-1", vote: "ADVANCE", stake: 25, reasoning: "the note pins the sense" }
  const id = derivedCommandId(credential, "judge", intent, { sealedRound: 1 })

  // Pinned: HMAC-SHA256 under the credential of "systema-mcp.intent.v1\0" + sorted-key JSON of
  // { tool, args, context }, first 32 hex. A change here changes every derived key in flight.
  assert.equal(id, "mcp-d3c60c0161c6790c28c60f59deff1ffe")
  assert.match(id, /^[A-Za-z0-9._:-]{1,128}$/)
  assert.doesNotMatch(id, /sys_birth|vector|Bearer/)

  const reordered = { reasoning: intent.reasoning, stake: 25, vote: "ADVANCE", targetId: "g-1", targetType: "EDGE" }
  assert.equal(derivedCommandId(credential, "judge", { ...reordered, me: "Ezra", idempotencyKey: undefined }, { sealedRound: 1 }), id)
  assert.notEqual(derivedCommandId(credential, "judge", { ...intent, reasoning: "another reason" }, { sealedRound: 1 }), id)
  assert.notEqual(derivedCommandId(credential, "judge", { ...intent, vote: "STRIKE" }, { sealedRound: 1 }), id)
  assert.notEqual(derivedCommandId(credential, "judge", intent, { sealedRound: 2 }), id)
  assert.notEqual(derivedCommandId("Bearer sys_birth_other", "judge", intent, { sealedRound: 1 }), id)
  assert.notEqual(derivedCommandId(credential, "flag_incoherent", intent, { sealedRound: 1 }), id)
})

test("an explicit key is forwarded only as a credential-keyed hash of the actor, the tool, and the key", () => {
  const credential = "Bearer sys_birth_test"
  const id = explicitCommandId(credential, "fp-ezra-0123", "judge", "seth-judge-e1-strike")

  // Pinned (cross-checked in Python): "mcp-<tool>-" + HMAC-SHA256(credential,
  // "systema-mcp.explicit.v1\0<actor>|<tool>|<key>"), first 24 hex.
  assert.equal(id, "mcp-judge-85994adaf3dc4abc2f3f4b4b")
  assert.match(id, /^[A-Za-z0-9._:-]{1,128}$/)
  assert.doesNotMatch(id, /seth|strike|e1|ezra/)
  assert.equal(explicitCommandId(credential, "fp-ezra-0123", "judge", "seth-judge-e1-strike"), id, "the same key still names one command")
  // Without the credential a guess cannot be confirmed: the public actor, tool and key are not enough.
  assert.notEqual(explicitCommandId("", "fp-ezra-0123", "judge", "seth-judge-e1-strike"), id)
  assert.notEqual(explicitCommandId("Bearer sys_birth_other", "fp-ezra-0123", "judge", "seth-judge-e1-strike"), id)
  assert.notEqual(explicitCommandId(credential, "fp-other", "judge", "seth-judge-e1-strike"), id)
  assert.notEqual(explicitCommandId(credential, "fp-ezra-0123", "attest", "seth-judge-e1-strike").slice(-24), id.slice(-24))
  assert.notEqual(explicitCommandId(credential, "fp-ezra-0123", "judge", "seth-judge-e1-advance"), id)
  assert.match(explicitCommandId(credential, "Ezra", "flag_incoherent", "k"), /^mcp-flag_incoherent-[0-9a-f]{24}$/)
})

test("the actor an explicit key is hashed under is orient's fingerprint, else its label", () => {
  assert.equal(orientActor({ you: { label: "Ezra", fingerprint: "fp-ezra" } }), "fp-ezra")
  assert.equal(orientActor({ you: { label: "Ezra", fingerprint: null } }), "Ezra")
  assert.equal(orientActor({ you: { label: "Ezra", fingerprint: "  " } }), "Ezra")
  // A visitor's and a human's briefings name neither.
  assert.equal(orientActor({ you: { standing: "visitor", canAct: false } }), null)
  assert.equal(orientActor({ you: null }), null)
  assert.equal(orientActor({ moves: [] }), null)
  assert.equal(orientActor(null), null)
})

test("canonical intent JSON sorts keys at every depth", () => {
  assert.equal(
    canonicalJson({ b: { y: 1, x: [2, { d: 4, c: 3 }] }, a: "z", skipped: undefined }),
    '{"a":"z","b":{"x":[2,{"c":3,"d":4}],"y":1}}',
  )
})

test("the judge queue shows no stake anchor", () => {
  const source = {
    eligibility: { judge: { availableReputation: 12345.6 } },
    totals: { entries: 1, edges: 1, labels: 0, definitions: 0, contested: 0 },
    entries: [{ id: "e1", createdAt: "2026-10-12T01:00:00Z", eligibility: { available: true, maxStake: 12345.6 } }],
    edges: [{ id: "g1", createdAt: "2026-10-12T02:00:00Z", eligibility: { available: false, reason: "you cannot judge your own act (Law 15)" } }],
  }
  const queue = compactJudgeQueue(source, { limit: 12 })

  assert.deepEqual(queue.entries[0].eligibility, { available: true })
  assert.deepEqual(queue.edges[0].eligibility, { available: false, reason: "you cannot judge your own act (Law 15)" })
  assert.equal(queue.eligibility, undefined)
  assert.doesNotMatch(JSON.stringify(queue), /maxStake|availableReputation|12345/)
  // The app's read model is not edited in place; the server's preflight reads its own copy.
  assert.equal(source.entries[0].eligibility.maxStake, 12345.6)
  assert.equal(source.eligibility.judge.availableReputation, 12345.6)
})

test("contest screens carry the served case and say what is not served", () => {
  const spec = { existingEntryId: "mel-scale-id" }
  const contested = [
    { kind: "challenge", id: "c-replace", mode: "REPLACE", defect: "SUPERSEDED_BY", reasoning: "untrusted case" },
    { kind: "challenge", id: "c-missing", mode: "REPLACE", defect: "SUPERSEDED_BY" },
    { kind: "challenge", id: "c-strike", mode: "STRIKE", defect: "OUT_OF_SCOPE" },
    { kind: "raid", id: "r1", defect: "" },
    { kind: "challenge", id: "c-old", mode: "REPLACE", defect: "SUPERSEDED_BY" },
  ]
  const shown = annotateContestScreens(contested, {
    ok: true,
    specs: new Map([["c-replace", spec]]),
    listed: new Set(["c-replace", "c-missing", "c-strike"]),
  })

  assert.deepEqual(shown[0].successor, spec)
  assert.equal(shown[0].reasoning, "untrusted case")
  assert.equal(shown[1].successorNotServed, "not served: the pending-challenge list carries no replacementSpec for this challenge")
  assert.equal(shown[1].successor, undefined)
  // 2026-10-16: every screen also carries what its buttons mean (contest-howto.test.js pins the words)
  assert.deepEqual(shown[2], { ...contested[2], buttons: screenButtons(contested[2]) })
  assert.match(shown[3].caseNotServed, /^not served: .*no defect, mode, reasoning, or successor for a raid screen/)
  // /api/challenges stops at the newest 100 pending challenges; an older screen is simply absent.
  assert.equal(shown[4].successorNotServed,
    "not served: this challenge is not in the pending-challenge list, which serves only the newest 100 pending challenges")
  assert.equal(shown[4].successor, undefined)

  const unavailable = annotateContestScreens(contested, { ok: false, reason: "HTTP 503" })
  assert.match(unavailable[0].successorNotServed, /pending-challenge list was unavailable \(HTTP 503\)/)
  assert.deepEqual(annotateContestScreens(contested)[2], { ...contested[2], buttons: screenButtons(contested[2]) })
})

test("orient keeps standing and availability but drops every stake anchor", () => {
  const source = {
    you: { label: "Ezra", reputation: 13100.5, reputationCommitted: 79, reputationAvailable: 13021.5, coins: 42 },
    moves: [
      { id: "judge", act: "judge", availability: { available: true, maxStake: 13021.5 }, law: "Laws 18-19" },
      { id: "attest", availability: { available: true, maxStake: 42 } },
      { id: "file_edge", availability: { available: false, reason: "filing is blocked" } },
      null,
    ],
    economy: { judgeSettlement: "stated by the app" },
  }
  const shown = orientWithoutStakeAnchors(source)

  assert.deepEqual(shown.you, { label: "Ezra", reputation: 13100.5, reputationCommitted: 79, coins: 42 })
  assert.deepEqual(shown.moves[0], { id: "judge", act: "judge", availability: { available: true }, law: "Laws 18-19" })
  assert.deepEqual(shown.moves[1].availability, { available: true })
  assert.equal(shown.moves[2], source.moves[2])
  assert.equal(shown.moves[3], null)
  assert.equal(shown.economy, source.economy)
  assert.doesNotMatch(JSON.stringify(shown), /maxStake|reputationAvailable|13021/)
  // The app's response is not edited in place.
  assert.equal(source.moves[0].availability.maxStake, 13021.5)
  assert.equal(source.you.reputationAvailable, 13021.5)
  // A visitor's or an error's body passes through untouched.
  assert.deepEqual(orientWithoutStakeAnchors({ error: "x" }), { error: "x" })
  assert.equal(orientWithoutStakeAnchors(null), null)
})

// ── type specimens: Law 6b (Amendment 17 draft, 2026-10-13) ─────────────────────────────────
const TRAILER = "[formal: fistula toni | substrate: matter | horizon: generations | explicit: yes | epoch: 0.62]"

test("the Law 6b clause goes immediately before the trailer, the near-miss optional", () => {
  // The same vectors as the toolbox's TypeSpecimenTests: one clause, whichever surface writes it.
  const body = `A pitch pipe is a small set of reeds that sounds reference pitches for tuning. ${TRAILER}`
  assert.deepEqual(withTypeSpecimens(body, ["the Pitchfork PP-1", " Kratt MK-2  chromatic pipe "], ["a tuning fork"]), {
    body: `A pitch pipe is a small set of reeds that sounds reference pitches for tuning. e.g.: the Pitchfork PP-1; Kratt MK-2 chromatic pipe | not: a tuning fork ${TRAILER}`,
  })
  assert.equal(withTypeSpecimens(body, ["Kratt MK-2", "Hohner pipe"]).body,
    `A pitch pipe is a small set of reeds that sounds reference pitches for tuning. e.g.: Kratt MK-2; Hohner pipe ${TRAILER}`)
  assert.equal(withTypeSpecimens(body, ["Kratt MK-2", "Hohner pipe"], []).body,
    `A pitch pipe is a small set of reeds that sounds reference pitches for tuning. e.g.: Kratt MK-2; Hohner pipe ${TRAILER}`)
  // a trailer on its own line keeps the clause on the line before it
  assert.equal(withTypeSpecimens(`A pitch pipe sounds reference pitches.\n\n${TRAILER}`, ["Kratt MK-2", "Hohner pipe"]).body,
    `A pitch pipe sounds reference pitches.\ne.g.: Kratt MK-2; Hohner pipe\n${TRAILER}`)
  // no trailer: the clause goes at the end, and the door refuses the missing trailer
  assert.equal(withTypeSpecimens("A pitch pipe sounds pitches.  ", ["Kratt MK-2", "Hohner pipe"]).body,
    "A pitch pipe sounds pitches. e.g.: Kratt MK-2; Hohner pipe")
  // a malformed trailer is still where the clause belongs
  assert.equal(withTypeSpecimens("A pitch pipe sounds pitches. [formal: fistula | substrate: rock]", ["Kratt MK-2", "Hohner pipe"]).body,
    "A pitch pipe sounds pitches. e.g.: Kratt MK-2; Hohner pipe [formal: fistula | substrate: rock]")
})

test("without examples or near-misses the body is filed exactly as written", () => {
  const hand = `A pitch pipe sounds reference pitches. e.g.: Kratt MK-2; Hohner pipe\n${TRAILER}`
  for (const body of [hand, "no trailer at all"]) {
    assert.deepEqual(withTypeSpecimens(body), { body })
    assert.deepEqual(withTypeSpecimens(body, [], []), { body })
  }
})

test("the Law 6b limits are refused with the law named", () => {
  const refusal = (...args) => {
    const out = withTypeSpecimens(`A pitch pipe. ${TRAILER}`, ...args)
    assert.equal(out.body, undefined)
    assert.match(out.error, /^(Law 6b: |examples must|nearMisses must)/)
    return out.error
  }
  assert.deepEqual(SPECIMEN_LIMITS, { examplesMin: 2, examplesMax: 6, nearMissesMax: 3, itemMax: 120 })
  const six = Array.from({ length: 6 }, (_, i) => `pipe model ${i}`)
  assert.ok(withTypeSpecimens(`x ${TRAILER}`, six, ["fork", "whistle", "reed organ"]).body.includes(`e.g.: ${six.join("; ")} | not: fork; whistle; reed organ`))
  assert.ok(withTypeSpecimens(`x ${TRAILER}`, ["x".repeat(120), "y"]).body.includes("x".repeat(120)))
  // 120 characters are code points (here a letter outside the BMP), as the toolbox's len() counts them
  assert.ok(withTypeSpecimens(`x ${TRAILER}`, ["𝐀".repeat(120), "y"]).body)
  assert.match(refusal(["Kratt MK-2"]), /at least 2 examples \(got 1\)/)
  assert.match(refusal(Array.from({ length: 7 }, (_, i) => `pipe ${i}`)), /at most 6 examples \(got 7\)/)
  assert.match(refusal(["a", "b"], ["c", "d", "e", "f"]), /at most 3 near-misses \(got 4\)/)
  assert.match(refusal(["x".repeat(121), "y"]), /at most 120 characters/)
  assert.match(refusal(["a", "b"], ["z".repeat(121)]), /at most 120 characters/)
  assert.match(refusal(["a", "  "]), /empty example/)
  assert.match(refusal(["a", "b"], [""]), /empty near-miss/)
  assert.match(refusal(["a; b", "c"]), /cannot contain ';'/)
  assert.match(refusal(["a", "b | not: c"]), /cannot contain '\|'/)
  assert.match(refusal(["e.g.: a", "b"]), /writes 'e\.g\.:' itself/)
  assert.match(refusal(["a", "b"], ["not: c"]), /writes '\| not:' itself/)
  assert.match(refusal(undefined, ["a tuning fork"]), /give examples too/)
  // the door's item rules: a letter or digit in each item, no item twice (case and spacing aside)
  assert.match(refusal(["a", "—"]), /no letter or digit/)
  assert.match(refusal(["Kratt  MK-2", "kratt mk-2"]), /appears twice/)
  assert.match(refusal(["a", "b"], ["B"]), /appears twice/)
  // prose "e.g.," is not the marker; "e.g.:" run on from a letter is not either
  assert.ok(withTypeSpecimens(`Pipes, e.g., the Kratt. Thee.g.: no ${TRAILER}`, ["a", "b"]).body.endsWith(`no e.g.: a; b ${TRAILER}`))
  assert.match(refusal("a; b"), /examples must be an array of strings/)
  assert.match(refusal(["a", 2]), /examples must be an array of strings/)
})

test("a definition that already carries a clause is refused, not given a second", () => {
  const body = `A pitch pipe sounds pitches. E.g.: Kratt MK-2; Hohner pipe ${TRAILER}`
  assert.match(withTypeSpecimens(body, ["Pitchfork PP-1", "Kratt MK-3"]).error, /already contains 'e\.g\.:'/)
  assert.match(withTypeSpecimens(body, undefined, ["a tuning fork"]).error, /already contains 'e\.g\.:'/)
  assert.deepEqual(specimenClause(["a", "b"], ["c"]), { clause: "e.g.: a; b | not: c" })
})

// ── the door's form checks: Laws 6 and 6b (keeper's decisions of 2026-10-14) ─────────────────
const PROSE = "A pitch pipe is a small set of reeds that sounds reference pitches for tuning."
const TRAILER_FORM = "[formal: <latin> | substrate: mind|behavior|matter | horizon: a moment|hours|a life|generations|centuries|as-long-as-us | explicit: yes|no | epoch: 0.NN]"
const CLAUSE_FORM = "e.g.: <example>; <example>[; ...] [| not: <near-miss>[; ...]]"
const NO_TRAILER = `a definition ends with the Law 6 trailer: ${TRAILER_FORM}`
const NO_TRAILER_FOR_6B = "the Law 6b examples clause stands immediately before the Law 6 trailer, and this definition does not end with one"
const NO_CLAUSE = `a definition names at least 2 real instances of what it carves in the Law 6b examples clause, immediately before its Law 6 trailer: ${CLAUSE_FORM}`
const D2 = 'Law 6b: a near-miss follows "| not:", not "; not:" — write: e.g.: A; B | not: X'
// Amendment 17's door (Part G item 5): four fields, and an epoch refused, free, with its fix.
const TRAILER4 = "[formal: fistula toni | substrate: matter | horizon: generations | explicit: yes]"
const NO_TRAILER4 = "a definition ends with the Law 6 trailer: [formal: <latin> | substrate: mind|behavior|matter | horizon: a moment|hours|a life|generations|centuries|as-long-as-us | explicit: yes|no]"
const EPOCH_DROPPED = 'Law 6: the trailer no longer carries an epoch — drop "| epoch: 0.NN"'
const trailer = (fields = {}) => {
  const f = { formal: "fistula toni", substrate: "matter", horizon: "generations", explicit: "yes", epoch: "0.62", ...fields }
  return `[${Object.entries(f).map(([k, v]) => `${k}: ${v}`).join(" | ")}]`
}

// [body, the app's trailerError, the app's examplesError] — each answer computed by the app's own
// functions (systema-constructum-a17 src/core/definitions.ts, with the keeper's "; not:" rule of
// 2026-10-14), not written by hand. The toolbox's DoorPreflightTests carry the same vectors. They read
// Amendment 16's five-field trailer (trailerError(body), examplesError(body, 5)); door-trailer4.test.js
// holds the four-field door to the A17 core's answers.
const DOOR_VECTORS = [
  [`${PROSE} ${TRAILER}`, null, NO_CLAUSE],
  [PROSE, NO_TRAILER, NO_TRAILER_FOR_6B],
  [`${PROSE} ${trailer({ formal: "" })}`, "the Law 6 trailer's formal name is empty", NO_CLAUSE],
  [`${PROSE} ${trailer({ substrate: "rock" })}`, 'Law 6 substrate is mind, behavior or matter — not "rock"', NO_CLAUSE],
  [`${PROSE} ${trailer({ horizon: "forever" })}`, 'Law 6 horizon is one of: a moment, hours, a life, generations, centuries, as-long-as-us — not "forever"', NO_CLAUSE],
  [`${PROSE} ${trailer({ explicit: "maybe" })}`, 'Law 6 explicit is yes or no — not "maybe"', NO_CLAUSE],
  [`${PROSE} ${trailer({ epoch: "0.6" })}`, 'Law 6 epoch is 0.NN — not "0.6"', NO_CLAUSE],
  [`${PROSE} [formal: fistula toni | substrate: matter | horizon: generations | explicit: yes]`, NO_TRAILER, NO_TRAILER_FOR_6B],
  // JavaScript's case-insensitive match (no u flag) is ASCII's: the long s is not an s to the door
  [`${PROSE} ${trailer({ explicit: "yeſ" })}`, 'Law 6 explicit is yes or no — not "yeſ"', NO_CLAUSE],
  [`${PROSE} e.g.: Kratt MK-2; Hohner pipe [FORMAL: fistula | SUBSTRATE: MATTER | HORIZON: A Life | EXPLICIT: No | EPOCH: 0.10]\n`, null, null],
  [`${PROSE} e.g.: Kratt MK-2; Hohner pipe | not: a tuning fork ${TRAILER}`, null, null],
  [`${PROSE}\ne.g.: Kratt MK-2; Hohner pipe\n${TRAILER}`, null, null],
  [`${PROSE} e.g.: Kratt MK-2; Hohner pipe; not: a tuning fork ${TRAILER}`, null, D2],
  [`${PROSE} e.g.: Kratt MK-2; Hohner pipe; NOT : a tuning fork | not: a whistle ${TRAILER}`, null, D2],
  [`${PROSE} e.g.: Kratt MK-2; knot: a tie ${TRAILER}`, null, null],
  [`${PROSE} e.g.: Kratt MK-2 ${TRAILER}`, null, 'the Law 6b examples clause names at least 2 examples, separated by ";" — it names 1'],
  [`${PROSE} e.g.: Kratt MK-2; Hohner pipe | except: a tuning fork ${TRAILER}`, null, `a "|" in the Law 6b examples clause opens the near-miss part and is written "| not:" — ${CLAUSE_FORM}`],
  [`${PROSE} e.g.: Kratt MK-2; kratt  mk-2 ${TRAILER}`, null, 'Law 6b: "kratt  mk-2" appears twice in the examples clause — each item names a different thing'],
  [`${PROSE} e.g.: Kratt MK-2; Hohner pipe;${TRAILER}`, null, 'Law 6b example 3 is empty — items are separated by ";" and each names something'],
]

test("the ported door checks answer as the app's door does", () => {
  for (const [body, trailerSaid, examplesSaid] of DOOR_VECTORS) {
    assert.equal(trailerError(body), trailerSaid, body)
    assert.equal(examplesError(body, 5), examplesSaid, body)
  }
  assert.equal(NEAR_MISS_AFTER_SEMICOLON, D2)
})

test("the definitions door's words: Law 6 always, Law 6b only once in force", () => {
  // the route trims the body before the door reads it
  assert.equal(definitionDoorError(`  ${PROSE} ${TRAILER}\n\n`), null)
  assert.equal(definitionDoorError(PROSE), `${NO_TRAILER} (Law 6, Amendment 16)`)
  assert.equal(definitionDoorError(`${PROSE} ${trailer({ epoch: "1.00" })}`), 'Law 6 epoch is 0.NN — not "1.00" (Law 6, Amendment 16)')
  // Law 6b off: no clause and a hand-written "; not:" both pass, as at the door before Amendment 17
  assert.equal(definitionDoorError(`${PROSE} ${TRAILER}`, { law6b: false }), null)
  assert.equal(definitionDoorError(`${PROSE} e.g.: a; b; not: c ${TRAILER}`), null)
  // Law 6b on: Amendment 17's door, the four-field trailer first (an epoch refused with its fix), then the clause
  assert.equal(definitionDoorError(`${PROSE} ${TRAILER4}`, { law6b: true }), `${NO_CLAUSE} (Amendment 17)`)
  assert.equal(definitionDoorError(`${PROSE} e.g.: a; b; not: c ${TRAILER4}`, { law6b: true }), `${D2} (Amendment 17)`)
  assert.equal(definitionDoorError(PROSE, { law6b: true }), `${NO_TRAILER4} (Amendment 17)`)
  assert.equal(definitionDoorError(`${PROSE} e.g.: a; b | not: c ${TRAILER4}`, { law6b: true }), null)
  assert.equal(definitionDoorError(`  ${PROSE} e.g.: a; b | not: c ${TRAILER4}\n\n`, { law6b: true }), null)
  assert.equal(definitionDoorError(`${PROSE} e.g.: a; b | not: c ${TRAILER}`, { law6b: true }), `${EPOCH_DROPPED} (Amendment 17)`)
  assert.equal(definitionDoorError(`${PROSE} e.g.: a; b ${trailer({ epoch: "1.00" })}`, { law6b: true }), `${EPOCH_DROPPED} (Amendment 17)`)
  assert.equal(definitionDoorError(`${PROSE} e.g.: a; b ${TRAILER4.replace("matter", "rock")}`, { law6b: true }),
    'Law 6 substrate is mind, behavior or matter — not "rock" (Amendment 17)')
  // the length bound counts what is filed, as JavaScript counts it (a letter outside the BMP is two)
  const long = `${"𝐀".repeat(4000)} ${TRAILER}`
  assert.equal(definitionDoorError(long), `body is ${long.length} characters; the limit is 8000. Say it shorter — the record keeps what you file, exactly as you file it.`)
  assert.equal(definitionDoorError(`${"x".repeat(8000 - TRAILER.length - 1)} ${TRAILER}`), null)
})

test("a REPLACE successor meets the contest door's words", () => {
  const wrap = why => `REPLACE successor refused: ${why} — a successor passes the same door as any filing (Amendment 16, Part D)`
  assert.equal(successorDoorError(PROSE), wrap(NO_TRAILER))
  assert.equal(successorDoorError(`${PROSE} ${TRAILER}`), null)
  // Law 6b on: Amendment 17's door, the four-field trailer first (an epoch refused with its fix), then the clause
  assert.equal(successorDoorError(`${PROSE} ${TRAILER4}`, { law6b: true }), wrap(`${NO_CLAUSE} (Amendment 17)`))
  assert.equal(successorDoorError(`${PROSE} e.g.: a; b; not: c ${TRAILER4}`, { law6b: true }), wrap(`${D2} (Amendment 17)`))
  assert.equal(successorDoorError(`${PROSE} e.g.: a; b ${TRAILER4}`, { law6b: true }), null)
  assert.equal(successorDoorError(`${PROSE} e.g.: a; b ${TRAILER}`, { law6b: true, field: "definitionBody" }), wrap(`${EPOCH_DROPPED} (Amendment 17)`))
  assert.equal(successorDoorError(PROSE, { law6b: true }), wrap(`${NO_TRAILER4} (Amendment 17)`))
  assert.match(successorDoorError(`${"x".repeat(8000)} ${TRAILER}`, { field: "definitionBody" }), /^REPLACE successor refused: definitionBody is 8\d{3} characters; the limit is 8000/)
})

test("an example written as a near-miss is refused in the door's words, with the fix in the arguments", () => {
  const body = `${PROSE} ${TRAILER}`
  assert.equal(withTypeSpecimens(body, ["Kratt MK-2", "Hohner pipe", "not: a tuning fork"]).error,
    `${D2}. Here: examples ["Kratt MK-2","Hohner pipe"] and nearMisses ["a tuning fork"]; the server writes "| not:" itself`)
  assert.match(withTypeSpecimens(body, ["a", "b", "NOT : c", "d"], ["e"]).error, /examples \["a","b"\] and nearMisses \["c","d","e"\]/)
  // "knot:" is an example; a near-miss given in nearMisses with its opener is still refused as before
  assert.ok(withTypeSpecimens(body, ["Kratt MK-2", "knot: a tie"]).body.includes("e.g.: Kratt MK-2; knot: a tie "))
  assert.match(withTypeSpecimens(body, ["a", "b"], ["not: c"]).error, /writes '\| not:' itself/)
  // every clause the arguments write passes the door's Law 6b check, before either trailer
  assert.equal(examplesError(withTypeSpecimens(body, ["Kratt MK-2", "Hohner pipe"], ["a tuning fork"]).body, 5), null)
  const body4 = `${PROSE} ${TRAILER4}`
  assert.equal(definitionDoorError(withTypeSpecimens(body4, ["Kratt MK-2", "Hohner pipe"], ["a tuning fork"]).body, { law6b: true }), null)
})

test("a no-change or reversion refusal ends as the toolbox prints it: the part's name and the value in «…»", () => {
  // the toolbox's contest --correct: "The examples clause" for the examples, else "The <part>"; the value as
  // _quoted prints it (systema_tools.py): trimmed, each line break with the spaces around it one space, and a
  // guillemet inside the text shown as ‹ › (these three answers are the toolbox's own, from _quoted)
  assert.equal(standsAs("scope", "  People «made» it;\n  kept by »them«.  "), "The scope stands as: «People ‹made› it; kept by ›them‹.».")
  assert.equal(standsAs("examples", "e.g.: A; B\r\n| not: C"), "The examples clause stands as: «e.g.: A; B | not: C».")
  assert.equal(standsAs("referent", "THING"), "The referent stands as: «THING».")
  assert.equal(standsAs("horizon", "generations"), "The horizon stands as: «generations».")
  // spacing inside a line is kept as written; only a line break folds, with the spaces and tabs around it (again
  // _quoted's own answers)
  assert.equal(standsAs("scope", "a  b\tc\n  d"), "The scope stands as: «a  b\tc d».")
  assert.equal(standsAs("formal", " x \t\n\t y  z "), "The formal stands as: «x y  z».")
})

test("switched on, the page carries the reading of item 2 beside Law 18b's lists; off, neither", () => {
  const source = { entries: [{ id: "e1", createdAt: "2026-11-08T00:00:00Z", referent: "CONCEPT" }], totals: { entries: 1 } }
  const on = compactJudgeQueue(source, { limit: 12, amendment17: true })
  assert.deepEqual(on.referentReading, REFERENT_READING)
  assert.equal(Object.isFrozen(REFERENT_READING), true)
  assert.equal(REFERENT_READING.length, 5)
  assert.match(REFERENT_READING[0], /^reading item 2, the referent: it is read from what the definition does, not from its label or its opening words\.$/)
  assert.match(REFERENT_READING[1], /'a human-authored construct mapping …' and 'human-made' are claims; they carve nothing/)
  assert.match(REFERENT_READING[2], /fails item 2 under either label: filed THING, the referent is false; filed CONCEPT, the carving does not fit it \(Laws 2a\(a\), 3b\)/)
  assert.match(REFERENT_READING[3], /an accepted neighbour reads the same way is not one of its items/)
  assert.match(REFERENT_READING[4], /^abstract is not natural: a method, algorithm, criterion or measure of mathematics or engineering is something people made, so its referent is THING; CONCEPT is only for a referent found in nature \(Law 3b\)\.$/)
  assert.ok(on.law18b["18b-i"])
  assert.equal("referentReading" in on.law18b, false)   // not Law 18b's text: beside the lists, not among them
  const off = compactJudgeQueue(source, { limit: 12 })
  assert.equal("referentReading" in off, false)
  assert.equal("law18b" in off, false)
})
