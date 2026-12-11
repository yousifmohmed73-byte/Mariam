
import { adminDb } from "./_lib/firebaseAdmin.js";
import { verifyUser } from "./_lib/verifyUser.js";
import { checkTelegramMembership } from "./_lib/telegram.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    return res.status(405).json({
      success: false,
      error: "METHOD_NOT_ALLOWED"
    });
  }

  try {
    const user = await verifyUser(req);

    if (!user.isAdmin) {
      const membership = await checkTelegramMembership(user.uid);

      if (!membership.linked || !membership.verified) {
        return res.status(403).json({
          success: false,
          error: "TELEGRAM_SUBSCRIPTION_REQUIRED"
        });
      }
    }

    const snapshot = await adminDb
      .collection("generations")
      .where("userId", "==", user.uid)
      .orderBy("createdAt", "desc")
      .limit(30)
      .get();

    const researches = snapshot.docs.map(doc => {
      const data = doc.data();

      return {
        id: doc.id,
        topic: data.topic || "",
        status: data.status || "unknown",
        research: data.status === "completed"
          ? data.research || ""
          : "",
        createdAt: data.createdAt?.toDate().toISOString() || null
      };
    });

    return res.status(200).json({
      success: true,
      researches
    });

  } catch (error) {
    console.error("History API error:", error.message);

    const status =
      error.message === "UNAUTHORIZED" ? 401 :
      error.message === "TELEGRAM_CHECK_FAILED" ? 502 : 500;

    return res.status(status).json({
      success: false,
      error: status === 401
        ? "UNAUTHORIZED"
        : status === 502
          ? "TELEGRAM_CHECK_FAILED"
          : "SERVER_ERROR"
    });
  }
}
