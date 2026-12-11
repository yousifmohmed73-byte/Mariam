
import { adminDb } from "./firebaseAdmin.js";
import { FieldValue } from "firebase-admin/firestore";

const CHANNEL_ID = "@QUREOSOL";

export async function checkTelegramMembership(uid) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) throw new Error("TELEGRAM_NOT_CONFIGURED");

  const userRef = adminDb.collection("users").doc(uid);
  const userSnap = await userRef.get();

  if (!userSnap.exists || !userSnap.data()?.telegramUserId) {
    return { linked: false, verified: false };
  }

  const telegramUserId = Number(userSnap.data().telegramUserId);

  const response = await fetch(
    `https://api.telegram.org/bot${botToken}/getChatMember`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: CHANNEL_ID,
        user_id: telegramUserId
      }),
      signal: AbortSignal.timeout(12000)
    }
  );

  const result = await response.json().catch(() => ({}));

  if (!response.ok || result.ok !== true || !result.result) {
    console.error("Telegram check failed:", result.description);
    throw new Error("TELEGRAM_CHECK_FAILED");
  }

  const member = result.result;

  const verified =
    member.status === "member" ||
    member.status === "administrator" ||
    member.status === "creator" ||
    (member.status === "restricted" && member.is_member === true);

  await userRef.set({
    telegramVerified: verified,
    telegramCheckedAt: FieldValue.serverTimestamp()
  }, { merge: true });

  return { linked: true, verified };
}

export async function requireTelegramSubscription(uid) {
  const result = await checkTelegramMembership(uid);

  if (!result.linked || !result.verified) {
    throw new Error("UNAUTHORIZED");
  }

  return true;
}
