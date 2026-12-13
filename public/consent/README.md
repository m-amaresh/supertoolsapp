# Silktide Consent Manager (vendored)

`silktide-consent-manager.js` and `silktide-consent-manager.css` are vendored
from [silktide/consent-manager](https://github.com/silktide/consent-manager)
at **v2.0.1**, MIT licensed.

They are committed rather than fetched at build time, and served from this
origin rather than from jsDelivr, because the production CSP allows scripts
only from `'self'`. Loading the banner from a CDN would mean relaxing
`script-src` for the whole site — see `next.config.ts`.

There is no npm package for this project, so updating is manual:

```bash
V=v2.0.1   # bump this
for f in silktide-consent-manager.js silktide-consent-manager.css; do
  curl -sSL -o "public/consent/$f" \
    "https://cdn.jsdelivr.net/gh/silktide/consent-manager@$V/$f"
done
```

## Upgrade checks

`connectPreferences` in `src/lib/analytics-consent.ts` overrides three
instance methods after every initialization. Verify that `setHasConsented`
can still be suppressed, `getConsentChoice` still drives the checkbox, and
all banner and modal answers still go through `batchUpdateConsents`.
Check for new calls to `handleDefaultConsent` or `updateCheckboxState(true)`
that would bypass this adapter. Keep the vendor files unchanged.

Build with a test GA4 ID and run `pnpm test:e2e` to exercise the real UI.
