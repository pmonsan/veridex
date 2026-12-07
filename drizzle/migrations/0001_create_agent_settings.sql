CREATE TABLE public.agent_settings (
  user_id uuid PRIMARY KEY,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agent_settings TO authenticated;
GRANT ALL ON public.agent_settings TO service_role;
ALTER TABLE public.agent_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own settings select" ON public.agent_settings FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Own settings insert" ON public.agent_settings FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Own settings update" ON public.agent_settings FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Own settings delete" ON public.agent_settings FOR DELETE TO authenticated USING (auth.uid() = user_id);