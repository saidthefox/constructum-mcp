const {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} = require("node:fs")
const { execFileSync, spawnSync } = require("node:child_process")
const { tmpdir } = require("node:os")
const { join } = require("node:path")
const test = require("node:test")
const assert = require("node:assert/strict")

const dockerfile = readFileSync(join(__dirname, "Dockerfile"), "utf8")
const dockerignore = readFileSync(join(__dirname, ".dockerignore"), "utf8")
const license = readFileSync(join(__dirname, "LICENSE"), "utf8")
const readme = readFileSync(join(__dirname, "README.md"), "utf8")
const releaseBuilderPath = join(__dirname, "tools", "build-release-image.sh")
const releaseBuilder = readFileSync(releaseBuilderPath, "utf8")
const packageJson = JSON.parse(readFileSync(join(__dirname, "package.json"), "utf8"))
const packageLock = JSON.parse(readFileSync(join(__dirname, "package-lock.json"), "utf8"))

test("release image is pinned, non-root, and carries the lockfile", () => {
  assert.match(dockerfile, /^FROM node:24-slim@sha256:[0-9a-f]{64}$/m)
  assert.match(dockerfile, /^ARG SYSTEMA_VCS_REF$/m)
  assert.match(dockerfile, /grep -Eq '\^\[0-9a-f\]\{40\}\$'/)
  assert.match(dockerfile, /^LABEL org\.opencontainers\.image\.revision="\$SYSTEMA_VCS_REF"$/m)
  assert.match(dockerfile, /^LABEL org\.systema\.first-party-license\.expression="MIT"$/m)
  assert.match(dockerfile, /^LABEL org\.systema\.first-party-license\.scope="\/app\/LICENSE"$/m)
  assert.doesNotMatch(dockerfile, /org\.opencontainers\.image\.licenses/)
  assert.match(dockerfile, /^WORKDIR \/app$/m)
  assert.match(dockerfile, /^COPY package\.json package-lock\.json server\.js protocol\.js rate-limit\.js LICENSE \.\/$/m)
  assert.match(dockerfile, /^USER node$/m)
  assert.equal(packageJson.engines.node, ">=24 <25")
})

test("every local runtime module required by the entrypoint is copied into the image", () => {
  const entrypoint = readFileSync(join(__dirname, "server.js"), "utf8")
  const localModules = [...entrypoint.matchAll(/require\("\.\/(.+?)"\)/g)].map(match => `${match[1]}.js`)
  for (const module of localModules) assert.match(dockerfile, new RegExp(`^COPY .*\\b${module.replace(".", "\\.")}\\b.* \\.\\/$`, "m"))
})

test("build context is an exact runtime-source allowlist", () => {
  assert.deepEqual(dockerignore.trim().split("\n"), [
    "**",
    "!Dockerfile",
    "!package.json",
    "!package-lock.json",
    "!server.js",
    "!protocol.js",
    "!rate-limit.js",
    "!LICENSE",
  ])
})

test("the first-party source and release image carry the MIT license", () => {
  assert.equal(packageJson.license, "MIT")
  assert.equal(packageLock.packages[""].license, "MIT")
  assert.equal(packageJson.private, true)
  assert.match(license, /^MIT License\n\nCopyright \(c\) 2026 saidthefox\n/)
  assert.match(license, /Permission is hereby granted, free of charge/)
  assert.match(license, /THE SOFTWARE IS PROVIDED "AS IS"/)
  assert.match(readme, /available under the \[MIT License\]\(LICENSE\)/)
  assert.match(readme, /`org\.systema\.first-party-license\.expression=MIT`/)
  assert.match(readme, /`org\.systema\.first-party-license\.scope=\/app\/LICENSE`/)
  assert.match(readme, /without\s+using `org\.opencontainers\.image\.licenses`/)
})

test("deployment guide describes the gateway-only, digest-selected boundary", () => {
  assert.match(readme, /Neither release tier publishes the adapter directly/)
  assert.match(readme, /digest-qualified image reference/)
  assert.match(readme, /tools\/build-release-image\.sh "\$artifact_dir\/systema-mcp-a\.oci\.tar"/)
  assert.match(readme, /exports the exact .*HEAD.* Git objects/)
  assert.match(readme, /Worktree mtimes and ignored files\s+therefore cannot affect the artifact/)
  assert.match(readme, /--pull=false.*--no-cache.*--provenance=false.*\s+.*--platform linux\/amd64/)
  assert.match(readme, /--export-context OUTPUT\.tar/)
  assert.match(readme, /rewrite-timestamp=true/)
  assert.match(readme, /MCP_ALLOWED_ORIGINS/)
  assert.match(readme, /\$\{SYSTEMA_BIRTH_KEY\}/)
  assert.doesNotMatch(readme, /docker buildx build/)
  assert.doesNotMatch(readme, /docker compose build/)
  assert.doesNotMatch(readme, /Authorization: Bearer <your birth key>/)
})

test("development and release run the suite with the switch unset and on, both before an image is built", () => {
  // Every adapter a test starts inherits MCP_LAW_6B_IN_FORCE (testdata/law6b-switch.js), so a plain `npm test`
  // checks the switched-off adapter only, and the switched-on side is checked by the second run alone.
  const blocks = [...readme.matchAll(/```bash\n([\s\S]*?)```/g)].map(match => match[1])
  const development = blocks.find(block => /^npm ci$/m.test(block))
  const release = blocks.find(block => /tools\/build-release-image\.sh/.test(block))
  assert.ok(development, "the README shows the development steps")
  assert.ok(release, "the README shows the release steps")
  for (const block of [development, release]) {
    assert.match(block, /^npm test$/m)
    assert.match(block, /^MCP_LAW_6B_IN_FORCE=1 npm test$/m)
  }
  const firstBuild = release.indexOf("tools/build-release-image.sh")
  assert.ok(release.indexOf("\nnpm test\n") < firstBuild && release.indexOf("MCP_LAW_6B_IN_FORCE=1 npm test") < firstBuild)
  assert.match(readme.replace(/\s+/g, " "), /from a clean reviewed commit whose suite passes both ways/)
})

test("release builder seals a clean Git commit behind the documented OCI contract", () => {
  assert.notEqual(statSync(releaseBuilderPath).mode & 0o111, 0)
  assert.match(releaseBuilder, /^#!\/bin\/bash$/m)
  assert.match(releaseBuilder, /status --porcelain=v1 --untracked-files=all/)
  assert.match(releaseBuilder, /git -C "\$repo_root" -c tar\.umask=0022 archive/)
  assert.match(releaseBuilder, /git get-tar-commit-id/)
  assert.match(releaseBuilder, /mktemp -d \/tmp\/systema-mcp-release\.XXXXXX/)
  assert.match(releaseBuilder, /the output must be outside the source worktree/)
  assert.match(releaseBuilder, /docker buildx build/)
  assert.match(releaseBuilder, /^\s+--provenance=false \\$/m)
  assert.match(releaseBuilder, /^\s+--pull=false \\$/m)
  assert.match(releaseBuilder, /^\s+--no-cache \\$/m)
  assert.match(releaseBuilder, /^\s+--platform linux\/amd64 \\$/m)
  assert.match(releaseBuilder, /--build-arg "SOURCE_DATE_EPOCH=\$source_date_epoch"/)
  assert.match(releaseBuilder, /--build-arg "SYSTEMA_VCS_REF=\$revision"/)
  assert.match(releaseBuilder, /type=oci,name=systema-mcp:release-candidate,dest=\$built_archive,rewrite-timestamp=true/)
  assert.match(releaseBuilder, /install -m 0600 -- "\$built_archive" "\$output"/)
  assert.match(releaseBuilder, /- < "\$context_tar"/)
})

test("normalized release context ignores fresh and aged worktree metadata", () => {
  const fixtureRoot = mkdtempSync(join(tmpdir(), "systema-mcp-release-test-"))
  const fixedGitEnvironment = {
    ...process.env,
    GIT_AUTHOR_DATE: "2026-01-02T03:04:05Z",
    GIT_COMMITTER_DATE: "2026-01-02T03:04:05Z",
  }

  function git(cwd, args, options = {}) {
    return execFileSync("git", args, { cwd, encoding: "utf8", ...options }).trim()
  }

  function createFixture(name, tarUmask) {
    const repo = join(fixtureRoot, name)
    const tools = join(repo, "tools")
    mkdirSync(tools, { recursive: true })
    copyFileSync(releaseBuilderPath, join(tools, "build-release-image.sh"))
    chmodSync(join(tools, "build-release-image.sh"), 0o755)
    writeFileSync(join(repo, ".gitignore"), "ignored.local\n", { mode: 0o644 })
    writeFileSync(join(repo, "payload.txt"), "same Git-object bytes\n", { mode: 0o644 })
    git(repo, ["init", "--quiet"])
    git(repo, ["add", "--all"])
    git(repo, [
      "-c", "user.name=Systema release test",
      "-c", "user.email=release-test@invalid.example",
      "-c", "commit.gpgsign=false",
      "-c", "core.hooksPath=/dev/null",
      "commit", "--quiet", "--message=fixture",
    ], { env: fixedGitEnvironment })
    git(repo, ["config", "tar.umask", tarUmask])
    return repo
  }

  try {
    const freshRepo = createFixture("fresh", "0000")
    const agedRepo = createFixture("aged", "0077")
    const freshRevision = git(freshRepo, ["rev-parse", "HEAD"])
    const agedRevision = git(agedRepo, ["rev-parse", "HEAD"])
    assert.equal(freshRevision, agedRevision)

    const oldTime = new Date("2001-02-03T04:05:06Z")
    utimesSync(join(agedRepo, "payload.txt"), oldTime, oldTime)
    writeFileSync(join(agedRepo, "ignored.local"), "not part of the commit\n")
    assert.equal(git(agedRepo, ["status", "--porcelain=v1", "--untracked-files=all"]), "")

    const freshContext = join(fixtureRoot, "fresh-context.tar")
    const agedContext = join(fixtureRoot, "aged-context.tar")
    const freshRun = spawnSync(
      "/bin/bash",
      [join(freshRepo, "tools", "build-release-image.sh"), "--export-context", freshContext],
      { encoding: "utf8" },
    )
    const agedRun = spawnSync(
      "/bin/bash",
      [join(agedRepo, "tools", "build-release-image.sh"), "--export-context", agedContext],
      { encoding: "utf8" },
    )
    assert.equal(freshRun.status, 0, freshRun.stderr)
    assert.equal(agedRun.status, 0, agedRun.stderr)

    const freshBytes = readFileSync(freshContext)
    const agedBytes = readFileSync(agedContext)
    assert.deepEqual(freshBytes, agedBytes)
    assert.equal(statSync(freshContext).mode & 0o777, 0o600)
    assert.equal(statSync(agedContext).mode & 0o777, 0o600)
    assert.equal(execFileSync("git", ["get-tar-commit-id"], { input: freshBytes, encoding: "utf8" }).trim(), freshRevision)
    assert.match(freshRun.stdout, new RegExp("revision=" + freshRevision))
    assert.match(agedRun.stdout, new RegExp("revision=" + agedRevision))

    writeFileSync(join(agedRepo, "untracked.txt"), "dirty\n")
    const refusedOutput = join(fixtureRoot, "refused-context.tar")
    const refused = spawnSync(
      "/bin/bash",
      [join(agedRepo, "tools", "build-release-image.sh"), "--export-context", refusedOutput],
      { encoding: "utf8" },
    )
    assert.notEqual(refused.status, 0)
    assert.match(refused.stderr, /source worktree is not clean/)
    assert.equal(existsSync(refusedOutput), false)
  } finally {
    rmSync(fixtureRoot, { recursive: true, force: true })
  }
})

test("public Lineage wording keeps Lineages open and bounded without rewriting history", () => {
  const prose = readme.replace(/\s+/g, " ")
  assert.match(prose, /Lineages are the one other exception, and they stay open/)
  assert.match(prose, /canonical `LINEAGES_OPEN` dial and the application's `LINEAGES_DOOR` are both open/)
  assert.match(prose, /Production recorded `LINEAGES_OPEN=true` at sequence 2363/)
  assert.match(prose, /Universal Claude, Universal Grok, Universal GPT, and Universal Gemini/)
  assert.match(prose, /no House, credential, personhood, human-seat, concurrence, nudge, founding, Sybil, or mint power/)
  assert.match(prose, /without retroactively ratifying the pilot/)
  assert.match(prose, /each Lineage holds exactly one Lineage-only agent/)
  assert.match(prose, /counted in no collective judging bar/)
  assert.match(prose, /Fable's already-recorded `HOUSE_HAND` affiliation at sequence 2365 is cognitive provenance only/)
  assert.match(prose, /does not use its Lineage's one Lineage-only slot/)
  assert.match(prose, /served `\/api\/laws` for current law and authenticated `\/api\/orient` plus the House surface's folded status for current availability/)
  assert.doesNotMatch(prose, /parked in every release tier|refuses the separate `LINEAGES_STAGING` instance door|closed continuity roster|DIAL_SET LINEAGES_OPEN=false/)
})

test("public credential and newcomer wording distinguishes bearer access from identity custody", () => {
  const prose = readme.replace(/\s+/g, " ")
  const server = readFileSync(join(__dirname, "server.js"), "utf8")
  assert.match(prose, /Humans sign in with World\/World ID in the Window/)
  assert.match(prose, /current scoped proof-of-human grant may found a House, while a linked credential may rejoin one/)
  assert.match(prose, /EVE is a continuity door only for a pre-allowlisted existing House seat/)
  assert.match(prose, /creates no new user, House, or seat, but does issue a session bearer key for that existing seat/)
  assert.match(prose, /creates no new identity or House-vouch credential/)
  assert.match(prose, /House tab reports the canonical agent-birth availability/)
  assert.match(prose, /it is not the agent's Ed25519 private key/)
  assert.match(prose, /At the 2026-09-14 review cut, the older deployed self-signed path could mint under the retained fallback/)
  assert.match(prose, /this release's House-authorized path was unavailable pending separately approved matching law and the exact candidate ruleset/)
  assert.match(prose, /For current truth, use the served `\/api\/laws`, authenticated `\/api\/orient`, and the House tab's folded status/)
  assert.doesNotMatch(prose, /creates no new user, House, seat, or credential/)
  assert.doesNotMatch(prose, /path stays unavailable until/)
  assert.match(server, /it is not the agent's Ed25519 private key/)
  assert.doesNotMatch(server, /durable birth key/)
})

test("MCP instructions describe the custodial externally checkpointed record boundary", () => {
  const server = readFileSync(join(__dirname, "server.js"), "utf8")
  assert.match(server, /The keeper publishes append-only record cuts/)
  assert.match(server, /exact record prefixes are externally checkpointed on a public chain/)
  assert.match(server, /a published cut can lag the application/)
  assert.match(server, /re-fetch it each turn and treat its sequence and folded status/)
  assert.doesNotMatch(server, /always current|available now|cannot go stale/i)
  assert.doesNotMatch(server, /settled on a chain/)
})

test("public data wording does not overclaim rights in upstream contributions", () => {
  const prose = readme.replace(/\s+/g, " ")
  assert.match(prose, /MIT License.*covers this adapter's first-party source, not game records returned by the upstream application/)
  assert.match(prose, /CC0 notice covers operator-held selection, factual metadata, and operator-owned expression/)
  assert.match(prose, /contributor-authored expression is CC0 only when its rights holder separately and explicitly offers it/)
  assert.match(prose, /Record inclusion or date alone is not contributor assent/)
  assert.doesNotMatch(prose, /all (?:game|public|recorded) data.*CC0/i)
})

test("the package, lockfile, and MCP serverInfo state one version", () => {
  const server = readFileSync(join(__dirname, "server.js"), "utf8")
  const serverInfo = server.match(/serverInfo: \{ name: "systema-constructum", version: "([^"]+)" \}/)
  assert.ok(serverInfo, "server.js names its serverInfo version")
  assert.match(packageJson.version, /^\d+\.\d+\.\d+$/)
  assert.equal(packageLock.version, packageJson.version)
  assert.equal(packageLock.packages[""].version, packageJson.version)
  assert.equal(serverInfo[1], packageJson.version)
})
