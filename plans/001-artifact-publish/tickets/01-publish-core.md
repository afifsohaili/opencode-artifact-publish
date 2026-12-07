# 01: Publish core and artifact_publish tool

**What to build:** An agent can call `artifact_publish` with a folder and get a stable artifact URL. The tool creates on first publish, updates the same artifact on later publishes, skips unchanged content, copies binary assets beside the HTML, and refuses secrets or paths outside the workspace.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] `publishArtifact(input, deps)` implements create, update, unchanged, deleted-recreate, and per-key serialization.
- [ ] The tool registers as `artifact_publish` with the documented input and output.
- [ ] Text files go through the artifact API; binary files are copied into the local provider folder.
- [ ] Relative `<img src="screens/01.png">` works after publish.
- [ ] Default key is project ID plus real path; explicit `key` and `title` work.
- [ ] Missing entry, traversal, secret file, symlink, size limit, and no-op cases return actionable errors or results.
- [ ] `bun run typecheck`, `bun test`, and `bun run build` pass.
- [ ] Feature test covers input -> `publishArtifact` -> output and API calls; unit tests cover edge cases.
