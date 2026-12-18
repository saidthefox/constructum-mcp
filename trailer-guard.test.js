// Release 47's app guard, mirrored before anything is sent (ported 2026-10-15 from the Amendment 17
// draft, systema-mcp-a17 988870e): one trailer opening per definition, and a formal name of at most
// 200 characters. Messages are the app's, word for word.
const test = require("node:test")
const assert = require("node:assert/strict")
const { definitionDoorError, successorDoorError, trailerOpenings, TRAILER_FORMAL_MAX } = require("./protocol")

const trailer = formal => `[formal: ${formal} | substrate: matter | horizon: a life | explicit: yes | epoch: 0.20]`
const carve = "A garment carved by its pattern and seams."

test("one trailer opening per definition", () => {
  const twice = `${carve} Quoting ${trailer("vestis")} as an example. ${trailer("bracae")}`
  assert.equal(trailerOpenings(twice), 2)
  assert.equal(definitionDoorError(twice),
    'one Law 6 trailer per definition, at its end — this text opens a trailer ("[formal:") 2 times; quote any other trailer without its "[formal:" opening')
  assert.equal(successorDoorError(twice),
    'REPLACE successor refused: one Law 6 trailer per definition, at its end — this text opens a trailer ("[formal:") 2 times; quote any other trailer without its "[formal:" opening')
  // an opening only counts as "[" + spaces + formal (any ASCII case) + spaces + ":"
  assert.equal(trailerOpenings(`${carve} [formalities] [ FORMAL : x ${trailer("bracae")}`), 2)
  assert.equal(trailerOpenings(`${carve} [formalities] ${trailer("bracae")}`), 1)
})

test("a formal name of at most 200 characters", () => {
  assert.equal(TRAILER_FORMAL_MAX, 200)
  assert.equal(definitionDoorError(`${carve} ${trailer("a".repeat(200))}`), null)
  assert.equal(definitionDoorError(`${carve} ${trailer("a".repeat(201))}`),
    "the Law 6 trailer's formal name is 201 characters; the limit is 200 — a formal name is a name, not a description")
  assert.equal(successorDoorError(`${carve} ${trailer("a" + " ".repeat(300) + "b")}`),
    "REPLACE successor refused: the Law 6 trailer's formal name is 302 characters; the limit is 200 — a formal name is a name, not a description")
})

test("the door's own trailer refusal still comes first", () => {
  assert.match(definitionDoorError(`${carve} [formal: x | substrate: wood | horizon: a life | explicit: yes | epoch: 0.20]`),
    /^Law 6 substrate is mind, behavior or matter/)
})
