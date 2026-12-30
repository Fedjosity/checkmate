import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import * as admin from 'firebase-admin';
import { db } from '../src/config/firebase.config';

const STATE_FILE = path.resolve(__dirname, '../../web/e2e/.qa-state.json');

interface QaAccount {
  uid: string;
  email: string;
  password: string;
  displayName: string;
}

interface QaState {
  playerA: QaAccount;
  playerB: QaAccount;
  createdAt: string;
}

const DEFAULT_ELO = {
  blitz: 1250,
  rapid: 1250,
  bullet: 1250,
  classic: 1250,
  gamesPlayed: 0,
  blitzRP: 120,
  rapidRP: 120,
  bulletRP: 120,
  classicRP: 120,
  blitzStreak: 0,
  rapidStreak: 0,
  bulletStreak: 0,
  classicStreak: 0,
  isTop500: false,
};

async function createOrResetUser(email: string, displayName: string, password: string): Promise<QaAccount> {
  const auth = admin.auth();
  let userRecord: admin.auth.UserRecord;

  try {
    userRecord = await auth.getUserByEmail(email);
    await auth.updateUser(userRecord.uid, {
      password,
      displayName,
      emailVerified: true,
    });
  } catch {
    userRecord = await auth.createUser({
      email,
      password,
      displayName,
      emailVerified: true,
    });
  }

  await db.collection('users').doc(userRecord.uid).set({
    email,
    displayName,
    country: 'Nigeria',
    bio: 'Automated QA Test Account',
    avatarUrl: null,
    emailVerified: true,
    kycStatus: 'unverified',
    wallet: {
      availableBalance: 2000, // 2,000 Crowns ($20.00) for QA
      stakedBalance: 0,
      bonusBalance: 0,
      currency: 'USD',
    },
    elo: DEFAULT_ELO,
    createdAt: new Date().toISOString(),
  });

  return {
    uid: userRecord.uid,
    email,
    password,
    displayName,
  };
}

async function setup(): Promise<void> {
  const suffix = crypto.randomBytes(12).toString('hex');
  const password = `QaPass!${suffix}99`;

  const playerA = await createOrResetUser(
    'qa-player-a@checkmate.test',
    'QA_Grandmaster_A',
    password
  );
  const playerB = await createOrResetUser(
    'qa-player-b@checkmate.test',
    'QA_Challenger_B',
    password
  );

  const state: QaState = {
    playerA,
    playerB,
    createdAt: new Date().toISOString(),
  };

  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), { encoding: 'utf8', mode: 0o600 });
  process.stdout.write(
    `QA accounts ready: ${playerA.uid} (${playerA.email}) & ${playerB.uid} (${playerB.email})\n`
  );
}

async function teardown(): Promise<void> {
  const auth = admin.auth();
  const emails = ['qa-player-a@checkmate.test', 'qa-player-b@checkmate.test'];

  for (const email of emails) {
    try {
      const userRecord = await auth.getUserByEmail(email);
      const uid = userRecord.uid;

      // Delete any QA games where this user was white or black
      const [whiteGames, blackGames, txs, createdTournaments] = await Promise.all([
        db.collection('games').where('whiteUid', '==', uid).limit(50).get(),
        db.collection('games').where('blackUid', '==', uid).limit(50).get(),
        db.collection('transactions').where('uid', '==', uid).limit(50).get(),
        db.collection('tournaments').where('creatorUid', '==', uid).limit(20).get(),
      ]);

      const batch = db.batch();
      whiteGames.docs.forEach((d) => batch.delete(d.ref));
      blackGames.docs.forEach((d) => batch.delete(d.ref));
      txs.docs.forEach((d) => batch.delete(d.ref));
      createdTournaments.docs.forEach((d) => batch.delete(d.ref));
      batch.delete(db.collection('users').doc(uid));
      await batch.commit();

      await auth.deleteUser(uid);
      process.stdout.write(`Cleaned up QA account: ${email} (${uid})\n`);
    } catch (err: unknown) {
      const code =
        err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
          ? err.code
          : '';
      if (code !== 'auth/user-not-found') {
        process.stderr.write(
          `Warning: teardown failed for ${email}: ${err instanceof Error ? err.message : String(err)}\n`
        );
      }
    }
  }

  if (fs.existsSync(STATE_FILE)) {
    fs.unlinkSync(STATE_FILE);
  }
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    process.stderr.write('Refusing to run QA account script in production (NODE_ENV=production).\n');
    process.exit(1);
  }
  const cmd = process.argv[2];
  if (cmd === 'setup') {
    await setup();
  } else if (cmd === 'teardown') {
    await teardown();
  } else {
    process.stderr.write('Usage: ts-node tests/qa-accounts.ts <setup|teardown>\n');
    process.exit(1);
  }
  process.exit(0);
}

main().catch((err) => {
  process.stderr.write(`QA account script error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
