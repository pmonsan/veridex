import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { AiGatewayError, callResponses } from "./ai-gateway.server";

// ---------- Fact extraction ----------

const segmentSchema = z.object({ page: z.number(), location: z.string(), text: z.string() });

const extractInput = z.object({
  filename: z.string().max(300),
  segments: z.array(segmentSchema).max(4000),
  knownEntities: z.array(z.string()).max(200),
});

export interface ExtractedFact {
  entityName: string;
  entityType: "Company" | "Transaction" | "Contract" | "Project" | "Person" | "FinancialMetric";
  attribute: string;
  rawValue: string;
  valueType: "number" | "money" | "percentage" | "date" | "text";
  textValue: string;
  period: string;
  scenario: string;
  scope: string;
  unit: string;
  confidence: number;
  segmentIndex: number;
  sourceText: string;
}

const factJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["facts"],
  properties: {
    facts: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "entityName",
          "entityType",
          "attribute",
          "rawValue",
          "valueType",
          "textValue",
          "period",
          "scenario",
          "scope",
          "unit",
          "confidence",
          "segmentIndex",
          "sourceText",
        ],
        properties: {
          entityName: { type: "string" },
          entityType: {
            type: "string",
            enum: ["Company", "Transaction", "Contract", "Project", "Person", "FinancialMetric"],
          },
          attribute: { type: "string" },
          rawValue: { type: "string" },
          valueType: { type: "string", enum: ["number", "money", "percentage", "date", "text"] },
          textValue: { type: "string" },
          period: { type: "string" },
          scenario: { type: "string" },
          scope: { type: "string" },
          unit: { type: "string" },
          confidence: { type: "number" },
          segmentIndex: { type: "integer" },
          sourceText: { type: "string" },
        },
      },
    },
  },
};

const EXTRACT_INSTRUCTIONS = `You extract verifiable facts from due-diligence documents for cross-checking.
Return ONLY facts literally present in the provided segments. Never compute, convert or infer numbers.
Rules:
- rawValue: the value exactly as written, INCLUDING its currency/unit and multiplier (e.g. "EUR 125,000,000", "€130m", "70%", "31 March 2026"). If a spreadsheet header says "EUR thousands", append it: "127,000 EUR thousands".
- attribute: snake_case canonical metric. Prefer: purchase_price, revenue, ebitda, capex, senior_debt, escrow_amount, management_fee, ownership_percentage, warranty_cap, completion_date, long_stop_date, debt_maturity, employee_count. For revenue segment lines use revenue__component_<segment>.
- For textual obligations (who is responsible for what) use valueType "text", attribute like maintenance_responsibility, and put a one-sentence normalized statement in textValue. For rules/prohibitions or plans that could breach them use attribute prefix "rule_" (e.g. rule_pre_completion_distributions) with both the rule and the plan sharing the same attribute.
- textValue: "" unless valueType is text.
- period: fiscal year like "FY2027" when stated, else "". scenario: "base_case" unless another scenario is explicit. scope: "consolidated", "transaction", "senior_facility", "post_completion" or "".
- entityName: the company/transaction/contract/project the fact is about. Reuse a known entity name when it refers to the same thing. Use "Transaction" style names for deal terms (e.g. the project/acquisition name).
- segmentIndex: index of the segment the fact comes from. sourceText: the exact sentence or cell text (max 300 chars).
- confidence 0-1: your extraction certainty.
Skip headings, page numbers and generic boilerplate.`;

// Work is capped per invocation so one request always stays inside the
// platform time limit. The caller loops over the remaining segments, so a very
// large document is still analyzed in full — nothing is silently dropped.
const MAX_CHUNK_CHARS = 60_000;
const MAX_CHUNKS_PER_CALL = 8;

export const extractFacts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => extractInput.parse(data))
  .handler(async ({ data }) => {
    const lines = data.segments.map(
      (s, i) => `[${i}] (page ${s.page}, ${s.location}) ${s.text.slice(0, 1500)}`,
    );

    const chunks: string[] = [];
    let current = "";
    let consumed = data.segments.length;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? "";
      if (current.length + line.length > MAX_CHUNK_CHARS && current) {
        chunks.push(current);
        current = "";
        if (chunks.length === MAX_CHUNKS_PER_CALL) {
          // This segment belongs to the next call.
          consumed = i;
          break;
        }
      }
      current += `${line}\n`;
    }
    if (current && chunks.length < MAX_CHUNKS_PER_CALL) {
      chunks.push(current);
      consumed = data.segments.length;
    }

    const facts: ExtractedFact[] = [];
    try {
      const results = new Array<string>(chunks.length);
      let cursor = 0;
      await Promise.all(
        Array.from({ length: Math.min(4, chunks.length) }, async () => {
          while (cursor < chunks.length) {
            const index = cursor++;
            const chunk = chunks[index];
            if (chunk === undefined) continue;
            results[index] = await callResponses({
              instructions: EXTRACT_INSTRUCTIONS,
              input: `Document: ${data.filename}\nKnown entities: ${data.knownEntities.join("; ") || "none"}\n\nSegments:\n${chunk}`,
              schema: { name: "facts", schema: factJsonSchema },
            });
          }
        }),
      );
      for (const text of results) {
        if (!text) continue;
        const parsed = JSON.parse(text) as { facts: ExtractedFact[] };
        facts.push(...parsed.facts);
      }
      return { facts, consumed, error: null as string | null };
    } catch (error) {
      const message = error instanceof AiGatewayError ? error.message : "Extraction failed.";
      return { facts, consumed: 0, error: message };
    }
  });

// ---------- AI investigation ----------

const investigateInput = z.object({
  issue: z.object({
    title: z.string(),
    type: z.string(),
    description: z.string(),
    severity: z.string(),
    difference: z.string(),
  }),
  evidence: z
    .array(
      z.object({
        document: z.string(),
        location: z.string(),
        page: z.number(),
        value: z.string(),
        period: z.string(),
        scenario: z.string(),
        scope: z.string(),
        confidence: z.number(),
        sourceText: z.string(),
      }),
    )
    .max(20),
  /** Other occurrences of the same metric found by the deep-investigation agent. */
  related: z
    .array(z.object({ document: z.string(), location: z.string(), page: z.number(), value: z.string(), sourceText: z.string() }))
    .max(60)
    .optional(),
  instructions: z.string().max(4000).optional(),
});

const INVESTIGATE_INSTRUCTIONS = `You are a senior due-diligence reviewer. Explain a detected inconsistency using ONLY the evidence provided.
Every claim must cite the evidence as [E1], [E2]... (and related occurrences as [R1], [R2]... when provided). Never invent figures, documents or facts not shown. Do not do new arithmetic beyond the provided difference.
Answer in concise markdown with these bold section headers:
**What conflicts**, **Sources involved**, **Could period, scenario or scope explain it?**, **What the reviewer should verify** (numbered list), **Assessment** (one sentence: likely real error vs definitional difference, with your uncertainty).
When related occurrences are provided, add **Other occurrences** saying which value the rest of the documents support.
Write in English, max ~300 words.`;

export const investigateIssue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => investigateInput.parse(data))
  .handler(async ({ data }) => {
    const ev = data.evidence
      .map(
        (e, i) =>
          `[E${i + 1}] ${e.document} · ${e.location} (p.${e.page}) — value: ${e.value}; period: ${e.period || "—"}; scenario: ${e.scenario || "—"}; scope: ${e.scope || "—"}; extraction confidence: ${Math.round(e.confidence * 100)}%\n"${e.sourceText}"`,
      )
      .join("\n\n");
    const related = (data.related ?? [])
      .map((r, i) => `[R${i + 1}] ${r.document} · ${r.location} (p.${r.page}) — ${r.value}\n"${r.sourceText}"`)
      .join("\n");
    try {
      const text = await callResponses({
        instructions: INVESTIGATE_INSTRUCTIONS + (data.instructions ? `\nReviewer guidance: ${data.instructions}` : ""),
        input: `Issue: ${data.issue.title} (${data.issue.type}, severity ${data.issue.severity})\n${data.issue.description}\nDeterministic difference: ${data.issue.difference || "n/a"}\n\nEvidence:\n${ev}${related ? `\n\nRelated occurrences:\n${related}` : ""}`,
        effort: "medium",
      });
      return { text, error: null as string | null };
    } catch (error) {
      return {
        text: "",
        error: error instanceof AiGatewayError ? error.message : "Investigation failed.",
      };
    }
  });

// ---------- Triage agent ----------

const triageInput = z.object({
  issues: z.array(z.object({ id: z.string(), context: z.string().max(6000) })).max(80),
  instructions: z.string().max(4000),
});

const triageSchema = {
  type: "object",
  additionalProperties: false,
  required: ["decisions"],
  properties: {
    decisions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["issueId", "decision", "confidence", "rationale"],
        properties: {
          issueId: { type: "string" },
          decision: { type: "string", enum: ["CONFIRMED", "FALSE_POSITIVE", "NEEDS_REVIEW"] },
          confidence: { type: "number" },
          rationale: { type: "string" },
        },
      },
    },
  },
};

const TRIAGE_INSTRUCTIONS = `You triage cross-check issues found in due-diligence documents.
For each issue decide: CONFIRMED (a genuine inconsistency between sources), FALSE_POSITIVE (the values are not meant to match: different period, scenario, scope, definition, or an extraction mistake), or NEEDS_REVIEW (not enough evidence).
Use ONLY the evidence given. confidence 0-1 is your certainty. rationale: one or two sentences citing the evidence lines. Return one decision per issue id.`;

export interface TriageResult {
  issueId: string;
  decision: "CONFIRMED" | "FALSE_POSITIVE" | "NEEDS_REVIEW";
  confidence: number;
  rationale: string;
}

export const runTriage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => triageInput.parse(data))
  .handler(async ({ data }) => {
    try {
      const text = await callResponses({
        instructions: TRIAGE_INSTRUCTIONS + (data.instructions ? `\nReviewer guidance: ${data.instructions}` : ""),
        input: data.issues.map((i) => `Issue id ${i.id}:\n${i.context}`).join("\n\n"),
        schema: { name: "triage", schema: triageSchema },
        effort: "medium",
      });
      const parsed = JSON.parse(text) as { decisions: TriageResult[] };
      const ids = new Set(data.issues.map((i) => i.id));
      return {
        decisions: parsed.decisions
          .filter((d) => ids.has(d.issueId))
          .map((d) => ({ ...d, confidence: Math.max(0, Math.min(1, d.confidence)) })),
        error: null as string | null,
      };
    } catch (error) {
      return {
        decisions: [] as TriageResult[],
        error: error instanceof AiGatewayError ? error.message : "Triage failed.",
      };
    }
  });

// ---------- Report, questions and specialist agents ----------

const taskInput = z.object({
  kind: z.enum(["report", "qa", "specialist"]),
  caseName: z.string().max(300),
  agentName: z.string().max(200),
  focus: z.string().max(2000),
  instructions: z.string().max(4000),
  question: z.string().max(2000),
  issues: z.string().max(80_000),
  facts: z.string().max(120_000),
});

const TASK_BASE = `You are an agent in a due-diligence document cross-check workspace.
Use ONLY the issues [I#] and facts [F#] provided. Cite them inline for every claim. Never invent figures, documents or facts. Do no new arithmetic.
Answer in concise markdown using bold section headers on their own line. Write in English.`;

const TASK_PROMPTS = {
  report: `Write a review report: **Executive summary**, **Key confirmed findings**, **Open points to verify**, **Recommended next steps**. Prioritize by severity. Max ~600 words.`,
  qa: `Answer the reviewer's question directly. If the facts do not contain the answer, say so plainly. Add **Sources** listing the cited facts. Max ~250 words.`,
  specialist: `Review the case from your specialist focus: **Findings in my area**, **Risks the cross-check may have missed**, **Questions for the deal team**. Max ~400 words.`,
};

export const runAgentTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => taskInput.parse(data))
  .handler(async ({ data }) => {
    const parts = [
      TASK_BASE,
      TASK_PROMPTS[data.kind],
      data.agentName ? `Your role: ${data.agentName}.` : "",
      data.focus ? `Your focus: ${data.focus}.` : "",
      data.instructions ? `Reviewer guidance: ${data.instructions}` : "",
    ].filter(Boolean);
    try {
      const text = await callResponses({
        instructions: parts.join("\n"),
        input: `Case: ${data.caseName}\n${data.question ? `Question: ${data.question}\n` : ""}\nIssues:\n${data.issues || "none"}\n\nFacts:\n${data.facts || "none"}`,
        effort: "medium",
      });
      return { text, error: null as string | null };
    } catch (error) {
      return { text: "", error: error instanceof AiGatewayError ? error.message : "The agent failed." };
    }
  });
