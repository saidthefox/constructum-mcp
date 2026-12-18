// The switch the suite runs under: MCP_LAW_6B_IN_FORCE, read as server.js reads it (unset or empty is off). Every
// adapter a test starts inherits it, so `node --test` holds release 50's adapter (ae9e3aa) and
// `MCP_LAW_6B_IN_FORCE=1 node --test` the adapter Amendment 17's ceremony switches on (its step 3.3). A test of one
// side of the switch names that side in the environment it gives the adapter (server.test.js, LAW_6B_ON and
// LAW_6B_UNSET); a test of anything else files what the door in force admits and holds the words in force, through
// inForce. node --test does not run it (its name matches none of the runner's patterns), and the image leaves it out
// (the Dockerfile's one COPY, .dockerignore).
function suiteSwitch(raw = process.env.MCP_LAW_6B_IN_FORCE) {
  if (raw === undefined || raw === "") return false
  const value = raw.trim().toLowerCase()
  if (["1", "true", "on", "yes"].includes(value)) return true
  if (["0", "false", "off", "no"].includes(value)) return false
  throw new Error("MCP_LAW_6B_IN_FORCE must be 1/true/on/yes or 0/false/off/no")
}

const LAW_6B_IN_FORCE = suiteSwitch()

/** What holds under the suite's switch: release 50's, or with the switch on Amendment 17's. */
const inForce = (release50, amendment17) => LAW_6B_IN_FORCE ? amendment17 : release50

module.exports = { LAW_6B_IN_FORCE, inForce }
