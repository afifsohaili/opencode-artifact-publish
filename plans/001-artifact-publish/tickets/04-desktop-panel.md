# 04: Desktop artifact panel

**What to build:** A Desktop user can open an Artifacts side panel for the current session, see its artifacts, and open one in the browser pane.

**Blocked by:** 01.

**Status:** ready-for-agent

- [ ] GUI plugin registers a `narrow` side panel named `artifact-publish:artifacts`.
- [ ] A command opens the panel for the current session.
- [ ] The panel lists artifacts for the session directory and shows title, age, and open action.
- [ ] Opening prefers the `Browser` contract and falls back to the system browser.
- [ ] `bun run build` produces `dist/gui-experimental.cjs`.
- [ ] Manual smoke test opens the panel and one artifact.
