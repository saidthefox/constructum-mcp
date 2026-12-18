const test = require("node:test")
const assert = require("node:assert/strict")
const {
  definitionDoorError,
  examplesError,
  findDoorTrailer,
  successorDoorError,
  trailerError,
  trailerOpenings,
  trailerTailIndex,
  withTypeSpecimens,
} = require("./protocol")

// The Law 6 trailer finder reads what the door's regex reads, in linear time (ported 2026-10-15
// from the Amendment 17 draft, systema-mcp-a17 dff02b9 and b7eebce; Law 6 only). The regex stays
// here, verbatim, as the specification the finder is held to.
//
// The door's pattern: systema-constructum src/core/definitions.ts TRAILER, in production since
// Amendment 16 Part G (release 45, b6fc57e; unchanged at release 48, 580d65f). Its \s* runs around
// lazy groups backtrack super-linearly: "[formal: a | substrate: " and 1,500 spaces took 3.7 s.
const DOOR_TRAILER = /\[\s*formal\s*:\s*([^|\]]*?)\s*\|\s*substrate\s*:\s*([^|\]]*?)\s*\|\s*horizon\s*:\s*([^|\]]*?)\s*\|\s*explicit\s*:\s*([^|\]]*?)\s*\|\s*epoch\s*:\s*([^|\]]*?)\s*\]\s*$/i
// Amendment 17's four-field trailer (Part G item 5; the app's findTrailerA17): the same pattern without its epoch
// field. findDoorTrailer(body, 4) is held to it.
const DOOR_TRAILER_A17 = /\[\s*formal\s*:\s*([^|\]]*?)\s*\|\s*substrate\s*:\s*([^|\]]*?)\s*\|\s*horizon\s*:\s*([^|\]]*?)\s*\|\s*explicit\s*:\s*([^|\]]*?)\s*\]\s*$/i
// The opening release 47's guard counts (src/lib/trailerGuard.ts): "[\s*formal\s*:", ASCII case.
const OPENING = /\[\s*formal\s*:/gi
// The looser pattern the Law 6b examples clause is written before (withTypeSpecimens; Amendment 17
// draft, dff02b9's Law 6b half): trailerTailIndex reads it in linear time.
const TRAILER_TAIL = /\[\s*formal\s*:[^\]]*\]\s*$/i

// The app's trailerError on the regex (src/core/definitions.ts).
const SUBSTRATES = new Set(["mind", "behavior", "matter"])
const HORIZONS = new Set(["a moment", "hours", "a life", "generations", "centuries", "as-long-as-us"])
function regexTrailerError(body) {
  const shape = "[formal: <latin> | substrate: mind|behavior|matter | horizon: a moment|hours|a life|generations|centuries|as-long-as-us | explicit: yes|no | epoch: 0.NN]"
  const m = DOOR_TRAILER.exec(body)
  if (!m) return `a definition ends with the Law 6 trailer: ${shape}`
  const [, formal, substrate, horizon, explicit, epoch] = m
  if (!formal) return "the Law 6 trailer's formal name is empty"
  if (!SUBSTRATES.has(substrate.toLowerCase())) return `Law 6 substrate is mind, behavior or matter — not "${substrate}"`
  if (!HORIZONS.has(horizon.toLowerCase())) return `Law 6 horizon is one of: ${[...HORIZONS].join(", ")} — not "${horizon}"`
  if (!/^(yes|no)$/i.test(explicit)) return `Law 6 explicit is yes or no — not "${explicit}"`
  if (!/^0\.\d\d$/.test(epoch)) return `Law 6 epoch is 0.NN — not "${epoch}"`
  return null
}

// ── bodies ──────────────────────────────────────────────────────────────────────────────────
// JavaScript's \s (ASCII and Unicode), and, rarely, characters near it that are not \s to
// JavaScript (U+180E, U+200B, U+0085, U+001C); letters whose case partner is an ASCII keyword letter only
// under Unicode folding (dotless i, dotted I, long s, Kelvin sign); astral and lone surrogates.
const SPACES = [" ", " ", " ", "\t", "\n", "\r", "\v", "\f", "\u00a0", "\u1680", "\u2000", "\u2007", "\u200a",
  "\u2028", "\u2029", "\u202f", "\u205f", "\u3000", "\ufeff"]
const NOT_SPACES = ["\u180e", "\u200b", "\u0085", "\u001c"]
const ODD = ["ı", "İ", "ſ", "\u212a", "K", "k", "é", "ß", "ﬁ", "𝐀", "\ud800", "\udc00"]
const KEYWORDS = ["formal", "substrate", "horizon", "explicit", "epoch"]
// per field, values the door accepts and values it refuses
const RIGHT = [["res publica", "Res", "a [b"], ["mind", "Matter", "BEHAVIOR"], ["a moment", "A Life", "hours", "as-long-as-us"],
  ["yes", "No"], ["0.42", "0.07"]]
const WRONG = [[""], ["language", "mind|behavior"], ["forever"], ["maybe", "ye\u017f"], ["1.00", "0.5", ".12"]]
const VALUES = ["res publica", "Res", "mind", "Matter", "BEHAVIOR", "language", "a moment", "A Life", "hours",
  "as-long-as-us", "yes", "No", "maybe", "yeſ", "0.42", "0.07", "1.00", "0.5", "e.g.: a; b", "not: c"]

function generator(seed, fieldCount = 5) {
  const rand = n => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n }
  const pick = list => list[rand(list.length)]
  const mixCase = word => [...word].map(c => (rand(3) === 0 ? c.toUpperCase() : c)).join("")
  const unfold = word => {
    const swap = { s: "ſ", i: "ı", I: "İ", S: "ſ" }
    const at = [...word].findIndex(c => swap[c])
    return at === -1 ? `${word}\u212a` : word.slice(0, at) + swap[word[at]] + word.slice(at + 1)
  }
  // at most two spaces at a time: the regex's time grows with the product of its fields' space
  // runs, and every body here is also put to the regex
  const ws = () => {
    let s = ""
    for (let i = [0, 0, 1, 1, 2][rand(5)]; i > 0; i--) s += rand(60) === 0 ? pick(NOT_SPACES) : pick(SPACES)
    return s
  }
  const atom = () => {
    const r = rand(20)
    if (r < 4) return "[]|:"[rand(4)]
    if (r < 7) return ws() || " "
    if (r < 9) return mixCase(pick(KEYWORDS))
    if (r < 10) return pick([...ODD, ...NOT_SPACES])
    if (r < 14) return "abcxyz019.-;"[rand(12)]
    return pick(VALUES)
  }
  const junk = max => { let s = ""; for (let i = rand(max); i > 0; i--) s += atom(); return s }
  // something shaped like a trailer: each separator, keyword and colon is sometimes wrong, and
  // each value is usually one the field takes (or nearly)
  const trailerish = noise => {
    const odds = n => rand(Math.max(2, Math.floor(n / noise))) === 0
    const fair = rand(2) === 0 // mostly values the door takes
    let s = odds(40) ? pick(["(", "", "[["]) : "["
    for (let f = 0; f < fieldCount; f++) {
      if (f > 0) s += odds(40) ? pick(["]", "", "||", ";"]) : "|"
      let key = odds(60) ? pick(KEYWORDS) : KEYWORDS[f]
      if (rand(3) === 0) key = mixCase(key)
      if (odds(60)) key = unfold(key)
      if (odds(80)) key = key.slice(0, -1)
      s += ws() + key + ws() + (odds(60) ? pick(["", ";", "|"]) : ":")
      const r = rand(10)
      const value = fair ? pick(rand(16) ? RIGHT[f] : WRONG[f])
        : r < 6 ? pick(rand(2) ? RIGHT[f] : WRONG[f]) : r < 8 ? pick(VALUES) : junk(4).replace(odds(20) ? /$^/ : /[|\]]/g, "x")
      s += ws() + value + ws()
    }
    if (odds(50)) s += "| extra: 1"
    return s + (odds(40) ? pick(["|", "", "]]", ")"]) : "]") + ws()
  }
  return () => {
    const noise = pick([1, 1, 2, 4, 8])
    let s = ""
    for (let parts = rand(3); parts > 0; parts--) s += rand(3) === 0 ? junk(10) : trailerish(noise)
    s += rand(8) === 0 ? junk(6) : trailerish(noise)
    if (rand(10) === 0) s += junk(3)
    return s + (rand(3) === 0 ? ws() : "")
  }
}

const VALID = "[formal: res | substrate: mind | horizon: hours | explicit: yes | epoch: 0.10]"
const TARGETED = [
  "", " ", "[", "]", "[]", "|", ":", "\u2028", VALID, ` ${VALID} `, `${VALID}\n\t\u3000\ufeff`, `${VALID} x`, `${VALID}.`,
  // several "[" starts: the leftmost that walks to the end is the match
  `[[[${VALID.slice(1)}`, `[ [${VALID.slice(1)}`, `[formal: x ${VALID}`, `[formal: x [formal: y | substrate: mind | horizon: hours | explicit: yes | epoch: 0.10]`,
  // a broken trailer before a valid one, and a valid one before text
  `[formal: a | substrate: b] ${VALID}`, `${VALID} [formal: a | substrate: b]`, `${VALID}]`, `${VALID}]]`, `${VALID}|`,
  `[formal: a | substrate: b | horizon: c | explicit: d | epoch: e|]`, `[formal: a | substrate: b | horizon: c | explicit: d | epoch: e`,
  // empty and space-only fields, no spaces at all, spaces everywhere the pattern allows them
  "[formal:|substrate:|horizon:|explicit:|epoch:]", "[formal: \u2028 |substrate:\t|horizon:\u00a0|explicit:\ufeff|epoch:\u3000]",
  "[formal:res|substrate:mind|horizon:hours|explicit:yes|epoch:0.10]",
  "[ \u2029FORMAL\u3000:\u00a0res publica\ufeff|\nSubStrate\t: MIND \r|\v hOrIzOn\f:a moment| EXPLICIT :No |Epoch :0.99\u205f]\u2028\u2029 ",
  // four fields, six fields, out of order, a keyword cut short or folded
  "[formal: res | substrate: mind | horizon: hours | explicit: yes]",
  "[formal: res | substrate: mind | horizon: hours | explicit: yes | epoch: 0.10 | extra: 1]",
  "[substrate: mind | formal: res | horizon: hours | explicit: yes | epoch: 0.10]",
  "[forma: res | substrate: mind | horizon: hours | explicit: yes | epoch: 0.10]",
  "[formal: res | ſubstrate: mind | horizon: hours | explicit: yes | epoch: 0.10]",
  "[formal: res | substrate: mind | horızon: hours | explicit: yes | epoch: 0.10]",
  "[formal: res | substrate: mind | horİzon: hours | explicit: yes | epoch: 0.10]",
  "[formal: res | substrate: mind | horizon: hours | explicit: yeſ | epoch: 0.10]",
  "[formal res | substrate: mind | horizon: hours | explicit: yes | epoch: 0.10]",
  "[formal:: res | substrate: mind | horizon: hours | explicit: yes | epoch: 0.10]",
  // characters that are not \s to JavaScript, around the keywords and in the fields
  "[\u200bformal: res | substrate: mind | horizon: hours | explicit: yes | epoch: 0.10]",
  "[formal\u180e: res | substrate: mind | horizon: hours | explicit: yes | epoch: 0.10]",
  "[formal: \u0085res\u0085 | substrate: \u001cmind | horizon: hours | explicit: yes | epoch: 0.10\u200b]",
  "[formal: 𝐀 \ud800 | substrate: mind | horizon: hours | explicit: yes | epoch: 0.10]",
  // brackets and colons inside fields
  "[formal: a [b: c | substrate: mind | horizon: hours | explicit: yes | epoch: 0.10]",
  "[formal: a: b | substrate: mind: x | horizon: hours | explicit: yes | epoch: 0.10: 0.11]",
]

// m.index and m[1..5] of the door's regex, in the finder's shape
const byRegex = body => {
  const m = DOOR_TRAILER.exec(body)
  return m ? { index: m.index, fields: m.slice(1) } : null
}

test("findDoorTrailer finds the door's trailer: same match, index and captures as its regex", () => {
  const stats = { bodies: 0, matched: 0, emptyField: 0, spacedField: 0, laterStart: 0, accepted: 0 }
  const branches = {}
  const next = generator(0x1a56)
  const bodies = [...TARGETED, ...Array.from({ length: 40000 }, next)]
  for (const body of bodies) {
    const expected = byRegex(body)
    assert.deepEqual(findDoorTrailer(body), expected, JSON.stringify(body))
    const said = regexTrailerError(body)
    assert.equal(trailerError(body), said, JSON.stringify(body))
    assert.equal(trailerOpenings(body), (body.match(OPENING) || []).length, JSON.stringify(body))
    const branch = said === null ? "accepted" : said.split(/ — | is | trailer[:']/)[0]
    branches[branch] = (branches[branch] ?? 0) + 1
    stats.bodies++
    if (!expected) continue
    stats.matched++
    if (expected.fields.includes("")) stats.emptyField++
    if (expected.fields.some(field => /\s/.test(field))) stats.spacedField++
    if (body.indexOf("[") < expected.index) stats.laterStart++
    if (said === null) stats.accepted++
  }
  // a real spread: matches and misses, empty fields, inner spaces, matches that are not the first "["
  assert(stats.matched > 4000 && stats.bodies - stats.matched > 20000, JSON.stringify(stats))
  assert(stats.emptyField > 500 && stats.spacedField > 500 && stats.laterStart > 500 && stats.accepted > 1000, JSON.stringify(stats))
  // and every answer trailerError gives, each many times
  assert.deepEqual(Object.keys(branches).sort(), ["Law 6 epoch", "Law 6 explicit", "Law 6 horizon", "Law 6 substrate",
    "a definition ends with the Law 6", "accepted", "the Law 6"], JSON.stringify(branches))
  assert(Object.values(branches).every(n => n > 200), JSON.stringify(branches))
})

// The app's trailerError(body, 4) on the four-field regex (src/core/definitions.ts): a body that ends with Amendment 16's
// five-field trailer is refused with the fix to drop its epoch, whatever its fields hold.
const SHAPE_A17 = "[formal: <latin> | substrate: mind|behavior|matter | horizon: a moment|hours|a life|generations|centuries|as-long-as-us | explicit: yes|no]"
function regexTrailerErrorA17(body) {
  const m = DOOR_TRAILER_A17.exec(body)
  if (!m) return DOOR_TRAILER.test(body) ? 'Law 6: the trailer no longer carries an epoch — drop "| epoch: 0.NN"' : `a definition ends with the Law 6 trailer: ${SHAPE_A17}`
  const [, formal, substrate, horizon, explicit] = m
  if (!formal) return "the Law 6 trailer's formal name is empty"
  if (!SUBSTRATES.has(substrate.toLowerCase())) return `Law 6 substrate is mind, behavior or matter — not "${substrate}"`
  if (!HORIZONS.has(horizon.toLowerCase())) return `Law 6 horizon is one of: ${[...HORIZONS].join(", ")} — not "${horizon}"`
  if (!/^(yes|no)$/i.test(explicit)) return `Law 6 explicit is yes or no — not "${explicit}"`
  return null
}
const VALID_A17 = "[formal: res | substrate: mind | horizon: hours | explicit: yes]"
const TARGETED_A17 = [
  VALID_A17, ` ${VALID_A17}\n`, `${VALID_A17} x`, `[formal: x ${VALID_A17}`, `[formal: a | substrate: b] ${VALID_A17}`, `${VALID_A17}]`,
  "[formal:|substrate:|horizon:|explicit:]", "[ FORMAL :res|SubStrate:MIND|hOrIzOn:a moment|EXPLICIT:No\u205f]\u2028 ",
  "[formal: res | substrate: mind | horizon: hours | explicit: yes | epoch: 0.10]", "[formal: res | substrate: mind | horizon: hours]",
  "[formal: res | substrate: mind | horizon: hours | explicit: yeſ]", "[formal: res | substrate: mind | horızon: hours | explicit: yes]",
  "[formal: res | substrate: mind | horizon: hours | epoch: 0.10]", "[formal: a [b: c | substrate: mind | horizon: hours | explicit: no]",
]

test("findDoorTrailer(body, 4) finds Amendment 17's trailer: same match, index and captures as its regex", () => {
  const stats = { bodies: 0, matched: 0, accepted: 0, epochDropped: 0, laterStart: 0 }
  const next4 = generator(0x4f1e, 4)
  const next5 = generator(0x5f1e)
  const bodies = [...TARGETED, ...TARGETED_A17, ...Array.from({ length: 30000 }, next4), ...Array.from({ length: 10000 }, next5)]
  for (const body of bodies) {
    const m = DOOR_TRAILER_A17.exec(body)
    const expected = m ? { index: m.index, fields: m.slice(1) } : null
    assert.deepEqual(findDoorTrailer(body, 4), expected, JSON.stringify(body))
    const said = regexTrailerErrorA17(body)
    assert.equal(trailerError(body, 4), said, JSON.stringify(body))
    stats.bodies++
    if (said?.startsWith("Law 6: the trailer no longer carries an epoch")) stats.epochDropped++
    if (!expected) continue
    stats.matched++
    if (said === null) stats.accepted++
    if (body.indexOf("[") < expected.index) stats.laterStart++
  }
  assert(stats.matched > 4000 && stats.accepted > 1000 && stats.epochDropped > 500 && stats.laterStart > 500, JSON.stringify(stats))
  // the five-field reading is untouched by the four-field one: never both on one body
  for (const body of bodies) assert.ok(!(findDoorTrailer(body) && findDoorTrailer(body, 4)), JSON.stringify(body))
})

test("trailerTailIndex finds where the clause goes: the index of the looser pattern's match", () => {
  let matched = 0
  const next = generator(0x7a11)
  for (const body of [...TARGETED, ...Array.from({ length: 40000 }, next),
    "[formal: x]", "]", "[formal:]", "[ formal :]  ", "[formal: x] [formal: y]", "[formal: [formal: x]", "a] [formal: x]",
    "[formal: x] ]", "[FORMAL: x\n]\n", "[ſormal: x]", "[formal x]", "[\u200bformal: x]"]) {
    const m = TRAILER_TAIL.exec(body)
    assert.equal(trailerTailIndex(body), m ? m.index : -1, JSON.stringify(body))
    if (m) matched++
  }
  assert(matched > 4000, `${matched} matches`)
})

test("the finder and the opening count read every JavaScript space as the regexes do, one character at a time", () => {
  for (let code = 0; code < 0x10000; code++) {
    const c = String.fromCharCode(code)
    for (const after of ["", c]) {
      const body = `[formal:${c}res${c}|${c}substrate${c}:mind|horizon:hours|explicit:yes|epoch:0.10]${after}`
      assert.deepEqual(findDoorTrailer(body), byRegex(body), `U+${code.toString(16)}`)
      const opened = `[${c}formal${c}:x] [${c}FORMAL${c}:${after}`
      assert.equal(trailerOpenings(opened), (opened.match(OPENING) || []).length, `U+${code.toString(16)}`)
      const tail = `[${c}formal${c}:x]${after}`
      assert.equal(trailerTailIndex(tail), TRAILER_TAIL.exec(tail)?.index ?? -1, `U+${code.toString(16)}`)
    }
  }
})

test("the keywords match in ASCII case only, as /i without u does", () => {
  // every code unit whose case mapping touches a keyword letter, and the usual suspects besides
  const letters = new Set(KEYWORDS.join(""))
  const related = c => [c.toLowerCase(), c.toUpperCase(), c.toUpperCase().toLowerCase(), c.toLowerCase().toUpperCase()]
    .some(x => letters.has(x) || letters.has(x.toLowerCase()))
  const suspects = []
  for (let code = 0; code < 0x10000; code++) if (related(String.fromCharCode(code))) suspects.push(String.fromCharCode(code))
  suspects.push(...ODD)
  assert(suspects.includes("ſ") && suspects.includes("ı") && suspects.includes("E"), suspects.join(""))
  for (const c of suspects) {
    for (const word of KEYWORDS) {
      for (let at = 0; at < word.length; at++) {
        const fields = KEYWORDS.map(k => (k === word ? k.slice(0, at) + c + k.slice(at + 1) : k))
        const body = `[${fields.map(k => `${k}: x`).join(" | ")}]`
        assert.deepEqual(findDoorTrailer(body), byRegex(body), `${word} with U+${c.charCodeAt(0).toString(16)} at ${at}`)
      }
    }
  }
})

// ── time ────────────────────────────────────────────────────────────────────────────────────
// Each shape is a function of the body's length: at a few dozen characters the regex still
// answers quickly and the finder must agree with it; at the route's 8,000 every check must answer
// in well under 50 ms.
const LIMIT = 8000
const fill = (size, head, unit, tail = "") => {
  const room = Math.max(0, size - head.length - tail.length)
  return head + unit.repeat(Math.ceil(room / unit.length)).slice(0, room) + tail
}
const S16 = " ".repeat(16)
const spaceFields = size => {
  const each = " ".repeat(Math.max(0, Math.floor((size - 46) / 5)))
  return `[formal:${each}|substrate:${each}|horizon:${each}|explicit:${each}|epoch:${each}]`
}
const PATHOLOGICAL = {
  "spaces after substrate:": size => fill(size, "[formal: a | substrate: ", " "),
  "spaces after epoch:": size => fill(size, "[formal: a | substrate: b | horizon: c | explicit: d | epoch: ", " "),
  "Unicode spaces after formal:": size => fill(size, "[formal:", "\u2028\u00a0\u3000\ufeff\t"),
  "runs of 16 spaces between the parts": size => fill(size, "", `[formal:${S16}a${S16}|${S16}substrate:${S16}b${S16}|${S16}horizon:${S16}`),
  "runs of 16 spaces around every part, no end": size => fill(size, "", `[${S16}formal${S16}:${S16}|${S16}substrate${S16}:${S16}|${S16}horizon${S16}:${S16}|${S16}explicit${S16}:${S16}|${S16}epoch${S16}:${S16}`),
  "a trailer of space-only fields": spaceFields,
  "a trailer of space-only fields, then a letter": size => `${spaceFields(size - 1)}x`,
  "a trailer followed by spaces and a letter": size => fill(size, VALID, " ", "x"),
  "broken trailers before a valid one": size => fill(size, "", "[formal: a | substrate: b | horizon: c ", VALID),
  "valid trailers, each followed by text": size => fill(size, "", `${VALID} x `),
  "only [": size => "[".repeat(size),
  "only [formal:": size => fill(size, "", "[formal:"),
  "[formal: then spaces then ]": size => fill(size, "[formal:", " ", "]"),
  "[formal:] then spaces and text": size => fill(size, "", "[formal:]   ", "x"),
  "only |": size => "|".repeat(size),
  "only ]": size => "]".repeat(size),
  "only spaces": size => " ".repeat(size),
  "spaces then ]": size => fill(size, "", " ", "]"),
}

test("on the shapes that froze the regex, the finder still gives the regex's answer", () => {
  for (const [shape, make] of Object.entries(PATHOLOGICAL)) {
    for (const size of [1, 20, 40, 60]) { // the space-only trailer and a letter: 2.6 s at 90
      const body = make(size)
      assert.deepEqual(findDoorTrailer(body), byRegex(body), `${shape} at ${size}: ${JSON.stringify(body)}`)
      assert.equal(trailerError(body), regexTrailerError(body), `${shape} at ${size}`)
      assert.equal(trailerOpenings(body), (body.match(OPENING) || []).length, `${shape} at ${size}`)
      assert.equal(trailerTailIndex(body), TRAILER_TAIL.exec(body)?.index ?? -1, `${shape} at ${size}`)
    }
  }
})

function slowest(fn, body) {
  fn(body) // warm
  let worst = 0
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now()
    fn(body)
    worst = Math.max(worst, performance.now() - t0)
  }
  return worst
}

test("every finder and door check stays linear on those shapes at the 8,000-character bound", () => {
  const law6b = { law6b: true }
  const checks = {
    findDoorTrailer, trailerError, trailerOpenings, definitionDoorError, successorDoorError,
    // Amendment 17's four-field trailer (Part G item 5)
    findDoorTrailerA17: body => findDoorTrailer(body, 4), trailerErrorA17: body => trailerError(body, 4),
    // Law 6b (Amendment 17 draft): the clause's writer and finder, and the door checks with it on
    trailerTailIndex, examplesError,
    definitionDoorErrorLaw6b: body => definitionDoorError(body, law6b),
    successorDoorErrorLaw6b: body => successorDoorError(body, law6b),
    withTypeSpecimens: body => withTypeSpecimens(body, ["Kratt MK-2", "Hohner pipe"], ["a tuning fork"]),
  }
  for (const [shape, make] of Object.entries(PATHOLOGICAL)) {
    const body = make(LIMIT)
    assert(body.length > LIMIT - 50 && body.length <= LIMIT, `${shape}: ${body.length}`)
    for (const [name, fn] of Object.entries(checks)) {
      const ms = slowest(fn, body)
      assert(ms < 50, `${name} on "${shape}" took ${ms.toFixed(1)} ms`)
    }
  }
  assert.deepEqual(findDoorTrailer(PATHOLOGICAL["a trailer of space-only fields"](LIMIT)), { index: 0, fields: ["", "", "", "", ""] })
  assert.equal(findDoorTrailer(PATHOLOGICAL["a trailer of space-only fields, then a letter"](LIMIT)), null)
  assert.equal(trailerTailIndex(PATHOLOGICAL["[formal: then spaces then ]"](LIMIT)), 0)
})

test("a body far past the bound is still read in linear time", () => {
  assert(slowest(findDoorTrailer, PATHOLOGICAL["spaces after substrate:"](200000)) < 200)
  assert(slowest(findDoorTrailer, PATHOLOGICAL["runs of 16 spaces around every part, no end"](200000)) < 200)
  assert(slowest(trailerOpenings, PATHOLOGICAL["only [formal:"](200000)) < 200)
  assert(slowest(trailerTailIndex, `${PATHOLOGICAL["only [formal:"](200000)}]`) < 200)
})
