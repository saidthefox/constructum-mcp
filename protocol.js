const { createHash, createHmac } = require("node:crypto")

const QUEUE_BUCKETS = ["entries", "edges", "labels", "definitions", "contested"]

// ── Amendment 17's texts, from the canon (switch on) ─────────────────────────────────────────
// The texts this adapter shows identically with every other Amendment 17 surface, copied from the surface canon
// (systema-amendment-17-surface-canon, version 2026-10-17.3; its copy is testdata/a17-canon.json, which the image
// leaves out), each under the canon's own path: Law 18b's three lists and 18b-iv word for word (Law 18b-v), the
// STRIKE prefix's words and refusals, what the trailer's fields mean (Part H), the examples clause's rule (Law 6b),
// the one filing (Law 5), the label's tongue (Law 39), the scope's one wording (Law 3c) and the lead's formal bound.
// Inline, so the image's files stay release 50's roster; canon.test.js holds each to the canon, and a change to the
// canon replaces them in the same pass as every other copy. Only the switch on shows them.
const A17_CANON = Object.freeze({
  "law18b.lists.filing.block.text": "(18b-i) A filing: an entry and its definition. An ADVANCE on a filing says that all of these hold:\n1. Made: the scope says why humans made it; a category label is not a reason (Laws 1–3c).\n2. Referent: the declared referent is true, and the carving fits it — THING the made thing; CONCEPT the map, not the territory; WORD the word itself, its coinage, borrowing, drift (Laws 2a, 3b, 39a).\n3. Name: a noun naming the construct; in an authored world, the construct, not what it depicts (Law 3); not held, or a real declared collision (Laws 12, 12-ii, 13, 39).\n4. Not a duplicate of an accepted entry (Law 12).\n5. Carving: what it is, its parameters, how it persists; one sense only (Laws 4, 11d, 12's equivocation condition); correct — formulas consistent with themselves, anything cited real.\n6. Trailer: each field answers the question Law 6 gives it; no placeholder, rote value, or name restated (Law 6).\n7. Examples: real instances; near-misses close but outside; a missing near-miss is not a defect (Law 6b).\nA judge tests the items a filing carries: 1 to 4 are an entry's and 5 to 7 a definition's; a new entry's one filing (Law 5) carries both, and is judged on all seven. An entry and its first definition filed as two acts before Amendment 17 are each judged on its own items, read beside the other. A definition filed later for an entry that stands, a repair (Law 5), is judged on 5 to 7, read against the entry it carves. On a contest screen (Laws 30, 31) the list tests a REPLACE successor as a filing of what it carries: a drafted entry on all seven, its declared referent read on item 2 as a filing's is (Law 30), a corrected definition on 5 to 7, an edge on 18b-ii; and it tests a CORRECT's value on the item of the part it corrects, read with the rest of the act as it stands: a scope on item 1, a referent on item 2, a trailer field on item 6, the examples on item 7 (Law 30). Whether the target is wrong is the contest's own question, and contest screens keep their own procedure (Law 31).\nWhat strikes. A failure of any of items 1 to 5 strikes the whole filing. Under items 6 and 7, a blank, a placeholder or a rote value strikes it too, and so does a `formal` that restates the English name. A value that is arguable — `horizon: generations` where `centuries` could be argued, an example that is real but a weak member — does not strike on its own: the judge says so in the reasoning, and it is left to be corrected later by a CORRECT contest, once the act stands, on a definition filed after Amendment 17 (Law 30). An example that is not real or falls plainly outside its own definition's carve, or a near-miss plainly inside it, is not arguable: the definition cites what is not real, or does not carve where it says, and fails item 5. A STRIKE for it names both: `[5 carving; 7 examples]`.\nNot reasons to strike: being specific — a product or a named work is fileable (Law 3a); a missing near-miss (Law 6b). A filing that is not a claim at all — boilerplate, test text, a definition that defines itself — takes the INCOHERENT flag, not STRIKE (Law 36).",
  "law18b.lists.edge.block.text": "(18b-ii) An edge. Written from existing law: this list adds no test. An ADVANCE on an edge says that all of these hold:\n1. Type: the type is the relation the note argues — DERIVED_FROM, Y existed first and fed into X (Law 7); DEPENDS_ON, X needs Y to operate now (Laws 8, 8a); SERVES, X is built or maintained for the sake of Y (Law 8d); INSTANCE_OF, X is a specific kind of Y (Laws 9, 11); CONTAINS, Y is literally a part inside X (Law 10); NAME_COLLISION_WITH, one word on two distinct constructs that both stand, and SAME_CONSTRUCT_AS, one construct all along (Law 13-ii). Identity is not dependency, and purpose is not dependency (Law 8c).\n2. Direction: it runs the way its type points — the later to what it came from, the dependent to what it needs, the servant to its master, the specific to the general, the whole to its part (Laws 7–10); if X produces Y, the edge runs the other way or is INSTANCE_OF (Law 8a).\n3. Test: the note states the test its type asks, and the result (Section III) — which existed first (Law 7); remove Y now: does X stop operating, or merely stop being sayable (Laws 8, 8b); for whose sake, by design or sustained practice, not incidental benefit (Law 8d); would a competent speaker call X \"a Y\" (Law 9a). A note that argues by chronology argues DERIVED_FROM, and one that admits X works without Y files no edge (Law 8a); \"constitutive\" is a verdict, not an argument (Law 8b).\n4. Object level: it relates what the two entries pick out, never their shared condition of being concepts — needing language, cognition or memory to be said files nothing (Law 2b), and between maps of natural things the note argues the history and operation of the concepts, not the causality of what they map (Law 2a); a topic is not an instance of its discipline, nor a thing of its own property (Law 9a).\n5. Sense: it uses each endpoint as its accepted definition carves it, and where it leans on a particular sense the note pins it; the judge judges the pinned sense (Law 11d).\nA failure of any item strikes the edge: a note that does not state the test its type asks, and the result, fails item 3, though the edge be true (Section III).\nNot reasons to strike: a near-universal target — a true edge to it is never barred, and only pays less (Law 11c); a leap past a rung not yet built — a leap is legal until the ladder exists (Law 11e); another sense of an endpoint's word than the one the note pins, which answers a different question, and a dispute over which sense the entry itself should carry, which is a definition contest (Law 11d); on a collision edge, kinship between the two senses, which is its own DERIVED_FROM (Law 13-iii). An edge that is not a claim at all — an edge between a thing and nothing, a boilerplate note — takes the INCOHERENT flag, not STRIKE (Law 36).",
  "law18b.lists.label.block.text": "(18b-iii) A label. Written from existing law: this list adds no test. An ADVANCE on a label says that both of these hold:\n1. Word: the word, in the tongue the label declares, names the concept it binds — one word, one tongue, one concept (Law 39).\n2. Collision: a held word is claimed only by a petition that states the proposed sense and a concrete distinction from the holder, after inspecting it; the judge reads the two side by side, and one verdict seats the binding with its collision edge or rejects both (Laws 13-i, 39, 39a).\nA failure of either strikes the label.\nNot reasons to strike: that the word already names another concept, when the petition is real — one word may name many concepts (Law 39); kinship between the two senses, which is its own DERIVED_FROM (Law 13-iii). A label that is not a claim at all — a word that names nothing, test text — takes the INCOHERENT flag, not STRIKE (Laws 36, 39).",
  "law18b.strike.law.text": "(18b-iv) A STRIKE names what failed. A STRIKE names, at the head of its reasoning, the number of each item it finds failed on its act's list, each with a word: `[5 carving]`, `[3 name; 4 duplicate]`, `[2 direction]`. Every surface that takes a judgment asks for them, as it asks for the reasoning; the door does not yet require them, and a STRIKE that names none counts as any other.",
  "law18b.strike.pattern.text": "^\\[(?:\\d+ [a-z]+(?: [a-z]+)*(?:: [a-z]+)?)(?:; \\d+ [a-z]+(?: [a-z]+)*(?:: [a-z]+)?)*\\]",
  "law18b.strike.words": Object.freeze({ filing: Object.freeze({ "1": "made", "2": "referent", "3": "name", "4": "duplicate", "5": "carving", "6": "trailer", "7": "examples" }), edge: Object.freeze({ "1": "type", "2": "direction", "3": "test", "4": "object level", "5": "sense" }), label: Object.freeze({ "1": "word", "2": "collision" }) }),
  "law18b.strike.trailerFields": Object.freeze(["formal", "substrate", "horizon", "explicit"]),
  "law18b.strike.refusals.missing.text": "a STRIKE names, at the head of its reasoning, the number of each item it finds failed on its act's list, each with a word: [5 carving], [3 name; 4 duplicate], [2 direction] (Law 18b-iv)",
  "law18b.strike.refusals.notOnList.text": "item {n} is not on the {kind} list (Law 18b-{roman}): its items are 1 to {last}",
  "law18b.strike.refusals.wrongWord.text": "item {n} of the {kind} list is written [{n} {word}] (Law 18b-iv)",
  "trailer.shape.text": "[formal: <latin> | substrate: mind|behavior|matter | horizon: a moment|hours|a life|generations|centuries|as-long-as-us | explicit: yes|no]",
  "trailer.forFilers.text": "Each field asks one thing of the construct. `formal` is a Latin or Latinate name for it, as a naturalist names a species — never its English name restated. `substrate` is what it is kept in: `mind`, ideas, rules, words and measures held in heads and texts; `behavior`, what people do, a practice or an institution in action; `matter`, a physical made thing. `horizon` is how long the construct itself lasts as a made thing, not how long one use of it takes. `explicit` asks whether the construct is explicit about itself — whether it is what it says it is: `no` if it is built to seem other than what it is, so that what it presents and how it works come apart (a decoy, a placebo, a shell company, a euphemism); otherwise `yes`.",
  "examplesClause.rule.text": "Every definition carries, immediately before its Law 6 trailer, an examples clause: `e.g.: <example>; <example>[; ...] [| not: <near-miss>[; ...]]`. It names two to six examples, each a real, specific instance of what the definition carves: a particular thing, product, work, standard, implementation, practice or documented use — not a restatement of the definition, not the entry's own name or a synonym of it, not a placeholder, and not a subtype coined for the occasion. After `| not:` a filer may name one to three things close to the carve that the definition excludes. A definition without them lacks nothing.",
  "oneFiling.law.oneFiling.text": "A new entry is filed with its first definition as one filing: one command, one filing slot, one in-flight place (Law 28), one market and one verdict, judged on all seven items of Law 18b-i.",
  "oneFiling.calls.mcp.fileDefinition.text": "file_definition is a repair: it carves an accepted entry that has no live definition, or gives an entry filed before Amendment 17, still provisional and uncarved, its first definition",
  "oneFiling.budget.need.text": "an entry and its first definition are one filing: one slot and one in-flight place (Laws 5, 28)",
  "oneFiling.budget.petition.text": ", and a collision petition's derived edge holds a second place",
  "labels.field.text": "required: the label's tongue, written as a language code: the primary language subtag of BCP 47, as the IANA Language Subtag Registry lists it (`en`, `la`, `haw`); a tag with a region or a script (`pt-BR`, `zh-Hant`) is refused with its fix: the language alone, `pt` (Law 39)",
  "labels.refusals.cases.0.text": "a separately filed label declares its tongue (Law 39): give the label's language code, e.g. `en` (Amendment 17)",
  "labels.flagDraft.text": "A provisional label may be flagged INCOHERENT like any other act: a word that names nothing, or test text, is not a claim.",
  "labels.canonicalName.text": "The canonical name, which rides with its entry, declares no tongue and is shown with none.",
  "scope.oneWording.text": "one sentence: why people made it, not a category.",
  "leadDecisions.formalBound.text": "the Law 6 trailer's formal name is {n} characters; the limit is 200 — a formal name is a name, not a description",
})

const childCommandId = (parent, purpose) => parent
  ? `mcp:${createHash("sha256").update(`${parent}\0${purpose}`).digest("hex")}`
  : undefined

/** JSON with object keys sorted at every depth, so one intent always serializes to one string. */
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(item => canonicalJson(item === undefined ? null : item)).join(",")}]`
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().filter(key => value[key] !== undefined)
      .map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`
  }
  return JSON.stringify(value)
}

// Arguments that are not part of what the caller asked the record to do.
const NON_INTENT_ARGS = new Set(["idempotencyKey", "me"])

/**
 * The command id for a write whose caller supplied none (2026-10-12). Protocol v2 refuses a
 * keyless write, and MCP callers left the optional-looking field out: 65 MCP writes failed that
 * way in 10-07..10-11, 52 of them judgments, and runs of refused calls trip the Hermes breaker.
 * The toolbox already derives its key from the complete intent; this is the same idea. Two
 * differences, both because the id lands in the public record as the command's id:
 * - it is an HMAC under the caller's own credential, so it names neither the credential nor the
 *   intent. A bare hash of actor + vote + a short or templated reasoning could be tried against
 *   both sides of a sealed judgment (Law 18a), and the side is what sealing hides;
 * - `context` carries what the arguments cannot, such as the sealed round a judgment commits in.
 * A repeat by the same credential reuses the key, so it is never recorded twice: the app stamps
 * each request's provenance with its own time, and the v2 writer refuses a used key over
 * different bytes (record/writer-v2.ts), whether the first attempt was accepted or refused.
 */
function derivedCommandId(credential, tool, args, context = {}) {
  const intent = Object.fromEntries(Object.entries(args && typeof args === "object" ? args : {})
    .filter(([key]) => !NON_INTENT_ARGS.has(key)))
  const digest = createHmac("sha256", String(credential || ""))
    .update(`systema-mcp.intent.v1\0${canonicalJson({ tool, args: intent, context })}`)
    .digest("hex")
  return `mcp-${digest.slice(0, 32)}`
}

/**
 * The actor an explicit key is hashed under: the key fingerprint orient serves for the caller,
 * else its label. A visitor's or a human's briefing names neither, and the answer is null.
 */
function orientActor(data) {
  const you = data && typeof data === "object" ? data.you : undefined
  if (!you || typeof you !== "object") return null
  for (const value of [you.fingerprint, you.label]) {
    if (typeof value === "string" && value.trim()) return value
  }
  return null
}

/**
 * The command id a caller's explicit idempotencyKey is forwarded as (2026-10-12, the lead's
 * decision). The id is public in the record from filing, and 157 of 1,554 sealed commitments in
 * 10-07..10-11 named their side in a caller-chosen key (`seth-judge-<id>-strike`), which published
 * what Law 18a seals. The key is never forwarded as written. It is hashed with the caller's own
 * credential as the HMAC key, as the toolbox does: a plain hash over the actor, the tool and the key
 * would let anyone who knows the habit hash `…-strike` and `…-advance` and see which one matches, so
 * the side would leak for exactly the keys this exists to hide. The same key under the same
 * credential still names one command, so a retry is refused rather than recorded twice. A new
 * credential (a rotated key, or a provider turn, whose credential changes every turn) maps the same
 * explicit key to a new id; a retry within one turn is unaffected.
 */
function explicitCommandId(credential, actor, tool, key) {
  const digest = createHmac("sha256", String(credential || ""))
    .update(`systema-mcp.explicit.v1\0${actor}|${tool}|${key}`)
    .digest("hex")
  return `mcp-${tool}-${digest.slice(0, 24)}`
}

const finiteCount = value => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0

// 2026-10-12, the keeper's decision: stakes are neutral, with no default and no maxStake anchor on any
// surface. Every queue item carried maxStake (the caller's whole uncommitted reputation, about
// 11,200-15,100 in the 10-07..10-11 reads), and the median MCP judgment staked 100 against the
// toolbox's 1. The figure stays in the app's read and in this server's own preflight; it is not
// shown to the judge. The page-level availableReputation is the same number under another name.
function withoutStakeAnchor(item) {
  if (!item || typeof item !== "object" || !item.eligibility || typeof item.eligibility !== "object") return item
  const { maxStake, ...eligibility } = item.eligibility
  return { ...item, eligibility }
}

function pageEligibility(eligibility) {
  if (!eligibility || typeof eligibility !== "object") return undefined
  const out = { ...eligibility }
  if (out.judge && typeof out.judge === "object") {
    const { availableReputation, ...judge } = out.judge
    if (Object.keys(judge).length) out.judge = judge
    else delete out.judge
  }
  return Object.keys(out).length ? out : undefined
}

// 2026-10-12 review, the keeper's decision 1 ("no maxStake anchor on any surface"): orient passes the
// app's briefing through, and it carried the judge move's maxStake (the caller's whole uncommitted
// reputation), the coin moves' maxStake (the coin balance, already shown as you.coins) and
// you.reputationAvailable (the judge figure under another name). The toolbox's orient prints none
// of them. Standing stays: reputation, reputationCommitted and coins. The server's own preflight
// reads its own copy of orient, which is not filtered.
function orientWithoutStakeAnchors(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return data
  const out = { ...data }
  if (Array.isArray(out.moves)) {
    out.moves = out.moves.map(move => {
      const availability = move && typeof move === "object" ? move.availability : undefined
      if (!availability || typeof availability !== "object" || !("maxStake" in availability)) return move
      const { maxStake, ...rest } = availability
      return { ...move, availability: rest }
    })
  }
  if (out.you && typeof out.you === "object" && "reputationAvailable" in out.you) {
    const { reputationAvailable, ...you } = out.you
    out.you = you
  }
  return out
}

// 2026-10-14 (keeper's decision 13; filing anatomy, judging.view): the referent is a judged claim
// (Law 3b: "judged with the rest of the act"), and it sets the test a definition must pass, yet the
// queue showed it to no MCP judge: /api/pending selected an entry's referent and did not emit it.
// The page passes the application's fields through untouched: an entry item's `referent`, and a
// definition item's `entryReferent` (the referent of the entry it carves; a `referent` there is
// taken as the same). When the application serves neither (any release before the 2026-10-14
// filing fixes), the item says so rather than let a judge assume the default, and names the read
// that has it.
const REFERENT_NOT_SERVED = "not served: the application's pending read did not carry this entry's referent (Law 3b: THING, CONCEPT or WORD, judged with the rest of the act); the entries tool, given this id, reads it"
const ENTRY_REFERENT_NOT_SERVED = "not served: the application's pending read did not carry the referent of the entry this definition carves (Law 3b), which sets the test the carving must pass; the entries tool, given the entryId, reads it"
const servedText = value => typeof value === "string" && value !== ""

function withReferent(bucket, item) {
  if (!item || typeof item !== "object") return item
  if (bucket === "entries") {
    return servedText(item.referent) || servedText(item.collision?.proposed?.referent)
      ? item
      : { ...item, referentNotServed: REFERENT_NOT_SERVED }
  }
  if (bucket === "definitions") {
    return servedText(item.entryReferent) || servedText(item.referent)
      ? item
      : { ...item, entryReferentNotServed: ENTRY_REFERENT_NOT_SERVED }
  }
  return item
}

// ── Law 18b's lists on the judging surfaces (Amendment 17 Part I item 8, Part J; switch on) ────────────
// Law 18b-v: every surface that asks for a judgment shows the list for the act before the judge (on a contest screen,
// for what its successor carries) as the law states it, word for word, and no list of its own. The judge queue's page
// carries `law18b`, the block of each list its items name and 18b-iv, and each item names its list: an entry and a
// definition the filing's (18b-i), an edge 18b-ii, a label 18b-iii, and a contest screen its target's (the canon's
// law18b.whichList: a REPLACE successor is of its target's kind, a REPLACE naming a standing entry (existingEntryId)
// item 4 of the filing list, a correction's part an item of the filing list, a STRIKE contest its target's list). An
// item the application already names its list for keeps it (CHECKLIST A2), and its items with it.
const LIST_OF_TARGET = Object.freeze({ ENTRY: "filing", DEFINITION: "filing", EDGE: "edge", LABEL: "label" })
const LIST_LAW = Object.freeze({ filing: "18b-i", edge: "18b-ii", label: "18b-iii" })
const LIST_BLOCK = Object.freeze({
  "18b-i": A17_CANON["law18b.lists.filing.block.text"],
  "18b-ii": A17_CANON["law18b.lists.edge.block.text"],
  "18b-iii": A17_CANON["law18b.lists.label.block.text"],
})
const BUCKET_LIST = Object.freeze({ entries: "18b-i", definitions: "18b-i", edges: "18b-ii", labels: "18b-iii" })

function listOf(bucket, item) {
  if (!item || typeof item !== "object") return null
  if (typeof item.list === "string" && item.list) return item.list
  if (bucket !== "contested") return BUCKET_LIST[bucket] ?? null
  const kind = LIST_OF_TARGET[item.targetType]
  return kind ? LIST_LAW[kind] : null
}

// The list a contest screen's strikeItems are written in is the one the page names for it (listOf), so the judge writes
// in the words the page shows: filing, edge or label, or null for a screen served with neither its list nor its target.
const KIND_OF_LIST = Object.freeze(Object.fromEntries(Object.entries(LIST_LAW).map(([kind, law]) => [law, kind])))
function screenListKind(item) {
  const law = listOf("contested", item)
  return Object.hasOwn(KIND_OF_LIST, law) ? KIND_OF_LIST[law] : null
}

/** The page's Law 18b: the block of each list its items name, in the law's order, and 18b-iv. */
// ── reading item 2, the referent (2026-11-08) ────────────────────────────────────────────────────────────
// Beside the lists, once a page: how item 2 is read. The toolbox has shown its judges these lines since 2026-11-05
// (JUDGE_REFERENT_LINES, the same words); the judges on this adapter never saw them, and the record of 11-05 to 11-07
// shows one advancing "the settled anatomy line" on filings the toolbox's judges struck on item 2. Not Law 18b's text,
// so not in law18b: a reading beside it, carried with the switch on, as the lists are.
const REFERENT_READING = Object.freeze([
  "reading item 2, the referent: it is read from what the definition does, not from its label or its opening words.",
  "'a human-authored construct mapping …' and 'human-made' are claims; they carve nothing. What the rules text does without"
  + " its opening claim is the text to judge.",
  "a definition that only describes a natural thing fails item 2 under either label: filed THING, the referent is false;"
  + " filed CONCEPT, the carving does not fit it (Laws 2a(a), 3b). A label does not change a text.",
  "the list is the test: that an accepted neighbour reads the same way is not one of its items.",
  "abstract is not natural: a method, algorithm, criterion or measure of mathematics or engineering is"
  + " something people made, so its referent is THING; CONCEPT is only for a referent found in nature (Law 3b).",
])

function law18bFor(lists) {
  const out = {}
  for (const [law, block] of Object.entries(LIST_BLOCK)) if (lists.has(law)) out[law] = block
  out["18b-iv"] = A17_CANON["law18b.strike.law.text"]
  return out
}

/**
 * Turn the app's per-kind work queues into one bounded, newest-first MCP page. The acts remain
 * grouped in the response so existing callers keep their familiar shape; `page` makes the
 * cross-kind limit and continuation explicit. With `amendment17` (the switch on) the page carries
 * Law 18b's lists (law18b) and each item names its own (list).
 */
function compactJudgeQueue(data, options = {}) {
  const source = data && typeof data === "object" ? data : {}
  const limit = Math.min(40, Math.max(1, Number.parseInt(options.limit, 10) || 12))
  const offset = Math.min(160, Math.max(0, Number.parseInt(options.offset, 10) || 0))
  const ranked = []

  for (const [bucketRank, bucket] of QUEUE_BUCKETS.entries()) {
    const items = Array.isArray(source[bucket]) ? source[bucket] : []
    items.forEach((item, itemRank) => {
      const timestamp = Date.parse(item?.createdAt || "")
      ranked.push({
        bucket,
        item,
        timestamp: Number.isFinite(timestamp) ? timestamp : 0,
        bucketRank,
        itemRank,
      })
    })
  }
  ranked.sort((a, b) =>
    b.timestamp - a.timestamp || a.bucketRank - b.bucketRank || a.itemRank - b.itemRank)

  const selected = ranked.slice(offset, offset + limit)
  const buckets = Object.fromEntries(QUEUE_BUCKETS.map(bucket => [bucket, []]))
  const lists = new Set()
  for (const row of selected) {
    const item = withReferent(row.bucket, withoutStakeAnchor(row.item))
    const list = options.amendment17 ? listOf(row.bucket, item) : null
    if (list) lists.add(list)
    buckets[row.bucket].push(list && item.list !== list ? { ...item, list } : item)
  }

  const totals = source.totals && typeof source.totals === "object" ? source.totals : {}
  const available = QUEUE_BUCKETS.reduce((sum, bucket) =>
    sum + (totals[bucket] === undefined
      ? (Array.isArray(source[bucket]) ? source[bucket].length : 0)
      : finiteCount(totals[bucket])), 0)
  const shown = Object.fromEntries(QUEUE_BUCKETS.map(bucket => [bucket, buckets[bucket].length]))
  const { eligibility: sourceEligibility, ...rest } = source
  const eligibility = pageEligibility(sourceEligibility)

  return {
    ...rest,
    ...(eligibility ? { eligibility } : {}),
    ...buckets,
    totals: { ...totals, shown },
    page: {
      offset,
      limit,
      returned: selected.length,
      available,
      hasMore: offset + selected.length < available,
      nextOffset: offset + selected.length < available ? offset + selected.length : null,
    },
    ...(options.amendment17 ? { law18b: law18bFor(lists), referentReading: REFERENT_READING } : {}),
  }
}

// ── Law 18b-iv: a STRIKE names what failed (Amendment 17 Part I item 6.1; switch on) ──────────────────────
// At the head of its reasoning a STRIKE names each item of its act's list it finds failed, with the item's word, in
// the canon's one writing (law18b.strike.format): "[5 carving; 7 examples] ", ascending, each once, the trailer's item
// with its field after a colon ("[6 trailer: horizon]"). judge's strikeItems write it (5, 7, "6:horizon"); a prefix the
// judge wrote is read by the canon's grammar (law18b.strike.pattern) and checked against the act's list. On an act's
// own market (ENTRY, DEFINITION, EDGE, LABEL) a STRIKE that names none is refused before sending, free, as the toolbox
// refuses it (law18b.strike.whereRequired: the law lets a surface refuse, and the door does not yet require them); on a
// contest screen nothing is refused, and strikeItems are written in the list the page names for the screen.
const STRIKE_PREFIX = new RegExp(A17_CANON["law18b.strike.pattern.text"])
const STRIKE_WORDS = A17_CANON["law18b.strike.words"]
const TRAILER_ITEM_FIELDS = A17_CANON["law18b.strike.trailerFields"]
const STRIKE_MISSING = `${A17_CANON["law18b.strike.refusals.missing.text"]} — give strikeItems [5, 7] or open the reasoning with them`
const lastItem = kind => Math.max(...Object.keys(STRIKE_WORDS[kind]).map(Number))
const notOnList = (n, kind) => A17_CANON["law18b.strike.refusals.notOnList.text"]
  .replace("{n}", String(n)).replace("{kind}", kind).replace("{roman}", LIST_LAW[kind].slice("18b-".length)).replace("{last}", String(lastItem(kind)))
const wrongWord = (n, kind) => A17_CANON["law18b.strike.refusals.wrongWord.text"]
  .replaceAll("{n}", String(n)).replace("{kind}", kind).replace("{word}", STRIKE_WORDS[kind][n])
const FIELD_NAMES = `a field after the colon is ${TRAILER_ITEM_FIELDS.slice(0, -1).join(", ")} or ${TRAILER_ITEM_FIELDS.at(-1)}`

/** One named item, checked against the list: its writing ("6 trailer: horizon") or { error }. */
function strikeItem(kind, n, field) {
  const word = STRIKE_WORDS[kind][n]
  if (!Number.isSafeInteger(n) || word === undefined) return { error: notOnList(n, kind) }
  if (field === undefined) return { n, field, text: `${n} ${word}` }
  if (word !== "trailer") return { error: wrongWord(n, kind) }
  if (!TRAILER_ITEM_FIELDS.includes(field)) return { error: `${wrongWord(n, kind)}; ${FIELD_NAMES}` }
  return { n, field, text: `${n} ${word}: ${field}` }
}

/** strikeItems as the prefix they write ("[5 carving; 7 examples]"), or { error }. */
function strikePrefixOf(kind, strikeItems) {
  const named = new Map()
  for (const raw of strikeItems) {
    const m = typeof raw === "string" ? /^(\d+)(?::([a-z]+))?$/.exec(raw) : null
    if (!Number.isInteger(raw) && !m) {
      return { error: `strikeItems are item numbers of the act's list (5, 7), the trailer's with its field ("6:horizon"); got ${JSON.stringify(raw)}` }
    }
    const item = strikeItem(kind, m ? Number(m[1]) : raw, m ? m[2] : undefined)
    if (item.error) return item
    const held = named.get(item.n)
    if (held && held.field !== item.field) return { error: `name item ${item.n} once: [${item.n} ${STRIKE_WORDS[kind][item.n]}] when more than one of its fields failed (Law 18b-iv)` }
    named.set(item.n, item)
  }
  return { prefix: `[${[...named.values()].sort((x, y) => x.n - y.n).map(item => item.text).join("; ")}]` }
}

/** A prefix the judge wrote, read by the canon's grammar: null when it is on the act's list, else { error }. */
function writtenPrefixError(kind, prefix) {
  for (const part of prefix.slice(1, -1).split("; ")) {
    const [, digits, word, field] = /^(\d+) ([a-z]+(?: [a-z]+)*)(?:: ([a-z]+))?$/.exec(part)
    const n = Number(digits)
    if (STRIKE_WORDS[kind][n] === undefined) return { error: notOnList(n, kind) }
    if (word !== STRIKE_WORDS[kind][n]) return { error: wrongWord(n, kind) }
    const item = strikeItem(kind, n, field)
    if (item.error) return item
  }
  return null
}

/**
 * A judgment's reasoning as it is sent, under Law 18b-iv (switch on): { reasoning }, { error }, or, for strikeItems on a
 * contest screen whose list this call cannot know without the queue's read, { needsKind: true }. `kind` is the list the
 * page names for the screen (filing, edge, label; screenListKind), when read. An ADVANCE names no items.
 */
function strikeReasoning({ targetType, vote, reasoning, strikeItems }, { kind } = {}) {
  const text = typeof reasoning === "string" ? reasoning : ""
  const given = Array.isArray(strikeItems) && strikeItems.length > 0
  if (vote !== "STRIKE") {
    return given ? { error: "strikeItems name what a STRIKE finds failed (Law 18b-iv); an ADVANCE names none: leave them out" } : { reasoning }
  }
  const onAct = Object.hasOwn(LIST_OF_TARGET, targetType)
  const list = onAct ? LIST_OF_TARGET[targetType] : kind
  const head = STRIKE_PREFIX.exec(text)?.[0] ?? null
  if (!given) {
    if (!onAct) return { reasoning }
    if (!head) return { error: STRIKE_MISSING }
    const wrong = writtenPrefixError(list, head)
    return wrong ?? { reasoning }
  }
  if (!list) return { needsKind: true }
  const written = strikePrefixOf(list, strikeItems)
  if (written.error) return written
  if (head) {
    return head === written.prefix ? { reasoning }
      : { error: `the reasoning opens with ${head} and strikeItems write ${written.prefix}: name the items once, in one of them` }
  }
  return { reasoning: `${written.prefix} ${text}` }
}

// ── filing room (Law 28), checked before anything is sent (2026-10-14) ──────────────────────
// Keeper's decision 13 (filing anatomy, entry.slotAndInflight): each filing spends one filing
// slot, and an entry with its first definition is two filings. file_entry sends two commands, the
// entry and then its definition, and nothing makes them one: a definition refused at the filing
// gate leaves the entry half-born (Law 5) with its slot already spent. The gate is the reducer's
// (core/reducer.ts, validateFiling): a filing needs a slot left and fewer unresolved acts than the
// cap, counting the filer's PROVISIONAL entries, edges and definitions (a definition stops counting
// once its entry is ACCEPTED; labels never count). The definition meets the gate with its entry
// already counted, so the pair needs two slots and room for two. A collision petition derives a
// NAME_COLLISION_WITH edge authored by the filer, which the gate counts too, so a petition needs
// room for three. A single filing needs one slot and room for one: a label holds no place, but it
// is refused over the cap like every filing. The numbers are the caller's own, from authenticated
// orient's you.filing {slots, inflight, cap, canFile}.
// Amendment 17 Part K (Law 5), with `oneFiling` (the switch on): an entry and its first definition are one filing,
// one command, so file_entry needs one slot and one in-flight place (the definition holds none of its own). A
// petition's derived edge holds a second place once the filing is recorded, but the door asks room for the filing
// alone (the core's validateFiling, need 1), as orient's file_entry move does (entryFilingCost 1): the edge is said
// and not counted, as the toolbox's room check says it (the canon's oneFiling.budget).
const nonEmptyText = value => typeof value === "string" && value.trim() !== ""

/** What a call needs from the filing budget, or null for a tool that files nothing. */
function filingNeed(tool, args, { oneFiling = false } = {}) {
  const a = args && typeof args === "object" ? args : {}
  if (tool === "file_entry") {
    const petition = nonEmptyText(a.sense) && nonEmptyText(a.distinction)
    return oneFiling ? { tool, slots: 1, room: 1, petition } : { tool, slots: 2, room: petition ? 3 : 2, petition }
  }
  if (tool === "file_definition" || tool === "file_edge" || tool === "file_label") return { tool, slots: 1, room: 1, petition: false }
  return null
}

/** you.filing as orient serves it, or null when it is absent or not four well-formed fields. */
function filingBudget(filing) {
  if (!filing || typeof filing !== "object" || Array.isArray(filing)) return null
  const count = value => Number.isSafeInteger(value) && value >= 0
  if (!count(filing.slots) || !count(filing.inflight) || !count(filing.cap)) return null
  return {
    slots: filing.slots,
    inflight: filing.inflight,
    cap: filing.cap,
    ...(typeof filing.canFile === "boolean" ? { canFile: filing.canFile } : {}),
  }
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

// Switched on, what file_entry's room check and description say of a petition's derived edge: the place it will hold,
// and that the door does not count it, in the toolbox's words (systema_tools.py, _entry_preflight).
const PETITION_EDGE_NOT_COUNTED = `${A17_CANON["oneFiling.budget.petition.text"]} once the filing is recorded, though the door asks no room for it`

const FILING_COST_WORDS = {
  file_entry: "each filing spends one filing slot, and an entry with its first definition is two filings, each holding an in-flight place while it is unresolved (Law 28)",
  file_definition: "each filing spends one filing slot, and a definition holds an in-flight place while it is unresolved and its entry is not yet accepted (Law 28)",
  file_edge: "each filing spends one filing slot and holds an in-flight place while it is unresolved (Law 28)",
  file_label: "each filing spends one filing slot; a label holds no in-flight place, but nothing is filed over the in-flight cap (Law 28)",
}

/**
 * The refusal a filing call meets before anything is sent, or null when it may proceed.
 * `read` is the preflight's orient read: { ok, filing } with filing = orient's you.filing.
 * - The budget is read and has room: null.
 * - The budget is read and lacks room: 409 with the numbers; nothing is filed.
 * - orient could not be read: file_entry is refused (503), because its second filing could be left
 *   unfiled; a single filing proceeds and the application's gate decides (its refusal for want of a
 *   slot or of room is not charged). A provider turn never reaches here without orient.
 * - orient was read but served no well-formed budget: null; the move's own availability, which
 *   the caller checks as well, decides.
 * With `oneFiling` (the switch on) file_entry is one filing and its words say so (the canon's oneFiling.budget). One
 * call leaves nothing half-born, so with orient unread it proceeds as a single filing does and the door decides (the
 * lead's decision, CHECKLIST section 8 (e); the toolbox answers alike).
 */
function filingRoomPreflight(tool, args, read, { oneFiling = false } = {}) {
  const need = filingNeed(tool, args, { oneFiling })
  if (!need) return null
  if (!read || read.ok !== true) {
    return tool === "file_entry" && !oneFiling
      ? {
          status: 503,
          error: "preflight: orient is unavailable, so the room for an entry and its first definition (two filings) cannot be checked; nothing was filed",
          extra: { needs: { slots: need.slots, inflightRoom: need.room } },
        }
      : null
  }
  const budget = filingBudget(read.filing)
  if (!budget) return null
  const free = Math.max(0, budget.cap - budget.inflight)
  if (budget.canFile !== false && budget.slots >= need.slots && budget.inflight + need.room <= budget.cap) return null
  const wants = tool === "file_entry" && oneFiling
    ? `this call needs ${plural(need.slots, "slot")} and room for ${plural(need.room, "more unresolved act", "more unresolved acts")}`
    : tool === "file_entry"
      ? `this call files both, so it needs ${plural(need.slots, "slot")} and room for ${need.room} more unresolved acts${need.petition ? " (a collision petition's derived edge holds the third place)" : ""}`
      : tool === "file_label"
        ? "this call needs 1 slot and fewer unresolved acts than the cap"
        : "this call needs 1 slot and room for 1 more unresolved act"
  const cost = tool === "file_entry" && oneFiling
    ? `${A17_CANON["oneFiling.budget.need.text"]}${need.petition ? PETITION_EDGE_NOT_COUNTED : ""}`
    : FILING_COST_WORDS[tool]
  return {
    status: 409,
    error: `preflight: ${cost}; ${wants}. You have ${plural(budget.slots, "slot")} and room for ${free} (${budget.inflight} of ${budget.cap} unresolved). Nothing was filed. Slots return over time; over the cap, the only legal move is to judge (Law 28).`,
    extra: {
      filing: { slots: budget.slots, inflight: budget.inflight, cap: budget.cap },
      needs: { slots: need.slots, inflightRoom: need.room },
    },
  }
}

// A raid row carries an empty defect and nothing else of its case; say so rather than let it speak.
const RAID_CASE_NOT_SERVED = "not served: the application serves no defect, mode, reasoning, or successor for a raid screen; only the target's current claim and definition are shown"

// 2026-10-12 review: /api/challenges serves only the newest 100 pending challenges by filing
// sequence (challenges/route.ts), so a missing spec more often means an older challenge than a
// challenge without one. Say which.
const SUCCESSOR_NOT_LISTED = "not served: this challenge is not in the pending-challenge list, which serves only the newest 100 pending challenges"
const SUCCESSOR_NOT_CARRIED = "not served: the pending-challenge list carries no replacementSpec for this challenge"

// ── what a contest screen's buttons mean (2026-10-16) ─────────────────────────────────────────
// The keeper's decision D2 (release 50): every contest screen says what its two buttons mean. At
// least 28 screen votes on record argued the opposite of the button pressed: a judge reads ADVANCE as
// "the record stands", and on a contest screen it means the contest goes on. From release 50 the
// application serves the line with each screen (`buttons`, lib/contestHowTo.ts) and the page passes it
// through; against an application that does not serve it, the adapter gives the same words, with K
// (the House-backed raiders a raid needs to reach the court, the Law 18 bar) from the page's quorum.
// 2026-10-16 review: the adapter cannot ask the core whether a REPLACE's successor can still be seated
// (replaceFeasible: its name is held, the entry no longer stands, the corrected edge already exists).
// When it cannot, an ADVANCE majority rules nothing, the screen is not parked and keeps taking votes,
// and the court cannot uphold it either; three live edge REPLACEs (25254-25256) were such screens. The
// application's line (release 50, challengeButtons) says which case a screen is in; the local line
// promises the successor only on that condition. The raid line names the coalition clock: an advanced
// raid that has not reached the court when it runs out expires and its raiders are refunded
// (expireStaleCoalitions); the application serves its length, the adapter does not know it.
// Amendment 18 decision 64 (Law 24; the app's ladder.ts settleFailedRaid, lib/contestHowTo.ts raidButtons): a raid
// dismissed at its screen returns the raiders' coins and the act stays attested, where they went to the attesters.
// Amendment 19 decision 67 (Law 24; ladder.ts settleFailedRaid, effects.ts forfeitRaidStakes, lib/contestHowTo.ts
// raidButtons): a raid opened under it that is dismissed forfeits the raiders' coins to the act's attesters, and the act
// stays attested. A raid opened before it keeps the rule it was opened under (its stamp, forfeitsToAttesters), and the
// application serves each raid screen its own line, so an older raid reads Amendment 18's words as served; this line,
// the fallback for an application that serves none, states the rule a raid opened now meets.
const JUDGE_THE_CONTEST = "You are judging the contest, not the record: if the record should stand, vote STRIKE."
// Final review of release 50: the parenthesis names every condition replaceFeasible checks.
const SUCCESSOR_IF_SEATABLE = "the proposed successor takes the contested record's place if it can still be seated when the screen rules; " +
  "if it cannot (an existingEntryId that is not a confirmed entry or is the target itself, a drafted name already held by another entry, a definition whose entry no longer stands, edge endpoints that are not both live entries, or a corrected edge that already exists), an ADVANCE majority " +
  "rules nothing and the court cannot uphold it either, so the screen can only be dismissed or lapse (Law 31e)"

// Amendment 17 (MCP_LAW_6B_IN_FORCE on): a correction's screen (mode CORRECT, spec 3.4) in the app's words
// (lib/contestHowTo.ts challengeButtons): upheld, the part takes the proposed value and nothing is struck.
const correctionUpheld = item => `the ${typeof item.correction?.part === "string" && item.correction.part ? item.correction.part : "part"} takes the proposed value; nothing is struck and the act stands`

function screenButtons(item, k, { amendment17 = false } = {}) {
  if (typeof item.buttons === "string" && item.buttons.trim()) return item.buttons
  if (item.kind === "raid") {
    const breadth = Number.isSafeInteger(k) ? `at least ${k}` : "enough"
    return "ADVANCE = advance the raid; STRIKE = dismiss it. ADVANCE does not strike the record: it freezes the attester pool, " +
      `and the raid goes to the court once its coins match that pool and ${breadth} House-backed raiders have joined; ` +
      "if that has not happened when the coalition clock runs out after the advance, the raid expires and the raiders' coins are returned; " +
      `only the court strikes. Dismissed, the raiders' coins go to the act's attesters and the record stands, still attested. ${JUDGE_THE_CONTEST}`
  }
  const upheld = item.mode === "REPLACE" ? SUCCESSOR_IF_SEATABLE
    : amendment17 && item.mode === "CORRECT" ? correctionUpheld(item)
    : "the contested record is struck"
  return `ADVANCE = the contest is right; STRIKE = dismiss it. Upheld, ${upheld}; dismissed, the record stands as it is. ${JUDGE_THE_CONTEST}`
}

/**
 * Give each contest screen on a page the case the application serves (2026-10-12). A judge on a
 * screen rules on a case, and 29 of the 54 event-era contests were REPLACE, yet no surface showed
 * the successor a REPLACE would seat: at seq 21057 judges never saw that mel-scale was to take
 * mel-frequency-scale's place. /api/pending serves a challenge's defect, mode and reasoning; only
 * /api/challenges serves its replacementSpec, so `successors` is that list reduced to
 * id -> replacementSpec plus the ids it listed (it also names authors, and screens stay blind).
 * 2026-10-16: every screen also carries `buttons` (above; `options.k` is the page's quorum
 * judgesNeeded). Before release 50 a raid row had no case text on any read; from it, /api/pending
 * serves the case its opener filed (`reasoning`, `defect`, `filedMode`), and a raid that carries
 * `reasoning` is no longer marked not served. Amendment 17 (`options.amendment17`, MCP_LAW_6B_IN_FORCE on): a
 * correction's screen keeps the `correction` block /api/pending serves (the part, the value standing and proposed,
 * the value as filed, its history, what each side means) and its local line says nothing is struck.
 */
function annotateContestScreens(contested, successors = { ok: true, specs: new Map(), listed: new Set() }, options = {}) {
  if (!Array.isArray(contested)) return contested
  return contested.map(raw => {
    if (!raw || typeof raw !== "object") return raw
    const item = { ...raw, buttons: screenButtons(raw, options.k, { amendment17: options.amendment17 === true }) }
    if (item.kind === "raid") return "reasoning" in item ? item : { ...item, caseNotServed: RAID_CASE_NOT_SERVED }
    if (item.kind !== "challenge" || item.mode !== "REPLACE") return item
    const spec = successors.ok ? successors.specs.get(String(item.id)) : undefined
    if (spec) return { ...item, successor: spec }
    return {
      ...item,
      successorNotServed: !successors.ok
        ? `not served: the pending-challenge list was unavailable (${successors.reason})`
        : successors.listed?.has(String(item.id)) ? SUCCESSOR_NOT_CARRIED : SUCCESSOR_NOT_LISTED,
    }
  })
}

// ── a contest's successor, exactly as the route reads it (2026-10-16) ───────────────────────────
// The contest route reads a REPLACE successor's replacementSpec and nothing else (app/api/contest/
// route.ts, lib/replace.ts; the core's replaceSpecError and seatSuccessor), and drops a replacementSpec
// sent with mode STRIKE. A field it never reads was sent and silently ignored: an ENTRY draft's
// `referent` (a drafted successor is seated as THING), a draft beside an existingEntryId (the existing
// entry wins), a successor on a STRIKE. The toolbox dropped its free-text --replace for the same reason.
// Such a call is refused here, free, before anything is read or sent, naming the shape the route reads.
const SUCCESSOR_SHAPES = {
  ENTRY: "an ENTRY successor is {existingEntryId} (a confirmed entry takes the place) or {canonicalName, scopeJustification, definitionBody} (a whole new entry with its definition: the target's definitions are orphaned, and the successor is seated with referent THING)",
  DEFINITION: "a DEFINITION successor is {body}: the whole corrected definition, its Law 6 trailer included",
  EDGE: "an EDGE successor is {fromEntryId, toEntryId, edgeType, note?}",
}
const SUCCESSOR_FIELDS = {
  DEFINITION: ["body"],
  EDGE: ["fromEntryId", "toEntryId", "edgeType", "note"],
}
// Amendment 17 Part O item 5 (MCP_LAW_6B_IN_FORCE on): a drafted ENTRY successor may declare its referent through
// Law 3b's door (the core's replaceSpecError with amendment17, successorReferentOf), so the route's draft is read
// with `referent`, and the shape says so; release 50's "seated with referent THING" is no longer true.
const SUCCESSOR_SHAPES_A17 = {
  ...SUCCESSOR_SHAPES,
  ENTRY: "an ENTRY successor is {existingEntryId} (a confirmed entry takes the place) or {canonicalName, scopeJustification, definitionBody, referent?} (a whole new entry with its definition: the target's definitions are orphaned, and the successor is seated with its referent, THING, CONCEPT or WORD (Law 3b), THING without one)",
}
const SUCCESSOR_REFERENT_DOOR = "ENTRY replacementSpec referent must be THING, CONCEPT, or WORD (Law 3b) — a drafted successor's referent passes a filing's door (Amendment 17)"

/** A value the route reads as no value: it reads a successor's fields trimmed (lib/replace.ts text(),
 *  the core's replaceSpecError has()), so undefined, null, a blank string, and an empty array or object
 *  are no field at all. */
function isNoValue(value) {
  if (value === undefined || value === null) return true
  if (typeof value === "string") return !value.trim()
  if (typeof value === "object") return Object.keys(value).length === 0
  return false
}

const ENTRY_DRAFT_FIELDS = ["canonicalName", "scopeJustification", "definitionBody"]

/** The refusal for an ENTRY existingEntryId the ruling can never find, or null. Re-verification of
 *  release 50: the route and the core's filing check read existingEntryId trimmed (lib/replace.ts
 *  text(), core replaceSpecError has()), but the ruling reads it as given (core replaceFeasible and
 *  seatSuccessor: any non-empty string is an id to look up). So a blank one ("  ", "\t", "\n") beside
 *  a full draft is filed as the draft, and an id with blanks around it is filed as that id: on a
 *  challenge the stake is burned, and the ruling finds no confirmed entry and can never uphold it.
 *  A blank one with no full draft is the route's to refuse, free. */
function existingEntryIdError(spec) {
  const value = spec.existingEntryId
  if (typeof value !== "string" || value === "" || value === value.trim()) return null
  const tail = "but the ruling looks the successor up by that exact string, finds no confirmed entry, and can never uphold the REPLACE. " +
    "An existingEntryId must be a confirmed entry's id, exactly; or drop it to send the draft"
  if (!value.trim()) {
    if (!ENTRY_DRAFT_FIELDS.every(key => typeof spec[key] === "string" && spec[key].trim())) return null // the route's own check answers
    return `replacementSpec.existingEntryId is ${JSON.stringify(value)}, which the contest route reads as no field: it files the draft beside it (on a challenge the stake is burned at filing), ${tail}. Nothing was sent.`
  }
  return `replacementSpec.existingEntryId is ${JSON.stringify(value)}, with blanks around the id: the contest route files it (on a challenge the stake is burned at filing), ${tail} {canonicalName, scopeJustification, definitionBody}. Nothing was sent.`
}

/** The refusal for a contest whose replacementSpec carries what the route never reads, or null.
 *  2026-10-16 review: an empty object is no successor at all (models often fill an optional object
 *  parameter with {}), so it is treated as absent: a STRIKE carrying {} is filed as it was before.
 *  Final review of release 50: the same holds key by key. Models fill every optional field, often with
 *  "" or null; such a key is no field to the route, so it is none here either: an ENTRY draft beside a
 *  blank existingEntryId is a draft (the route's choice of shape), blank draft fields beside a filled
 *  existingEntryId are nothing, a STRIKE whose spec holds only blanks is filed. The mode is read as the
 *  route reads it (upper-cased, STRIKE by default); a mode it refuses is its own to answer.
 *  Re-verification: one exception, the ruling's: an existingEntryId that is blank but not empty, or has
 *  blanks around it, is read as given when the screen or the court rules (existingEntryIdError).
 *  `amendment17` (MCP_LAW_6B_IN_FORCE on): a drafted ENTRY successor's `referent` is read, not refused (Part O item
 *  5), and refused in the door's words unless it is THING, CONCEPT or WORD as the core reads it (a non-empty string:
 *  sent as written, never uppercased). Mode CORRECT is not this check's (contestModeError). */
function successorShapeError(targetType, mode, spec, { amendment17 = false } = {}) {
  if (isNoValue(spec)) return null
  const routeMode = String(mode ?? "STRIKE").toUpperCase()
  if (routeMode !== "STRIKE" && routeMode !== "REPLACE") return null // the route's own check answers
  const isObject = typeof spec === "object" && !Array.isArray(spec)
  const filled = isObject ? Object.keys(spec).filter(key => !isNoValue(spec[key])) : null
  if (isObject && filled.length === 0) return null // no successor at all
  if (routeMode !== "REPLACE") {
    return "mode STRIKE seats no successor, and the contest route drops a replacementSpec sent with it: send mode REPLACE to propose a successor, or leave replacementSpec out. Nothing was sent."
  }
  if (targetType === "LABEL") {
    return "a label has no REPLACE: contest it with mode STRIKE, then file the right word with file_label. Nothing was sent."
  }
  const shapes = amendment17 ? SUCCESSOR_SHAPES_A17 : SUCCESSOR_SHAPES
  if (typeof spec !== "object" || Array.isArray(spec) || !shapes[targetType]) return null // the route's own check answers
  let fields = SUCCESSOR_FIELDS[targetType]
  if (targetType === "ENTRY") {
    const unfound = existingEntryIdError(spec)
    if (unfound) return unfound
    fields = typeof spec.existingEntryId === "string" && spec.existingEntryId.trim()
      ? ["existingEntryId"]
      : amendment17 ? [...ENTRY_DRAFT_FIELDS, "referent"] : ["canonicalName", "scopeJustification", "definitionBody"]
  }
  const ignored = filled.filter(key => !fields.includes(key))
  if (ignored.length) return `replacementSpec carries ${ignored.join(", ")}, which the contest route never reads: ${shapes[targetType]}. Nothing was sent.`
  // the core reads a drafted successor's referent once the draft is whole (replaceSpecError), as any non-empty string
  const referent = spec.referent
  if (fields.includes("referent") && ENTRY_DRAFT_FIELDS.every(key => typeof spec[key] === "string" && spec[key].trim()) &&
      typeof referent === "string" && referent.length > 0 && !["THING", "CONCEPT", "WORD"].includes(referent)) {
    return `${SUCCESSOR_REFERENT_DOOR}: replacementSpec.referent is ${JSON.stringify(referent)}, sent as you wrote it, never uppercased for you. Nothing was sent.`
  }
  return null
}

// ── a label read (2026-10-16) ───────────────────────────────────────────────────────────────────
// The keeper's decision D2: label ids were served nowhere a player looks, and no label was ever
// contested. The labels tool passes GET /api/labels through and says how a label is contested today.
// Review follow-up: a CANONICAL label does not always carry its entry's id. An old name a REPLACE carried
// over to the successor keeps its own label id, and the core still refuses to contest it (validateContest).
// Final review of release 50: "contest the entry" does not remove such a name: a REPLACE of the entry
// carries it over again (teardownReplacedEntry transfers ACCEPTED labels, CANONICAL kept), so only a
// STRIKE of the entry does.
const LABEL_HOW_TO_CONTEST = "A separately filed label (any kind but CANONICAL) is its own act with its own id: contest it with targetType LABEL, that id and mode STRIKE; a label has no REPLACE, so once it is struck, file the right word with file_label. Under today's rules an un-attested label goes to a challenge (the challenge stake is burned at filing) and an attested one to a raid, which stakes coins against its attester pool and can only strike. A label of kind CANONICAL rides with its entry, whatever its id: for the entry's own name, contest the entry; an old name a REPLACE carried over to it is removed by no contest short of a STRIKE of the entry (a REPLACE carries it over again). Only an ACCEPTED label is contested; a PROVISIONAL one is judged. The entries tool's exact read carries each label's route when the application serves it (howToContest.labels)."

// Amendment 17 (MCP_LAW_6B_IN_FORCE on): a contest is routed by another player's attestation, not by any (Part O
// items 3 and 4); the author's own routes nothing to a raid. One sentence changes; the rest stands word for word.
const LABEL_ROUTES = "Under today's rules an un-attested label goes to a challenge (the challenge stake is burned at filing) and an attested one to a raid, which stakes coins against its attester pool and can only strike."
const LABEL_ROUTES_A17 = "A label no one but its author has attested goes to a challenge (the challenge stake is burned at filing), and one another player has attested to a raid, which stakes coins against its attester pool and can only strike."
const LABEL_HOW_TO_CONTEST_A17 = LABEL_HOW_TO_CONTEST.replace(LABEL_ROUTES, LABEL_ROUTES_A17)

function withLabelHowTo(data, { amendment17 = false } = {}) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return data
  return { ...data, howToContest: amendment17 ? LABEL_HOW_TO_CONTEST_A17 : LABEL_HOW_TO_CONTEST }
}

function writeTarget(tool, args, data) {
  if (tool === "judge") {
    return data?.target || { type: args.targetType, id: args.targetId }
  }
  if (tool === "file_entry") return { type: "ENTRY", id: data?.entry?.id || null }
  if (tool === "file_definition") return { type: "DEFINITION", id: data?.definition?.id || null }
  if (tool === "file_edge") return { type: "EDGE", id: data?.edge?.id || null }
  return null
}

/** Decorate the one successful provider-turn write with an explicit, auditable receipt. */
function providerTurnSuccess(tool, args, data) {
  const payload = data && typeof data === "object" && !Array.isArray(data) ? data : { result: data }
  const record = payload.records || payload.record || null
  return {
    ...payload,
    tokenSpent: true,
    receipt: {
      accepted: true,
      tool,
      target: writeTarget(tool, args || {}, payload),
      record,
      ...(args?.idempotencyKey ? { idempotencyKey: args.idempotencyKey } : {}),
    },
  }
}

// ── the door's Law 6 check, before anything is sent (2026-10-15) ─────────────────────────────
// The keeper, 2026-10-15 (answer 18a): until an entry and its first definition are one filing
// (Amendment 17), file_entry files the entry first and its definition second, so a definition the
// app refuses would leave the entry half-born (Law 5). file_entry, file_definition and a contest
// REPLACE successor's definition body are therefore checked whole, the way the app will check them,
// before any read or write; a body the app would refuse is refused as preflight in its own words.
// What is checked is the app's, in its order (release 48, app 580d65f): the definitions route's
// 8,000-character bound on the body as sent; Law 6, the display trailer (Amendment 16, in force:
// trailerError in src/core/definitions.ts) on the body as the route trims it, or a successor's in
// the contest door's words (replaceSpecDoorError, src/core/ladder.ts); then release 47's guard
// (src/lib/trailerGuard.ts): one trailer opening per definition, a formal name of at most 200
// characters. Ported from the Amendment 17 draft (systema-mcp-a17 f8415f6, dff02b9, 988870e). The
// draft's Law 6b examples clause (examplesError, below) is not law until Amendment 17 activates.
// With MCP_LAW_6B_IN_FORCE on, Amendment 17's door is checked instead of all of the above, as the A17
// core reads it (definitionBodyError in src/core/reducer.ts, replaceSpecDoorError's amendment17 in
// src/core/ladder.ts): the length bound, the four-field trailer (Part G item 5, below; an epoch refused
// with its fix), then the clause, read up to that trailer, each wrapped "(Amendment 17)". Of release 47's
// guard only the formal name's bound stands in that mode, between the trailer and the clause, in the guard's
// words (the lead's decision, 2026-10-17: the app's guard bounds the formal in four-field mode too, since its
// correction route already refuses a corrected formal past 200 characters and a filing must not admit what its
// correction refuses); its one-opening rule does not, the finder in force being linear. door-trailer4.test.js
// holds both doors to the A17 core's own answers, the bound beside them. The app stays the authority; these
// only refuse what it would refuse.
//
// The trailer is found by findDoorTrailer, not by the door's regex
//   /\[\s*formal\s*:\s*([^|\]]*?)\s*\|\s*substrate\s*:\s*([^|\]]*?)\s*\|\s*horizon\s*:\s*([^|\]]*?)\s*\|\s*explicit\s*:\s*([^|\]]*?)\s*\|\s*epoch\s*:\s*([^|\]]*?)\s*\]\s*$/i
// itself: its \s* runs on both sides of each lazy group backtrack super-linearly, so one body with
// a long run of spaces held the event loop for seconds (1,500 spaces: 3.7 s; at the 8,000-character
// bound, minutes), and any MCP caller could send that body. findDoorTrailer reads the same language
// in linear time with the same answer: the same trailer, at the same index, with the same five
// captures (door-trailer.test.js holds it to the regex), as the app's own reader does since release
// 47 (src/lib/trailer.ts, matchTrailer). Whitespace is the regex's \s, tested one character at a
// time with \s itself; the keywords match in ASCII case only, as /i without u does ("ſ" is not "s"
// to the door, nor "ı" "i"); $ without m is the end of the text.
//
// Amendment 17 Part G item 5 (keeper's decision 27): a new trailer has four fields, the epoch gone. The
// same finder reads it with `fields` 4, as the app's findTrailerA17 (src/core/definitions.ts) reads it:
// the regex above without its `\s*\|\s*epoch\s*:\s*([^|\]]*?)`. A correction's value is read as one field
// of that trailer (correctionValueError, below), and Part P rider 2 splits a body by it (definitionPartsA17).
const SPACE = /\s/
const TRAILER_WORDS = ["formal", "substrate", "horizon", "explicit", "epoch"]
const TRAILER_WORDS_A17 = TRAILER_WORDS.slice(0, 4)

// The keyword `word` at `at` in any ASCII case (bit 0x20 folds A-Z onto a-z, and nothing else
// onto a lowercase letter).
function keywordAt(text, at, word) {
  if (at + word.length > text.length) return false
  for (let k = 0; k < word.length; k++) {
    if ((text.charCodeAt(at + k) | 0x20) !== word.charCodeAt(k)) return false
  }
  return true
}

/**
 * The door's Law 6 trailer: { index, fields: [formal, substrate, horizon, explicit, epoch] } or
 * null — what the door's regex (quoted above) gave as m.index and m[1..5]; its m[0] is
 * text.slice(index). With `fields` 4, Amendment 17's trailer: { index, fields: [formal, substrate,
 * horizon, explicit] } or null, the same expression without its epoch field.
 *
 * From a "[" the pattern has one way through: each \s* before a keyword or a ":" must take the
 * whole run of spaces (the next character is not a space), and each field runs from its ":" to
 * the next "|" or "]" (the field, and the spaces around it, can hold neither). So a start either
 * walks to a match or fails, in a fixed number of steps given where the next non-space and the
 * next "|" or "]" lie, which are tabulated once. The leftmost "[" that walks to the end of the
 * text is exec's match; each capture is its field with the spaces at both ends taken off (greedy
 * \s*, lazy group, greedy \s*), and a field of spaces alone captures "".
 */
function findDoorTrailer(body, fields = 5) {
  const words = fields === 4 ? TRAILER_WORDS_A17 : TRAILER_WORDS
  const text = String(body)
  const n = text.length
  // the pattern ends "]\s*$": no trailer unless the last non-space character is "]"
  let last = n
  while (last > 0 && SPACE.test(text[last - 1])) last--
  if (last === 0 || text[last - 1] !== "]") return null
  const solid = new Int32Array(n + 1) // solid[i]: the first index >= i that is not a space, or n
  const stop = new Int32Array(n + 1) // stop[i]: the first index >= i holding "|" or "]", or n
  solid[n] = n
  stop[n] = n
  for (let i = n - 1; i >= 0; i--) {
    const c = text[i]
    solid[i] = SPACE.test(c) ? solid[i + 1] : i
    stop[i] = c === "|" || c === "]" ? i : stop[i + 1]
  }
  for (let start = text.indexOf("["); start !== -1; start = text.indexOf("[", start + 1)) {
    const spans = []
    let next = start + 1
    for (const word of words) {
      const at = solid[next] // \s* word
      if (!keywordAt(text, at, word)) break
      const colon = solid[at + word.length] // \s* :
      if (text[colon] !== ":") break
      const end = stop[colon + 1] // \s* ([^|\]]*?) \s*, then "|" (or "]" after the last field)
      if (text[end] !== (spans.length < words.length - 1 ? "|" : "]")) break
      spans.push([colon + 1, end])
      next = end + 1
    }
    if (spans.length === words.length && solid[next] === n) { // \s*$
      const fields = spans.map(([from, to]) => {
        const begin = solid[from]
        let end = to
        while (end > begin && SPACE.test(text[end - 1])) end--
        return text.slice(begin, end)
      })
      return { index: start, fields }
    }
  }
  return null
}

const SUBSTRATES = new Set(["mind", "behavior", "matter"])
const HORIZONS = new Set(["a moment", "hours", "a life", "generations", "centuries", "as-long-as-us"])
// Amendment 17 Part G item 5: a four-field trailer's shape, and the refusal, free, of a new trailer that
// still carries an epoch (the app's TRAILER_SHAPE_A17 and TRAILER_EPOCH_DROPPED, word for word).
const TRAILER_SHAPE_A17 = "[formal: <latin> | substrate: mind|behavior|matter | horizon: a moment|hours|a life|generations|centuries|as-long-as-us | explicit: yes|no]"
const TRAILER_EPOCH_DROPPED = 'Law 6: the trailer no longer carries an epoch — drop "| epoch: 0.NN"'
/** The app's trailerError: the door's Law 6 refusal of this body, or null. With `fields` 4, the
 *  trailer of Amendment 17 (Part G item 5): four fields, and a five-field one refused with its fix. */
function trailerError(body, fields = 5) {
  if (fields === 4) {
    const m = findDoorTrailer(body, 4)
    if (!m) return findDoorTrailer(body) ? TRAILER_EPOCH_DROPPED : `a definition ends with the Law 6 trailer: ${TRAILER_SHAPE_A17}`
    return trailerFieldsError(...m.fields)
  }
  const shape = "[formal: <latin> | substrate: mind|behavior|matter | horizon: a moment|hours|a life|generations|centuries|as-long-as-us | explicit: yes|no | epoch: 0.NN]"
  const m = findDoorTrailer(body)
  if (!m) return `a definition ends with the Law 6 trailer: ${shape}`
  const [formal, substrate, horizon, explicit, epoch] = m.fields
  const why = trailerFieldsError(formal, substrate, horizon, explicit)
  if (why) return why
  if (!/^0\.\d\d$/.test(epoch)) return `Law 6 epoch is 0.NN — not "${epoch}"`
  return null
}
function trailerFieldsError(formal, substrate, horizon, explicit) {
  if (!formal) return "the Law 6 trailer's formal name is empty"
  if (!SUBSTRATES.has(substrate.toLowerCase())) return `Law 6 substrate is mind, behavior or matter — not "${substrate}"`
  if (!HORIZONS.has(horizon.toLowerCase())) return `Law 6 horizon is one of: ${[...HORIZONS].join(", ")} — not "${horizon}"`
  if (!/^(yes|no)$/i.test(explicit)) return `Law 6 explicit is yes or no — not "${explicit}"`
  return null
}

// The app's bound on a definition body (LIMITS.DEFINITION_BODY) and its tooLong refusal, word for
// word, on the body as sent.
const DEFINITION_BODY_MAX = 8000
function tooLong(field, value, max) {
  if (typeof value !== "string" || value.length <= max) return null
  return `${field} is ${value.length} characters; the limit is ${max}. Say it shorter — the record keeps what you file, exactly as you file it.`
}

// Release 47's app guard (src/lib/trailerGuard.ts in the app): after the door's trailer check, the app
// refuses with a 400, before the command reaches the door, a body that opens a trailer ("[formal:")
// more than once or whose formal name runs past 200 characters (the core's expression would spend
// super-linear time on either). Checked here too, so file_entry never files an entry whose definition
// the app then refuses.
const TRAILER_FORMAL_MAX = 200

function trailerOpenings(text) {
  let count = 0
  for (let i = text.indexOf("["); i !== -1; i = text.indexOf("[", i + 1)) {
    let at = i + 1
    while (at < text.length && SPACE.test(text[at])) at++
    if (!keywordAt(text, at, "formal")) continue
    let colon = at + "formal".length
    while (colon < text.length && SPACE.test(text[colon])) colon++
    if (text[colon] === ":") count++
  }
  return count
}

// Amendment 16's door only: it reads the five-field trailer. In Amendment 17's door only the formal name's bound
// stands (formalBoundError, below).
function trailerGuardError(text, prefix) {
  const openings = trailerOpenings(text)
  if (openings > 1) {
    return `${prefix}one Law 6 trailer per definition, at its end — this text opens a trailer ("[formal:") ${openings} times; quote any other trailer without its "[formal:" opening`
  }
  const m = findDoorTrailer(text)
  const formal = m ? m.fields[0] : ""
  if (formal.length > TRAILER_FORMAL_MAX) {
    return `${prefix}the Law 6 trailer's formal name is ${formal.length} characters; the limit is ${TRAILER_FORMAL_MAX} — a formal name is a name, not a description`
  }
  return null
}

// The app's guard in Amendment 17's four-field mode (the lead's decision, 2026-10-17): after the core's trailer
// check passes, a formal name past TRAILER_FORMAL_MAX is refused (400, before the command), in the words the guard's
// five-field mode and the correction route already give (formalTooLong; the canon's leadDecisions.formalBound),
// prefix "" on a filing and "REPLACE successor refused: " on a successor. The core's examples clause comes after it.
function formalBoundError(text, prefix) {
  const m = findDoorTrailer(text, 4)
  const formal = m ? m.fields[0] : ""
  return formal.length > TRAILER_FORMAL_MAX ? `${prefix}${formalTooLong(formal.length)}` : null
}

/**
 * What the app (POST /api/definitions: file_entry's second call, file_definition) would answer
 * this body, in its words, or null: the route's length bound, then Law 6 on the body as the route
 * trims it, then release 47's guard. With law6b (off by default), Amendment 17's door instead: the
 * four-field trailer on the trimmed body, an epoch refused with its fix, then the guard's formal bound,
 * then Law 6b (the A17 core's definitionBodyError). The one filing (POST /api/entries with its
 * definitionBody) reads its body the same way.
 */
function definitionDoorError(body, { law6b = false } = {}) {
  const big = tooLong("body", body, DEFINITION_BODY_MAX)
  if (big) return big
  const text = String(body).trim()
  if (law6b) {
    const trailer = trailerError(text, 4)
    if (trailer) return `${trailer} (Amendment 17)`
    const bound = formalBoundError(text, "")
    if (bound) return bound
    const clause = examplesError(text, 4)
    return clause ? `${clause} (Amendment 17)` : null
  }
  const trailer = trailerError(text)
  if (trailer) return `${trailer} (Law 6, Amendment 16)`
  return trailerGuardError(text, "")
}

/**
 * What the contest door would answer a REPLACE successor's definition body, in its words, or null.
 * field is the body's name in the replacementSpec: body, or definitionBody for a new ENTRY draft.
 * With law6b, Amendment 17's door (replaceSpecDoorError with amendment17): the four-field trailer, then the guard's
 * formal bound, then Law 6b.
 */
function successorDoorError(body, { law6b = false, field = "body" } = {}) {
  const fail = why => `REPLACE successor refused: ${why} — a successor passes the same door as any filing (Amendment 16, Part D)`
  const big = tooLong(field, body, DEFINITION_BODY_MAX)
  if (big) return fail(big)
  if (law6b) {
    const trailer = trailerError(String(body), 4)
    if (trailer) return fail(`${trailer} (Amendment 17)`)
    const bound = formalBoundError(String(body), "REPLACE successor refused: ")
    if (bound) return bound
    const clause = examplesError(String(body), 4)
    return clause ? fail(`${clause} (Amendment 17)`) : null
  }
  const trailer = trailerError(String(body))
  if (trailer) return fail(trailer)
  return trailerGuardError(String(body), "REPLACE successor refused: ")
}

/**
 * Where /\[\s*formal\s*:[^\]]*\]\s*$/i matches: the index of its "[", or -1. Its "]" can only be
 * the last non-space character, and nothing between the "[" and that "]" may be another "]"; the
 * leftmost "[" after the "]" before it that opens "formal:" (spaces allowed) is the match.
 */
function trailerTailIndex(body) {
  const text = String(body)
  let last = text.length
  while (last > 0 && SPACE.test(text[last - 1])) last--
  if (last === 0 || text[last - 1] !== "]") return -1
  const close = last - 1
  const from = close === 0 ? 0 : text.lastIndexOf("]", close - 1) + 1
  for (let start = text.indexOf("[", from); start !== -1 && start < close; start = text.indexOf("[", start + 1)) {
    let at = start + 1
    while (at < close && SPACE.test(text[at])) at++
    if (at + 6 > close || !keywordAt(text, at, "formal")) continue
    at += 6
    while (at < close && SPACE.test(text[at])) at++
    if (text[at] === ":") return start
  }
  return -1
}

// ── type specimens: Law 6b (Amendment 17, drafted 2026-10-13) ───────────────────────────────
// From the amendment's activation every definition carries an examples clause immediately before
// its Law 6 trailer:  e.g.: <example>; <example>[; ...] [| not: <near-miss>[; ...]]
// The door checks the form only (Amendment 16 Part G is the precedent); judges rule on whether each
// example is a real member under the definition's carve and each near-miss falls outside it. The
// examples / nearMisses arguments write that clause for the caller; they are optional, because the
// door decides whether a definition needs one and a caller may write the clause by hand. The limits
// are the law's, and match the toolbox's --examples / --not. Lengths count Unicode code points.
const SPECIMEN_LIMITS = Object.freeze({ examplesMin: 2, examplesMax: 6, nearMissesMax: 3, itemMax: 120 })
// "e.g.:" in any case, spaces allowed before the colon, not run on from a letter or digit: the
// marker the door reads (the door opens the clause at the last one before the trailer).
const SPECIMEN_CLAUSE = /(?<![\p{L}\p{M}\p{N}])e\.g\.\s*:/iu
// The trailer the clause goes before: where /\[\s*formal\s*:[^\]]*\]\s*$/i would match, read in
// linear time by trailerTailIndex (above). Looser than the door's check on purpose: a malformed
// trailer is still where the clause belongs, and the door refuses the trailer with its own message.
// A near-miss's opener as the door reads it: "not:" in any case, whitespace allowed before the colon.
const NEAR_MISS_OPENER = /^\s*not\s*:/i
// The door's refusal of an example written "not: X" (keeper, 2026-10-14), word for word.
const NEAR_MISS_AFTER_SEMICOLON = 'Law 6b: a near-miss follows "| not:", not "; not:" — write: e.g.: A; B | not: X'

function specimenItems(list, field, what) {
  if (!Array.isArray(list) || list.some(item => typeof item !== "string")) {
    return { error: `${field} must be an array of strings` }
  }
  const items = list.map(item => item.replace(/\s+/g, " ").trim())
  for (const item of items) {
    // The door's test for an item that names something: a letter or a digit.
    if (!/[\p{L}\p{N}]/u.test(item)) return { error: `Law 6b: ${field} has an empty ${what} (no letter or digit); each ${what} names something` }
    if (item.includes(";")) return { error: `Law 6b: an item cannot contain ';' — it separates the items; give each ${what} as its own array element` }
    if (item.includes("|")) return { error: "Law 6b: an item cannot contain '|' — it separates the examples from 'not:'; give near-misses in nearMisses" }
    if (SPECIMEN_CLAUSE.test(item)) return { error: `Law 6b: ${field} takes the items only; the server writes 'e.g.:' itself` }
    if (field === "nearMisses" && NEAR_MISS_OPENER.test(item)) return { error: "Law 6b: nearMisses takes the near-misses only; the server writes '| not:' itself" }
    const length = [...item].length
    if (length > SPECIMEN_LIMITS.itemMax) {
      return { error: `Law 6b: each ${what} is at most ${SPECIMEN_LIMITS.itemMax} characters; "${[...item].slice(0, 40).join("")}…" is ${length}` }
    }
  }
  return { items }
}

// Law 6b (keeper, 2026-10-14): an example that begins "not:" would reach the door as "; not: X", and
// the door refuses that with NEAR_MISS_AFTER_SEMICOLON. Refused here in the door's words, with the
// fix in these arguments: the items from the first "not:" on are near-misses, and the server writes
// "| not:" itself. Nothing is rewritten: the caller sends the call again.
function strayNearMisses(examples, nearMisses) {
  const strings = list => Array.isArray(list) && list.every(item => typeof item === "string")
  if (!strings(examples)) return null // specimenItems names the shape
  const items = examples.map(item => item.replace(/\s+/g, " ").trim())
  const at = items.findIndex(item => NEAR_MISS_OPENER.test(item))
  if (at === -1) return null
  const moved = items.slice(at).map(item => item.replace(NEAR_MISS_OPENER, "").trim())
  const given = strings(nearMisses) ? nearMisses.map(item => item.replace(/\s+/g, " ").trim()) : []
  const near = [...moved, ...given].filter(item => item)
  return `${NEAR_MISS_AFTER_SEMICOLON}. Here: examples ${JSON.stringify(items.slice(0, at))} and nearMisses ${JSON.stringify(near)}; the server writes "| not:" itself`
}

/** The Law 6b clause from examples and optional nearMisses: { clause } or { error }. */
function specimenClause(examples, nearMisses) {
  if (examples === undefined) {
    return { error: "Law 6b: a near-miss rides on an examples clause; give examples too (the clause is e.g.: <example>; <example>[; ...] [| not: <near-miss>[; ...]])" }
  }
  const stray = strayNearMisses(examples, nearMisses)
  if (stray) return { error: stray }
  const ex = specimenItems(examples, "examples", "example")
  if (ex.error) return ex
  const { examplesMin, examplesMax, nearMissesMax } = SPECIMEN_LIMITS
  if (ex.items.length < examplesMin) return { error: `Law 6b: the examples clause names at least ${examplesMin} examples (got ${ex.items.length})` }
  if (ex.items.length > examplesMax) return { error: `Law 6b: the examples clause names at most ${examplesMax} examples (got ${ex.items.length})` }
  let clause = `e.g.: ${ex.items.join("; ")}`
  let near = []
  if (nearMisses !== undefined && !(Array.isArray(nearMisses) && nearMisses.length === 0)) {
    const nm = specimenItems(nearMisses, "nearMisses", "near-miss")
    if (nm.error) return nm
    if (nm.items.length > nearMissesMax) return { error: `Law 6b: the clause names at most ${nearMissesMax} near-misses (got ${nm.items.length})` }
    clause += ` | not: ${nm.items.join("; ")}`
    near = nm.items
  }
  const seen = new Set()
  for (const item of [...ex.items, ...near]) {
    const key = item.toLowerCase() // items are already trimmed with whitespace runs collapsed
    if (seen.has(key)) return { error: `Law 6b: "${item}" appears twice in the clause; each item names a different thing` }
    seen.add(key)
  }
  return { clause }
}

/**
 * A definition body with its Law 6b clause: { body } or { error }. With neither argument, the
 * body exactly as given. Otherwise the clause goes immediately before the body's Law 6 trailer
 * (a trailer on its own line keeps the clause on its own line), or at the end of a body without
 * one, where the door then refuses the missing trailer. A body that already carries an "e.g.:"
 * clause is refused rather than given a second one.
 */
function withTypeSpecimens(body, examples, nearMisses) {
  // An empty list names nothing, the same as leaving the argument out (callers often send []).
  if (Array.isArray(examples) && examples.length === 0) examples = undefined
  if (Array.isArray(nearMisses) && nearMisses.length === 0) nearMisses = undefined
  if (examples === undefined && nearMisses === undefined) return { body }
  const text = typeof body === "string" ? body : ""
  if (SPECIMEN_CLAUSE.test(text)) {
    return { error: "Law 6b: this definition already contains 'e.g.:', and the door reads the last 'e.g.:' before the trailer as the clause; examples/nearMisses would add a second. Write the clause in the text, or take that 'e.g.:' out (in prose, 'e.g.,' reads the same) and use the arguments; not both" }
  }
  const made = specimenClause(examples, nearMisses)
  if (made.error) return made
  const tail = trailerTailIndex(text)
  if (tail === -1) {
    const stem = text.trimEnd()
    return { body: stem ? `${stem} ${made.clause}` : made.clause }
  }
  const before = text.slice(0, tail)
  const stem = before.trimEnd()
  const joint = before.slice(stem.length).includes("\n") ? "\n" : " "
  return { body: `${stem ? stem + joint : ""}${made.clause}${joint}${text.slice(tail)}` }
}

// ── the door's Law 6b check (Amendment 17 draft), before anything is sent ─────────────────────
// examplesError is the app's own (systema-constructum src/core/definitions.ts, Amendment 17 draft with
// the keeper's decision of 2026-10-14), ported line for line, regexes and messages unchanged; it finds
// the trailer with findDoorTrailer, as the app finds it with its own linear reader. It is checked
// only once Law 6b is in force: the adapter cannot read the dial cheaply, so the deploy that activates
// Amendment 17 sets MCP_LAW_6B_IN_FORCE (server.js), and until then a body without the clause passes,
// as at the door. definitionDoorError and successorDoorError (above) call it after the four-field trailer.
const EXAMPLES_CLAUSE = Object.freeze({ MIN_EXAMPLES: 2, MAX_EXAMPLES: 6, MAX_NEAR_MISSES: 3, ITEM_CHARS: 120 })
const EXAMPLES_SHAPE = "e.g.: <example>; <example>[; ...] [| not: <near-miss>[; ...]]"
const EXAMPLES_MARKER = /(?<![\p{L}\p{M}\p{N}])e\.g\.\s*:/giu
const HAS_LETTER_OR_NUMBER = /[\p{L}\p{N}]/u
/** The clause is read up to the trailer of the shape given: `fields` 4 (Amendment 17's, the one Law 6b is read
 *  with at the door, and so the default) or 5 (Amendment 16's, as the app's examplesError(body, 5) reads it). */
function examplesError(body, fields = 4) {
  const trailer = findDoorTrailer(body, fields)
  if (!trailer) return `the Law 6b examples clause stands immediately before the Law 6 trailer, and this definition does not end with one`
  const head = body.slice(0, trailer.index)
  let marker = null
  for (const m of head.matchAll(EXAMPLES_MARKER)) marker = m
  if (!marker) {
    return `a definition names at least ${EXAMPLES_CLAUSE.MIN_EXAMPLES} real instances of what it carves in the Law 6b examples clause, immediately before its Law 6 trailer: ${EXAMPLES_SHAPE}`
  }
  const parts = head.slice(marker.index + marker[0].length).split("|")
  if (parts.length > 2) return `the Law 6b examples clause holds one "|" at most — the one that opens its near-miss part: ${EXAMPLES_SHAPE}`
  let nearText = null
  if (parts.length === 2) {
    const opener = NEAR_MISS_OPENER.exec(parts[1])
    if (!opener) return `a "|" in the Law 6b examples clause opens the near-miss part and is written "| not:" — ${EXAMPLES_SHAPE}`
    nearText = parts[1].slice(opener[0].length)
  }
  const exampleItems = parts[0].split(";").map(s => s.trim())
  if (exampleItems.some(item => NEAR_MISS_OPENER.test(item))) return NEAR_MISS_AFTER_SEMICOLON
  const lists = [["example", exampleItems]]
  if (nearText !== null) lists.push(["near-miss", nearText.split(";").map(s => s.trim())])
  for (const [what, items] of lists) {
    if (items.length === 1 && !items[0]) {
      return what === "example"
        ? `the Law 6b examples clause names no examples — name at least ${EXAMPLES_CLAUSE.MIN_EXAMPLES}, separated by ";": ${EXAMPLES_SHAPE}`
        : `the Law 6b near-miss part names nothing — name one to ${EXAMPLES_CLAUSE.MAX_NEAR_MISSES} after "| not:", or leave the part out (it is optional)`
    }
    for (let i = 0; i < items.length; i++) {
      if (!HAS_LETTER_OR_NUMBER.test(items[i])) {
        return `Law 6b ${what} ${i + 1} is empty — items are separated by ";" and each names something`
      }
    }
  }
  const [, examples] = lists[0]
  if (examples.length < EXAMPLES_CLAUSE.MIN_EXAMPLES) {
    return `the Law 6b examples clause names at least ${EXAMPLES_CLAUSE.MIN_EXAMPLES} examples, separated by ";" — it names ${examples.length}`
  }
  if (examples.length > EXAMPLES_CLAUSE.MAX_EXAMPLES) {
    return `the Law 6b examples clause names at most ${EXAMPLES_CLAUSE.MAX_EXAMPLES} examples — it names ${examples.length}`
  }
  const nearMisses = lists[1]?.[1] ?? []
  if (nearMisses.length > EXAMPLES_CLAUSE.MAX_NEAR_MISSES) {
    return `the Law 6b near-miss part names at most ${EXAMPLES_CLAUSE.MAX_NEAR_MISSES} near-misses — it names ${nearMisses.length}`
  }
  const seen = new Set()
  for (const [what, items] of lists) {
    for (let i = 0; i < items.length; i++) {
      const chars = [...items[i]].length
      if (chars > EXAMPLES_CLAUSE.ITEM_CHARS) {
        return `Law 6b ${what} ${i + 1} is ${chars} characters; the limit is ${EXAMPLES_CLAUSE.ITEM_CHARS} — name the instance, do not describe it`
      }
      const key = items[i].replace(/\s+/g, " ").toLowerCase()
      if (seen.has(key)) return `Law 6b: "${items[i]}" appears twice in the examples clause — each item names a different thing`
      seen.add(key)
    }
  }
  return null
}

// ── Amendment 17's correction (Part O item 2), checked before anything is sent ──────────────────────
// Mode CORRECT corrects one part of one record and strikes nothing: an ENTRY's scope or referent, or a trailer
// field or the examples clause of the head version of a DEFINITION filed after activation. Part O item 7.3 has the
// toolbox and the MCP check the value against the act's standing value and its corrections before they send, by
// the core's reading of the same value (decisions 53 to 55). The adapter cannot import the app's core, so what the
// door checks is ported here line for line: src/core/corrections.ts (correctionValueError, canonicalPartValue,
// partHash), src/core/ladder.ts (validateCorrection's words, replaceOnlyCorrects) and src/core/definitions.ts
// (definitionPartsA17), with the contest route's own checks on the value (src/app/api/contest/route.ts,
// fileCorrection). correction-vectors.test.js holds each to the core's answers (testdata/correction-vectors.json, a
// byte copy of the app's, sha256-pinned; the image's allowlist keeps it out). The core reads the same value with the
// runtime's Unicode (\p{Default_Ignorable_Code_Point}, NFC, toLowerCase); this image is the app's node:24-slim, so
// the two read alike, and the vectors' test says so if a bump ever splits them. Everything here is reached only with
// MCP_LAW_6B_IN_FORCE on (server.js); off, the adapter is release 50's.

/** The door's words (src/core/ladder.ts, src/core/corrections.ts), word for word. */
const CORRECT_NAMES_NO_DEFECT = "a correction names no defect — the part it names is the allegation (Law 30; Amendment 17)"
const CORRECT_WAITS = "another contest is live on this act — a correction is refused while it runs, one live contest per target (Law 30; Amendment 17)"
const CORRECT_NO_REVERSION = "this value is one an upheld correction replaced — a correction may not restore it (Law 30; Amendment 17)"
const CORRECT_NO_CHANGE = "this value is the one the part holds now — a correction names a new value (Law 30; Amendment 17)"
const CORRECT_OLD_DEFINITION = "a definition filed before Amendment 17's activation is replaced whole, not corrected: a definition's parts are corrected only on one filed after it (Law 30; Part O item 2.8)"
const ATTESTED_REPLACE_REFUSED = "attested: a raid can only strike; use CORRECT for a part, or STRIKE with coins"
const REPLACE_ONLY_CORRECTS = "REPLACE refused: the successor changes only the examples or the trailer — use CORRECT for one part (Law 30, Amendment 17)"
const TARGET_NOT_FOUND = "target not found"
const ONLY_CONFIRMED = "only the CONFIRMED record is contested — judge a provisional act instead (Law 18)"
const notTheHead = head => `correct the head version of this entry's definition, ${head} — a correction reaches only the head (Law 30; Amendment 17)`
/** The door's refusal of a correction whose target the reads do not find (404, or another kind under that id). */
const correctionTargetMissing = (targetType, targetId) =>
  ({ status: 409, words: TARGET_NOT_FOUND, door: true, error: `${TARGET_NOT_FOUND}: no ${targetType} ${targetId} is on record. Nothing was sent.` })
/** The contest route's own words (fileCorrection). */
const ROUTE_SCOPE_BLANK = "a corrected scope is one sentence asserting why the construct is human-made and structured to persist — not blank"
const formalTooLong = n => `the Law 6 trailer's formal name is ${n} characters; the limit is ${TRAILER_FORMAL_MAX} — a formal name is a name, not a description`
/** Spec 0.3: a read that serves no `correctable` comes from an application where Amendment 17 is not in force
 *  (the app serves it only with the predicate on); the route would answer the mode as an unknown one. */
const CORRECTION_NOT_IN_FORCE = "a correction is taken from Amendment 17's activation, and this application's reads do not say it is in force"
/** Whether an entry's or a definition's read says Amendment 17 is in force: it serves `correctable` (spec 0.3). */
const readSaysInForce = read => Array.isArray(read?.correctable)
/** Spec 0.3: the one place a surface refuses what the door would admit (decision 53's limit). */
const DOOR_BLIND_SCOPE = "The door cannot see this one on an entry filed before Amendment 17; the law refuses it all the same (Law 30; decision 53)."
/**
 * The keeper's decision 57 (2026-10-16, on spec section 10's question 1): on an entry filed before Amendment 17 the
 * core never hashed the scope as filed, so the door admits a correction that names it, or restores it after another
 * correction replaced it, and its judges see it (decision 53's limit). The toolbox and the MCP read that scope and
 * refuse such a correction before they send, free, with DOOR_BLIND_SCOPE. Set false to send it and let the judges
 * dismiss it (the corrector's 2 coins then burn); a change of mind is this one name.
 */
const REFUSE_DOOR_BLIND_SCOPE = true

/** The parts a correction may name, by target kind (src/core/types.ts ENTRY_ / DEFINITION_CORRECTION_PARTS). */
const CORRECTION_PARTS = Object.freeze({
  ENTRY: Object.freeze(["scope", "referent"]),
  DEFINITION: Object.freeze(["formal", "substrate", "horizon", "explicit", "examples"]),
  EDGE: Object.freeze([]),
  LABEL: Object.freeze([]),
})
const correctionPartsFor = kind => Object.hasOwn(CORRECTION_PARTS, kind) ? CORRECTION_PARTS[kind] : []
const isCorrectionPart = value => typeof value === "string" && (CORRECTION_PARTS.ENTRY.includes(value) || CORRECTION_PARTS.DEFINITION.includes(value))
const SCOPE_MAX = 4000 // LIMITS.SCOPE

// ── the reading of the same value (decisions 54 and 55; src/core/corrections.ts) ──
/** Characters that show nothing: Unicode's Default_Ignorable_Code_Point. */
const INVISIBLE = /\p{Default_Ignorable_Code_Point}/gu
/** Text as it shows: what shows nothing removed, then NFC, then each run of whitespace one space, the ends trimmed. */
const folded = text => text.replace(INVISIBLE, "").normalize("NFC").replace(/\s+/g, " ").trim()
/** The opening of Law 6b's clause at the start of a value (a correction of the examples carries the clause alone). */
const EXAMPLES_CLAUSE_OPENING = /^e\.g\.\s*:/i
/** Law 6b's clause in its canonical form: each item folded and case-folded, each list read as a set (sorted by
 *  UTF-16 code unit, as Array.prototype.sort does). */
function canonicalClause(clause) {
  const body = clause.trim().replace(EXAMPLES_CLAUSE_OPENING, "")
  const [examples, nearPart] = body.split("|")
  const items = text => text.split(";").map(item => folded(item).toLowerCase()).sort()
  const near = nearPart === undefined ? null : items(nearPart.replace(/^\s*not\s*:/i, ""))
  return `e.g.: ${items(examples).join("; ")}${near ? ` | not: ${near.join("; ")}` : ""}`
}
/** A part's value as the door compares it: the referent as given; the trailer's fields folded and case-folded; the
 *  clause in its canonical form; the scope and rider 2's prose folded, their case kept. */
function canonicalPartValue(part, value) {
  switch (part) {
    case "referent": return value
    case "formal": case "substrate": case "horizon": case "explicit": return folded(value).toLowerCase()
    case "examples": return canonicalClause(value)
    default: return folded(value)
  }
}
/** A part's value hash, as the core keeps it: needed only to match a served valueHash or replacedHash. */
const partHash = (part, value) =>
  createHash("sha256").update(`systema.correction.v1\n${part}\n${canonicalPartValue(part, value)}`).digest("hex")

// ── the value's door (correctionValueError) and the route's own checks ──
const CORRECTION_DOOR = "a correction's value passes the door of a filing of its part (Law 30; Amendment 17)"
/** The other trailer fields a field's value is read among: any lawful values, never shown to anyone. */
const TRAILER_PLACEHOLDER = Object.freeze({ formal: "res", substrate: "mind", horizon: "hours", explicit: "no" })
const TRAILER_FIELD_AT = Object.freeze({ formal: 0, substrate: 1, horizon: 2, explicit: 3 })
const trailerWith = (part, value) => {
  const f = { ...TRAILER_PLACEHOLDER, [part]: value }
  return `[formal: ${f.formal} | substrate: ${f.substrate} | horizon: ${f.horizon} | explicit: ${f.explicit}]`
}
/** How many examples-clause markers a text holds (Part A's marker, as the door finds it). */
const examplesMarkerCount = text => [...text.matchAll(EXAMPLES_MARKER)].length

/** The core's correctionValueError: why `value` is not a lawful value for `part`, or null, in the door's words. */
function correctionValueError(part, value) {
  if (!isCorrectionPart(part)) return "a correction names its part: scope or referent (an ENTRY), or formal, substrate, horizon, explicit or examples (a DEFINITION) (Law 30; Amendment 17)"
  if (typeof value !== "string" || value.length === 0) return `a correction carries the new value of its part, ${part} (Law 30; Amendment 17)`
  if (part === "scope") {
    const big = tooLong("scopeJustification", value, SCOPE_MAX)
    return big ? `${CORRECTION_DOOR}: ${big}` : null
  }
  const big = tooLong(part, value, DEFINITION_BODY_MAX)
  if (big) return `${CORRECTION_DOOR}: ${big}`
  if (part === "referent") {
    return value === "THING" || value === "CONCEPT" || value === "WORD" ? null : `${CORRECTION_DOOR}: referent must be THING, CONCEPT, or WORD (Law 3b)`
  }
  if (part === "examples") {
    const clause = value.trim()
    if (!EXAMPLES_CLAUSE_OPENING.test(clause) || examplesMarkerCount(clause) !== 1) {
      return `${CORRECTION_DOOR}: the examples are corrected as the whole Law 6b clause, opening with its one marker: ${EXAMPLES_SHAPE}`
    }
    const why = examplesError(`${clause} ${trailerWith("formal", TRAILER_PLACEHOLDER.formal)}`, 4)
    return why ? `${CORRECTION_DOOR}: ${why}` : null
  }
  const oneField = `${CORRECTION_DOOR}: the value of ${part} is read as one field of the Law 6 trailer, so it holds no "|" or "]" that would end the field`
  if (/[|\]]/.test(value)) return oneField
  const trailer = trailerWith(part, value)
  const why = trailerError(trailer, 4)
  if (why) return `${CORRECTION_DOOR}: ${why}`
  if (findDoorTrailer(trailer, 4)?.fields[TRAILER_FIELD_AT[part]] !== value.trim()) return oneField
  return null
}

/** What POST /api/contest answers a correction's value before it builds the command, or null: a blank scope, the
 *  core's door on the value (a scope trimmed, as the route files it), and a formal name past the guard's bound. */
function correctionRouteError(part, raw) {
  if (part === "scope" && typeof raw === "string" && !raw.trim()) return ROUTE_SCOPE_BLANK
  const value = part === "scope" && typeof raw === "string" ? raw.trim() : raw
  const why = correctionValueError(part, value)
  if (why) return why
  if (part === "formal" && typeof value === "string" && value.trim().length > TRAILER_FORMAL_MAX) return formalTooLong(value.trim().length)
  return null
}

/** The door's refusal of a part that does not belong to the target's kind, or null. */
function correctionKindError(targetType, part) {
  if (correctionPartsFor(targetType).includes(part)) return null
  return `a correction reaches an ENTRY's scope or referent, or a DEFINITION's formal, substrate, horizon, explicit or examples — not ${String(part)} of ${/^[AEIOU]/.test(String(targetType)) ? "an" : "a"} ${targetType} (Law 30; Amendment 17)`
}

// ── a definition's parts under the amendment, and Part P rider 2 ──
/** The core's definitionPartsA17: the four-field trailer and Law 6b's clause (its last marker before the trailer),
 *  with the prose before the marker, or null when the body has not both. */
function definitionPartsA17(body) {
  const text = String(body)
  const t = findDoorTrailer(text, 4)
  if (!t) return null
  const head = text.slice(0, t.index)
  let marker = null
  for (const m of head.matchAll(EXAMPLES_MARKER)) marker = m
  if (!marker) return null
  const tail = head.slice(marker.index)
  const clause = tail.trimEnd()
  const [formal, substrate, horizon, explicit] = t.fields
  return { prose: head.slice(0, marker.index), clause, separator: tail.slice(clause.length), trailer: text.slice(t.index), formal, substrate, horizon, explicit }
}

/** Part P rider 2 (the core's replaceOnlyCorrects): is this successor the target definition's text but for its
 *  examples or its trailer's fields? Only a definition filed after activation is reached (the core keeps its prose
 *  hash; a read says so with `filedUnderAmendment17`), the head or not; the prose compared as it shows. */
function replaceOnlyCorrects(targetBody, successorBody, targetFiledAfter) {
  if (targetFiledAfter !== true || typeof targetBody !== "string" || typeof successorBody !== "string") return false
  const target = definitionPartsA17(targetBody)
  const successor = definitionPartsA17(successorBody)
  return !!target && !!successor && canonicalPartValue("prose", successor.prose) === canonicalPartValue("prose", target.prose)
}

// ── the call's shape ──
/** coins as the route reads them for a raid: a positive amount, else none (0 is no coins). */
const noCoins = value => isNoValue(value) || value === 0
/** A field the route reads as holding nothing: no value, or an object whose every key has none (a replacementSpec,
 *  or a correction, filled only with "" or null). */
const holdsNothing = value => isNoValue(value) ||
  (typeof value === "object" && !Array.isArray(value) && Object.keys(value).every(key => isNoValue(value[key])))
const namesNoSpecimens = list => list === undefined || (Array.isArray(list) && list.length === 0)

/**
 * A contest's arguments as the route reads them for its mode, with the switch on: a key with no value is no field
 * (release 50's reading, isNoValue: models fill every optional field with "", null or {}), so a key the mode does not
 * take is dropped when it carries nothing, as the route drops it. With CORRECT: defect, coins (0 is no coins) and
 * replacementSpec; with STRIKE or REPLACE: correction. The rest goes to the checks as given.
 */
function contestArgsForMode(args) {
  const a = args && typeof args === "object" ? args : {}
  const unread = a.mode === "CORRECT"
    ? { defect: isNoValue, coins: noCoins, replacementSpec: holdsNothing }
    : { correction: holdsNothing }
  return Object.fromEntries(Object.entries(a).filter(([key, value]) => !(Object.hasOwn(unread, key) && unread[key](value))))
}

/** What a contest's mode refuses among the fields it carries (after contestArgsForMode): { error, door? } or null,
 *  `door` when the door itself refuses it in those words (a defect named with CORRECT); the rest the route would
 *  drop unread, so the adapter refuses them as a field the route never reads. */
function contestModeError(a) {
  if (a.mode !== "CORRECT") {
    return a.correction === undefined ? null
      : { error: "correction is for mode CORRECT only: STRIKE and REPLACE take none. Send mode CORRECT to correct one part, or leave correction out. Nothing was sent." }
  }
  if (a.defect !== undefined) return { error: `${CORRECT_NAMES_NO_DEFECT}: leave defect out with mode CORRECT. Nothing was sent.`, door: true }
  if (a.coins !== undefined) return { error: "a correction takes the challenge screen whatever the act's attestations: coins is for a raid, and a correction stakes none. Nothing was sent." }
  if (a.replacementSpec !== undefined) return { error: "a correction seats no successor and strikes nothing: replacementSpec is for mode REPLACE. Nothing was sent." }
  return null
}

/**
 * A correction's part and value as the call gives them, or the refusal of its shape: { correction: { part, value } }
 * or { error, door? }. correction carries part and value and nothing else; for part examples, examples / nearMisses
 * may write the clause instead of value (specimenClause, as for a definition), never both. The value is then put to
 * the route's checks and the door's (correctionRouteError), and the part to the target's kind, in the door's words.
 * The value is sent as the caller wrote it: a referent is not uppercased, nor a scope trimmed (the route trims it).
 */
function correctionFromArgs(a) {
  const given = a.correction && typeof a.correction === "object" && !Array.isArray(a.correction) ? a.correction : {}
  const extra = Object.keys(given).filter(key => key !== "part" && key !== "value" && !isNoValue(given[key]))
  if (extra.length) return { error: `correction carries ${extra.join(", ")}, which the contest route never reads: a correction is {part, value}. Nothing was sent.` }
  const { part } = given
  let { value } = given
  if (!namesNoSpecimens(a.examples) || !namesNoSpecimens(a.nearMisses)) {
    if (part !== "examples") return { error: "examples and nearMisses write the Law 6b clause: with mode CORRECT, only for correction.part examples, the clause they write being the value. Nothing was sent." }
    if (!isNoValue(value)) return { error: "the examples are given once: as correction.value (the whole clause, e.g.: A; B | not: C) or as examples / nearMisses, not both. Nothing was sent." }
    const made = specimenClause(namesNoSpecimens(a.examples) ? undefined : a.examples, namesNoSpecimens(a.nearMisses) ? undefined : a.nearMisses)
    if (made.error) return { error: `${made.error.replace(/\.$/, "")}. Nothing was sent.` }
    value = made.clause
  }
  const door = correctionRouteError(part, value)
  if (door) {
    const meant = part === "referent" && typeof value === "string" && ["THING", "CONCEPT", "WORD"].includes(value.trim().toUpperCase())
      ? ` The value is sent as you wrote it, never uppercased or trimmed for you; if you mean ${value.trim().toUpperCase()}, send that.` : ""
    return { error: `${door}.${meant} Nothing was sent.`, door: true }
  }
  const kind = correctionKindError(a.targetType, part)
  if (kind) return { error: `${kind}. Nothing was sent.`, door: true }
  return { correction: { part, value } }
}

// ── the reads (spec 2.4 and 2.2), and what the door would answer from them ──
/**
 * The values a part has held, oldest first, as the reads serve them: the part as filed (an entry's
 * asFiled.scopeJustification or asFiled.referent once that part is corrected, else its scopeJustification or
 * referent; a definition's asFiled.parts[part] once corrected, else parts[part]), then each upheld correction of the
 * part (`corrections`, oldest first), the last of them the value standing. `subject` is the entry read's `entry`, or
 * a definition's act read (GET /api/act/:id).
 */
function correctionHistory(subject, part) {
  const onEntry = part === "scope" || part === "referent"
  const field = part === "scope" ? "scopeJustification" : part
  const shown = onEntry ? subject?.[field] : subject?.parts?.[part]
  const asFiled = onEntry ? subject?.asFiled?.[field] : subject?.asFiled?.parts?.[part]
  const corrected = (Array.isArray(subject?.corrections) ? subject.corrections : [])
    .filter(c => c && c.part === part && typeof c.value === "string")
  const filed = corrected.length ? asFiled : shown
  return [
    ...(typeof filed === "string" ? [{ value: filed, asFiled: true }] : []),
    ...corrected.map(c => ({ value: c.value, asFiled: false })),
  ]
}

/**
 * No change and reversion (Part O item 2.2; decisions 53 to 55), comparing canonical texts: CORRECT_NO_CHANGE when
 * the value reads as the one standing, CORRECT_NO_REVERSION when it reads as an earlier one, else null. `doorBlind`
 * when only the scope as filed of an entry filed before activation matches: the door never hashed it, so it sees
 * every value a correction recorded but not that one (decision 53's limit).
 */
function correctionHistoryRefusal(part, value, history, { scopeUnhashed = false } = {}) {
  if (!history.length || typeof value !== "string") return null
  const read = v => canonicalPartValue(part, v)
  const proposed = read(value)
  const standing = history[history.length - 1]
  const refusal = read(standing.value) === proposed ? CORRECT_NO_CHANGE
    : history.slice(0, -1).some(v => read(v.value) === proposed) ? CORRECT_NO_REVERSION : null
  if (!refusal) return null
  const doorBlind = scopeUnhashed && part === "scope" && !history.some(v => !v.asFiled && read(v.value) === proposed)
  return { refusal, standing: standing.value, doorBlind }
}

/** Which of the entry read's howToContest parts holds a correction's part (lib/contestHowTo.ts CONTEST_PARTS). */
const CONTEST_PART_OF = Object.freeze({
  scope: "scope", referent: "referent", examples: "examples",
  formal: "trailer field", substrate: "trailer field", horizon: "trailer field", explicit: "trailer field",
})

/**
 * Whether a contest live on the act holds a correction back, read from the part's own `correct` route on the entry
 * read (spec 2.2) and from nothing else: { liveContest } or null. The record's route and its `liveContest` count a
 * raid coalition past its clock, which the door's sweep expires before it reads (the vectors' states row "a raid's
 * coalition past its clock" is admitted); the `correct` route reads a live contest as the door does. The contract
 * read, kept in this one place: howToContest.parts[] { part, targetType, targetId, correct: { route: "open" |
 * "closed", note?, liveContest?, call? } }; a route closed whose note carries CORRECT_WAITS's words, or that names
 * its liveContest, is closed for a live contest. Anything else (no route served, open, closed for another reason,
 * which `correctable` already answers) holds nothing back here, and the door decides, free.
 */
function correctionWaits(howToContest, targetType, targetId, part) {
  const parts = Array.isArray(howToContest?.parts) ? howToContest.parts : []
  const howTo = parts.find(p => p && p.part === CONTEST_PART_OF[part] && p.targetType === targetType && p.targetId === targetId)
  const route = howTo?.correct
  if (!route || typeof route !== "object" || Array.isArray(route)) return null
  if (route.route !== "closed" && route.route !== "live") return null
  const live = typeof route.liveContest === "string" && route.liveContest ? route.liveContest : null
  if (!live && !(typeof route.note === "string" && route.note.includes(CORRECT_WAITS))) return null
  return { liveContest: live }
}

/** The head of an entry's carving, from the entry read's definitions (acceptedDefinitionHead: the ACCEPTED version
 *  with the highest number), or null where the read cannot tell. */
function definitionHead(definitions, targetId) {
  const accepted = (Array.isArray(definitions) ? definitions : [])
    .filter(d => d && d.status === "ACCEPTED" && Number.isFinite(d.version))
  if (!accepted.length) return null
  const top = Math.max(...accepted.map(d => d.version))
  const heads = accepted.filter(d => d.version === top)
  if (heads.some(d => d.id === targetId)) return targetId
  return heads.length === 1 ? heads[0].id : null
}

/**
 * What the door would answer a correction, read before anything is sent from the application's own reads (spec 4.2
 * and 0.3), or null to send it: { status: 409, error, words, door }, `words` the core's or 0.3's. `door` is true when
 * the door itself would refuse the correction in those words; it is false for 0.3's two: a read that does not say the
 * amendment is in force, and the scope as filed of an entry filed before activation, which the door cannot see and the
 * law refuses all the same (decision 53). `subject` is the target's read (an ENTRY: the entry read's `entry`; a
 * DEFINITION: its act read), `entryRead` the whole entry read (a DEFINITION's: its entry's), whose howToContest carries
 * the part's `correct` route and whose definitions name the head. In the door's order: in force, the act confirmed, the
 * part open (the head, filed after activation), no contest live, no change, no reversion. What only the door can know
 * (the balance, the shown body's length, a race) is the door's, free.
 */
function correctionReadRefusal({ targetType, targetId, part, value }, subject, entryRead) {
  const refused = (words, detail = "", door = true) => ({ status: 409, words, door, error: `${words}.${detail} Nothing was sent.` })
  if (!readSaysInForce(subject)) return refused(CORRECTION_NOT_IN_FORCE, "", false)
  if (subject.status !== "ACCEPTED") return refused(ONLY_CONFIRMED, ` ${targetType} ${targetId} is ${subject.status ?? "of no status served"}.`)
  if (!subject.correctable.includes(part)) {
    if (targetType !== "DEFINITION") return null
    const head = definitionHead(entryRead?.entry?.definitions, targetId)
    if (head && head !== targetId) return refused(notTheHead(head))
    if (subject.filedUnderAmendment17 === false) return refused(CORRECT_OLD_DEFINITION)
    return null
  }
  const waits = correctionWaits(entryRead?.howToContest, targetType, targetId, part)
  if (waits) return refused(CORRECT_WAITS, waits.liveContest ? ` Live on it: ${waits.liveContest}; judge it, and correct the act when it concludes.` : "")
  const found = correctionHistoryRefusal(part, value, correctionHistory(subject, part),
    { scopeUnhashed: targetType === "ENTRY" && subject.filedUnderAmendment17 === false })
  if (!found || (found.doorBlind && !REFUSE_DOOR_BLIND_SCOPE)) return null
  return refused(found.refusal, ` ${standsAs(part, found.standing)}${found.doorBlind ? ` ${DOOR_BLIND_SCOPE}` : ""}`, !found.doorBlind)
}

/**
 * The tail of a no-change or reversion refusal, as the toolbox prints it (systema_tools.py, contest --correct):
 * the part by its name, the examples by their clause's, and the value standing as player text, whole, on one line,
 * inside «…», a guillemet inside it shown as ‹ › so it cannot close its own quotation (_quoted).
 */
function standsAs(part, standing) {
  const text = String(standing ?? "").trim().replace(/\s*\n\s*/g, " ").replace(/«/g, "‹").replace(/»/g, "›")
  return `${part === "examples" ? "The examples clause" : `The ${part}`} stands as: «${text}».`
}

/**
 * The route a STRIKE or a REPLACE of this record takes, as the entry read serves it (howToContest): an entry's
 * parts' route, a definition's (the carving's part, or its line among the other versions), an edge's line; or null.
 */
function servedRecordRoute(howToContest, targetType, targetId) {
  const parts = Array.isArray(howToContest?.parts) ? howToContest.parts : []
  const held = parts.find(p => p && p.targetType === targetType && p.targetId === targetId && typeof p.route === "string")
  if (held) return held.route
  const listed = targetType === "DEFINITION" ? howToContest?.definitions : targetType === "EDGE" ? howToContest?.edges : null
  const line = (Array.isArray(listed) ? listed : []).find(r => r && r.id === targetId)
  return typeof line?.route === "string" ? line.route : null
}

/**
 * What the door would answer a REPLACE under Amendment 17, from the reads, or null: Part P rider 2 on a confirmed
 * definition filed after activation (its act read says filedUnderAmendment17: true; its prose as filed is
 * asFiled.body's, else the body's), then the refusal of a REPLACE on an act another player has attested (the
 * served route `raid`, where the entry read says the amendment is in force: release 50's route is `raid` for any
 * open attestation, the author's own included, and its door turns such a REPLACE into a raid). `subject` is a
 * DEFINITION's or an EDGE's act read (null for an ENTRY), `entryRead` the read of the entry that holds the target's
 * route. Either read missing: the door decides, free. { status: 409, error, words, door: true } or null.
 */
function replaceReadRefusal({ targetType, targetId, replacementSpec }, subject, entryRead) {
  const refused = words => ({ status: 409, words, door: true, error: `${words}. Nothing was sent.` })
  if (targetType === "DEFINITION" && subject?.status === "ACCEPTED" && typeof replacementSpec?.body === "string") {
    const filed = typeof subject.asFiled?.body === "string" ? subject.asFiled.body : subject.note
    if (replaceOnlyCorrects(filed, replacementSpec.body, subject.filedUnderAmendment17)) return refused(REPLACE_ONLY_CORRECTS)
  }
  if (readSaysInForce(entryRead?.entry) && servedRecordRoute(entryRead.howToContest, targetType, targetId) === "raid") return refused(ATTESTED_REPLACE_REFUSED)
  return null
}

/**
 * Whether a contest is live on a definition, as the entry read serves it (howToContest), so a REPLACE of it waits
 * until that contest concludes (one live contest per act): its record's route `live` (a challenge live on it, or a
 * raid opened before Amendment 17 running on alone), a `liveContest` named on its record's part or line, or its
 * parts' `correct` route closed for a live contest (correctionWaits, the correction's own reader).
 */
function replaceWaits(howToContest, definitionId) {
  if (servedRecordRoute(howToContest, "DEFINITION", definitionId) === "live") return true
  const named = r => r && typeof r === "object" && typeof r.liveContest === "string" && r.liveContest !== ""
  const parts = Array.isArray(howToContest?.parts) ? howToContest.parts : []
  const lines = Array.isArray(howToContest?.definitions) ? howToContest.definitions : []
  if (parts.some(p => p && p.targetType === "DEFINITION" && p.targetId === definitionId && named(p))) return true
  if (lines.some(line => line && line.id === definitionId && named(line))) return true
  return ["formal", "examples"].some(part => correctionWaits(howToContest, "DEFINITION", definitionId, part) !== null)
}

/**
 * Part O item 2.10, read literally (the lead's decision on the critic's gap 8): a REPLACE of a corrected definition is
 * pre-filled from its shown head. With the switch on, each confirmed definition in the entries tool's exact read that
 * carries upheld corrections (the head, or an earlier version corrected while it was the head) also carries
 * `replaceBody`: its body as shown, the corrections applied (the read's own `body`, exactly), the replacementSpec.body
 * a REPLACE of it starts from. The record keeps the text as filed (`asFiled.body`), and a body copied from that would
 * undo the corrections, which no door refuses (rider 2 compares only the prose). A shown body need not pass the door
 * again (the core's known corner, the vectors' `shown` rows with doorOk false), and the preflight runs the successor
 * door on whatever is sent. An uncorrected definition's body is its text as filed and carries no `replaceBody`; nor
 * does one on the served route `raid` (`howToContest`, the entry read's: another player has attested it), where a
 * raid can only strike and a REPLACE is refused at the door (before the amendment, filed as a strike-only raid,
 * its successor never seated), as the toolbox's show prints a raid's STRIKE alone (_RAID_REFUSES_REPLACE); nor,
 * the lead's decision (2026-10-17), one a contest is live on (replaceWaits), where one live contest per act holds a
 * REPLACE back until it concludes, as the toolbox's show prints no REPLACE then.
 */
function withReplaceBodies(entry, howToContest) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return entry
  const prefilled = definition => definition && typeof definition === "object" && definition.status === "ACCEPTED" &&
    Array.isArray(definition.corrections) && definition.corrections.length > 0 && typeof definition.body === "string" &&
    servedRecordRoute(howToContest, "DEFINITION", definition.id) !== "raid" && !replaceWaits(howToContest, definition.id)
    ? { ...definition, replaceBody: definition.body } : definition
  return {
    ...entry,
    ...(Array.isArray(entry.definitions) ? { definitions: entry.definitions.map(prefilled) } : {}),
    ...(entry.currentDefinition ? { currentDefinition: prefilled(entry.currentDefinition) } : {}),
  }
}

module.exports = {
  REFERENT_READING,
  A17_CANON,
  ATTESTED_REPLACE_REFUSED,
  CORRECTION_NOT_IN_FORCE,
  CORRECTION_PARTS,
  CORRECT_NAMES_NO_DEFECT,
  CORRECT_NO_CHANGE,
  CORRECT_NO_REVERSION,
  CORRECT_OLD_DEFINITION,
  CORRECT_WAITS,
  DOOR_BLIND_SCOPE,
  LIST_LAW,
  LIST_OF_TARGET,
  EXAMPLES_SHAPE,
  LABEL_HOW_TO_CONTEST,
  LABEL_HOW_TO_CONTEST_A17,
  NEAR_MISS_AFTER_SEMICOLON,
  PETITION_EDGE_NOT_COUNTED,
  QUEUE_BUCKETS,
  REFUSE_DOOR_BLIND_SCOPE,
  REPLACE_ONLY_CORRECTS,
  ROUTE_SCOPE_BLANK,
  TRAILER_EPOCH_DROPPED,
  TRAILER_SHAPE_A17,
  TRAILER_FORMAL_MAX,
  SPECIMEN_LIMITS,
  annotateContestScreens,
  canonicalJson,
  canonicalPartValue,
  childCommandId,
  compactJudgeQueue,
  contestArgsForMode,
  contestModeError,
  correctionFromArgs,
  correctionHistory,
  correctionHistoryRefusal,
  correctionKindError,
  correctionReadRefusal,
  correctionRouteError,
  correctionTargetMissing,
  correctionValueError,
  correctionWaits,
  definitionDoorError,
  definitionPartsA17,
  derivedCommandId,
  examplesError,
  explicitCommandId,
  filingRoomPreflight,
  findDoorTrailer,
  formalTooLong,
  orientActor,
  orientWithoutStakeAnchors,
  partHash,
  providerTurnSuccess,
  replaceOnlyCorrects,
  replaceReadRefusal,
  replaceWaits,
  screenButtons,
  screenListKind,
  strikeReasoning,
  servedRecordRoute,
  standsAs,
  successorDoorError,
  successorShapeError,
  tooLong,
  trailerError,
  trailerOpenings,
  trailerTailIndex,
  specimenClause,
  withLabelHowTo,
  withReplaceBodies,
  withTypeSpecimens,
}
