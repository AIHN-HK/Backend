# Migration safety notes

Do not modify already-applied migrations. Before applying migrations, inspect the target's migration history, take a database backup, verify restoration in an isolated environment, and rehearse the upgrade on that copy. Stop when schema/history differs from the expected starting state; do not reset a shared database or skip a failed migration without reconciling its changes.

## Historical migrations

- `20260113103109_init` requires unique `(attemptId, questionId)` pairs in `Answer`; reconcile duplicates before applying.
- `20260119052550_user` drops `User.isactive`; export account status if it is needed for audit or access-control decisions.
- `20260120032855_dev` drops `Otp.id` and its primary key; verify replacement keys are suitable and preserve required audit data.
- `20260127161338_add_attemp` drops `ChatSession.attempId` and creates `attemptId`; export the old attempt linkage before upgrading and reconcile it afterward.
- `20260202085037_fix_chatsession` temporarily requires non-null `ChatSession.userId` and `attemptId`; verify both values and ownership before applying, even though a later migration allows nullable `attemptId`.
- `20260206040901_reset_holland_case` drops and recreates `HollandCase`; export required analysis content and verify reseeding/lookup coverage before admitting traffic.
- `20260126080814_fix_enum` and `20260131021532_fix_role_chat` replace enum types; verify legacy enum values can be converted.
- `20261019000000_project_hardening` deletes OTP challenges and enforces unique/check constraints. Invalidate outstanding challenges, reconcile duplicate `Priority.type` and invalid role, type, priority and attempt counts before applying.
- `20261201001000_hash_refresh_tokens` hashes stored tokens; coordinate application rollout with the token representation and treat backups containing plaintext credentials as sensitive.
- `20261217000000_likert_chat_per_student` makes answers and chat attempt links nullable; verify compatibility of application versions and preserve chat history.

## Forward constraints

- Before `20261218000000_unique_student_chat`, review duplicates with `SELECT "userId", COUNT(*) FROM "ChatSession" GROUP BY "userId" HAVING COUNT(*) > 1;`. Reconcile sessions with their messages and ownership, with a business-approved plan. The migration fails rather than deleting duplicates. The Prisma schema declares `ChatSession.userId` unique and retains the historical index. Apply the migration successfully before starting the application version that opens chats via `upsert`; that version requires the unique index. Regenerate Prisma Client from the updated schema when building. Schedule a maintenance window because index creation blocks writes to `ChatSession`.
- `20261218001000_answer_value_range` uses `NOT VALID` to preserve legacy rows while enforcing the new range on future writes. Review `SELECT id, "attemptId", "answerValue" FROM "Answer" WHERE "answerValue" NOT BETWEEN 0 AND 4;`. After business-approved remediation, add a separate forward migration to validate `Answer_value_range`.

## Ownership consistency

`ChatSession`, `RecommendationRun`, and `GuestAssessmentClaim` carry both `userId` and `attemptId`; separate foreign keys only prove that each referenced row exists, not that the attempt belongs to that user. Before adding composite foreign keys, inspect each table, e.g. `SELECT c.id FROM "ChatSession" c JOIN "Attempt" a ON a.id = c."attemptId" WHERE c."userId" IS DISTINCT FROM a."userId";` (apply the same query to the other two tables). Reconcile mismatches explicitly; do not reassign data silently. A future composite FK to `Attempt(id,userId)` requires an appropriate unique key and deliberate nullable guest/chat ownership and deletion semantics. Do not apply it until those rules are confirmed.

`Answer`, `Result`, and `SnapShot` derive ownership through `Attempt`; result/snapshot reads filter by the attempt's owner. Submission checks and claims the owned attempt in a serializable transaction before creating associated rows. The repository assigns that claimed attempt's ID to each associated write rather than accepting an independent attempt ID for each record.
