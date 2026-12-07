import { runCrossChecks } from "@/lib/engine/checkers";
import { semanticFindingsToIssues } from "@/lib/engine/semantic-checker";
import type { CaseData, Doc, Entity, Fact, ValueType } from "@/lib/types";

const CASE_ID = "case-alpha";
const now = "2026-09-12T09:24:00.000Z";

export const demoDocuments: Doc[] = [
  {
    id: "doc-spa",
    caseId: CASE_ID,
    filename: "SPA.pdf",
    fileType: "pdf",
    status: "READY",
    pageCount: 48,
    createdAt: now,
  },
  {
    id: "doc-model",
    caseId: CASE_ID,
    filename: "Financial_Model.xlsx",
    fileType: "xlsx",
    status: "READY",
    pageCount: 12,
    createdAt: now,
  },
  {
    id: "doc-bp",
    caseId: CASE_ID,
    filename: "Business_Plan.pdf",
    fileType: "pdf",
    status: "READY",
    pageCount: 32,
    createdAt: now,
  },
  {
    id: "doc-board",
    caseId: CASE_ID,
    filename: "Board_Presentation.pdf",
    fileType: "pdf",
    status: "READY",
    pageCount: 18,
    createdAt: now,
  },
];

export const demoEntities: Entity[] = [
  {
    id: "ent-acme",
    caseId: CASE_ID,
    entityType: "Company",
    canonicalName: "ACME Manufacturing Group",
    aliases: ["ACME", "ACME Group GmbH", "the Company", "Target"],
    confidence: 0.96,
  },
  {
    id: "ent-buyer",
    caseId: CASE_ID,
    entityType: "Company",
    canonicalName: "Nordvale Capital Partners",
    aliases: ["Nordvale", "the Purchaser", "Buyer"],
    confidence: 0.94,
  },
  {
    id: "ent-tx",
    caseId: CASE_ID,
    entityType: "Transaction",
    canonicalName: "Project Alpha Acquisition",
    aliases: ["the Transaction", "Project Alpha"],
    confidence: 0.98,
  },
  {
    id: "ent-spa",
    caseId: CASE_ID,
    entityType: "Contract",
    canonicalName: "Share Purchase Agreement",
    aliases: ["SPA", "the Agreement"],
    confidence: 0.97,
  },
  {
    id: "ent-facility",
    caseId: CASE_ID,
    entityType: "Project",
    canonicalName: "Lindau Production Facility",
    aliases: ["the Facility", "Lindau plant"],
    confidence: 0.89,
  },
];

interface FactSeed {
  id: string;
  doc: string;
  entity: string;
  attribute: string;
  raw: string;
  value: number | string;
  type: ValueType;
  currency?: string;
  unit?: string;
  period?: string;
  scenario?: string;
  scope?: string;
  confidence: number;
  page: number;
  text: string;
  location: string;
}

const factSeeds: FactSeed[] = [
  // Purchase price
  { id: "f1", doc: "doc-spa", entity: "ent-tx", attribute: "purchase_price", raw: "EUR 125,000,000", value: 125_000_000, type: "money", currency: "EUR", scenario: "base_case", scope: "transaction", confidence: 0.98, page: 17, text: "The total purchase consideration shall be EUR 125,000,000, payable in cash at Completion.", location: "Clause 3.1" },
  { id: "f2", doc: "doc-model", entity: "ent-tx", attribute: "purchase_price", raw: "€135m", value: 135_000_000, type: "money", currency: "EUR", scenario: "base_case", scope: "transaction", confidence: 0.97, page: 3, text: "Equity purchase price (base case) — 135.0", location: "Transaction!B4" },
  { id: "f3", doc: "doc-board", entity: "ent-tx", attribute: "purchase_price", raw: "€125m", value: 125_000_000, type: "money", currency: "EUR", scenario: "base_case", scope: "transaction", confidence: 0.92, page: 5, text: "Headline consideration of €125m, fully funded from Fund IV commitments.", location: "Slide 5" },

  // Revenue FY2027
  { id: "f4", doc: "doc-model", entity: "ent-acme", attribute: "revenue", raw: "127,000", value: 127_000_000, type: "money", currency: "EUR", period: "FY2027", scenario: "base_case", scope: "consolidated", confidence: 0.97, page: 6, text: "Group revenue FY2027 — 127,000 (EUR thousands)", location: "Revenue!F32" },
  { id: "f5", doc: "doc-bp", entity: "ent-acme", attribute: "revenue", raw: "EUR 125 million", value: 125_000_000, type: "money", currency: "EUR", period: "FY2027", scenario: "base_case", scope: "consolidated", confidence: 0.93, page: 14, text: "We expect consolidated revenue of EUR 125 million in FY2027.", location: "Section 4.2" },
  { id: "f6", doc: "doc-board", entity: "ent-acme", attribute: "revenue", raw: "€130m", value: 130_000_000, type: "money", currency: "EUR", period: "FY2027", scenario: "base_case", scope: "consolidated", confidence: 0.9, page: 7, text: "FY2027E revenue €130m driven by the Services ramp-up.", location: "Slide 7" },

  // Revenue FY2026 (consistent)
  { id: "f7", doc: "doc-model", entity: "ent-acme", attribute: "revenue", raw: "112,000", value: 112_000_000, type: "money", currency: "EUR", period: "FY2026", scenario: "base_case", scope: "consolidated", confidence: 0.97, page: 6, text: "Group revenue FY2026 — 112,000 (EUR thousands)", location: "Revenue!E32" },
  { id: "f8", doc: "doc-bp", entity: "ent-acme", attribute: "revenue", raw: "EUR 112m", value: 112_000_000, type: "money", currency: "EUR", period: "FY2026", scenario: "base_case", scope: "consolidated", confidence: 0.94, page: 13, text: "Revenue of EUR 112m is expected for FY2026.", location: "Section 4.1" },

  // Revenue components FY2027 (Financial Model table)
  { id: "f9", doc: "doc-model", entity: "ent-acme", attribute: "revenue__component_industrial", raw: "64,000", value: 64_000_000, type: "money", currency: "EUR", period: "FY2027", scenario: "base_case", scope: "consolidated", confidence: 0.98, page: 6, text: "Industrial segment FY2027 — 64,000", location: "Revenue!F28" },
  { id: "f10", doc: "doc-model", entity: "ent-acme", attribute: "revenue__component_services", raw: "39,000", value: 39_000_000, type: "money", currency: "EUR", period: "FY2027", scenario: "base_case", scope: "consolidated", confidence: 0.98, page: 6, text: "Services segment FY2027 — 39,000", location: "Revenue!F29" },
  { id: "f11", doc: "doc-model", entity: "ent-acme", attribute: "revenue__component_spare_parts", raw: "21,000", value: 21_000_000, type: "money", currency: "EUR", period: "FY2027", scenario: "base_case", scope: "consolidated", confidence: 0.98, page: 6, text: "Spare parts segment FY2027 — 21,000", location: "Revenue!F30" },

  // EBITDA
  { id: "f12", doc: "doc-model", entity: "ent-acme", attribute: "ebitda", raw: "41,500", value: 41_500_000, type: "money", currency: "EUR", period: "FY2028", scenario: "base_case", scope: "consolidated", confidence: 0.96, page: 7, text: "Adjusted EBITDA FY2028 — 41,500 (EUR thousands)", location: "EBITDA!G18" },
  { id: "f13", doc: "doc-bp", entity: "ent-acme", attribute: "ebitda", raw: "EUR 45m", value: 45_000_000, type: "money", currency: "EUR", period: "FY2028", scenario: "base_case", scope: "consolidated", confidence: 0.91, page: 16, text: "Adjusted EBITDA reaches EUR 45m in FY2028 (32% margin).", location: "Section 4.4" },
  { id: "f14", doc: "doc-model", entity: "ent-acme", attribute: "ebitda", raw: "36,200", value: 36_200_000, type: "money", currency: "EUR", period: "FY2027", scenario: "base_case", scope: "consolidated", confidence: 0.96, page: 7, text: "Adjusted EBITDA FY2027 — 36,200 (EUR thousands)", location: "EBITDA!F18" },
  { id: "f15", doc: "doc-bp", entity: "ent-acme", attribute: "ebitda", raw: "EUR 36.2m", value: 36_200_000, type: "money", currency: "EUR", period: "FY2027", scenario: "base_case", scope: "consolidated", confidence: 0.92, page: 16, text: "Adjusted EBITDA of EUR 36.2m in FY2027.", location: "Section 4.4" },

  // Dates
  { id: "f16", doc: "doc-spa", entity: "ent-tx", attribute: "completion_date", raw: "31 March 2026", value: "2026-03-31", type: "date", scope: "transaction", confidence: 0.97, page: 9, text: "Completion shall take place on 31 March 2026 or such other date as the parties agree.", location: "Clause 2.4" },
  { id: "f17", doc: "doc-board", entity: "ent-tx", attribute: "completion_date", raw: "30 June 2026", value: "2026-06-30", type: "date", scope: "transaction", confidence: 0.88, page: 3, text: "Expected completion: 30 June 2026.", location: "Slide 3" },
  { id: "f18", doc: "doc-spa", entity: "ent-tx", attribute: "long_stop_date", raw: "30 September 2026", value: "2026-09-30", type: "date", scope: "transaction", confidence: 0.96, page: 9, text: "The Long Stop Date shall be 30 September 2026.", location: "Clause 2.6" },
  { id: "f19", doc: "doc-spa", entity: "ent-acme", attribute: "debt_maturity", raw: "31 December 2031", value: "2031-12-31", type: "date", scope: "senior_facility", confidence: 0.95, page: 31, text: "The Senior Facility matures on 31 December 2031.", location: "Schedule 6, para 2" },
  { id: "f20", doc: "doc-model", entity: "ent-acme", attribute: "debt_maturity", raw: "2030-12-31", value: "2030-12-31", type: "date", scope: "senior_facility", confidence: 0.94, page: 9, text: "Senior facility maturity — 31/12/2030", location: "Debt!C7" },

  // Percentages
  { id: "f21", doc: "doc-spa", entity: "ent-acme", attribute: "ownership_percentage", raw: "70%", value: 70, type: "percentage", unit: "%", scope: "post_completion", confidence: 0.97, page: 12, text: "The Purchaser shall acquire 70% of the issued share capital of the Company.", location: "Clause 2.1" },
  { id: "f22", doc: "doc-bp", entity: "ent-acme", attribute: "ownership_percentage", raw: "75 per cent", value: 75, type: "percentage", unit: "%", scope: "post_completion", confidence: 0.9, page: 8, text: "Following the transaction, the investor will hold 75 per cent of the Company.", location: "Section 2.3" },
  { id: "f23", doc: "doc-spa", entity: "ent-tx", attribute: "warranty_cap", raw: "15%", value: 15, type: "percentage", unit: "%", scope: "transaction", confidence: 0.95, page: 28, text: "Aggregate liability shall not exceed 15% of the Purchase Price.", location: "Clause 9.2" },
  { id: "f24", doc: "doc-bp", entity: "ent-tx", attribute: "warranty_cap", raw: "15%", value: 15, type: "percentage", unit: "%", scope: "transaction", confidence: 0.86, page: 9, text: "Warranty cap agreed at 15% of consideration.", location: "Section 2.6" },

  // Debt / capex / escrow (consistent pairs)
  { id: "f25", doc: "doc-model", entity: "ent-acme", attribute: "senior_debt", raw: "60,000", value: 60_000_000, type: "money", currency: "EUR", period: "FY2026", scenario: "base_case", scope: "consolidated", confidence: 0.96, page: 9, text: "Senior debt drawn at close — 60,000", location: "Debt!B4" },
  { id: "f26", doc: "doc-bp", entity: "ent-acme", attribute: "senior_debt", raw: "EUR 60 million", value: 60_000_000, type: "money", currency: "EUR", period: "FY2026", scenario: "base_case", scope: "consolidated", confidence: 0.92, page: 18, text: "Senior debt of EUR 60 million will be drawn at closing.", location: "Section 5.1" },
  { id: "f27", doc: "doc-model", entity: "ent-acme", attribute: "capex", raw: "8,500", value: 8_500_000, type: "money", currency: "EUR", period: "FY2027", scenario: "base_case", scope: "consolidated", confidence: 0.95, page: 8, text: "Capital expenditure FY2027 — 8,500", location: "Capex!F12" },
  { id: "f28", doc: "doc-bp", entity: "ent-acme", attribute: "capex", raw: "EUR 8.5m", value: 8_500_000, type: "money", currency: "EUR", period: "FY2027", scenario: "base_case", scope: "consolidated", confidence: 0.9, page: 19, text: "Capex of EUR 8.5m is planned for FY2027.", location: "Section 5.3" },
  { id: "f29", doc: "doc-spa", entity: "ent-tx", attribute: "escrow_amount", raw: "EUR 12,500,000", value: 12_500_000, type: "money", currency: "EUR", scope: "transaction", scenario: "base_case", confidence: 0.96, page: 21, text: "An amount of EUR 12,500,000 shall be held in escrow for 24 months.", location: "Clause 4.3" },
  { id: "f30", doc: "doc-model", entity: "ent-tx", attribute: "escrow_amount", raw: "12,500", value: 12_500_000, type: "money", currency: "EUR", scope: "transaction", scenario: "base_case", confidence: 0.95, page: 3, text: "Escrow — 12,500", location: "Transaction!B11" },

  // Currency mismatch
  { id: "f31", doc: "doc-model", entity: "ent-buyer", attribute: "management_fee", raw: "1,500", value: 1_500_000, type: "money", currency: "EUR", period: "FY2027", scenario: "base_case", scope: "consolidated", confidence: 0.93, page: 10, text: "Annual management fee — 1,500 (EUR thousands)", location: "Fees!C9" },
  { id: "f32", doc: "doc-board", entity: "ent-buyer", attribute: "management_fee", raw: "USD 1.5m", value: 1_500_000, type: "money", currency: "USD", period: "FY2027", scenario: "base_case", scope: "consolidated", confidence: 0.87, page: 12, text: "Management fee of USD 1.5m per annum payable to the sponsor.", location: "Slide 12" },

  // Headcount (consistent)
  { id: "f33", doc: "doc-bp", entity: "ent-acme", attribute: "employee_count", raw: "1,240", value: 1240, type: "number", unit: "FTE", period: "FY2026", scope: "consolidated", confidence: 0.94, page: 5, text: "The Company employs 1,240 FTEs across three sites.", location: "Section 1.4" },
  { id: "f34", doc: "doc-board", entity: "ent-acme", attribute: "employee_count", raw: "1,240", value: 1240, type: "number", unit: "FTE", period: "FY2026", scope: "consolidated", confidence: 0.91, page: 4, text: "1,240 employees, 3 production sites.", location: "Slide 4" },

  // Textual / semantic
  { id: "f35", doc: "doc-spa", entity: "ent-facility", attribute: "maintenance_responsibility", raw: "the Seller", value: "Seller remains responsible for facility maintenance until the second anniversary of Completion", type: "text", confidence: 0.93, page: 23, text: "The Seller shall remain responsible for the maintenance of the Facility until the second anniversary of Completion.", location: "Clause 7.5" },
  { id: "f36", doc: "doc-bp", entity: "ent-facility", attribute: "maintenance_responsibility", raw: "the Purchaser", value: "Purchaser assumes facility maintenance from Completion", type: "text", confidence: 0.89, page: 21, text: "From completion, the Purchaser assumes full responsibility for maintenance of the Lindau facility.", location: "Section 6.2" },
  { id: "f37", doc: "doc-spa", entity: "ent-tx", attribute: "rule_pre_completion_distributions", raw: "prohibited", value: "No dividend or distribution may be made between signing and Completion", type: "text", confidence: 0.95, page: 14, text: "The Company shall not declare or pay any dividend or other distribution between the date of this Agreement and Completion.", location: "Clause 5.2" },
  { id: "f38", doc: "doc-bp", entity: "ent-tx", attribute: "rule_pre_completion_distributions", raw: "planned", value: "A EUR 4m dividend is planned in Q1 2026, before Completion", type: "text", confidence: 0.88, page: 22, text: "A dividend of EUR 4m is planned for Q1 2026 ahead of the transaction closing.", location: "Section 6.5" },
];

export const demoFacts: Fact[] = factSeeds.map((seed) => ({
  id: seed.id,
  caseId: CASE_ID,
  documentId: seed.doc,
  entityId: seed.entity,
  attribute: seed.attribute,
  rawValue: seed.raw,
  normalizedValue: seed.value,
  valueType: seed.type,
  unit: seed.unit,
  currency: seed.currency,
  period: seed.period,
  scenario: seed.scenario,
  scope: seed.scope,
  confidence: seed.confidence,
  sourcePage: seed.page,
  sourceText: seed.text,
  sourceLocation: seed.location,
  createdAt: now,
}));

export function buildDemoCase(): CaseData {
  const ctx = { caseId: CASE_ID, facts: demoFacts, entities: demoEntities };
  const { issues, evidence } = runCrossChecks(ctx, semanticFindingsToIssues(ctx));

  return {
    case: {
      id: CASE_ID,
      name: "Project Alpha Due Diligence",
      description:
        "Acquisition of a 70% stake in ACME Manufacturing Group by Nordvale Capital Partners.",
      status: "READY",
      createdAt: "2026-09-10T08:00:00.000Z",
      updatedAt: now,
    },
    documents: demoDocuments,
    entities: demoEntities,
    facts: demoFacts,
    issues,
    evidence,
    sourcesOfTruth: [],
    investigations: [],
  };
}

export function buildSecondCase(): CaseData {
  return {
    case: {
      id: "case-helios",
      name: "Helios Refinancing",
      description: "Senior facility refinancing — term sheet vs credit paper cross-check.",
      status: "READY",
      createdAt: "2026-09-02T08:00:00.000Z",
      updatedAt: "2026-09-04T11:30:00.000Z",
    },
    documents: [],
    entities: [],
    facts: [],
    issues: [],
    evidence: [],
    sourcesOfTruth: [],
    investigations: [],
  };
}
