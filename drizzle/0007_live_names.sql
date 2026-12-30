CREATE TABLE "api_usage" (
	"key" text NOT NULL,
	"month" text NOT NULL,
	"requests" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "api_usage_key_month_pk" PRIMARY KEY("key","month")
);
