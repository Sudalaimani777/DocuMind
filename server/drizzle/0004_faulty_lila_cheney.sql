ALTER TABLE "documents" ADD COLUMN "genre" varchar(30) DEFAULT 'General' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "avatar_url" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "cover_url" text;--> statement-breakpoint
CREATE INDEX "idx_documents_genre" ON "documents" USING btree ("user_id","genre");