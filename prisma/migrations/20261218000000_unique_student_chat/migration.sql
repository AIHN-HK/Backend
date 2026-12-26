-- Before deploy, back up and reconcile existing duplicate chats with their messages.
-- Do not delete or merge sessions automatically; stop if operator review is required.
BEGIN;
-- Keep the preflight valid until the index is created.
LOCK TABLE "ChatSession" IN SHARE MODE;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "ChatSession" GROUP BY "userId" HAVING COUNT(*) > 1) THEN
    RAISE EXCEPTION 'Duplicate ChatSession.userId values: reconcile legacy sessions and preserve messages before applying this migration';
  END IF;
END $$;
CREATE UNIQUE INDEX "ChatSession_userId_key" ON "ChatSession"("userId");
COMMIT;
