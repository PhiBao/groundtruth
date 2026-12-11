import { z } from "zod";

export const StageSchema = z.enum(["setup", "reproduce", "localize", "fix", "verify", "report"]);
export const RunStatusSchema = z.enum(["queued", "running", "succeeded", "failed"]);
export const SeveritySchema = z.enum(["low", "medium", "high"]);

export const TicketSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  body: z.string().min(1),
  service: z.string().min(1),
  severity: SeveritySchema,
  createdAt: z.string(),
  seeded: z.boolean(),
});

export const RunSchema = z.object({
  id: z.string(),
  ticketId: z.string(),
  status: RunStatusSchema,
  stage: StageSchema.nullable(),
  model: z.string(),
  boxId: z.string().nullable(),
  boxUrl: z.string().nullable(),
  summary: z.string().nullable(),
  error: z.string().nullable(),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
});

export const CreateRunRequestSchema = z.object({
  ticketId: z.string().min(1),
});

export const CreateTicketRequestSchema = z.object({
  title: z.string().min(3).max(120),
  body: z.string().min(10).max(8000),
  service: z.string().min(1).max(80).default("tickets-service"),
  severity: SeveritySchema.default("medium"),
});

const TestExhibitSchema = z.object({
  name: z.string(),
  path: z.string(),
  exitCode: z.number().int(),
  output: z.string(),
  artifactId: z.string(),
});

export const ProofBundleSchema = z.object({
  runId: z.string(),
  ticketId: z.string(),
  title: z.string(),
  rootCause: z.string().min(1),
  citations: z.array(z.object({ eventId: z.number().int(), claim: z.string().min(1) })).min(1),
  failingTest: TestExhibitSchema,
  patch: z.object({ diff: z.string().min(1), artifactId: z.string() }),
  passingTest: TestExhibitSchema,
  environment: z.object({
    boxId: z.string().nullable(),
    boxUrl: z.string().nullable(),
    probes: z.array(
      z.object({
        id: z.string(),
        sandboxId: z.string(),
        provider: z.string().nullable(),
        command: z.string(),
        status: z.string(),
      }),
    ),
    tools: z.array(
      z.object({
        handle: z.string(),
        name: z.string(),
        endpoint: z.string().nullable(),
        status: z.string(),
      }),
    ),
  }),
  model: z.string(),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
  attestation: z.string().regex(/^[a-f0-9]{64}$/),
});

export type CreateRunRequest = z.infer<typeof CreateRunRequestSchema>;
export type CreateTicketRequest = z.infer<typeof CreateTicketRequestSchema>;
