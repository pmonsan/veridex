import { AppShell } from "@/components/review/app-shell";

/** Shown while a case is still being read from storage. Without it, opening a
 *  case link directly — or reloading the page — looks like a missing case. */
export function CaseLoadingScreen() {
  return (
    <AppShell title="Loading case" subtitle="Reading your documents and findings">
      <div className="panel px-4 py-12 text-center text-[13px] text-muted-foreground">
        Loading case…
      </div>
    </AppShell>
  );
}
