import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { DEFAULT_AGENT_SETTINGS, mergeAgentSettings, type AgentSettings } from "@/lib/agents";

/** The signed-in user's agent configuration, stored in the backend. */
export function useAgentSettings() {
  const [settings, setSettings] = useState<AgentSettings>(DEFAULT_AGENT_SETTINGS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return setLoading(false);
      const { data } = await supabase
        .from("agent_settings")
        .select("data")
        .eq("user_id", auth.user.id)
        .maybeSingle();
      if (cancelled) return;
      setSettings(mergeAgentSettings(data?.data));
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const save = useCallback(async (next: AgentSettings) => {
    setSettings(next);
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return false;
    const { error } = await supabase.from("agent_settings").upsert({
      user_id: auth.user.id,
      data: next as unknown as Json,
      updated_at: new Date().toISOString(),
    });
    if (error) {
      toast.error("Agent settings could not be saved.");
      return false;
    }
    return true;
  }, []);

  return { settings, loading, save };
}
