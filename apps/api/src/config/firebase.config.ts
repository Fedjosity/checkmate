import * as admin from 'firebase-admin';
import { env } from './env.config';
import { logger } from '../utils/logger';

let firebaseApp: admin.app.App;

export const initFirebase = () => {
  if (!admin.apps.length) {
    let credential: admin.credential.Credential;

    if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      try {
        const serviceAccount = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON) as Record<
          string,
          unknown
        >;
        if (typeof serviceAccount.private_key === 'string') {
          // Restore escaped newline sequences from single-line environment variables
          serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
        }
        credential = admin.credential.cert(serviceAccount as admin.ServiceAccount);
      } catch (err: unknown) {
        if (env.NODE_ENV === 'production') {
          logger.error('Invalid FIREBASE_SERVICE_ACCOUNT_JSON in production; aborting startup.', {
            error: err instanceof Error ? err.message : 'Invalid JSON',
          });
          throw err;
        }
        logger.warn(
          'Failed to parse FIREBASE_SERVICE_ACCOUNT_JSON; falling back to application default credentials.',
          { error: err instanceof Error ? err.message : 'Invalid JSON' }
        );
        credential = admin.credential.applicationDefault();
      }
    } else {
      credential = admin.credential.applicationDefault();
    }

    firebaseApp = admin.initializeApp({
      credential,
      storageBucket:
        env.FIREBASE_STORAGE_BUCKET ||
        (env.FIREBASE_PROJECT_ID ? `${env.FIREBASE_PROJECT_ID}.appspot.com` : undefined),
    });
  } else {
    firebaseApp = admin.app();
  }
  return firebaseApp;
};

// Initialize early
initFirebase();

export const auth = admin.auth();
export const db = admin.firestore();
export const bucket = admin.storage().bucket();
