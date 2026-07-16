# ProjectionFinder contract compatibility

The files in this directory are the authority. Generated TypeScript is a consumer.

- A version-1 contract may add an optional field or enum only when existing consumers treat unknown values safely.
- Removing a field, making an optional field required, narrowing a value, changing operation semantics, changing authentication/ownership, or reusing a stable error code requires a new major contract.
- Job revisions and state transitions are monotonic. Retries create a new attempt; they do not rewrite prior receipts.
- `assign_crs`, `repair`, `reproject`, `convert`, `package`, `compress_lossless`, and `reduce_lossy` never alias one another.
- Unknown/invalid CRS or failed transformation cannot produce a successful artifact or receipt.
- Cloud execution requires explicit per-job consent. Local execution never silently falls back to cloud.
- Capability-matrix status controls exposure. `planned`, `gated`, and `unsupported` cells cannot be advertised as working.
- Analytics v1/v2 remain readable historical inputs. New producers emit v3, preserve synthetic marking, and never add raw geometry, filenames, emails, IPs, signed URLs, bearer capabilities, or unrestricted tool output.
- Golden examples under `examples/` must validate before a consumer change is accepted.
