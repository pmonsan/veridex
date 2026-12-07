import { FileSpreadsheet, FileText, FileType2, Presentation } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/engine/normalizer";
import {
  ISSUE_TYPE_LABEL,
  STATUS_LABEL,
  type Fact,
  type FileType,
  type IssueStatus,
  type IssueType,
  type Severity,
} from "@/lib/types";

const severityClass: Record<Severity, string> = {
  CRITICAL: "bg-critical-surface text-critical border-critical/30",
  HIGH: "bg-high-surface text-high border-high/30",
  MEDIUM: "bg-medium-surface text-medium border-medium/30",
  LOW: "bg-low-surface text-low border-low/30",
};

const severityLabel: Record<Severity, string> = {
  CRITICAL: "Critical",
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
};

export function SeverityPill({
  severity,
  className,
}: {
  severity: Severity;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide",
        severityClass[severity],
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {severityLabel[severity]}
    </span>
  );
}

const statusClass: Record<IssueStatus, string> = {
  OPEN: "bg-muted text-muted-foreground border-border",
  CONFIRMED: "bg-critical-surface text-critical border-critical/30",
  FALSE_POSITIVE: "bg-secondary text-secondary-foreground border-border",
  RESOLVED: "bg-success-surface text-success border-success/30",
  IGNORED: "bg-muted text-muted-foreground border-border",
};

export function StatusPill({ status }: { status: IssueStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-medium",
        statusClass[status],
      )}
    >
      {STATUS_LABEL[status]}
    </span>
  );
}

export function TypePill({ type }: { type: IssueType }) {
  return (
    <span className="inline-flex items-center rounded border border-border bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
      {ISSUE_TYPE_LABEL[type]}
    </span>
  );
}

export function Confidence({ value, className }: { value: number; className?: string }) {
  const pct = Math.round(value * 100);
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <span className="h-1.5 w-12 overflow-hidden rounded-full bg-muted">
        <span
          className={cn(
            "block h-full rounded-full",
            pct >= 90 ? "bg-primary" : pct >= 75 ? "bg-medium" : "bg-border-strong",
          )}
          style={{ width: `${pct}%` }}
        />
      </span>
      <span className="tabular text-[11px] text-muted-foreground">{pct}%</span>
    </span>
  );
}

export function DocIcon({ type, className }: { type: FileType; className?: string }) {
  const Icon = type === "xlsx" ? FileSpreadsheet : type === "docx" ? FileType2 : type === "pptx" ? Presentation : FileText;
  return <Icon className={cn("size-4 text-muted-foreground", className)} aria-hidden />;
}

export function formatFactValue(fact: Fact): string {
  if (typeof fact.normalizedValue === "number") {
    if (fact.valueType === "money") return formatMoney(fact.normalizedValue, fact.currency ?? "EUR");
    if (fact.valueType === "percentage") return `${fact.normalizedValue}%`;
    return `${fact.normalizedValue.toLocaleString("en-IE")}${fact.unit ? ` ${fact.unit}` : ""}`;
  }
  return String(fact.normalizedValue);
}

export function factScope(fact: Fact): string {
  return [fact.period, fact.scenario?.replace("_", " "), fact.scope?.replace("_", " ")]
    .filter(Boolean)
    .join(" · ");
}
