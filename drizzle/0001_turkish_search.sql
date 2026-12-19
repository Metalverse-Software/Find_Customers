-- Turkish-aware search support. Must stay in sync with trSearchKey() in src/lib/tr/normalize.ts
-- (checked by tests/integration/tr-normalize.test.ts).
CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION tr_normalize(input text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
RETURNS NULL ON NULL INPUT
AS $$
  SELECT btrim(
    regexp_replace(
      translate(lower(normalize(input, NFC) COLLATE "tr-TR-x-icu"), 'çğıöşüâîû', 'cgiosuaiu'),
      '[^a-z0-9]+', ' ', 'g'
    )
  );
$$;
