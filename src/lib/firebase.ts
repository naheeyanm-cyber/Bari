import { initializeApp, type FirebaseApp } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import { connectFirestoreEmulator, initializeFirestore, persistentLocalCache, type Firestore } from "firebase/firestore";
import { connectFunctionsEmulator, getFunctions, type Functions } from "firebase/functions";

const env = import.meta.env;
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: env.VITE_FIREBASE_APP_ID as string | undefined,
};

export const isConfigured = Boolean(config.apiKey && config.projectId && config.appId);
export const demoAllowed = !isConfigured || env.VITE_ENABLE_DEMO === "true";
/** Turn on only after google-services.json is in android/app, or the app crashes on start-up. */
export const androidPushEnabled = env.VITE_ANDROID_PUSH === "true";
export const FUNCTIONS_REGION = "asia-south1";

let app: FirebaseApp | null = null;
let auth: Auth;
let db: Firestore;
let functions: Functions;

if (isConfigured) {
  app = initializeApp(config);
  auth = getAuth(app);
  // Offline cache keeps the last bills and slips readable with a weak connection
  db = initializeFirestore(app, { localCache: persistentLocalCache() });
  functions = getFunctions(app, FUNCTIONS_REGION);
  if (env.VITE_USE_EMULATORS === "true") {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
    connectFunctionsEmulator(functions, "127.0.0.1", 5001);
  }
}

export { app, auth, db, functions };
