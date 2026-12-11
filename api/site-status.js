
import { adminDb } from "./_lib/firebaseAdmin.js";

const DEFAULTS = {
  siteEnabled: true,
  price: 30,
  package3: 75,
  package5: 110,
  vodafoneCash: "01035649512",
  whatsapp: "01035649512"
};

function safeNumber(value, fallback) {
  const number = Number(value);

  return Number.isFinite(number) && number >= 0
    ? number
    : fallback;
}

function safePhone(value, fallback) {
  if (typeof value !== "string") return fallback;

  const phone = value.trim();

  return /^[0-9+]{8,20}$/.test(phone)
    ? phone
    : fallback;
}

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

    const publicSettings = {
      siteEnabled:
        typeof saved.siteEnabled === "boolean"
          ? saved.siteEnabled
          : DEFAULTS.siteEnabled,

      price: safeNumber(saved.price, DEFAULTS.price),
      package3: safeNumber(saved.package3, DEFAULTS.package3),
      package5: safeNumber(saved.package5, DEFAULTS.package5),

      vodafoneCash: safePhone(
        saved.vodafoneCash,
        DEFAULTS.vodafoneCash
      ),

      whatsapp: safePhone(
        saved.whatsapp,
        DEFAULTS.whatsapp
      )
    };

    return res.status(200).json({
      success: true,
      ...publicSettings
    });

  } catch (error) {
    console.error("Site status error:", error.message);

    return res.status(500).json({
      success: false,
      error: "SERVER_ERROR"
    });
  }
}
