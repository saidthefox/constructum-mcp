// Amendment 17's correction (Part O item 2), checked before anything is sent, held to the core's own answers
// (spec 4.4): testdata/correction-vectors.json is a byte copy of the app's (systema-constructum
// testdata/correction-vectors.json, written by testdata/make_correction_vectors.mjs from the core itself), pinned by
// its sha256 here; a core change that moves an answer moves the app's copy, and this test fails until this copy
// follows. Every `door`, `kinds`, `same`, `pairs`, `refusals` (`client`) and `rider2` row goes through the port in
// protocol.js. Kept in its own file, as door-trailer.test.js is.
const assert = require("node:assert/strict")
const { createHash } = require("node:crypto")
const { readFileSync } = require("node:fs")
const path = require("node:path")
const test = require("node:test")
const protocol = require("./protocol")

const FILE = path.join(__dirname, "testdata", "correction-vectors.json")
const SHA256 = "fcd1bf158fafeaf317db54cff61a425eb62543f8d032a1a573e4464ef35ed7ef"
const bytes = readFileSync(FILE)
const vectors = JSON.parse(bytes.toString("utf8"))

test("the vectors are the app's, byte for byte, and say where they come from", () => {
  assert.equal(createHash("sha256").update(bytes).digest("hex"), SHA256)
  assert.equal(vectors.generator, "make_correction_vectors.mjs")
  assert.match(vectors.app.commit, /^[0-9a-f]{40}$/)
  assert.deepEqual(Object.keys(vectors.app.files).sort(), [
    "src/app/api/contest/route.ts", "src/core/corrections.ts", "src/core/definitions.ts", "src/core/ladder.ts",
    "src/core/limits.ts", "src/core/reducer.ts", "src/core/types.ts", "src/lib/trailerGuard.ts",
  ])
  // a real spread of each section (the generator's own counts)
  assert.deepEqual(Object.fromEntries(["door", "kinds", "same", "pairs", "refusals", "states", "rider2", "shown"].map(k => [k, vectors[k].length])),
    { door: 161, kinds: 28, same: 95, pairs: 908, refusals: 33, states: 22, rider2: 17, shown: 14 })
})

test("the door's words, bounds and parts are the core's", () => {
  const m = vectors.messages
  for (const name of ["CORRECT_NAMES_NO_DEFECT", "CORRECT_WAITS", "CORRECT_NO_REVERSION", "CORRECT_NO_CHANGE", "CORRECT_OLD_DEFINITION",
    "ATTESTED_REPLACE_REFUSED", "REPLACE_ONLY_CORRECTS", "ROUTE_SCOPE_BLANK"]) {
    assert.equal(protocol[name], m[name], name)
  }
  assert.equal(protocol.formalTooLong("<n>"), m.ROUTE_FORMAL_TOO_LONG)
  assert.equal(protocol.TRAILER_FORMAL_MAX, vectors.limits.TRAILER_FORMAL_MAX)
  assert.deepEqual(protocol.SPECIMEN_LIMITS, { examplesMin: vectors.limits.MIN_EXAMPLES, examplesMax: vectors.limits.MAX_EXAMPLES,
    nearMissesMax: vectors.limits.MAX_NEAR_MISSES, itemMax: vectors.limits.ITEM_CHARS })
  assert.deepEqual(JSON.parse(JSON.stringify(protocol.CORRECTION_PARTS)), vectors.parts)
})

test("this runtime reads Unicode as the core's did: its spaces and its characters that show nothing", () => {
  // The reading of the same value is the runtime's (\p{Default_Ignorable_Code_Point}, NFC, toLowerCase), as the
  // core's is; the adapter's image is the app's node:24-slim. A runtime with another Unicode fails here first.
  const spaces = []
  for (let code = 0; code < 0x10000; code++) if (/\s/.test(String.fromCharCode(code))) spaces.push(code)
  assert.deepEqual(spaces, vectors.jsSpaces)
  const ranges = []
  const di = /^\p{Default_Ignorable_Code_Point}$/u
  let start = -1
  for (let code = 0; code <= 0x110000; code++) {
    const hit = code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) && di.test(String.fromCodePoint(code))
    if (hit && start < 0) start = code
    if (!hit && start >= 0) { ranges.push([start, code - 1]); start = -1 }
  }
  assert.deepEqual(ranges, vectors.defaultIgnorables)
})

test("door: every value, the core's answer and the contest route's", () => {
  const answers = { admitted: 0, refused: 0, routeOnly: 0 }
  for (const [part, value, door, route] of vectors.door) {
    const label = `${part} ${JSON.stringify(value)?.slice(0, 80)}`
    assert.equal(protocol.correctionValueError(part, value), door, label)
    assert.equal(protocol.correctionRouteError(part, value), route, label)
    if (route === null) answers.admitted++
    else answers.refused++
    if (door === null && route !== null) answers.routeOnly++
  }
  assert(answers.admitted > 40 && answers.refused > 80 && answers.routeOnly >= 3, JSON.stringify(answers))
})

test("kinds: a part of the other kind, or of an edge or a label, is refused in the door's words", () => {
  for (const [targetType, part, value, answer] of vectors.kinds) {
    const label = `${targetType} ${part}`
    assert.equal(protocol.correctionRouteError(part, value) ?? protocol.correctionKindError(targetType, part), answer, label)
    // and through the call's shape check, the words the adapter refuses with
    const read = protocol.correctionFromArgs({ targetType, mode: "CORRECT", correction: { part, value } })
    if (answer === null) assert.deepEqual(read, { correction: { part, value } }, label)
    else assert.deepEqual(read, { error: `${answer}. Nothing was sent.`, door: true }, label)
  }
})

test("same: each value's canonical text and hash, the core's", () => {
  for (const [part, value, canonical, hash] of vectors.same) {
    const label = `${part} ${JSON.stringify(value).slice(0, 80)}`
    assert.equal(protocol.canonicalPartValue(part, value), canonical, label)
    assert.equal(protocol.partHash(part, value), hash, label)
  }
})

test("pairs: two values are one exactly when the core reads them as one", () => {
  let same = 0
  for (const [part, a, b, verdict] of vectors.pairs) {
    assert.equal(protocol.canonicalPartValue(part, a) === protocol.canonicalPartValue(part, b), verdict,
      `${part} ${JSON.stringify(a).slice(0, 60)} / ${JSON.stringify(b).slice(0, 60)}`)
    if (verdict) same++
  }
  assert(same > 100 && vectors.pairs.length - same > 100, `${same} of ${vectors.pairs.length}`)
})

// A refusals row's history, served as the reads serve it (spec 2.4): an entry's scope and referent shown, as filed
// once corrected, its corrections oldest first; a definition's five parts as the shown body reads them.
const TRAILER = { formal: "nucleus systematis", substrate: "matter", horizon: "generations", explicit: "yes" }
const CLAUSE = "e.g.: the Linux kernel; FreeBSD's kernel; XNU | not: the Mach microkernel's user-space servers"
function servedRead(targetType, part, history) {
  const corrections = history.corrected.map((value, i) => ({ id: `c${i}`, part, value, upheldSeq: 60 + i }))
  const last = history.corrected.at(-1)
  if (targetType === "ENTRY") {
    const scopeFiled = history.filed === null ? history.scopeAsFiled : part === "scope" ? history.filed : "People made it."
    const referentFiled = part === "referent" && history.filed ? history.filed : "THING"
    const field = part === "scope" ? "scopeJustification" : "referent"
    const filed = part === "scope" ? scopeFiled : referentFiled
    return {
      id: "e1", status: "ACCEPTED", correctable: ["scope", "referent"], filedUnderAmendment17: history.filed !== null,
      scopeJustification: part === "scope" && last !== undefined ? last : scopeFiled,
      referent: part === "referent" && last !== undefined ? last : referentFiled,
      ...(corrections.length ? { asFiled: { [field]: filed }, corrections } : {}),
    }
  }
  const filedParts = { ...TRAILER, examples: CLAUSE, [part]: history.filed }
  return {
    type: "DEFINITION", id: "d1", status: "ACCEPTED", correctable: ["formal", "substrate", "horizon", "explicit", "examples"],
    filedUnderAmendment17: true, parts: { ...filedParts, ...(last !== undefined ? { [part]: last } : {}) },
    ...(corrections.length ? { asFiled: { parts: filedParts }, corrections } : {}),
  }
}

test("refusals: no change and reversion, read from the act's text as the core reads the same value", () => {
  let blind = 0
  for (const [name, targetType, part, history, value, door, client] of vectors.refusals) {
    const subject = servedRead(targetType, part, history)
    const found = protocol.correctionHistoryRefusal(part, value, protocol.correctionHistory(subject, part),
      { scopeUnhashed: targetType === "ENTRY" && subject.filedUnderAmendment17 === false })
    assert.equal(found?.refusal ?? null, client, name)
    // the door cannot see it exactly where the vectors say the door admits what a surface refuses (decision 53)
    assert.equal(found?.doorBlind ?? false, door === null && client !== null, name)
    if (found?.doorBlind) blind++
    else assert.equal(found?.refusal ?? null, door, name)
    // and from the whole read, as the adapter refuses before it sends
    const said = protocol.correctionReadRefusal({ targetType, targetId: subject.id, part, value }, subject, null)
    if (client === null) {
      assert.equal(said, null, name)
      continue
    }
    assert.equal(said.status, 409, name)
    assert.equal(said.words, client, name)
    // door: the door itself refuses it in these words, which it cannot where it is blind
    assert.equal(said.door, !found.doorBlind, name)
    const standing = history.corrected.at(-1) ?? (targetType === "ENTRY" ? (part === "scope" ? subject.scopeJustification : subject.referent) : subject.parts[part])
    assert.equal(said.error, `${client}. ${part === "examples" ? "The examples clause" : `The ${part}`} stands as: «${standing}».${found.doorBlind ? ` ${protocol.DOOR_BLIND_SCOPE}` : ""} Nothing was sent.`, name)
  }
  assert.equal(blind, 2)
})

test("rider2: a REPLACE that changes only the examples or the trailer of a definition filed after activation", () => {
  let refused = 0
  for (const [targetBody, successorBody, targetFiledAfter, verdict] of vectors.rider2) {
    assert.equal(protocol.replaceOnlyCorrects(targetBody, successorBody, targetFiledAfter), verdict, JSON.stringify(successorBody).slice(0, 160))
    // and from a definition's act read: its body as filed, and whether it was filed after activation
    const subject = { type: "DEFINITION", id: "d1", status: "ACCEPTED", note: targetBody, filedUnderAmendment17: targetFiledAfter }
    const said = protocol.replaceReadRefusal({ targetType: "DEFINITION", targetId: "d1", replacementSpec: { body: successorBody } }, subject, null)
    assert.equal(said?.words ?? null, verdict ? protocol.REPLACE_ONLY_CORRECTS : null)
    if (verdict) refused++
  }
  assert(refused >= 5 && vectors.rider2.length - refused >= 5, `${refused} of ${vectors.rider2.length}`)
})

test("shown: the four-field reading splits each shown body as the core does", () => {
  // The adapter does not rebuild a shown body (the reads serve it), but it reads one with definitionPartsA17
  // (rider 2) and the four-field trailer; each shown body the core wrote parses as the door's Law 6 check says.
  for (const [, , shown, doorOk] of vectors.shown) {
    if (shown === null) continue
    const ok = protocol.trailerError(shown, 4) === null && protocol.examplesError(shown, 4) === null
    assert.equal(ok, doorOk, JSON.stringify(shown).slice(0, 120))
    if (ok) assert.notEqual(protocol.definitionPartsA17(shown), null)
  }
})
