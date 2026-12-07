# 03: TUI artifact list and open

**What to build:** A TUI user can run `/artifacts`, see this project’s artifacts, select one, and open it in the system browser.

**Blocked by:** 01.

**Status:** ready-for-agent

- [ ] `/artifacts` and `/artifact` commands list artifacts through the OpenCode client.
- [ ] Empty state shows a toast instead of an empty dialog.
- [ ] Selection opens the URL with the platform opener; failure shows the URL.
- [ ] Base URL prefers `publicBaseUrl`, then a non-loopback URL from `client.server.info()`, then loopback.
- [ ] Pure formatting and base URL selection have unit tests.
