import { initializeApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCHPoRv95m1D38OnFwhL9VxEZ4Sh63Wptk",
  authDomain: "alostora-solver.firebaseapp.com",
  projectId: "alostora-solver",
  storageBucket: "alostora-solver.firebasestorage.app",
  messagingSenderId: "923275444366",
  appId: "1:923275444366:web:027fca89711114fee9c9df",
  measurementId: "G-XVNGSGB8VB"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);

export default app;
