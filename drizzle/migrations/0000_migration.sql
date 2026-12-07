CREATE TABLE public.cases (
  id text PRIMARY KEY,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cases TO authenticated;
GRANT ALL ON public.cases TO service_role;
ALTER TABLE public.cases ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own cases select" ON public.cases FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own cases insert" ON public.cases FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own cases update" ON public.cases FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own cases delete" ON public.cases FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE INDEX cases_user_idx ON public.cases(user_id);