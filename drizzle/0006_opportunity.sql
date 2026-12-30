ALTER TABLE "companies" ADD COLUMN "opportunity" jsonb;--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "opportunity_score" integer;--> statement-breakpoint
CREATE INDEX "companies_workspace_opportunity_idx" ON "companies" USING btree ("workspace_id","opportunity_score");