
import { adminDb } from "./_lib/firebaseAdmin.js";
import { verifyAdmin } from "./_lib/verifyUser.js";
import { FieldValue } from "firebase-admin/firestore";

const DEFAULT_PACKAGES = [
  { id: "package-1", name: "نقطة واحدة", credits: 1, price: 30 },
  { id: "package-3", name: "باقة 3 نقاط", credits: 3, price: 75 },
  { id: "package-5", name: "باقة 5 نقاط", credits: 5, price: 110 }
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
  id: "section-" + (index + 1),
  name
}));

function send(res, status, data) {
  return res.status(status).json(data);
}

function validItems(kind, items) {
  if (!Array.isArray(items) || items.length > 100) return false;

  const ids = new Set();

  for (const item of items) {
    if (!item || typeof item !== "object") return false;

    if (
      typeof item.id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,80}$/.test(item.id) ||
      ids.has(item.id)
    ) return false;

    ids.add(item.id);

    if (
      typeof item.name !== "string" ||
      !item.name.trim() ||
      item.name.trim().length > 100
    ) return false;

    if (kind === "packages") {
      const credits = Number(item.credits);
      const price = Number(item.price);

      if (
        !Number.isInteger(credits) ||
        credits < 1 ||
        credits > 100000 ||
        !Number.isFinite(price) ||
        price < 1 ||
        price > 100000
      ) return false;
    }
  }

  return true;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  try {
    await verifyAdmin(req);

    const settingsRef = adminDb.collection("settings").doc("main");

    if (req.method === "GET") {
      const kind = req.query?.kind;

      if (!["packages", "sections"].includes(kind)) {
        return send(res, 400, {
          success: false,
          message: "القسم المطلوب غير صحيح."
        });
      }

      const snapshot = await settingsRef.get();
      const saved = snapshot.exists ? snapshot.data() : {};

      const defaults = kind === "packages"
        ? DEFAULT_PACKAGES
        : DEFAULT_SECTIONS;

      const items = Array.isArray(saved[kind])
        ? saved[kind]
        : defaults;

      return send(res, 200, {
        success: true,
        kind,
        items
      });
    }

    if (req.method === "POST") {
      const { kind, items } = req.body || {};

      if (!["packages", "sections"].includes(kind)) {
        return send(res, 400, {
          success: false,
          message: "نوع البيانات غير صحيح."
        });
      }

      if (!validItems(kind, items)) {
        return send(res, 400, {
          success: false,
          message: "راجع أسماء العناصر والأسعار وعدد النقاط."
        });
      }

      const cleanItems = items.map(item => {
        if (kind === "packages") {
          return {
            id: item.id,
            name: item.name.trim(),
            credits: Number(item.credits),
            price: Number(item.price)
          };
        }

        return {
          id: item.id,
          name: item.name.trim()
        };
      });

      await settingsRef.set({
        [kind]: cleanItems,
        updatedAt: FieldValue.serverTimestamp()
      }, { merge: true });

      return send(res, 200, {
        success: true,
        message: "تم حفظ التغييرات بنجاح.",
        items: cleanItems
      });
    }

    res.setHeader("Allow", "GET, POST");

    return send(res, 405, {
      success: false,
      message: "طريقة الطلب غير مسموحة."
    });

  } catch (error) {
    const errors = {
      UNAUTHORIZED: [401, "يجب تسجيل الدخول أولًا."],
      FORBIDDEN: [403, "ليس لديك صلاحية المدير."]
    };

    const known = errors[error.message];

    if (known) {
      return send(res, known[0], {
        success: false,
        message: known[1]
      });
    }

    console.error("Admin catalog error:", error.message);

    return send(res, 500, {
      success: false,
      message: "حدث خطأ أثناء حفظ البيانات."
    });
  }
}
