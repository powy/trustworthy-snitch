CREATE TABLE "extraction_runs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"meeting_id" uuid NOT NULL,
	"status" text NOT NULL,
	"attempt" integer NOT NULL,
	"extractor" text NOT NULL,
	"model" text,
	"prompt_version" text NOT NULL,
	"input_fingerprint" text NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"dropped_items" integer DEFAULT 0 NOT NULL,
	"error_code" text,
	"requested_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "extraction_runs_organization_id_id_unique" UNIQUE("organization_id","id"),
	CONSTRAINT "extraction_runs_status_check" CHECK ("extraction_runs"."status" in ('pending', 'running', 'done', 'failed')),
	CONSTRAINT "extraction_runs_extractor_check" CHECK ("extraction_runs"."extractor" in ('replay', 'llm')),
	CONSTRAINT "extraction_runs_error_code_check" CHECK ("extraction_runs"."error_code" is null or "extraction_runs"."error_code" in ('no_recorded_result', 'simulated_failure', 'invalid_output', 'internal_error')),
	CONSTRAINT "extraction_runs_attempt_check" CHECK ("extraction_runs"."attempt" >= 1),
	CONSTRAINT "extraction_runs_dropped_items_check" CHECK ("extraction_runs"."dropped_items" >= 0)
);
--> statement-breakpoint
CREATE TABLE "item_sources" (
	"item_id" uuid NOT NULL,
	"meeting_id" uuid NOT NULL,
	"turn_index" integer NOT NULL,
	CONSTRAINT "item_sources_item_id_turn_index_pk" PRIMARY KEY("item_id","turn_index")
);
--> statement-breakpoint
CREATE TABLE "items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"meeting_id" uuid NOT NULL,
	"type" text NOT NULL,
	"text" text NOT NULL,
	"owner_user_id" uuid,
	"owner_external_participant_id" uuid,
	"owner_name" text,
	"owner_is_default" boolean DEFAULT false NOT NULL,
	"due_text" text,
	"due_date" date,
	"action_status" text,
	"review_state" text NOT NULL,
	"origin" text NOT NULL,
	"touched_by_human" boolean DEFAULT false NOT NULL,
	"newer_extraction" boolean DEFAULT false NOT NULL,
	"extraction_run_id" uuid,
	"last_edited_by" uuid,
	"last_edited_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "items_organization_id_id_unique" UNIQUE("organization_id","id"),
	CONSTRAINT "items_meeting_id_id_unique" UNIQUE("meeting_id","id"),
	CONSTRAINT "items_type_check" CHECK ("items"."type" in ('action', 'decision')),
	CONSTRAINT "items_one_owner_check" CHECK (num_nonnulls("items"."owner_user_id", "items"."owner_external_participant_id", "items"."owner_name") = 1),
	CONSTRAINT "items_action_status_presence_check" CHECK (("items"."type" = 'action') = ("items"."action_status" is not null)),
	CONSTRAINT "items_action_status_value_check" CHECK ("items"."action_status" is null or "items"."action_status" in ('open', 'done', 'dropped')),
	CONSTRAINT "items_due_only_for_action_check" CHECK ("items"."type" = 'action' or ("items"."due_text" is null and "items"."due_date" is null)),
	CONSTRAINT "items_review_state_check" CHECK ("items"."review_state" in ('proposed', 'validated', 'rejected')),
	CONSTRAINT "items_origin_check" CHECK ("items"."origin" in ('machine', 'human'))
);
--> statement-breakpoint
CREATE TABLE "recorded_extractions" (
	"organization_id" uuid NOT NULL,
	"meeting_id" uuid PRIMARY KEY NOT NULL,
	"payload" jsonb NOT NULL,
	"fail_first_attempt" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "extraction_runs" ADD CONSTRAINT "extraction_runs_meeting_fk" FOREIGN KEY ("organization_id","meeting_id") REFERENCES "public"."meetings"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "extraction_runs" ADD CONSTRAINT "extraction_runs_requested_by_fk" FOREIGN KEY ("organization_id","requested_by") REFERENCES "public"."users"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_sources" ADD CONSTRAINT "item_sources_item_fk" FOREIGN KEY ("meeting_id","item_id") REFERENCES "public"."items"("meeting_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_sources" ADD CONSTRAINT "item_sources_turn_fk" FOREIGN KEY ("meeting_id","turn_index") REFERENCES "public"."transcript_turns"("meeting_id","turn_index") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_meeting_fk" FOREIGN KEY ("organization_id","meeting_id") REFERENCES "public"."meetings"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_owner_user_fk" FOREIGN KEY ("organization_id","owner_user_id") REFERENCES "public"."users"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_owner_external_participant_fk" FOREIGN KEY ("organization_id","owner_external_participant_id") REFERENCES "public"."meeting_external_participants"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_extraction_run_fk" FOREIGN KEY ("organization_id","extraction_run_id") REFERENCES "public"."extraction_runs"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_last_edited_by_fk" FOREIGN KEY ("organization_id","last_edited_by") REFERENCES "public"."users"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recorded_extractions" ADD CONSTRAINT "recorded_extractions_meeting_fk" FOREIGN KEY ("organization_id","meeting_id") REFERENCES "public"."meetings"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "extraction_runs_one_in_progress" ON "extraction_runs" USING btree ("meeting_id") WHERE "extraction_runs"."status" in ('pending', 'running');--> statement-breakpoint
CREATE INDEX "extraction_runs_meeting_id_created_at_index" ON "extraction_runs" USING btree ("meeting_id","created_at");--> statement-breakpoint
CREATE INDEX "items_meeting_id_index" ON "items" USING btree ("meeting_id");