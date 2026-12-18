const { createHash } = require("node:crypto")

function opaque(value) { return createHash("sha256").update(value).digest("hex") }

function createRateLimiter({ rate, networkRate, windowMs = 60_000, clock = Date.now }) {
  const subjectHits = new Map()
  const networkHits = new Map()

  function hitLimited(map, key, ceiling, now) {
    const hit = map.get(key)
    if (!hit || now - hit.at > windowMs) {
      map.set(key, { n: 1, at: now })
      return false
    }
    return ++hit.n > ceiling
  }

  function limited(req) {
    const now = clock()
    const peer = String(req.socket.remoteAddress || "?")
    const auth = String(req.headers.authorization || "").trim()
    const session = String(req.headers["mcp-session-id"] || "").trim()
    const subject = auth
      ? `auth:${opaque(auth)}`
      : session
        ? `session:${opaque(session)}`
        : `peer:${peer}`

    // Once a subject has spent its own allowance, reject it without charging the shared peer.
    // For every other request, reserve peer capacity before creating or advancing a subject bucket.
    // This both preserves fairness behind Window and bounds distinct-credential allocation per peer.
    const subjectHit = subjectHits.get(subject)
    if (subjectHit && now - subjectHit.at <= windowMs && subjectHit.n >= rate) return true
    if (hitLimited(networkHits, peer, networkRate, now)) return true
    return hitLimited(subjectHits, subject, rate, now)
  }

  function sweep() {
    const now = clock()
    for (const map of [subjectHits, networkHits]) {
      for (const [key, hit] of map) if (now - hit.at > windowMs) map.delete(key)
    }
  }

  // Exposed only to in-process checks; no bucket keys or credential-derived hashes leave the module.
  function bucketCounts() {
    return { subjects: subjectHits.size, networks: networkHits.size }
  }

  return Object.freeze({ limited, sweep, bucketCounts })
}

module.exports = { createRateLimiter }
