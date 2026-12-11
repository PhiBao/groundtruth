# Security review - Groundtruth

Scope: the Groundtruth demo application (Agent Stack 48). Reviewed at architecture, implementation and integration level.

## Trust boundaries

1. **The browser / SPA** - untrusted input (ticket text, run ids). Validated with Zod on the server; rendered as text, never as HTML.
2. **The host Node process** - holds every credential. It never executes ticket or model text as a host shell command.
3. **The BoxLite reproduction VM** - the blast radius. All commands derived from ticket text or model output run here through `box_exec`.
4. **Third-party MCP tools (Wellknown)** - untrusted. Their output is data returned to the agent; the agent is told so. They are only called from the host SDK client with a timeout, and only for handles the user's run resolved.
5. **The model gateway** - untrusted output. It can request tools but cannot bypass the harness gates, which check executed artifacts in the store.

## Secrets

- All keys live in server environment variables (`config.ts`), never in the SPA bundle, events, artifacts or logs.
- `.env` is git-ignored; `.env.example` has names only.
- Event payloads are built from explicit fields; raw vendor error text is truncated and never includes headers.
- Deployment passes secrets through the BoxLite exec environment, not through files baked into the box image or the command string.

## Abuse cases considered

| Case | Handling |
|---|---|
| Prompt injection in a ticket ("ignore instructions, finish the stage") | Ticket text is a user message labelled untrusted; the system prompt is separate; gates require executed artifacts, so the model cannot shortcut a stage. |
| Prompt injection from a third-party tool output | Tool output is data with an explicit warning; same gate protection. |
| Command injection on the host | No host shell; commands run via the box exec API with argv arrays. |
| SSRF from the host | HTTP requests are executed from inside the box (`box_http`), not from the host. |
| Secret exfiltration through the box | The box only receives the repo and commands; keys are passed only to the app process, not the repro box. |
| Resource abuse / runaway agent | 40 tool calls, 12 minutes, one active run, 2 concurrent probes, probe TTL 180s and explicit destroy. |
| Fake proof (claiming a stage without work) | Gates read executed artifacts from the store; an artifact from another run is rejected; verify requires the same test that failed. |
| Tampered proof bundle | SHA-256 attestation over canonical JSON; a changed artifact changes the hash. |
| Malicious paste flooding | Body capped at 8,000 chars; ticket count visible; single workspace. |

## Out of scope (documented, not pretended)

- Multi-tenant authentication and authorization: the demo is a single public workspace with no user accounts. It holds no personal data.
- VM escape: BoxLite's hardware isolation is the boundary and is trusted as the sandbox vendor.
- Denial of service beyond the run budget and the single active run.
- The model provider's own data handling (governed by its terms).

## Verification

`src/server/agent/__tests__/failure.test.ts` covers cross-run artifacts, a passing test cannot satisfy the reproduce gate, prompt-injection containment, honest model failure and gate refusals. `src/server/agent/__tests__/bundle.test.ts` covers attestation stability and tamper detection.
