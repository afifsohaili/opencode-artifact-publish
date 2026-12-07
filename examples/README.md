# Example: checkout verification

A static report with the shape the plugin is built for:

```text
examples/evidence/
  index.html
  screens/01-checkout.png
  screens/01-checkout.svg
  raw/submit-response.json
```

The page references `screens/01-checkout.png` by relative path. `artifact_publish` sends the HTML and JSON through the artifact API and copies the PNG beside them, so the published page keeps working without rewriting a single `src`.

Try it from the repo:

```text
Publish examples/evidence as "Checkout verification".
```

The agent calls `artifact_publish({ path: "examples/evidence", title: "Checkout verification" })` and returns the MagicDNS link.
