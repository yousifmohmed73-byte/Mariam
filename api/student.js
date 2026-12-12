
import { adminDb, adminAuth } from "./_lib/firebaseAdmin.js";
import { verifyUser } from "./_lib/verifyUser.js";
import { checkTelegramMembership } from "./_lib/telegram.js";
import { FieldValue } from "firebase-admin/firestore";
import { createHash } from "node:crypto";

const DEFAULTS = {
  price: 30,
  package3: 75,
  package5: 110,
  vodafoneCash: "01035649512",
  siteEnabled: true
};

function validPhone(value) {
  const phone = String(value || "").trim();
  return /^[0-9+]{8,20}$/.test(phone)
    ? phone
    : DEFAULTS.vodafoneCash;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({ error: "METHOD_NOT_ALLOWED" });
  }

  try {
    const user = await verifyUser(req);
    const action = req.body?.action;
    const userRef = adminDb.collection("users").doc(user.uid);

    if (action !== "profile" && !user.isAdmin) {
      const membership = await checkTelegramMembership(user.uid);

      if (!membership.linked || !membership.verified) {
        return res.status(403).json({
          success: false,
          error: "TELEGRAM_SUBSCRIPTION_REQUIRED"
        });
      }
    }

    let account = null;

    if (action === "profile") {
      await adminDb.runTransaction(async (tx) => {
        const snapshot = await tx.get(userRef);

        if (!snapshot.exists) {
          tx.create(userRef, {
            email: user.email || "",
            credits: 0,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp()
          });
        } else if (
          user.email &&
          snapshot.data().email !== user.email
        ) {
          tx.update(userRef, {
            email: user.email,
            updatedAt: FieldValue.serverTimestamp()
          });
        }
      });

      const snapshot = await userRef.get();
      const data = snapshot.data() || {};
      const credits = Number(data.credits || 0);

      return res.status(200).json({
        success: true,
        uid: user.uid,
        email: user.email,
        credits: Number.isFinite(credits) && credits >= 0
          ? credits
          : 0
      });
    }

    if (action === "createOrder" || action === "redeemCode") {
      account = await adminAuth.getUser(user.uid);
    }

    if (action === "createOrder") {
      const packageId = String(req.body?.packageId || "").trim();
      const quantity = Number(req.body?.quantity);
      const paymentReference = String(
        req.body?.paymentReference || ""
      ).trim();

      const isCustomPackage = packageId.length > 0;

      if (
        isCustomPackage &&
        !/^[a-zA-Z0-9_-]{1,80}$/.test(packageId)
      ) {
        return res.status(400).json({
          success: false,
          error: "INVALID_PACKAGE"
        });
      }

      if (!isCustomPackage && ![1, 3, 5].includes(quantity)) {
        return res.status(400).json({
          success: false,
          error: "INVALID_QUANTITY"
        });
      }

      if (
        paymentReference.length < 3 ||
        paymentReference.length > 100
      ) {
        return res.status(400).json({
          success: false,
          error: "INVALID_PAYMENT_REFERENCE"
        });
      }

      const settingsRef = adminDb.collection("settings").doc("main");
      const orderRef = adminDb.collection("orders").doc();

      let orderAmount = 0;
      let orderCredits = 0;
      let orderPackageName = "";
      let vodafoneCash = DEFAULTS.vodafoneCash;

      await adminDb.runTransaction(async (tx) => {
        const settingsSnap = await tx.get(settingsRef);
        const saved = settingsSnap.exists
          ? settingsSnap.data()
          : {};

        const settings = {
          ...DEFAULTS,
          ...saved
        };

        if (settings.siteEnabled === false) {
          throw new Error("SITE_MAINTENANCE");
        }

        if (isCustomPackage) {
          const packages = Array.isArray(settings.packages)
            ? settings.packages
            : [];

          const selectedPackage = packages.find(
            item => item && item.id === packageId
          );

          if (!selectedPackage) {
            throw new Error("PACKAGE_NOT_FOUND");
          }

          orderCredits = Number(selectedPackage.credits);
          orderAmount = Number(selectedPackage.price);
          orderPackageName = String(selectedPackage.name || "");

          if (
            !Number.isInteger(orderCredits) ||
            orderCredits < 1 ||
            orderCredits > 100000 ||
            !Number.isFinite(orderAmount) ||
            orderAmount < 1 ||
            orderAmount > 100000
          ) {
            throw new Error("INVALID_STORE_PRICE");
          }
        } else {
          const prices = {
            1: Number(settings.price),
            3: Number(settings.package3),
            5: Number(settings.package5)
          };

          orderCredits = quantity;
          orderAmount = prices[quantity];
          orderPackageName = `باقة ${quantity} استخدام`;

          if (
            !Number.isFinite(orderAmount) ||
            orderAmount < 1 ||
            orderAmount > 100000
          ) {
            throw new Error("INVALID_STORE_PRICE");
          }
        }

        vodafoneCash = validPhone(settings.vodafoneCash);

        tx.create(orderRef, {
          userId: user.uid,
          email: account.email || "",
          quantity: orderCredits,
          credits: orderCredits,
          packageId: isCustomPackage ? packageId : null,
          packageName: orderPackageName,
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
        credits: orderCredits,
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
          success: false,
          error: "INVALID_CODE"
        });
      }

      const codeHash = createHash("sha256")
        .update(code)
        .digest("hex");

      const codeRef = adminDb.collection("codes").doc(codeHash);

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
          !Number.isSafeInteger(currentCredits) ||
          currentCredits < 0 ||
          currentCredits + credits > 1000000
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
          email: account.email || "",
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
      success: false,
      error: "UNKNOWN_ACTION"
    });

  } catch (error) {
    const errors = {
      UNAUTHORIZED: 401,
      CODE_NOT_FOUND: 404,
      CODE_ALREADY_USED: 409,
      INVALID_STORE_PRICE: 500,
      INVALID_CODE_CREDITS: 400,
      INVALID_ACCOUNT_BALANCE: 400,
      SITE_MAINTENANCE: 503,
      TELEGRAM_CHECK_FAILED: 502,
      PACKAGE_NOT_FOUND: 404
    };

    const status = errors[error.message] || 500;

    if (status === 500) {
      console.error("Student API error:", error.message);
    }

    return res.status(status).json({
      success: false,
      error: errors[error.message]
        ? error.message
        : "SERVER_ERROR"
    });
  }
}
