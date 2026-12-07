import { Link, useParams } from "@tanstack/react-router";
import {
  Bot,
  Building2,
  FileStack,
  FolderKanban,
  LayoutDashboard,
  ScanSearch,
  LogOut,
  Settings,
  ShieldCheck,
  Menu,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useCaseStore } from "@/lib/case-store";
import { supabase } from "@/integrations/supabase/client";
import type { CaseStatus } from "@/lib/types";

const statusLabel: Record<CaseStatus, string> = {
  UPLOADING: "Uploading",
  PARSING: "Parsing",
  EXTRACTING: "Extracting facts",
  NORMALIZING: "Normalizing",
  CROSS_CHECKING: "Cross-checking",
  READY: "Ready",
  ERROR: "Error",
};

function NavItem({
  to,
  params,
  icon: Icon,
  children,
}: {
  to: string;
  params?: Record<string, string>;
  icon: typeof LayoutDashboard;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      {...(params ? { params } : {})}
      activeOptions={{ exact: true }}
      className="group flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sidebar-foreground transition-colors hover:bg-sidebar-accent data-[status=active]:bg-sidebar-accent data-[status=active]:font-semibold data-[status=active]:text-sidebar-accent-foreground"
    >
      <Icon className="size-4 opacity-70" aria-hidden />
      <span className="text-[13px]">{children}</span>
    </Link>
  );
}

export function AppShell({
  children,
  title,
  subtitle,
  actions,
  flush = false,
}: {
  children: ReactNode;
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  flush?: boolean;
}) {
  const params = useParams({ strict: false }) as { caseId?: string };
  const caseId = params.caseId;
  const { getCase } = useCaseStore();
  const data = caseId ? getCase(caseId) : undefined;
  const [mobileNav, setMobileNav] = useState(false);

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <aside className={cn("w-56 shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex", mobileNav ? "absolute inset-y-0 left-0 z-40 flex shadow-lg" : "hidden")}>
        <div className="flex items-center gap-2 border-b border-sidebar-border px-4 py-3.5">
          <ShieldCheck className="size-5 text-primary" aria-hidden />
          <div className="leading-tight">
            <div className="text-[13px] font-semibold text-foreground">Veridex</div>
            <div className="text-[11px] text-muted-foreground">Document cross-check</div>
          </div>
        </div>

        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto p-2">
          <div className="label-caps px-2.5 pb-1 pt-2">Workspace</div>
          <NavItem to="/" icon={FolderKanban}>
            Cases
          </NavItem>

          {data && (
            <>
              <div className="label-caps truncate px-2.5 pb-1 pt-4">{data.case.name}</div>
              <NavItem to="/cases/$caseId" params={{ caseId: data.case.id }} icon={LayoutDashboard}>
                Dashboard
              </NavItem>
              <NavItem
                to="/cases/$caseId/documents"
                params={{ caseId: data.case.id }}
                icon={FileStack}
              >
                Documents
              </NavItem>
              <NavItem
                to="/cases/$caseId/entities"
                params={{ caseId: data.case.id }}
                icon={Building2}
              >
                Entities &amp; facts
              </NavItem>
              <NavItem to="/cases/$caseId/review" params={{ caseId: data.case.id }} icon={ScanSearch}>
                Issue review
              </NavItem>
              <NavItem to="/cases/$caseId/agents" params={{ caseId: data.case.id }} icon={Bot}>
                AI agents
              </NavItem>
            </>
          )}

          <div className="mt-auto pt-4">
            <NavItem to="/convert" icon={FileStack}>
              Conversion PDF
            </NavItem>
            <NavItem to="/settings" icon={Settings}>
              Settings
            </NavItem>
            <button
              type="button"
              onClick={() => void supabase.auth.signOut()}
              className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] text-sidebar-foreground hover:bg-sidebar-accent"
            >
              <LogOut className="size-4 opacity-70" aria-hidden />
              Sign out
            </button>
          </div>
        </nav>

        {data && (
          <div className="border-t border-sidebar-border px-4 py-3">
            <div className="label-caps">Pipeline</div>
            <div className="mt-1 flex items-center gap-2">
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  data.case.status === "READY"
                    ? "bg-success"
                    : data.case.status === "ERROR"
                      ? "bg-critical"
                      : "bg-medium animate-pulse",
                )}
              />
              <span className="text-[12px] text-foreground">{statusLabel[data.case.status]}</span>
            </div>
          </div>
        )}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-border bg-surface px-6 py-3">
          <Button size="icon-sm" variant="ghost" className="md:hidden" aria-label="Afficher le menu" onClick={() => setMobileNav(v => !v)}><Menu /></Button>
          <div className="min-w-0">
            <h1 className="truncate text-[15px] font-semibold text-foreground">{title}</h1>
            {subtitle && (
              <div className="truncate text-[12px] text-muted-foreground">{subtitle}</div>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">{actions}</div>
        </header>

        <main className={cn("min-h-0 flex-1", flush ? "overflow-hidden" : "overflow-y-auto p-3 md:p-6")}>
          {children}
        </main>
      </div>
    </div>
  );
}
