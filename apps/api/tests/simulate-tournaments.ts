import assert from 'assert';
import { calculateTournamentPayouts } from '@checkmate/shared-types';
import { tournamentService } from '../src/services/tournament.service';
import { db } from '../src/config/firebase.config';

const passed: string[] = [];
const failed: string[] = [];

function check(label: string, condition: boolean) {
  if (condition) {
    passed.push(label);
    console.log(`  ✅ PASS: ${label}`);
  } else {
    failed.push(label);
    console.error(`  ❌ FAIL: ${label}`);
  }
}

async function run() {
  console.log('\n===============================================================');
  console.log('🏆 SINGLE-ELIMINATION TOURNAMENT ESCROW & SECURITY TEST SUITE');
  console.log('===============================================================\n');

  // ── Scenario 1: Integer Conservation of Crowns ──────────────────
  console.log('▶️  [Scenario 1/4] Testing Integer Payout Math & 5% Fee Conservation...');
  const p30 = calculateTournamentPayouts({
    totalEscrowPotCrowns: 3000,
    entryPoolCrowns: 3000,
    platformFeePercent: 5,
    organizerCutPercent: 10,
    hasThirdPlace: true,
  });
  check('5% platform fee on 3,000 pool = 150', p30.platformFeeCrowns === 150);
  check('10% organizer cut on 3,000 pool = 300', p30.organizerCutCrowns === 300);
  check(
    'Exact conservation on 3,000 pool',
    p30.firstPrizeCrowns + p30.secondPrizeCrowns + p30.thirdPrizeCrowns + p30.organizerCutCrowns + p30.platformFeeCrowns === 3000
  );

  // Odd prime pot rounding edge case
  const pOdd = calculateTournamentPayouts({
    totalEscrowPotCrowns: 997,
    entryPoolCrowns: 997,
    platformFeePercent: 5,
    organizerCutPercent: 15,
    hasThirdPlace: true,
  });
  check(
    'Exact conservation on odd prime pot (997)',
    pOdd.firstPrizeCrowns + pOdd.secondPrizeCrowns + pOdd.thirdPrizeCrowns + pOdd.organizerCutCrowns + pOdd.platformFeeCrowns === 997
  );

  // ── Scenario 2: Phantom Sponsored Pool Blocked ──────────────────
  console.log('\n▶️  [Scenario 2/4] Testing Anti-Abuse Guards (Phantom Pool & Cut Cap)...');
  let blockedPhantom = false;
  try {
    await tournamentService.createTournament('test_org_uid', {
      title: 'Phantom Test',
      fundingMode: 'player_funded',
      timeControlCategory: 'blitz',
      timeControlId: 'blitz_3_0',
      bracketSize: 8,
      entryFeeCrowns: 100,
      sponsoredPoolCrowns: 5000,
      startsAt: new Date(Date.now() + 3600_000).toISOString(),
    });
  } catch {
    blockedPhantom = true;
  }
  check('player_funded rejects sponsoredPoolCrowns > 0', blockedPhantom);

  let blockedHighCut = false;
  try {
    await tournamentService.createTournament('test_org_uid', {
      title: 'Greed Test',
      fundingMode: 'player_funded',
      timeControlCategory: 'blitz',
      timeControlId: 'blitz_3_0',
      bracketSize: 8,
      entryFeeCrowns: 100,
      organizerCutPercent: 50,
      startsAt: new Date(Date.now() + 3600_000).toISOString(),
    });
  } catch {
    blockedHighCut = true;
  }
  check('Organizer cut above MAX_ORGANIZER_CUT_PERCENT rejected', blockedHighCut);

  // ── Scenario 3: Live Firestore Escrow, Self-Play Block, Double-Spend & Settlement ──
  console.log('\n▶️  [Scenario 3/4] Testing Full Lifecycle (Create -> Register -> Idempotency -> Settle)...');
  const suffix = `sim_${Date.now()}`;
  const orgUid = `${suffix}_org`;
  const p1 = `${suffix}_p1`;
  const p2 = `${suffix}_p2`;
  const p3 = `${suffix}_p3`;
  const p4 = `${suffix}_p4`;
  const adminUid = `${suffix}_admin`;
  const userIds = [orgUid, p1, p2, p3, p4, adminUid];
  let createdTourneyId = '';

  try {
    for (const uid of userIds) {
      await db.collection('users').doc(uid).set({
        displayName: uid.slice(-4).toUpperCase(),
        role: uid === adminUid ? 'admin' : 'player',
        kycStatus: 'verified',
        elo: { blitz: 1500 },
        wallet: { availableBalance: 500, pendingBalance: 0 },
      });
    }

    const t = await tournamentService.createTournament(orgUid, {
      title: 'Escrow Lifecycle Test',
      fundingMode: 'player_funded',
      timeControlCategory: 'blitz',
      timeControlId: 'blitz_3_0',
      bracketSize: 8,
      minPlayers: 4,
      entryFeeCrowns: 100,
      organizerCutPercent: 10,
      startsAt: new Date(Date.now() + 3600_000).toISOString(),
    });
    createdTourneyId = t.id;
    check('Tournament created in REGISTRATION_OPEN', t.status === 'REGISTRATION_OPEN');

    // Organizer self-play must be rejected
    let blockedSelfPlay = false;
    try {
      await tournamentService.registerForTournament(t.id, orgUid);
    } catch {
      blockedSelfPlay = true;
    }
    check('Organizer blocked from joining own paid tournament', blockedSelfPlay);

    // Concurrent duplicate registration must only charge ONCE
    await Promise.all([
      tournamentService.registerForTournament(t.id, p1),
      tournamentService.registerForTournament(t.id, p1),
    ]);
    const p1After = (await db.collection('users').doc(p1).get()).data()!;
    check('Concurrent duplicate registration charges exactly once (400 left)', p1After.wallet.availableBalance === 400);

    await Promise.all([
      tournamentService.registerForTournament(t.id, p2),
      tournamentService.registerForTournament(t.id, p3),
      tournamentService.registerForTournament(t.id, p4),
    ]);

    const started = await tournamentService.startOrCancelTournament(t.id, orgUid);
    check('Bracket auto-downsized cleanly to 4-player (2 rounds)', started.matches.length === 3);

    const r1 = started.matches.filter((m) => m.round === 1);
    const afterM0 = await tournamentService.recordMatchResultAndMaybeSettle(t.id, r1[0].id, r1[0].whiteUid!, adminUid);
    const afterM1 = await tournamentService.recordMatchResultAndMaybeSettle(t.id, r1[1].id, r1[1].whiteUid!, adminUid);
    const finalMatch = afterM1.matches.find((m) => m.round === 2)!;
    const settled = await tournamentService.recordMatchResultAndMaybeSettle(
      t.id,
      finalMatch.id,
      finalMatch.whiteUid!,
      adminUid
    );

    check('Tournament status transitioned to COMPLETED', settled.status === 'COMPLETED');
    check('Total escrow pot = 400 Crowns', settled.totalEscrowPotCrowns === 400);

    const orgFinal = (await db.collection('users').doc(orgUid).get()).data()!;
    check('Organizer received 10% cut (40 Crowns -> 540 balance)', orgFinal.wallet.availableBalance === 540);
    assert(afterM0.status === 'IN_PROGRESS', 'Still in progress after first semi');

    // Sum total remaining balances across all 4 players + organizer + platform fee (20)
    const pBals = await Promise.all([p1, p2, p3, p4].map(async (u) => ((await db.collection('users').doc(u).get()).data()!.wallet.availableBalance as number)));
    const totalPlayerBal = pBals.reduce((a, b) => a + b, 0);
    const platformFee = 20; // 5% of 400
    check(
      'Exact Crown conservation across all wallets + platform fee (2000 + 500)',
      totalPlayerBal + orgFinal.wallet.availableBalance + platformFee === 2500
    );
  } finally {
    // Cleanup synthetic test docs
    for (const uid of userIds) {
      await db.collection('users').doc(uid).delete().catch(() => {});
    }
    if (createdTourneyId) {
      await db.collection('tournaments').doc(createdTourneyId).delete().catch(() => {});
      const txSnap = await db.collection('transactions').where('referenceId', '==', createdTourneyId).get();
      for (const d of txSnap.docs) {
        await d.ref.delete().catch(() => {});
      }
    }
  }

  // ── Scenario 4: Auto-Cancel & 100% Refund ──────────────────────
  console.log('\n▶️  [Scenario 4/4] Testing Auto-Cancel & 100% Escrow Refund...');
  const cSuffix = `cancel_${Date.now()}`;
  const cOrg = `${cSuffix}_org`;
  const cP1 = `${cSuffix}_p1`;
  let cancelTourneyId = '';
  try {
    for (const uid of [cOrg, cP1]) {
      await db.collection('users').doc(uid).set({
        displayName: uid,
        role: 'player',
        kycStatus: 'verified',
        elo: { blitz: 1200 },
        wallet: { availableBalance: 300, pendingBalance: 0 },
      });
    }
    const ct = await tournamentService.createTournament(cOrg, {
      title: 'Underfilled Test',
      fundingMode: 'player_funded',
      timeControlCategory: 'blitz',
      timeControlId: 'blitz_3_0',
      bracketSize: 8,
      minPlayers: 4,
      entryFeeCrowns: 150,
      startsAt: new Date(Date.now() + 3600_000).toISOString(),
    });
    cancelTourneyId = ct.id;
    await tournamentService.registerForTournament(ct.id, cP1);
    const cancelled = await tournamentService.startOrCancelTournament(ct.id, cOrg);
    const cp1Final = (await db.collection('users').doc(cP1).get()).data()!;
    check('Underfilled tournament auto-cancelled', cancelled.status === 'CANCELLED');
    check('Entrant refunded 100% of entry fee (300 balance restored)', cp1Final.wallet.availableBalance === 300);
  } finally {
    for (const uid of [cOrg, cP1]) {
      await db.collection('users').doc(uid).delete().catch(() => {});
    }
    if (cancelTourneyId) {
      await db.collection('tournaments').doc(cancelTourneyId).delete().catch(() => {});
      const txSnap = await db.collection('transactions').where('referenceId', '==', cancelTourneyId).get();
      for (const d of txSnap.docs) {
        await d.ref.delete().catch(() => {});
      }
    }
  }

  console.log('\n===============================================================');
  console.log(`🎯 Test Summary: ${passed.length} Passed, ${failed.length} Failed`);
  console.log('===============================================================\n');
  if (failed.length > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Tournament test suite crashed:', err);
  process.exit(1);
});
