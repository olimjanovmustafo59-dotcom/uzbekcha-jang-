# Buyuk Saltanat — Security & Firestore Rules Specification

## 1. Data Invariants
1. **Default Deny**: Every unmatched Firestore path is denied (`allow read, write: if false`).
2. **Authenticated Identity (Anonymous / Telegram Mini App Ready)**: Only authenticated Firebase Auth users (`request.auth != null && request.auth.uid.size() >= 1`) can create, read, or mutate room documents.
3. **Host & Member Integrity**:
   - A `Room` cannot be created unless `hostId == request.auth.uid`, `memberIds == [request.auth.uid]`, `playerCount == 1`, `started == false`, and `roomCode` matches `^[A-Z0-9]{5}$`.
   - Subcollection documents (`/players`, `/settlements`, `/villages`, `/armies`) require the caller to be a current member of `/rooms/{roomCode}` (`request.auth.uid in get(/databases/$(database)/documents/rooms/$(roomCode)).data.memberIds`).
   - A `RoomPlayer` document `{playerId}` can ONLY be created/updated by `request.auth.uid == playerId`, and `playerId` / `roomCode` / `seatIndex` / `createdAt` are immutable.
   - A `RoomSettlement` can ONLY be modified by its current `ownerPlayerId`, EXCEPT during siege battle resolution where another room member transfers ownership/garrison/damage atomically with their army completion.
   - A `RoomArmy` can ONLY be created and mutated by `ownerPlayerId == request.auth.uid`, and cannot jump backward from `completed` (terminal state lock).
4. **Strict Timestamps**: `createdAt == request.time` on create; `updatedAt == request.time` on update; `createdAt` is immutable on update.
5. **Bounded Arrays & Strings**: Every string has explicit `.size()` bounds; `memberIds.size() <= 6`, `buildings.size() <= 60`, `route.size() <= 16`.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Room Create**: `auth == null` creating `/rooms/ABC12`.
2. **Empty/Malformed UID Spoof**: `auth.uid == ""` writing `/rooms/ABC12`.
3. **Shadow Ghost Field Injection**: Creating `/rooms/ABC12` with extra field `isAdmin: true`.
4. **UID Spoofing on Create**: Creating `/rooms/ABC12` with `hostId: "victim_uid"`.
5. **ID Poisoning**: Creating `/rooms/invalid_1500_char_junk_id` violating `^[A-Z0-9]{5}$`.
6. **Non-Member Read / Scrape**: `list /rooms` by non-member or reading `/rooms/ABC12/players` when not in `memberIds`.
7. **Unauthorized Start Match**: Non-host room member attempting to flip `started: true`.
8. **Seat / Player Overwrite**: Player A updating `/rooms/ABC12/players/PlayerB`.
9. **Client Timestamp Forgery**: Setting `createdAt` or `updatedAt` to a past timestamp instead of `request.time`.
10. **Terminal Army Resurrection**: Updating a `RoomArmy` whose `existing().status == 'completed'` back to `'marching'`.
11. **Unbounded Array / Value Poisoning**: Sending `buildings` with 500 items or `name` with 5000 chars or `castleLevel: 99`.
12. **Village Ownership Hijack**: Room member overwriting an already-claimed village owned by another player (`existing().ownerPlayerId != '' && existing().ownerPlayerId != request.auth.uid`).
