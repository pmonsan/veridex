import { createFileRoute, notFound } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { AppShell } from "@/components/review/app-shell";
import {
  Confidence,
  DocIcon,
  factScope,
  formatFactValue,
} from "@/components/review/badges";
import { Input } from "@/components/ui/input";
import { CaseLoadingScreen } from "@/components/review/case-loading";
import { useCaseStore } from "@/lib/case-store";
import type { CaseData } from "@/lib/types";

import { semanticKey } from "@/lib/engine/checkers";

export const Route = createFileRoute("/cases/$caseId/entities")({
  head: () => ({
    meta: [
      { title: "Entities & facts — Veridex" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      {
        name: "description",
        content:
          "Every resolved entity and normalized fact extracted from the case documents, with raw values and page-level provenance.",
      },
      { property: "og:title", content: "Entities & facts — Veridex" },
      {
        property: "og:description",
        content: "Resolved entities and normalized facts with full source provenance.",
      },
    ],
  }),
  component: EntitiesPage,
});

function EntitiesPage() {
  const { caseId } = Route.useParams();
  const { getCase, loading } = useCaseStore();
  const data = getCase(caseId);
  if (loading && !data) return <CaseLoadingScreen />;
  if (!data) throw notFound();
  return <EntitiesView data={data} />;
}

function EntitiesView({ data }: { data: CaseData }) {
  const [query, setQuery] = useState("");


  const truthKeys = new Set(data.sourcesOfTruth.map((s) => s.key));
  const truthFactIds = new Set(data.sourcesOfTruth.map((s) => s.factId));

  const facts = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return data.facts;
    return data.facts.filter((fact) =>
      [fact.attribute, fact.rawValue, fact.sourceText, fact.sourceLocation]
        .join(" ")
        .toLowerCase()
        .includes(needle),
    );
  }, [data.facts, query]);

  return (
    <AppShell
      title="Entities & facts"
      subtitle={`${data.entities.length} entities · ${data.facts.length} normalized facts`}
    >
      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        <div className="panel h-fit">
          <div className="border-b border-border px-4 py-3">
            <div className="label-caps">Resolved entities</div>
          </div>
          <div className="divide-y divide-border">
            {data.entities.map((entity) => (
              <div key={entity.id} className="px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium text-foreground">
                    {entity.canonicalName}
                  </span>
                  <Confidence value={entity.confidence} />
                </div>
                <div className="mt-0.5 text-[11px] uppercase tracking-wide text-muted-foreground">
                  {entity.entityType}
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {entity.aliases.map((alias) => (
                    <span
                      key={alias}
                      className="rounded border border-border bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground"
                    >
                      {alias}
                    </span>
                  ))}
                </div>
              </div>
            ))}
            {data.entities.length === 0 && (
              <div className="px-4 py-6 text-center text-[13px] text-muted-foreground">
                No entities resolved yet.
              </div>
            )}
          </div>
        </div>

        <div className="panel min-w-0">
          <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
            <Search className="size-4 text-muted-foreground" aria-hidden />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search facts, source text or cell references"
              className="h-8 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
            />
            <span className="tabular text-[12px] text-muted-foreground">{facts.length}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th className="px-4 py-2 font-medium">Attribute</th>
                  <th className="px-4 py-2 font-medium">Scope</th>
                  <th className="px-4 py-2 font-medium">Raw value</th>
                  <th className="px-4 py-2 font-medium">Normalized</th>
                  <th className="px-4 py-2 font-medium">Source</th>
                  <th className="px-4 py-2 font-medium">Conf.</th>
                </tr>
              </thead>
              <tbody>
                {facts.map((fact) => {
                  const doc = data.documents.find((d) => d.id === fact.documentId);
                  const isTruth = truthFactIds.has(fact.id) && truthKeys.has(semanticKey(fact));
                  return (
                    <tr key={fact.id} className="border-b border-border last:border-0 align-top">
                      <td className="px-4 py-2">
                        <span className="font-medium text-foreground">
                          {fact.attribute.replace("__component_", " › ").replace(/_/g, " ")}
                        </span>
                        {isTruth && (
                          <span className="ml-2 rounded border border-success/30 bg-success-surface px-1.5 py-0.5 text-[11px] font-medium text-success">
                            Source of truth
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-[12px] text-muted-foreground">
                        {factScope(fact) || "—"}
                      </td>
                      <td className="tabular px-4 py-2 text-[12px] text-muted-foreground">
                        {fact.rawValue}
                      </td>
                      <td className="tabular px-4 py-2 text-foreground">{formatFactValue(fact)}</td>
                      <td className="px-4 py-2">
                        <span className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground">
                          {doc && <DocIcon type={doc.fileType} className="size-3.5" />}
                          {doc?.filename} · {fact.sourceLocation}
                        </span>
                      </td>
                      <td className="px-4 py-2">
                        <Confidence value={fact.confidence} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {facts.length === 0 && (
              <div className="px-4 py-6 text-center text-[13px] text-muted-foreground">
                No facts match this search.
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
