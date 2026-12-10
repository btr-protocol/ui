# Releasing @btr-protocol/ui

Owner-only. Publishing is local, by the owner, from a clean checkout at the tag. Nothing publishes from
CI, a branch or a PR (the repo has no release workflow).

Version rule: semver. Patch = fixes, minor = additive features, major = any breaking change. Deprecated
exports stay through the current major. Keep in lockstep: `package.json` `version`, `jsr.json` `version`
and the CHANGELOG top heading `## X.Y.Z - YYYY-MM-DD`; keep `jsr.json` `exports` in step with
`package.json`'s wildcards.

`@btr-protocol/sdk` comes first: this package peers on `^1.0.0` and `jsr.json` imports
`jsr:@btr-protocol/sdk@^1.0.0`. Before publishing, both must print 1.0.0 or later:
`npm view @btr-protocol/sdk version` and `curl -s https://jsr.io/@btr-protocol/sdk/meta.json | jq .latest`.

1. Release PR to `main`: bump both versions, date the CHANGELOG heading, update the sdk peer, dev pin
   (`github:btr-protocol/sdk#<sdk tag commit>`) and the `jsr.json` import if the sdk major moved. Merge.
2. Tag on the merged `main`: `git tag -s vX.Y.Z -m vX.Y.Z && git push origin vX.Y.Z`.
3. Clean clone at the tag, then check (the full suite needs `bunx playwright install chromium` or
   `CHROMIUM_PATH`; without it 96 browser tests fail):
   ```sh
   cd "$(mktemp -d)"
   git clone -q --branch vX.Y.Z https://github.com/btr-protocol/ui ui && cd ui
   bun install
   bun run check
   npm pack --dry-run
   ```
4. Publish (npm asks for the 2FA code; `--ignore-scripts` because step 3 already ran the checks):
   ```sh
   npm publish --access public --ignore-scripts
   bunx jsr publish
   ```
   No `--provenance`: npm provenance needs a CI OIDC token, so local publishes ship without it.
   JSR carries TS/TSX modules only; CSS, the Tailwind preset and `assets/*` are npm-only.
5. GitHub release from the CHANGELOG section:
   ```sh
   awk -v v=X.Y.Z 'index($0, "## " v " - ") == 1 { f = 1; next } /^## / { f = 0 } f' CHANGELOG.md > notes.md
   gh release create vX.Y.Z --verify-tag --title vX.Y.Z --notes-file notes.md
   ```
6. Verify: `npm view @btr-protocol/ui version`; `curl -s https://jsr.io/@btr-protocol/ui/meta.json | jq .latest`.
