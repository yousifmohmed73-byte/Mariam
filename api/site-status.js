
import { adminDb } from "./_lib/firebaseAdmin.js";

const DEFAULT_PACKAGES = [
  { id: "package-1", name: "الباقة الأساسية", credits: 1, price: 30 },
  { id: "package-3", name: "باقة 3 استخدامات", credits: 3, price: 75 },
  { id: "package-5", name: "باقة 5 استخدامات", credits: 5, price: 110 }
];

const DEFAULT_SECTIONS = [
  "التحول الرقمي والهوية",
  "الذكاء الاصطناعي واللغة",
  "العامية والفصحى في الإعلانات",
  "الأدب وصورة المجتمع المصري",
  "القراءة الناقدة",
  "الخطأ اللغوي والفكر العلمي",
  "البلاغة والخطاب الإعلامي التفاعلي",
  "الحوار والتناظر والتسامح",
  "صورة الوطن في الشعر والنثر",
  "رحلة البطل في الرواية"
].map((name, index) => ({
  id: `section-${index + 1}`,
  name
}));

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

function safePackages(value) {
  if (!Array.isArray(value)) return DEFAULT_PACKAGES;

  return value
    .filter(item =>
      item &&
      typeof item.id === "string" &&
      typeof item.name === "string" &&
      Number.isInteger(Number(item.credits)) &&
      Number(item.credits) >= 1 &&
      Number(item.credits) <= 100000 &&
      Number.isFinite(Number(item.price)) &&
      Number(item.price) >= 1 &&
      Number(item.price) <= 100000
    )
    .map(item => ({
      id: item.id,
      name: item.name.trim().slice(0, 100),
      credits: Number(item.credits),
      price: Number(item.price)
    }));
}

function safeSections(value) {
  if (!Array.isArray(value)) return DEFAULT_SECTIONS;

  return value
    .filter(item =>
      item &&
      typeof item.id === "string" &&
      typeof item.name === "string" &&
      item.name.trim().length > 0
    )
    .map(item => ({
      id: item.id,
      name: item.name.trim().slice(0, 100)
    }));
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
      ),

      packages: safePackages(saved.packages),
      sections: safeSections(saved.sections)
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
