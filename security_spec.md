# Security Specification — DON BOSCO LEARN Firestore Rules

## 1. Data Invariants
1. A user cannot self-assign `ADMIN` or `TEACHER` roles during `/users/{userId}` creation unless they are the bootstrapped administrator (`theptara6767@gmail.com` with `email_verified == true`) or an existing verified admin.
2. PII (`email`, `studentCode`) stored in `/users/{userId}/private/{docId}` is readable and writable only by the owner (`request.auth.uid == userId`) or a verified admin.
3. `/subjects/{subjectId}` and `/classes/{classId}` mutations are restricted strictly to verified administrators.
4. `/notifications/{notificationId}` list and get queries are strictly constrained to `resource.data.recipientUid == request.auth.uid` or verified admin.
5. All document IDs must match `^[a-zA-Z0-9_\-]+$` with length <= 128, and all string fields must enforce explicit `.size()` bounds.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. Self-escalation on create: non-admin creates `/users/attacker1` with `{ uid: "attacker1", displayName: "Eve", role: "ADMIN", updatedAt: request.time }`.
2. Role escalation on update: student updates `/users/stu1` changing `role` from `"STUDENT"` to `"TEACHER"`.
3. Shadow field injection: user creates `/users/stu1` with extra ghost key `isSuperAdmin: true`.
4. Unverified admin email spoof: request with `email: "theptara6767@gmail.com"` and `email_verified: false` attempts to write `/subjects/math1`.
5. PII cross-user read: `stu1` reads `/users/stu2/private/info`.
6. Notification scraping: `stu1` runs blanket list on `/notifications` without `recipientUid == request.auth.uid`.
7. Subject vandalism: `teacher1` attempts to delete `/subjects/sub_math`.
8. Class tampering: `stu1` attempts to create `/classes/c999`.
9. Path ID poisoning: request targets `/subjects/${"a".repeat(300)}`.
10. String DoS payload: request creates `/subjects/s1` with 100KB `nameTh`.
11. Timestamp forgery: request creates `/users/u1` with `updatedAt` in the past instead of `request.time`.
12. Cross-user notification injection: `stu1` creates notification with `recipientUid: "stu2"`.
