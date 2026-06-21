# Security Specification - Study Planner & Exam Countdown

This document outlines the security rules, invariants, and threat vectors for the Interactive Study Planner and Exam Countdown application.

## 1. Data Invariants

1. **Owner-Isolations**: A user (`request.auth.uid`) can only view, create, update, or delete lists of `Exam` or `Task` documents where the `userId` field exactly matches their own authenticated UID.
2. **Subject Validity**: Exams must have a non-empty `subject` string (1 to 100 characters in length) and a valid RFC3339 datetime string `date`.
3. **Task Integrity**: Each `Task` must reference a valid `examId`, have a non-empty `title` (1 to 150 characters), and contain a mutable boolean `completed` state.
4. **Temporal Authenticity**: The `createdAt` and `updatedAt` timestamps must match `request.time` exactly upon creation or update respectively.
5. **No Blind Escalation**: Users cannot change `userId` or `createdAt` after creation.

---

## 2. The "Dirty Dozen" Threat Payloads

Here are twelve payloads designed to test and break our rules. All of these must be rejected with `PERMISSION_DENIED`.

1. **ID Injection Attack**: Attempting to create an exam with a document ID that is 1MB in length to exhaust storage and wallet resources.
2. **Identity Theft (Assign to Victim)**: Creating an exam document where the payload's `userId` is set to "VictimUID_123" while logged in as "AttackerUID_456".
3. **No-Login Read Attack**: Unauthenticated user trying to list all exams.
4. **Blanket Query Scraping**: Attempting to query of all exams without specifying the `userId` filter matching their authenticated UID.
5. **Cross-User Leak**: Authenticated user "A" trying to read a single exam document owned by user "B".
6. **Task Orphan Attack**: Creating a study task with a random, spoofed `examId` that doesn't correspond to any actual exam in the collection.
7. **Ghost Field Mutation**: Updating an exam with extra field `{ "isPremiumUser": true }` which is not in the schema.
8. **Immutability Breach**: Updating an existing exam document to change its original `userId` or `createdAt` fields.
9. **Timestamp Spoofing**: Creating a record where `createdAt` is a user-controlled timestamp in the year 2030 instead of `request.time`.
10. **Task Hijack (Update Target)**: User "A" attempting to mark a Task owned by user "B" as completed.
11. **Mass Unmarked Deletion**: User trying to delete lists of exams belonging to other users.
12. **Status Shortcutting**: Injecting negative study duration hours (`duration: -9999`) into tasks.

---

## 3. Test Cases Configuration

Tests are drafted to confirm that attempting to execute any of these twelve operations on Firestore ends in a secure rejection. We will construct a completely secured Firestore Security path inside `firestore.rules`.
