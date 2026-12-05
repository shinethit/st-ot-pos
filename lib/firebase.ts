'use client';

// Firebase initialisation (v2.5, section 3.2). Lazy and client-only:
// the SDK is dynamically imported inside the getters, so no module in
// the app statically imports 'firebase/*' except this file, and
// lib/db.ts never touches Firebase at all. Configuration comes ONLY
// from NEXT_PUBLIC_* env vars; a missing variable never throws here
// (callers check isFirebaseConfigured() first) and Analytics is
// never initialised, so the optional measurement id cannot fail init.
// Firestore offline persistence is DISABLED: Dexie is the cache.
import type { FirebaseApp } from 'firebase/app';
import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';

let appPromise: Promise<FirebaseApp> | null = null;
let authPromise: Promise<Auth> | null = null;
let dbPromise: Promise<Firestore> | null = null;

export function isFirebaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY &&
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN &&
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID &&
    process.env.NEXT_PUBLIC_FIREBASE_APP_ID
  );
}

function readConfig(): Record<string, string | undefined> {
  return {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
  };
}

export function getFirebaseApp(): Promise<FirebaseApp> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Firebase is client-only'));
  if (!appPromise) {
    appPromise = (async () => {
      const { initializeApp, getApps } = await import('firebase/app');
      const existing = getApps();
      if (existing.length > 0) return existing[0] as FirebaseApp;
      return initializeApp(readConfig());
    })();
    appPromise.catch(() => { appPromise = null; });
  }
  return appPromise;
}

export async function getFirebaseAuth(): Promise<Auth> {
  if (!authPromise) {
    authPromise = (async () => {
      const app = await getFirebaseApp();
      const { getAuth } = await import('firebase/auth');
      return getAuth(app);
    })();
    authPromise.catch(() => { authPromise = null; });
  }
  return authPromise;
}

export async function getFirestoreDb(): Promise<Firestore> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const app = await getFirebaseApp();
      const { getFirestore } = await import('firebase/firestore');
      return getFirestore(app);
    })();
    dbPromise.catch(() => { dbPromise = null; });
  }
  return dbPromise;
}
