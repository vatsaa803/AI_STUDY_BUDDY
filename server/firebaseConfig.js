import admin from "firebase-admin";
import fs from "fs";

const serviceAccountPath = "./firebaseServiceAccount.json";

if (!fs.existsSync(serviceAccountPath)) {
  console.error("❌ Missing firebaseServiceAccount.json in project root.");
  process.exit(1);
}

admin.initializeApp({
  credential: admin.credential.cert(serviceAccountPath),
});

export const auth = admin.auth();
export const db = admin.firestore();
