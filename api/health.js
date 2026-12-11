
import { adminDb } from "./_lib/firebaseAdmin.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    return res.status(405).json({
      success: false,
      error: "METHOD_NOT_ALLOWED"
    });
  }

  try {
    await adminDb.collection("system").doc("health").get();

    return res.status(200).json({
      success: true,
      service: "ALOSTORA SOLVER",
      server: "online",
      database: "connected",
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    console.error("Health check failed:", error);

    return res.status(503).json({
      success: false,
      service: "ALOSTORA SOLVER",
      server: "online",
      database: "unavailable"
    });
  }
}
