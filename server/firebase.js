// server/firebase.js
import admin from "firebase-admin";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ✅ Load firebaseServiceAccount.json safely without import assert
const serviceAccountPath = path.join(__dirname, "../firebaseServiceAccount.json");
const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, "utf8"));

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
  });
}

export const db = admin.firestore();

// ✅ Get user by username
export async function getUserByUsername(username) {
  const usersRef = db.collection("users");
  const snapshot = await usersRef.where("username", "==", username).get();

  if (snapshot.empty) return null;

  let user = null;
  snapshot.forEach(doc => {
    user = { id: doc.id, ...doc.data() };
  });

  return user;
}
