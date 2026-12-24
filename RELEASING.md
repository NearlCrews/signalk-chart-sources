# Releasing

Publishing requires two explicit approvals:

1. Approval to create the version tag and publish the GitHub release.
2. Approval of the protected `npm` deployment environment before npm publication.

Do not create a tag, publish a GitHub release, or approve npm deployment without final maintainer
approval.

## Trusted publishing

The publish workflow authenticates to npm only through OIDC trusted publishing. The repository has an
`npm` environment with a required reviewer, the workflow references that environment, and only the
publish job requests `id-token: write`. Releases already publish this way, and the repository holds no
`NPM_TOKEN` secret, so the publish job has no token to fall back to. Keep it that way.

The trusted-publisher relationship names the workflow file and the environment. Renaming either, or
moving the repository, breaks publication until the relationship is registered again. The workflow
must exist on the default branch before it can be registered. From an npm-authenticated CLI using a
current npm release with trusted-publishing support, run:

```bash
npm trust github signalk-chart-sources \
  --file npm-publish.yml \
  --repo NearlCrews/signalk-chart-sources \
  --env npm \
  --allow-publish \
  --yes
```

Confirm the relationship:

```bash
npm trust list signalk-chart-sources
```

## Prepare a release

1. Confirm the working tree contains only intended changes.
2. Choose the version according to the actual compatibility impact of the Unreleased section.
   Breaking runtime or type-contract changes require a new minor version while the package remains
   below 1.0.0.
3. Replace the Unreleased changelog content with a dated release section, then add a fresh Unreleased
   heading and update comparison links.
4. Update `package.json` and `package-lock.json` without creating a tag:

   ```bash
   npm version <version> --no-git-tag-version
   ```

5. Run the complete local sequence. `npm run verify` includes the full audit, which accepts only
   the advisories reviewed in `scripts/audit-policy.mjs`:

   ```bash
   npm ci
   npm run verify
   npm run test:upstreams
   git diff --check
   ```

6. Confirm README requirements, migration notes, package metadata, changelog links, public exports,
   packed files, and source-monitor expectations match the release.
7. Confirm known consumers still use a pre-release dependency range or have passed their documented
   migration checks. A breaking pre-1.0 release must not enter a consumer through an existing range.
8. Commit and push the release preparation without creating a tag.
9. Confirm CI is green on the exact commit and the most recent upstream monitor is green.

## Publish

1. Obtain explicit final approval to create the version tag and GitHub release.
2. Create an annotated `v<version>` tag on the verified commit and push it.
3. Create a stable, non-prerelease GitHub release from that tag. The workflow rejects a tag that is
   not an annotated tag, does not match `package.json`, does not point at the checked-out commit,
   names a prerelease version, or points to a commit that is not reachable from `main`.
4. The verify job installs the lockfile without a dependency cache, runs repository quality
   checks, builds, type-checks with TypeScript 7 and TypeScript 6, runs tests under the coverage
   thresholds, runs the reviewed full audit and the runtime audit, records `gitHead` in
   `package.json`, creates one tarball, validates it with Publint and `@arethetypeswrong/cli`
   (`attw`), smoke-tests its ESM and CommonJS runtime entry points and its declarations under
   TypeScript 7 and TypeScript 6 in an installed consumer, and uploads that exact artifact.
5. Inspect the pending deployment, then approve the protected `npm` environment. This is the final
   approval before npm publication.
6. The publish job downloads the verified tarball and publishes it through npm OIDC with provenance,
   using the npm bundled with Node.js 24. It first fails unless that npm is 11.5.1 or newer, the
   first release with trusted-publishing support; it installs no other npm.

## Verify publication

Confirm all of the following against the published version:

- The npm `latest` dist-tag points to the intended version.
- The published package metadata records `gitHead` matching the release commit.
- Package provenance links to the expected repository, workflow, tag, and commit.
- The tarball contains `dist`, declarations, `package.json`, `README.md`, `CHANGELOG.md`,
  `MIGRATING.md`, and `LICENSE`, with no source tests, maintenance scripts, or local files.
- A clean project can install and load the package root via ESM `import` and CommonJS `require`.
- The published declarations resolve under `moduleResolution` `NodeNext` and `Bundler`.
- GitHub CI and the publish workflow are green on the tagged commit.

Useful read-only checks:

```bash
npm view signalk-chart-sources version gitHead dist-tags dist.attestations --json
npm view signalk-chart-sources@<version> dist.tarball
```

Do not republish or move a tag to repair a bad release. Prepare a new patch release.
