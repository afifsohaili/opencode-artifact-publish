# 02: Companion skill and MagicDNS link

**What to build:** Publishing a report produces a MagicDNS URL in the assistant reply, so the mobile app’s Session Media → Links tab lists it under “Shared by the agent.”

**Blocked by:** 01.

**Status:** ready-for-agent

- [ ] The plugin registers an `artifact-publish` skill with `ctx.skill.transform`.
- [ ] The skill checks `tailscale status --json`, strips the trailing dot, and builds `http://<dns>:<port>`.
- [ ] The skill calls `artifact_publish` with the folder path and base URL.
- [ ] The skill requires `Published: <absoluteUrl>` on its own line in the final reply.
- [ ] When Tailscale is down, the skill falls back to `http://127.0.0.1:<port>` and says the link is local only.
- [ ] The tool returns the absolute URL and the skill content is tested for the required instruction.
