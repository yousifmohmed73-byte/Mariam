
import { adminDb, adminAuth } from "./_lib/firebaseAdmin.js";
import { verifyAdmin } from "./_lib/verifyUser.js";
import { FieldValue } from "firebase-admin/firestore";
import { randomBytes, createHash } from "node:crypto";

function send(res, status, data) {
  return res.status(status).json(data);
}

function hashCode(code) {
  return createHash("sha256").update(code).digest("hex");
}

const DEFAULT_SETTINGS = {
  price: 30,
  package3: 75,
  package5: 110,
  vodafoneCash: "01035649512",
  whatsapp: "201035649512",
  siteEnabled: true
};

function validPrice(value) {
  const number = Number(value);
  return Number.isFinite(number) &&
    number >= 1 &&
    number <= 100000;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  try {
    await verifyAdmin(req);

    if (req.method === "GET") {
      const view = req.query?.view || "overview";

      if (view === "overview") {
        const [
          students,
          orders,
          researches,
          codes,
          settings
        ] = await Promise.all([
          adminAuth.listUsers(1000),
          adminDb.collection("orders").count().get(),
          adminDb.collection("generations").count().get(),
          adminDb.collection("codes").count().get(),
          adminDb.collection("settings").doc("main").get()
        ]);

        const saved = settings.exists ? settings.data() : {};

        return send(res, 200, {
          success: true,
          stats: {
            students: students.users.length,
            orders: orders.data().count,
            researches: researches.data().count,
            codes: codes.data().count
          },
          settings: {
            ...DEFAULT_SETTINGS,
            price: validPrice(saved.price)
              ? Number(saved.price)
              : DEFAULT_SETTINGS.price,
            package3: validPrice(saved.package3)
              ? Number(saved.package3)
              : DEFAULT_SETTINGS.package3,
            package5: validPrice(saved.package5)
              ? Number(saved.package5)
              : DEFAULT_SETTINGS.package5,
            vodafoneCash: saved.vodafoneCash || DEFAULT_SETTINGS.vodafoneCash,
            whatsapp: saved.whatsapp || DEFAULT_SETTINGS.whatsapp,
            siteEnabled: typeof saved.siteEnabled === "boolean"
              ? saved.siteEnabled
              : true
          }
        });
      }

      if (view === "orders") {
        const snapshot = await adminDb
          .collection("orders")
          .orderBy("createdAt", "desc")
          .limit(50)
          .get();

        return send(res, 200, {
          success: true,
          orders: snapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
          }))
        });
      }

      if (view === "students") {
        const result = await adminAuth.listUsers(100);

        return send(res, 200, {
          success: true,
          students: result.users.map(user => ({
            uid: user.uid,
            email: user.email || "",
            disabled: user.disabled,
            emailVerified: user.emailVerified,
            createdAt: user.metadata.creationTime
          }))
        });
      }

      return send(res, 400, {
        success: false,
        message: "القسم المطلوب غير معروف."
      });
    }

    if (req.method === "POST") {
      const { action } = req.body || {};

      if (action === "reviewOrder") {
        const { orderId, status } = req.body;

        if (
          typeof orderId !== "string" ||
          orderId.length < 5 ||
          orderId.length > 150 ||
          !["approved", "rejected"].includes(status)
        ) {
          return send(res, 400, {
            success: false,
            message: "بيانات الطلب غير صحيحة."
          });
        }

        const orderRef = adminDb.collection("orders").doc(orderId);

        await adminDb.runTransaction(async transaction => {
          const orderSnap = await transaction.get(orderRef);

          if (!orderSnap.exists) {
            throw new Error("ORDER_NOT_FOUND");
          }

          const order = orderSnap.data();

          if (order.status !== "pending") {
            throw new Error("ORDER_ALREADY_REVIEWED");
          }

          if (status === "approved") {
            const credits = Number(order.credits);
            const quantity = Number(order.quantity);
            const uid = order.userId;

            if (
              typeof uid !== "string" ||
              uid.length < 1 ||
              !Number.isInteger(credits) ||
              credits < 1 ||
              credits > 100000 ||
              !Number.isInteger(quantity) ||
              credits !== quantity
            ) {
              throw new Error("INVALID_ORDER_DATA");
            }

            const userRef = adminDb.collection("users").doc(uid);
            const userSnap = await transaction.get(userRef);

            const currentCredits = userSnap.exists
              ? Number(userSnap.data().credits || 0)
              : 0;

            if (
              !Number.isSafeInteger(currentCredits) ||
              currentCredits < 0 ||
              currentCredits + credits > 1000000
            ) {
              throw new Error("INVALID_ACCOUNT_BALANCE");
            }

            transaction.set(userRef, {
              credits: currentCredits + credits,
              email: order.email || "",
              updatedAt: FieldValue.serverTimestamp()
            }, { merge: true });
          }

          transaction.update(orderRef, {
            status,
            reviewedAt: FieldValue.serverTimestamp()
          });
        });

        return send(res, 200, {
          success: true,
          message: status === "approved"
            ? "تم قبول الطلب وإضافة النقاط للطالب."
            : "تم رفض طلب الشراء."
        });
      }

      if (action === "updateSettings") {
        const {
          price,
          package3,
          package5,
          vodafoneCash,
          whatsapp,
          siteEnabled
        } = req.body;

        const updates = {};

        for (const [key, value] of Object.entries({
          price,
          package3,
          package5
        })) {
          if (value !== undefined) {
            if (!validPrice(value)) {
              return send(res, 400, {
                success: false,
                message: "أحد الأسعار غير صحيح."
              });
            }

            updates[key] = Number(value);
          }
        }

        if (vodafoneCash !== undefined) {
          if (
            typeof vodafoneCash !== "string" ||
            !/^[0-9+ ]{8,20}$/.test(vodafoneCash.trim())
          ) {
            return send(res, 400, {
              success: false,
              message: "رقم فودافون كاش غير صحيح."
            });
          }

          updates.vodafoneCash = vodafoneCash.trim();
        }

        if (whatsapp !== undefined) {
          if (
            typeof whatsapp !== "string" ||
            !/^[0-9]{10,15}$/.test(whatsapp.trim())
          ) {
            return send(res, 400, {
              success: false,
              message: "رقم واتساب غير صحيح."
            });
          }

          updates.whatsapp = whatsapp.trim();
        }

        if (siteEnabled !== undefined) {
          if (typeof siteEnabled !== "boolean") {
            return send(res, 400, {
              success: false,
              message: "حالة تشغيل الموقع غير صحيحة."
            });
          }

          updates.siteEnabled = siteEnabled;
        }

        if (Object.keys(updates).length === 0) {
          return send(res, 400, {
            success: false,
            message: "لم يتم إرسال أي إعدادات للتعديل."
          });
        }

        await adminDb.collection("settings").doc("main").set({
          ...updates,
          updatedAt: FieldValue.serverTimestamp()
        }, { merge: true });

        return send(res, 200, {
          success: true,
          message: "تم حفظ إعدادات الموقع بنجاح.",
          settings: updates
        });
      }

      if (action === "createCodes") {
        const count = Number(req.body.count);
        const credits = Number(req.body.credits);

        if (
          !Number.isInteger(count) ||
          count < 1 ||
          count > 50 ||
          !Number.isInteger(credits) ||
          credits < 1 ||
          credits > 100
        ) {
          return send(res, 400, {
            success: false,
            message: "عدد الأكواد أو عدد النقاط غير صحيح."
          });
        }

        const batch = adminDb.batch();
        const generatedCodes = [];

        for (let i = 0; i < count; i++) {
          const code =
            "ALS-" + randomBytes(24).toString("base64url").toUpperCase();

          const codeHash = hashCode(code);
          const ref = adminDb.collection("codes").doc(codeHash);

          batch.create(ref, {
            credits,
            used: false,
            createdAt: FieldValue.serverTimestamp()
          });

          generatedCodes.push(code);
        }

        await batch.commit();

        return send(res, 200, {
          success: true,
          codes: generatedCodes,
          message: "تم إنشاء الأكواد. احفظها الآن؛ لن تظهر مرة أخرى."
        });
      }

      return send(res, 400, {
        success: false,
        message: "الأمر المطلوب غير معروف."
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
      FORBIDDEN: [403, "ليس لديك صلاحية المدير."],
      ORDER_NOT_FOUND: [404, "طلب الشراء غير موجود."],
      ORDER_ALREADY_REVIEWED: [409, "تمت مراجعة هذا الطلب من قبل."],
      INVALID_ORDER_DATA: [400, "بيانات طلب الشراء غير صحيحة."],
      INVALID_ACCOUNT_BALANCE: [400, "رصيد حساب الطالب غير صالح."]
    };

    const known = errors[error.message];

    if (known) {
      return send(res, known[0], {
        success: false,
        message: known[1]
      });
    }

    console.error("Admin API error:", error.message);

    return send(res, 500, {
      success: false,
      message: "حدث خطأ داخلي أثناء تنفيذ طلب المدير."
    });
  }
}
