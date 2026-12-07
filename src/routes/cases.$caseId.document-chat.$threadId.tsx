import { createFileRoute, notFound } from "@tanstack/react-router";
import { AppShell } from "@/components/review/app-shell";
import { CaseLoadingScreen } from "@/components/review/case-loading";
import { DocumentAssistant } from "@/components/review/document-assistant";
import { useCaseStore } from "@/lib/case-store";
export const Route = createFileRoute("/cases/$caseId/document-chat/$threadId")({
  head: () => ({
    meta: [
      { title: "Assistant documentaire — Veridex" },
      {
        name: "description",
        content: "Interrogez les documents du dossier et vérifiez les passages cités.",
      },
      { property: "og:title", content: "Assistant documentaire — Veridex" },
      {
        property: "og:description",
        content: "Questions documentaires et historique privé avec provenance.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  const { caseId, threadId } = Route.useParams();
  const { getCase, loading } = useCaseStore();
  const data = getCase(caseId);
  if (loading && !data) return <CaseLoadingScreen />;
  if (!data) throw notFound();
  return (
    <AppShell title="Documents" subtitle={data.case.name}>
      <DocumentAssistant data={data} threadId={threadId} />
    </AppShell>
  );
}
