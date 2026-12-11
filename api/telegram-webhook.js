import { adminDb } from "./_lib/firebaseAdmin.js";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { createHash } from "node:crypto";

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const WEBHOOK_SECRET = process.env.TELEGRAM_WEBHOOK_SECRET;

async function sendMessage(chatId, message) {
  if (!BOT_TOKEN) return;

  await fetch(
    `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: message
      }),
      signal: AbortSignal.timeout(10000)
    }
  );
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false
    });
  }

  if (
    !WEBHOOK_SECRET ||
    req.headers["x-telegram-bot-api-secret-token"] !== WEBHOOK_SECRET
  ) {
    return res.status(401).json({
      success: false
    });
  }

  try {
    const message = req.body?.message;
    const text = String(message?.text || "");
    const chatId = message?.chat?.id;
    const telegramUserId = message?.from?.id;

    if (
      !message ||
      message.chat?.type !== "private" ||
      !chatId ||
      !telegramUserId ||
      !/^\/start\s+[a-f0-9]{64}$/.test(text.trim())
    ) {
      return res.status(200).json({ success: true });
    }

    const token = text.trim().split(/\s+/)[1];

    const tokenHash = createHash("sha256")
      .update(token)
      .digest("hex");

    const tokenRef = adminDb
      .collection("telegramLinkTokens")
      .doc(tokenHash);

    const tokenSnap = await tokenRef.get();

    if (!tokenSnap.exists) {
      await sendMessage(
        chatId,
        "رابط الربط غير صالح. ارجع للموقع وأنشئ رابطًا جديدًا."
      );

      return res.status(200).json({ success: true });
    }

    const uid = tokenSnap.data().uid;
    const userRef = adminDb.collection("users").doc(uid);

    const linked = await adminDb.runTransaction(async (tx) => {
      const currentToken = await tx.get(tokenRef);
      const currentUser = await tx.get(userRef);

      if (!currentToken.exists) return false;

      const tokenData = currentToken.data();

      if (
        tokenData.used === true ||
        tokenData.uid !== uid ||
        !tokenData.expiresAt ||
        tokenData.expiresAt.toMillis() < Date.now()
      ) {
        return false;
      }

      const userData = currentUser.exists
        ? currentUser.data()
        : {};

      if (
        userData.telegramUserId &&
        String(userData.telegramUserId) !== String(telegramUserId)
      ) {
        return false;
      }

      tx.update(tokenRef, {
        used: true,
        usedAt: FieldValue.serverTimestamp()
      });

      tx.set(userRef, {
        telegramUserId: String(telegramUserId),
        telegramLinkedAt: FieldValue.serverTimestamp(),
        telegramVerified: false
      }, { merge: true });

      return true;
    });

    if (linked) {
      await sendMessage(
        chatId,
        "تم ربط حسابك بنجاح! ارجع إلى الموقع واضغط على زر التحقق من الاشتراك."
      );
    } else {
      await sendMessage(
        chatId,
        "تعذر إتمام الربط. قد يكون الرابط منتهي الصلاحية أو مستخدمًا. أنشئ رابطًا جديدًا من الموقع."
      );
    }

    return res.status(200).json({ success: true });

  } catch (error) {
    console.error("Telegram webhook error:", error.message);

    return res.status(500).json({
      success: false
    });
  }
}
