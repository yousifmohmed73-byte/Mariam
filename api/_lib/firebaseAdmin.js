
import { initializeApp, getApps, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

const serviceAccountText = process.env.FIREBASE_SERVICE_ACCOUNT;

if (!serviceAccountText) {
  throw new Error("FIREBASE_SERVICE_ACCOUNT is not configured");
}

const serviceAccount = JSON.parse(serviceAccountText);

const app = getApps().length
  ? getApps()[0]
  : initializeApp({
      credential: cert(serviceAccount)
    });

export const adminDb = getFirestore(app);
export const adminAuth = getAuth(app);

export default app;
