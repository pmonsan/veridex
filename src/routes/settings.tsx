import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/review/app-shell";
import { DETERMINISTIC_CHECKERS } from "@/lib/engine/checkers";
import { mockSemanticProvider } from "@/lib/engine/semantic-checker";
import { localInvestigator } from "@/lib/engine/investigator";
import { AgentSettingsPanel } from "@/components/review/agent-settings-panel";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Veridex" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      {
        name: "description",
        content:
          "Cross-check engine configuration: deterministic checkers, semantic provider and AI investigation provider.",
      },
      { property: "og:title", content: "Settings — Veridex" },
      {
        property: "og:description",
        content: "Configure the checkers and AI providers used to cross-check documents.",
      },
    ],
  }),
  component: SettingsPage,
});

function Row({ name, detail, tag }: { name: string; detail: string; tag: string }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border px-4 py-3 last:border-0">
      <div>
        <div className="text-[13px] font-medium text-foreground">{name}</div>
        <div className="text-[12px] text-muted-foreground">{detail}</div>
      </div>
      <span className="shrink-0 rounded border border-border bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
        {tag}
      </span>
    </div>
  );
}

function SettingsPage() {
  return (
    <AppShell title="Settings" subtitle="Cross-check engine and provider configuration">
      <div className="grid max-w-3xl gap-4">
        <AgentSettingsPanel />
        <div className="panel">
          <div className="border-b border-border px-4 py-3">
            <div className="label-caps">Deterministic checkers</div>
            <p className="mt-1 text-[12px] text-muted-foreground">
              Numbers, dates, percentages, currencies and table totals are always computed in code —
              never by a language model.
            </p>
          </div>
          {DETERMINISTIC_CHECKERS.map((checker) => (
            <Row
              key={checker.id}
              name={checker.label}
              detail={checker.id}
              tag="Deterministic"
            />
          ))}
        </div>

        <div className="panel">
          <div className="border-b border-border px-4 py-3">
            <div className="label-caps">Semantic & AI providers</div>
            <p className="mt-1 text-[12px] text-muted-foreground">
              Interchangeable providers. Swapping in a hosted model requires no UI changes.
            </p>
          </div>
          <Row
            name="Semantic contradiction checker"
            detail={mockSemanticProvider.name}
            tag="Pluggable"
          />
          <Row
            name="AI investigator"
            detail={`${localInvestigator.name} — grounded in extracted evidence only`}
            tag="Pluggable"
          />
        </div>

        <div className="panel">
          <div className="border-b border-border px-4 py-3">
            <div className="label-caps">Review policy</div>
          </div>
          <Row
            name="Comparison guard"
            detail="Facts are only compared when entity, attribute, period, scenario and scope are compatible."
            tag="Enforced"
          />
          <Row
            name="Evidence integrity"
            detail="Raw and normalized values are both preserved; original evidence is never modified."
            tag="Enforced"
          />
          <Row
            name="Confidence score"
            detail="A review-priority score combining extraction, entity and matching confidence — not a calibrated probability."
            tag="Advisory"
          />
        </div>
      </div>
    </AppShell>
  );
}
