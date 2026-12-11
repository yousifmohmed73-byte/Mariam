
import { adminDb } from "./_lib/firebaseAdmin.js";

const DEFAULTS = {
  siteEnabled: true,
  price: 30,
  package3: 75,
  package5: 110,
  vodafoneCash: "01035649512",
  whatsapp: "01035649512"
};

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    return res.status(405).json({
      success: false,
      error: "METHOD_NOT_ALLOWED"
    });
  }

  try {
    const snapshot = await adminDb
      .collection("settings")
      .doc("main")
      .get();

    const saved = snapshot.exists ? snapshot.data() : {};

    return res.status(200).json({
      success: true,
      ...DEFAULTS,
      ...saved
    });

  } catch (error) {
    console.error("Site status error:", error);

    return res.status(500).json({
      success: false,
      error: "SERVER_ERROR"
    });
  }
}
