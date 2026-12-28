CREATE TABLE IF NOT EXISTS "project_counters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"label" varchar(120) NOT NULL,
	"value" integer DEFAULT 0 NOT NULL,
	"every" integer,
	"linked" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "project_reading" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"file_id" uuid,
	"page" integer DEFAULT 1 NOT NULL,
	"page_offset" real DEFAULT 0 NOT NULL,
	"ruler_y" real DEFAULT 0.4 NOT NULL,
	"ruler_on" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "session_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "session_start_row" integer;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "session_paused_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "session_paused_ms" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "project_counters" ADD CONSTRAINT "project_counters_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "project_reading" ADD CONSTRAINT "project_reading_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "project_reading" ADD CONSTRAINT "project_reading_file_id_pattern_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."pattern_files"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_counters_project_idx" ON "project_counters" USING btree ("project_id");