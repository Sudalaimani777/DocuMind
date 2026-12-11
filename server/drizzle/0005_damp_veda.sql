CREATE TABLE "rag_query_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"session_id" uuid,
	"message_id" uuid NOT NULL,
	"provider" varchar(20) NOT NULL,
	"retrieval_ms" integer NOT NULL,
	"first_token_ms" integer NOT NULL,
	"total_ms" integer NOT NULL,
	"retrieved_chunks" integer NOT NULL,
	"cited_chunks" integer NOT NULL,
	"avg_similarity" real NOT NULL,
	"is_refusal" boolean NOT NULL,
	"feedback" varchar(10),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rag_query_logs_message_id_unique" UNIQUE("message_id")
);
--> statement-breakpoint
ALTER TABLE "rag_query_logs" ADD CONSTRAINT "rag_query_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rag_query_logs" ADD CONSTRAINT "rag_query_logs_session_id_chat_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."chat_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rag_query_logs" ADD CONSTRAINT "rag_query_logs_message_id_chat_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."chat_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_rag_logs_user_created" ON "rag_query_logs" USING btree ("user_id","created_at");