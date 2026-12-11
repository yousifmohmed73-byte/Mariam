
import { adminDb, adminAuth } from "./_lib/firebaseAdmin.js";
import { FieldValue } from "firebase-admin/firestore";
import { timingSafeEqual } from "node:crypto";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "METHOD_NOT_ALLOWED" });
  }

  try {
    const setupSecret = process.env.ADMIN_SETUP_SECRET;

    if (!setupSecret) {
      return res.status(503).json({ error: "SETUP_NOT_CONFIGURED" });
    }

    const suppliedSecret = String(req.body?.secret || "");
    const expected = Buffer.from(setupSecret);
    const supplied = Buffer.from(suppliedSecret);

    if (
      expected.length !== supplied.length ||
      !timingSafeEqual(expected, supplied)
    ) {
      return res.status(403).json({ error: "INVALID_SETUP_SECRET" });
    }

    const authorization = req.headers.authorization || "";

    if (!authorization.startsWith("Bearer ")) {
      return res.status(401).json({ error: "UNAUTHORIZED" });
    }

    const token = authorization.slice(7).trim();
    const decoded = await adminAuth.verifyIdToken(token, true);
    const user = await adminAuth.getUser(decoded.uid);

    if (!user.emailVerified) {
      return res.status(403).json({ error: "EMAIL_NOT_VERIFIED" });
    }

    const setupRef = adminDb.collection("system").doc("adminSetup");

    await adminDb.runTransaction(async (tx) => {
      const setupDoc = await tx.get(setupRef);

      if (setupDoc.exists && setupDoc.data().uid !== user.uid) {
        throw new Error("ADMIN_ALREADY_SETUP");
      }

      if (!setupDoc.exists) {
        tx.create(setupRef, {
          uid: user.uid,
          status: "pending",
          createdAt: FieldValue.serverTimestamp()
        });
      }
    });

    await adminAuth.setCustomUserClaims(user.uid, {
      ...(user.customClaims || {}),
      admin: true
    });

    await setupRef.update({
      status: "complete",
      completedAt: FieldValue.serverTimestamp()
    });

    return res.status(200).json({
      success: true,
      message: "ADMIN_ACTIVATED"
    });

  } catch (error) {
    if (error.message === "ADMIN_ALREADY_SETUP") {
      return res.status(409).json({
        error: "ADMIN_ALREADY_SETUP"
      });
    }

    console.error("Admin setup failed:", error);

    return res.status(500).json({
      error: "SETUP_FAILED"
    });
  }
}
