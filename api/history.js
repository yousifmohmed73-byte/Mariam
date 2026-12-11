
import { adminDb } from "./_lib/firebaseAdmin.js";
import { verifyUser } from "./_lib/verifyUser.js";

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

    return res.status(
      error.message === "UNAUTHORIZED" ? 401 : 500
    ).json({
      success: false,
      error: error.message === "UNAUTHORIZED"
        ? "UNAUTHORIZED"
        : "SERVER_ERROR"
    });
  }
}
