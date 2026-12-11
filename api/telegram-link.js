import { adminDb } from "./_lib/firebaseAdmin.js";
import { verifyUser } from "./_lib/verifyUser.js";
import { Timestamp } from "firebase-admin/firestore";
import { randomBytes, createHash } from "node:crypto";
import { checkTelegramMembership } from "./_lib/telegram.js";

const BOT_USERNAME = "YOUSFALOSTORABOT";
const WEBHOOK_URL =
  "https://myqureosolvergood.vercel.app/api/telegram-webhook";

async function setupWebhook() {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;

  if (!botToken || !secret) {
    throw new Error("TELEGRAM_NOT_CONFIGURED");
  }

  const response = await fetch(
    `https://api.telegram.org/bot${botToken}/setWebhook`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: WEBHOOK_URL,
        secret_token: secret,
        allowed_updates: ["message"]
      }),
      signal: AbortSignal.timeout(12000)
    }
  );

  const result = await response.json().catch(() => ({}));

  if (!response.ok || result.ok !== true) {
    throw new Error("WEBHOOK_SETUP_FAILED");
  }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      error: "METHOD_NOT_ALLOWED"
    });
  }

  try {
    const user = await verifyUser(req);
    const action = req.body?.action;

    if (action === "createLink") {
      await setupWebhook();

      const token = randomBytes(32).toString("hex");

      const tokenHash = createHash("sha256")
        .update(token)
        .digest("hex");

      await adminDb
        .collection("telegramLinkTokens")
        .doc(tokenHash)
        .set({
          uid: user.uid,
          used: false,
          expiresAt: Timestamp.fromMillis(
            Date.now() + 10 * 60 * 1000
          ),
          createdAt: Timestamp.now()
        });

      return res.status(200).json({
        success: true,
        link: `https://t.me/${BOT_USERNAME}?start=${token}`
      });
    }

    if (action === "check") {
      if (user.isAdmin) {
        return res.status(200).json({
          success: true,
          linked: true,
          verified: true
        });
      }

      const result = await checkTelegramMembership(user.uid);

      return res.status(200).json({
        success: true,
        linked: result.linked,
        verified: result.verified
      });
    }

    return res.status(400).json({
      success: false,
      error: "UNKNOWN_ACTION"
    });

  } catch (error) {
    const errors = {
      UNAUTHORIZED: 401,
      TELEGRAM_NOT_CONFIGURED: 503,
      WEBHOOK_SETUP_FAILED: 502,
      TELEGRAM_CHECK_FAILED: 502
    };

    const status = errors[error.message] || 500;

    if (status === 500) {
      console.error("Telegram link error:", error.message);
    }

    return res.status(status).json({
      success: false,
      error: errors[error.message]
        ? error.message
        : "SERVER_ERROR"
    });
  }
}
