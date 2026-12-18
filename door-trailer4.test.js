// Amendment 17's door on a definition body (Part G item 5, then Law 6b), held to the A17 core's own answers.
// testdata/trailer4_vectors.json and testdata/trailer_vectors.json are byte copies of the toolbox's
// (shared/systema-tools/testdata, amendment-17-r2 fc9e364), pinned by sha256 here. make_trailer4_vectors.mjs wrote
// the first from the A17 app's core itself (src/core/definitions.ts findTrailerA17, trailerError(body, 4),
// examplesError(body, 4); src/core/reducer.ts definitionBodyError; src/core/ladder.ts replaceSpecDoorError with
// amendment17), over the second's bodies (by index), the same bodies with their epoch field taken out, and bodies of
// the amendment's own shape; re-run on systema-constructum-a17 7780af0 it writes the same bytes. 2026-10-24: re-run on
// the Amendment 18 app (d804f1e, whose reducer.ts, ladder.ts and dials.ts changed), it writes every message and row
// the same and only the header's commit and file digests anew. 2026-12-13: re-run on the application of the release
// that carries Amendment 20's stamp and the Amendment 19 raid rule, asleep (e7763d7, whose ladder.ts and dials.ts
// changed), it again writes every message and row the same and only the header anew; this copy carries that header,
// the toolbox's still 27ad42f's. Each row is
// [source, start, fields, trailer, examples, definitions, successor]; the generator's header says what each holds.
// make_trailer_vectors.mjs wrote the second from the door's Amendment 16 expression: switched off, the door is
// release 50's on the same bodies. Kept in its own file, as door-trailer.test.js and correction-vectors.test.js are.
const assert = require("node:assert/strict")
const { createHash } = require("node:crypto")
const { existsSync, readFileSync } = require("node:fs")
const path = require("node:path")
const test = require("node:test")
const { TRAILER_FORMAL_MAX, definitionDoorError, findDoorTrailer, formalTooLong, successorDoorError, trailerError, examplesError } = require("./protocol")

const sha = bytes => createHash("sha256").update(bytes).digest("hex")
const read = name => readFileSync(path.join(__dirname, "testdata", name))
const TRAILER4_BYTES = read("trailer4_vectors.json")
const TRAILER_BYTES = read("trailer_vectors.json")
const trailer4 = JSON.parse(TRAILER4_BYTES.toString("utf8"))
const trailer5 = JSON.parse(TRAILER_BYTES.toString("utf8"))
const BODIES = trailer5.vectors.map(v => v[0])
const law6b = { law6b: true }

const wrapSuccessor = why => `REPLACE successor refused: ${why} (Amendment 17) — a successor passes the same door as any filing (Amendment 16, Part D)`
/** Each row as the A17 core said it: the body, where its trailer opens (code points) with its fields, and the words. */
function* answers() {
  const m = trailer4.messages
  for (const [source, start, fields, trailer, examples, definitions, successor] of trailer4.vectors) {
    const body = source[0] === "t" ? BODIES[source[1]] : source[1]
    const trailerSaid = trailer === 0 ? m.noTrailer : trailer === 1 ? m.epochDropped : trailer
    const examplesSaid = examples === 0 ? m.noTrailerForClause : examples === 1 ? m.noClause : examples
    yield {
      body, start, fields, trailerSaid, examplesSaid,
      definitions: definitions === 1 ? `${trailerSaid} (Amendment 17)` : definitions === 2 ? `${examplesSaid} (Amendment 17)` : definitions,
      successor: successor === 1 ? wrapSuccessor(trailerSaid) : successor === 2 ? wrapSuccessor(examplesSaid) : successor,
    }
  }
}

test("the four-field vectors are the A17 core's, over the five-field vectors' bodies, byte for byte", () => {
  assert.equal(sha(TRAILER4_BYTES), "8a74c72cca4b1705153a6c25d13f43aee778d9201d9e3b8d813436e9c8a41845")
  assert.equal(sha(TRAILER_BYTES), "4f625fdfb8b3f94cccef5e0424d54f605598be00fab4ecd82a42cc95d599995a")
  assert.equal(trailer4.trailerVectorsSha256, sha(TRAILER_BYTES))
  assert.equal(trailer4.generator, "make_trailer4_vectors.mjs")
  assert.equal(trailer5.generator, "make_trailer_vectors.mjs")
  assert.match(trailer4.app.commit, /^[0-9a-f]{40}$/)
  assert.deepEqual(Object.keys(trailer4.app.files).sort(),
    ["src/core/definitions.ts", "src/core/dials.ts", "src/core/ladder.ts", "src/core/limits.ts", "src/core/reducer.ts"])
  // the words the rows stand for are the adapter's
  assert.equal(trailer4.messages.noTrailer, trailerError("", 4))
  assert.equal(trailer4.messages.epochDropped, trailerError("[formal: a | substrate: b | horizon: c | explicit: d | epoch: e]", 4))
  assert.equal(trailer4.messages.noTrailerForClause, examplesError("", 4))
  assert.equal(trailer4.messages.noClause, examplesError("[formal: res | substrate: mind | horizon: hours | explicit: yes]", 4))
  assert.equal(trailer5.noTrailer, trailerError(""))
})

test("the vectors still speak for the application checkout's core", t => {
  const app = process.env.SYSTEMA_APP_DIR
  if (!app || !existsSync(path.join(app, "src/core/definitions.ts"))) {
    t.skip("SYSTEMA_APP_DIR is not set to an application checkout")
    return
  }
  for (const [rel, digest] of Object.entries(trailer4.app.files)) {
    assert.equal(sha(readFileSync(path.join(app, rel))), digest, `${rel} has changed since the vectors were written: re-run make_trailer4_vectors.mjs`)
  }
})

// The lead's decision (2026-10-17): the app's guard bounds the formal name in four-field mode too, after the core's
// trailer check and before its examples clause, in the guard's words. The core never had the bound, so where its
// trailer passes and the formal runs past 200 characters the route answers the guard's refusal, not the core's.
const pastTheBound = row => row.trailerSaid === null && row.fields !== null && row.fields[0].length > TRAILER_FORMAL_MAX
const coreClauseAnswer = (said, row, wrap) => said === null || said === wrap(row.examplesSaid)

test("switched on, the four-field trailer and the A17 door answer every body as the A17 core did", () => {
  const counts = { rows: 0, found: 0, passes: 0, epoch: 0, blank: 0, doorPasses: 0, clause: 0, words: 0, bound: 0 }
  for (const row of answers()) {
    const { body } = row
    const at = JSON.stringify(body)
    const found = findDoorTrailer(body, 4)
    assert.deepEqual(found && [...body.slice(0, found.index)].length, row.start, at)
    assert.deepEqual(found && found.fields, row.fields, at)
    assert.equal(trailerError(body, 4), row.trailerSaid, at)
    assert.equal(examplesError(body, 4), row.examplesSaid, at)
    assert.equal(examplesError(body), row.examplesSaid, at)
    // the core's answer, or the guard's bound where the core reached the clause with a formal past it
    const bound = pastTheBound(row)
    if (row.definitions === "BLANK") {
      // the route's own refusal of a body of spaces alone: file_entry and file_definition leave it to the route
      assert.equal(body.trim(), "", at)
      counts.blank++
    } else {
      const guarded = bound && coreClauseAnswer(row.definitions, row, why => `${why} (Amendment 17)`)
      assert.equal(definitionDoorError(body, law6b), guarded ? formalTooLong(row.fields[0].length) : row.definitions, at)
    }
    const guarded = bound && coreClauseAnswer(row.successor, row, wrapSuccessor)
    assert.equal(successorDoorError(body, law6b), guarded ? `REPLACE successor refused: ${formalTooLong(row.fields[0].length)}` : row.successor, at)
    counts.bound += guarded
    counts.rows++
    counts.found += found !== null
    counts.passes += row.trailerSaid === null
    counts.epoch += row.trailerSaid === trailer4.messages.epochDropped
    counts.doorPasses += row.definitions === null
    counts.clause += row.trailerSaid === null && row.examplesSaid !== null
    counts.words += typeof row.definitions === "string" && row.definitions !== "BLANK" && !row.definitions.endsWith("(Amendment 17)")
  }
  // a real spread: every outcome the door has, and the generator's own counts; five bodies meet the bound
  assert.deepEqual(counts, { rows: 6827, found: 858, passes: 439, epoch: 847, blank: 41, doorPasses: 15, clause: 424, words: 5, bound: 5 })
})

test("switched on, the definitions door reads the body trimmed and bounds it as sent; a successor is read as sent", () => {
  const VALID = "[formal: res | substrate: mind | horizon: hours | explicit: yes]"
  const body = `A pitch pipe sounds reference pitches. e.g.: Kratt MK-2; Hohner pipe ${VALID}`
  assert.equal(definitionDoorError(`  ${body}\n\n﻿`, law6b), null)
  assert.equal(successorDoorError(`  ${body}\n\n﻿`, law6b), null)
  // the length bound counts what is sent, the trim does not save a body past it
  const long = `${body}${" ".repeat(8001 - body.length)}`
  assert.equal(definitionDoorError(long, law6b), `body is 8001 characters; the limit is 8000. Say it shorter — the record keeps what you file, exactly as you file it.`)
  assert.match(successorDoorError(long, { ...law6b, field: "definitionBody" }), /^REPLACE successor refused: definitionBody is 8001 characters; the limit is 8000\. /)
})

test("switched off, the definitions door answers the same bodies as release 50's", () => {
  let checked = 0
  for (const [body, , , said, , route] of trailer5.vectors) {
    if (route === "BLANK") continue
    const trailerSaid = said === 0 ? trailer5.noTrailer : said
    const expected = route === 1 ? `${trailerSaid} (Law 6, Amendment 16)` : route
    assert.equal(definitionDoorError(body), expected, JSON.stringify(body))
    assert.equal(definitionDoorError(body, { law6b: false }), expected, JSON.stringify(body))
    checked++
  }
  assert.equal(checked, trailer5.vectors.length - 40)
})
