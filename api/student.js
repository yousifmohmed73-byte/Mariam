
import { adminDb } from "./_lib/firebaseAdmin.js";
import { verifyUser } from "./_lib/verifyUser.js";
import { FieldValue } from "firebase-admin/firestore";
import { createHash } from "node:crypto";

const DEFAULTS = {
  price: 30,
  package3: 75,
  package5: 110,
  vodafoneCash: "01035649512",
  siteEnabled: true
};

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({ error: "METHOD_NOT_ALLOWED" });
  }

  try {
    const user = await verifyUser(req);
    const action = req.body?.action;
    const userRef = adminDb.collection("users").doc(user.uid);

    if (action === "profile") {
      const snapshot = await userRef.get();
      const data = snapshot.exists ? snapshot.data() : {};

      return res.status(200).json({
        success: true,
        uid: user.uid,
        email: user.email,
        credits: Number(data.credits || 0)
      });
    }

    if (action === "createOrder") {
      const quantity = Number(req.body?.quantity);
      const paymentReference = String(
        req.body?.paymentReference || ""
      ).trim();

      if (![1, 3, 5].includes(quantity)) {
        return res.status(400).json({
          error: "INVALID_QUANTITY"
        });
      }

      if (
        paymentReference.length < 3 ||
        paymentReference.length > 100
      ) {
        return res.status(400).json({
          error: "INVALID_PAYMENT_REFERENCE"
        });
      }

      const settingsRef = adminDb
        .collection("settings")
        .doc("main");

      const orderRef = adminDb.collection("orders").doc();

      let orderAmount = 0;
      let vodafoneCash = DEFAULTS.vodafoneCash;

      await adminDb.runTransaction(async (tx) => {
        const settingsSnap = await tx.get(settingsRef);
        const settings = {
          ...DEFAULTS,
          ...(settingsSnap.exists ? settingsSnap.data() : {})
        };

        if (settings.siteEnabled === false) {
          throw new Error("SITE_MAINTENANCE");
        }

        const prices = {
          1: Number(settings.price),
          3: Number(settings.package3),
          5: Number(settings.package5)
        };

        orderAmount = prices[quantity];

        if (
          !Number.isFinite(orderAmount) ||
          orderAmount < 1
        ) {
          throw new Error("INVALID_STORE_PRICE");
        }

        vodafoneCash = String(
          settings.vodafoneCash || DEFAULTS.vodafoneCash
        );

        tx.set(orderRef, {
          userId: user.uid,
          email: user.email || "",
          quantity,
          credits: quantity,
          amount: orderAmount,
          paymentReference,
          vodafoneCash,
          status: "pending",
          createdAt: FieldValue.serverTimestamp()
        });
      });

      return res.status(201).json({
        success: true,
        orderId: orderRef.id,
        amount: orderAmount,
        vodafoneCash,
        status: "pending"
      });
    }

    if (action === "redeemCode") {
      const code = String(req.body?.code || "")
        .trim()
        .toUpperCase();

      if (!/^[A-Z0-9_-]{12,80}$/.test(code)) {
        return res.status(400).json({
          error: "INVALID_CODE"
        });
      }

      const codeHash = createHash("sha256")
        .update(code)
        .digest("hex");

      const codeRef = adminDb
        .collection("codes")
        .doc(codeHash);

      let addedCredits = 0;
      let newBalance = 0;

      await adminDb.runTransaction(async (tx) => {
        const codeSnap = await tx.get(codeRef);

        if (!codeSnap.exists) {
          throw new Error("CODE_NOT_FOUND");
        }

        const codeData = codeSnap.data();

        if (codeData.used === true) {
          throw new Error("CODE_ALREADY_USED");
        }

        const credits = Number(codeData.credits);

        if (
          !Number.isInteger(credits) ||
          credits < 1 ||
          credits > 100
        ) {
          throw new Error("INVALID_CODE_CREDITS");
        }

        const userSnap = await tx.get(userRef);
        const currentCredits = userSnap.exists
          ? Number(userSnap.data().credits || 0)
          : 0;

        if (
          !Number.isFinite(currentCredits) ||
          currentCredits < 0
        ) {
          throw new Error("INVALID_ACCOUNT_BALANCE");
        }

        addedCredits = credits;
        newBalance = currentCredits + credits;

        tx.update(codeRef, {
          used: true,
          usedBy: user.uid,
          usedAt: FieldValue.serverTimestamp()
        });

        tx.set(userRef, {
          email: user.email || "",
          credits: newBalance,
          updatedAt: FieldValue.serverTimestamp()
        }, { merge: true });
      });

      return res.status(200).json({
        success: true,
        addedCredits,
        balance: newBalance
      });
    }

    return res.status(400).json({
      error: "UNKNOWN_ACTION"
    });

  } catch (error) {
    const errors = {
      UNAUTHORIZED: 401,
      CODE_NOT_FOUND: 404,
      CODE_ALREADY_USED: 409,
      INVALID_STORE_PRICE: 500,
      INVALID_CODE_CREDITS: 400,
      INVALID_ACCOUNT_BALANCE: 500,
      SITE_MAINTENANCE: 503
    };

    const status = errors[error.message] || 500;

    if (status === 500) {
      console.error("Student API error:", error);
    }

    return res.status(status).json({
      success: false,
      error: errors[error.message]
        ? error.message
        : "SERVER_ERROR"
    });
  }
}
