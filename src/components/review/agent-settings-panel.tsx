import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useAgentSettings } from "@/lib/agent-settings";
import type { AgentSettings, AutonomyMode } from "@/lib/agents";

function Section({ title, detail, enabled, onToggle, children }: {
  title: string;
  detail: string;
  enabled: boolean;
  onToggle: (v: boolean) => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="border-b border-border px-4 py-3 last:border-0">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-[13px] font-medium text-foreground">{title}</div>
          <div className="text-[12px] text-muted-foreground">{detail}</div>
        </div>
        <Switch checked={enabled} onCheckedChange={onToggle} aria-label={`Enable ${title}`} />
      </div>
      {enabled && children && <div className="mt-3 grid gap-2">{children}</div>}
    </div>
  );
}

function Guidance({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="Extra instructions for this agent (optional)"
      className="min-h-14 text-[12.5px]"
    />
  );
}

export function AgentSettingsPanel() {
  const { settings, loading, save } = useAgentSettings();
  const [draft, setDraft] = useState<AgentSettings>(settings);
  useEffect(() => setDraft(settings), [settings]);

  const set = <K extends keyof AgentSettings>(key: K, patch: Partial<AgentSettings[K]>) =>
    setDraft((d) => ({ ...d, [key]: { ...(d[key] as object), ...patch } }));

  return (
    <div className="panel">
      <div className="flex items-start justify-between gap-4 border-b border-border px-4 py-3">
        <div>
          <div className="label-caps">AI agents</div>
          <p className="mt-1 text-[12px] text-muted-foreground">
            Agents work only from extracted evidence and never compute figures. Choose what they may do on their own.
          </p>
        </div>
        <Button
          size="sm"
          disabled={loading}
          onClick={async () => {
            if (await save(draft)) toast.success("Agent settings saved.");
          }}
        >
          Save
        </Button>
      </div>

      <Section
        title="Triage agent"
        detail="Reviews open issues and separates real inconsistencies from likely false positives."
        enabled={draft.triage.enabled}
        onToggle={(enabled) => set("triage", { enabled })}
      >
        <div className="grid grid-cols-2 gap-2">
          <label className="grid gap-1 text-[12px] text-muted-foreground">
            Autonomy
            <Select value={draft.triage.mode} onValueChange={(mode) => set("triage", { mode: mode as AutonomyMode })}>
              <SelectTrigger className="h-8 text-[12.5px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="suggest">Suggestions only — I validate everything</SelectItem>
                <SelectItem value="auto">Automatic for confident decisions</SelectItem>
              </SelectContent>
            </Select>
          </label>
          <label className="grid gap-1 text-[12px] text-muted-foreground">
            Minimum confidence to apply automatically (%)
            <Input
              type="number"
              min={50}
              max={100}
              disabled={draft.triage.mode !== "auto"}
              value={Math.round(draft.triage.autoThreshold * 100)}
              onChange={(e) =>
                set("triage", { autoThreshold: Math.min(100, Math.max(50, Number(e.target.value) || 90)) / 100 })
              }
              className="h-8 text-[12.5px]"
            />
          </label>
        </div>
        <Guidance value={draft.triage.instructions} onChange={(instructions) => set("triage", { instructions })} />
      </Section>

      <Section
        title="Deep investigation"
        detail="“Investigate” also searches every document for other occurrences of the same metric."
        enabled={draft.deepInvestigation.enabled}
        onToggle={(enabled) => set("deepInvestigation", { enabled })}
      >
        <label className="grid gap-1 text-[12px] text-muted-foreground">
          Maximum other occurrences examined
          <Input
            type="number"
            min={1}
            max={60}
            value={draft.deepInvestigation.maxRelatedFacts}
            onChange={(e) =>
              set("deepInvestigation", { maxRelatedFacts: Math.min(60, Math.max(1, Number(e.target.value) || 30)) })
            }
            className="h-8 w-32 text-[12.5px]"
          />
        </label>
        <Guidance
          value={draft.deepInvestigation.instructions}
          onChange={(instructions) => set("deepInvestigation", { instructions })}
        />
      </Section>

      <Section
        title="Report writer"
        detail="Drafts a review note of findings, exportable as PDF."
        enabled={draft.report.enabled}
        onToggle={(enabled) => set("report", { enabled })}
      >
        <Input
          value={draft.report.audience}
          onChange={(e) => set("report", { audience: e.target.value })}
          placeholder="Audience (e.g. Investment committee)"
          className="h-8 text-[12.5px]"
        />
        <Guidance value={draft.report.instructions} onChange={(instructions) => set("report", { instructions })} />
      </Section>

      <Section
        title="Ask the case"
        detail="Answers precise questions from the extracted facts, with citations."
        enabled={draft.qa.enabled}
        onToggle={(enabled) => set("qa", { enabled })}
      >
        <Guidance value={draft.qa.instructions} onChange={(instructions) => set("qa", { instructions })} />
      </Section>

      <div className="px-4 py-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[13px] font-medium text-foreground">Specialist agents</div>
            <div className="text-[12px] text-muted-foreground">Your own reviewers with a focus area and instructions.</div>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setDraft((d) => ({
                ...d,
                specialists: [
                  ...d.specialists,
                  { id: crypto.randomUUID().slice(0, 8), name: "New specialist", focus: "", instructions: "", enabled: true },
                ],
              }))
            }
          >
            <Plus className="size-3.5" /> Add
          </Button>
        </div>
        <div className="mt-3 grid gap-3">
          {draft.specialists.map((agent, index) => {
            const update = (patch: Partial<typeof agent>) =>
              setDraft((d) => ({
                ...d,
                specialists: d.specialists.map((s, i) => (i === index ? { ...s, ...patch } : s)),
              }));
            return (
              <div key={agent.id} className="grid gap-2 rounded-md border border-border p-3">
                <div className="flex items-center gap-2">
                  <Input value={agent.name} onChange={(e) => update({ name: e.target.value })} className="h-8 text-[12.5px] font-medium" aria-label="Agent name" />
                  <Switch checked={agent.enabled} onCheckedChange={(enabled) => update({ enabled })} aria-label="Enable agent" />
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-8"
                    aria-label="Remove agent"
                    onClick={() => setDraft((d) => ({ ...d, specialists: d.specialists.filter((_, i) => i !== index) }))}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
                <Input value={agent.focus} onChange={(e) => update({ focus: e.target.value })} placeholder="Focus area" className="h-8 text-[12.5px]" />
                <Guidance value={agent.instructions} onChange={(instructions) => update({ instructions })} />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
