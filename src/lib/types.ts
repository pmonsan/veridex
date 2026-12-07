// Core domain model for the cross-check workspace.
// Deliberately provider-agnostic: no AI/parsing library types leak in here.

export type CaseStatus =
  | "UPLOADING"
  | "PARSING"
  | "EXTRACTING"
  | "NORMALIZING"
  | "CROSS_CHECKING"
  | "READY"
  | "ERROR";

export type DocumentStatus = CaseStatus;

export type FileType = "pdf" | "xlsx" | "docx" | "pptx";

export type EntityType =
  | "Company"
  | "Transaction"
  | "Contract"
  | "Project"
  | "Person"
  | "FinancialMetric";

export type ValueType = "number" | "money" | "percentage" | "date" | "text";

export type IssueType =
  | "NUMERIC_MISMATCH"
  | "DATE_MISMATCH"
  | "PERCENTAGE_MISMATCH"
  | "CURRENCY_MISMATCH"
  | "ENTITY_MISMATCH"
  | "SEMANTIC_CONTRADICTION"
  | "TABLE_CALCULATION_ERROR"
  | "BUSINESS_RULE_VIOLATION";

export type Severity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

export type IssueStatus = "OPEN" | "CONFIRMED" | "FALSE_POSITIVE" | "RESOLVED" | "IGNORED";

export interface Case {
  id: string;
  name: string;
  description: string;
  status: CaseStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Doc {
  id: string;
  caseId: string;
  filename: string;
  fileType: FileType;
  status: DocumentStatus;
  pageCount: number;
  /** Within-stage completion (0-100), currently used while extracting. */
  progress?: number | undefined;
  createdAt: string;
  error?: string | undefined;
}


export interface Entity {
  id: string;
  caseId: string;
  entityType: EntityType;
  canonicalName: string;
  aliases: string[];
  confidence: number;
}

export interface Fact {
  id: string;
  caseId: string;
  documentId: string;
  entityId: string;

  attribute: string;
  rawValue: string;
  normalizedValue: number | string;

  valueType: ValueType;
  unit?: string | undefined;
  currency?: string | undefined;
  period?: string | undefined;
  scenario?: string | undefined;
  scope?: string | undefined;

  confidence: number;

  sourcePage: number;
  sourceText: string;
  sourceLocation: string; // e.g. "Clause 3.1" or "Transaction!B4"

  createdAt: string;
}

export interface Evidence {
  id: string;
  issueId: string;
  factId: string;
  documentId: string;
  page: number;
  sourceText: string;
  sourceLocation: string;
}

export interface Issue {
  id: string;
  caseId: string;
  issueType: IssueType;
  title: string;
  description: string;
  severity: Severity;
  confidence: number;
  status: IssueStatus;
  entityId?: string | undefined;
  /** Deterministic difference summary, when applicable. */
  difference?: { absolute: string; relative: string } | undefined;
  /** Latest triage-agent opinion; applied only when the user's autonomy settings allow. */
  agentSuggestion?: AgentSuggestion | undefined;
  createdAt: string;
}

export interface AgentSuggestion {
  decision: "CONFIRMED" | "FALSE_POSITIVE" | "NEEDS_REVIEW";
  confidence: number;
  rationale: string;
  applied: boolean;
  createdAt: string;
}

export interface AgentOutput {
  id: string;
  kind: "report" | "qa" | "specialist";
  title: string;
  text: string;
  createdAt: string;
}

/** Semantic key: facts are only compared when these are compatible. */
export interface FactKey {
  entityId: string;
  attribute: string;
  period?: string | undefined;
  scenario?: string | undefined;
  currency?: string | undefined;
  unit?: string | undefined;
  scope?: string | undefined;
}

export interface SourceOfTruth {
  key: string; // serialized FactKey
  factId: string;
}

export interface AiInvestigation {
  issueId: string;
  createdAt: string;
  text: string;
}

export interface CaseData {
  case: Case;
  documents: Doc[];
  entities: Entity[];
  facts: Fact[];
  issues: Issue[];
  evidence: Evidence[];
  sourcesOfTruth: SourceOfTruth[];
  investigations: AiInvestigation[];
  agentOutputs?: AgentOutput[] | undefined;
}

export const SEVERITY_ORDER: Severity[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];

export const ISSUE_TYPE_LABEL: Record<IssueType, string> = {
  NUMERIC_MISMATCH: "Numeric mismatch",
  DATE_MISMATCH: "Date mismatch",
  PERCENTAGE_MISMATCH: "Percentage mismatch",
  CURRENCY_MISMATCH: "Currency mismatch",
  ENTITY_MISMATCH: "Entity mismatch",
  SEMANTIC_CONTRADICTION: "Semantic contradiction",
  TABLE_CALCULATION_ERROR: "Table calculation error",
  BUSINESS_RULE_VIOLATION: "Business rule violation",
};

export const STATUS_LABEL: Record<IssueStatus, string> = {
  OPEN: "Open",
  CONFIRMED: "Confirmed",
  FALSE_POSITIVE: "False positive",
  RESOLVED: "Resolved",
  IGNORED: "Ignored",
};
