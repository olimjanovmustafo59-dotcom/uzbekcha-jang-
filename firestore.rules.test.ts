/**
 * Phase 0 Dirty Dozen Security Rules Test Cases for Buyuk Saltanat
 * Documents the 12 adversarial payloads rejected by firestore.rules.
 */
export const DIRTY_DOZEN_CASES = [
  {
    name: '1. Unauthenticated Room Create',
    path: '/rooms/ABC12',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Unverified Email Spoof',
    path: '/rooms/ABC12',
    auth: { uid: 'u1', token: { email_verified: false } },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Shadow Ghost Field Injection',
    path: '/rooms/ABC12',
    payload: { roomCode: 'ABC12', hostId: 'u1', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. UID Spoofing on Create',
    path: '/rooms/ABC12',
    payload: { roomCode: 'ABC12', hostId: 'victim_uid', memberIds: ['u1'] },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Room ID Poisoning',
    path: '/rooms/invalid_long_id',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Non-Member Room List Scrape',
    path: '/rooms',
    operation: 'list_unfiltered',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Non-Host Starting Match',
    path: '/rooms/ABC12',
    payload: { started: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Overwriting Another Player Seat',
    path: '/rooms/ABC12/players/victim_uid',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Client Timestamp Forgery',
    path: '/rooms/ABC12',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Terminal Army Resurrection',
    path: '/rooms/ABC12/armies/a1',
    existingStatus: 'completed',
    payload: { status: 'marching' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Value Poisoning (castleLevel = 99)',
    path: '/rooms/ABC12/settlements/s1',
    payload: { castleLevel: 99 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Neutral Village Hijack After Claimed',
    path: '/rooms/ABC12/villages/v1',
    existingOwner: 'other_uid',
    payload: { ownerPlayerId: 'u1' },
    expected: 'PERMISSION_DENIED',
  },
];
