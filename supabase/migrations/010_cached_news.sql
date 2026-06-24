CREATE TABLE IF NOT EXISTS cached_news (
  category TEXT PRIMARY KEY,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE cached_news ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow read write for all" ON cached_news FOR ALL USING (true) WITH CHECK (true);
