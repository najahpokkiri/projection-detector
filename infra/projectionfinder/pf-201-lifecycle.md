# PF-201 private R2 lifecycle

`projectionfinder-conversion-private` is private: no custom domain, r2.dev URL, or CORS policy is configured.

The provisioning script applies these defense-in-depth ceilings with Wrangler:

- `pf201-abort-incomplete-multipart-uploads`: all prefixes, abort after 1 day.
- `pf201-expire-private-objects-72h`: all prefixes, expire after 3 days.

Application cleanup, not R2 lifecycle, is authoritative: validated successful inputs at two hours; failed or abandoned inputs at 24 hours; outputs, receipts, and capabilities at 72 hours. No raw bytes are retained for analytics, audit, support, or testing.
