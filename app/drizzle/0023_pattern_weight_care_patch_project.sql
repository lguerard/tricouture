ALTER TABLE "embroidery_designs" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "patterns" ADD COLUMN "yarn_weight" varchar(40);--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "care_instructions" text;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "embroidery_designs" ADD CONSTRAINT "embroidery_designs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
