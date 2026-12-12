# Groundtruth

**The bug, proven.** Groundtruth takes a vague failure report, reproduces it in an isolated machine, finds the root cause, writes the failing test, fixes the bug and shows the same test going green.

**Live app:** https://3000-d-4c787857637678455975336d.proxy.boxlite.ai

### Try it in 60 seconds

1. Open the live app. The **Start here** card pins a finished case - read its proof first.
2. Open any case in the docket (SUP-104 pagination, SUP-105 idempotency, SUP-106 timezone, SUP-107 CSV totals) or file your own report. Watch the stage rail: SETUP → REPRODUCE → LOCALIZE → FIX → VERIFY → REPORT. Every command and exit code is on the timeline.
3. Open **Case file** on a finished case (or `/cases/<runId>/proof`): the failing test, the patch, the passing test, and a SHA-256 attestation over the bundle.

Paste your own report with **File a failure report** - the same pipeline runs it against the bundled demo service.

### Proof, not claims

- A case file is generated only when the same test that failed passes after the patch - both executed, both recorded.
- Every root-cause sentence cites executed events (`E12`), and the bundle is hashed: changing one byte changes the attestation.
- The architecture diagram: [`docs/architecture.svg`](docs/architecture.svg).
- Groundtruth in the Wellknown index (claimed): https://wellknown.network/agents/groundtruth-2

---

## Product

**Who it is for:** engineers at small SaaS teams who receive failure reports from support, Sentry or on-call and must first understand them.

**The problem:** a bug report is a claim without evidence. Someone has to reproduce it, find the cause, and only then fix it - usually by hand, often twice, sometimes at 3am.

**The value:** Groundtruth manufactures the evidence. It returns a proof bundle - a cited root cause, the failing test, the patch and the passing test - not a chat answer.

**Why now:** models can drive real tools, and microVMs are cheap enough to give every investigation its own disposable machine. The missing piece was never intelligence; it was proof.

**Key insight:** the unit of debugging is not the answer, it is the evidence. An agent that cannot prove its claim should not be trusted with the fix.

## User experience

1. **Inbox** - the docket of reports. One click opens a case.
2. **Case** - the live investigation: a six-stage rail, a ledger timeline (commands, outputs, hypotheses, findings), an evidence sidebar (box, probes, tools, exhibits) and the proof panel as exhibits are produced.
3. **Proof** - the printable case file.

**Activation moment:** the first red exit code with the reported symptom in its output. **Payoff:** the same test id turning green.

## Innovation

- **Proof-carrying debugging.** Stage gates are checked by executing artifacts in the reproduction machine, not by trusting the model. A model can claim anything; the harness only accepts what ran.
- **Reproduction as the root-cause proof.** The agent does not correlate logs and guess - it builds a failing test that reproduces the report, then proves the fix against that same test.
- **A ledger, not a chat.** Every action is an event with an id; findings must cite them; the bundle is attested.

The technology that enables it: strong tool-calling models, hardware-isolated microVMs, and an index of live agent tools. Groundtruth is the harness that turns them into evidence.

---

## Hackathon relevance

- **Event:** AGENT STACK 48 - AI Agents & Tools Hackathon (lablab.build / NativelyAI Labs), Dec 11-13 2026.
- **Track:** Specialized AI Agents.
- **Judging criteria:** Application of technology (working demo, GitHub, video), Presentation, Business value, Originality - see [`docs/architecture.svg`](docs/architecture.svg) and the sections below.

### Sponsor integration map

| Sponsor | The job it does in Groundtruth | Where |
|---|---|---|
| **BoxLite** | Hosts the deployed app with a public URL **and** runs the reproduction VM (repo, service, failing test, patch, green test). Persistent + isolated is the requirement. | `scripts/deploy-boxlite.ts:19`, `scripts/deploy-boxlite.ts:96`, `src/server/providers/boxlite.ts:107`, `src/server/runs/setup.ts:40` |
| **Sandcovery** | Ephemeral hypothesis probes: short-lived sandboxes routed to a provider and destroyed at TTL, kept out of the reproduction VM so the evidence stays clean. | `src/server/providers/sandcovery.ts:66`, `src/server/agent/tools/probes.ts:12` |
| **Wellknown** | Runtime capability discovery: the agent resolves a *live* tool from the index instead of hardcoding every integration; Groundtruth is announced there too. | `src/server/providers/wellknown.ts:46`, `src/server/agent/tools/discovery.ts:13`, `src/server/routes/tools.ts:48`, `scripts/wellknown-register.ts` |

## Provenance

- **Built during the event window** (Agent Stack 48, starting 2026-12-11 16:00 UTC) for this submission. No prior project-specific code was reused.
- **Reused open-source libraries:** Fastify, React, Vite, Zod, the Model Context Protocol TypeScript SDK, the BoxLite TypeScript SDK, Node's built-in `node:sqlite`. The partner APIs (BoxLite, Sandcovery, Wellknown) are used as documented.
- **AI tools:** built by SubQ (an AI coding agent) running in OpenCode, directed and reviewed by the founder. Discovery, the product thesis and the build plan were written down before the code; the build followed the plan.

## Architecture

![Groundtruth architecture](docs/architecture.svg)

- **Frontend:** React 19 + Vite SPA, hand-written CSS design tokens (no component library).
- **Backend:** one Fastify 5 process on Node 22 serving the API, SSE and the SPA. A backend is required: it holds the keys, runs long investigations and controls microVMs. TypeScript was chosen for shared types, the BoxLite SDK and SSE simplicity - not for a performance need.
- **State:** SQLite (`node:sqlite`) - tickets, runs, events, artifacts, probes.
- **Agent:** a custom stage machine (`src/server/agent/runner.ts`) with a model gateway (`src/server/providers/model.ts`) and a typed tool registry. No agent framework: the loop must be inspectable.
- **Isolation:** all untrusted execution happens in the BoxLite VM; HTTP from the box, never from the host.

## Running

```bash
pnpm install
cp .env.example .env        # fill in the keys
pnpm seed                  # three demo cases (also seeded on first server start)
pnpm dev                   # API + SSE on :3000
pnpm dev:web               # Vite dev server on :5173 (proxies /api)
pnpm build && pnpm start   # production build served by Fastify
pnpm test                  # vitest
```

Required env: `TOKENFACTORY_API_KEY` (model), `BOXLITE_API_KEY` (reproduction VM and hosting), `SANDCOVERY_API_KEY` (probes), optional `WELLKNOWN_API_KEY`. See `.env.example`.

## API

Base: the app's own origin. All JSON except the SSE stream.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Provider availability (model, box, probe, discovery) |
| GET | `/api/config` | Public runtime config (showcase run id, service scope) |
| GET/POST | `/api/tickets` | List / file a failure report |
| GET | `/api/tickets/:id` | One report |
| GET | `/api/runs` | Run history |
| POST | `/api/runs` | Start a run: `{ "ticketId": "SUP-104" }` (one active run) |
| GET | `/api/runs/:id` | Run status |
| POST | `/api/runs/:id/cancel` | Cancel the active run |
| GET | `/api/runs/:id/events` | SSE stream (`?format=json` for a snapshot, `Last-Event-ID` replays) |
| GET | `/api/runs/:id/machine` | Read-only snapshot of the reproduction VM |
| GET | `/api/runs/:id/artifacts` | Exhibits produced by the run |
| GET | `/api/runs/:id/bundle` | The attested proof bundle (409 until complete) |
| GET | `/api/tools/resolve?q=` | Live tools from Wellknown |
| GET | `/.well-known/agent-card.json` | The agent card announced to Wellknown |

Example:

```bash
curl -s -X POST localhost:3000/api/runs -H 'content-type: application/json' -d '{"ticketId":"SUP-104"}'
curl -s localhost:3000/api/runs/<runId>/events?format=json | jq '.events[-3]'
```

Deploying: `pnpm tsx scripts/deploy-boxlite.ts` (reuses the `groundtruth-app` box, rebuilds and restarts, prints the public URL). `pnpm tsx scripts/box-shell.ts groundtruth-app sh -c '...'` for ops.

## Demo

- Deployed at the URL above.
- Open a seeded case, or paste a report. Watch the timeline; the proof panel appears when a test has been reproduced.
- What to try first: SUP-104, then SUP-105 (idempotency) or SUP-106 (timezone) to see a different investigation path.

## Verification - what is real and what is not

**Real, live, executed:**
- The model calls (Nebius TokenFactory), the BoxLite reproduction VM (real microVM, real `npm install`, real `node --test`), the Sandcovery probes (real sandboxes, destroyed at TTL), Wellknown queries (real index).
- Every gate: the failing test and the passing test are executed; their exit codes come from the process.

**Purpose-built fixtures (labelled):**
- `fixtures/tickets-service` (Express + SQLite) and `fixtures/billing-service` (Fastify + JSON store) are demo services written for this submission with six seeded bugs between them. The tickets are seeded reports about those bugs. They are the demo's subject, not fake functionality.
- No part of the agent's reasoning, reproduction or verification is mocked. There is no recorded run played back in the live app.

**Reliability observed during the build:** 11/11 successful runs after the last fix, across six distinct bugs in two different services (pagination, idempotency, timezone, CSV money rounding on the tickets service; cache staleness and unawaited writes on the billing service). Two earlier runs failed on environment defects - a ledger-visibility bug and missing CA certificates in the app image - both fixed. The agent can still fail on a hard case; when it does, the run ends honestly with a partial record.

## Security and reliability

See [`docs/security.md`](docs/security.md). In short: the VM is the trust boundary; ticket text and model output are untrusted; secrets never reach the browser, events or artifacts; run budgets (40 tool calls, 12 minutes) bound cost and runaway loops; the bundle is attested. The demo has no user accounts and holds no personal data.

## Limitations and roadmap

- One fixture service, one language, one workspace. The service is behind an adapter but only the fixture is supported now.
- The agent can still fail on a hard case; the run then ends honestly with a partial record rather than a fabricated proof.
- The patch exhibit includes the reproduction test; it is not yet split into test vs. source.
- Wellknown tools are third-party and can be flaky even when observed live.
- Next: real repo providers, ticket sources (Jira/Sentry), PR export, team workspaces, and a probe pool for parallel investigations.
