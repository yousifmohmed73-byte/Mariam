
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

export default async function handler(req, res) {
  try {
    await verifyAdmin(req);

    if (req.method === "GET") {
      const view = req.query?.view || "overview";

      if (view === "overview") {
        const [students, orders, researches, codes, settings] =
          await Promise.all([
            adminAuth.listUsers(1000),
            adminDb.collection("orders").count().get(),
            adminDb.collection("researches").count().get(),
            adminDb.collection("codes").count().get(),
            adminDb.collection("settings").doc("main").get()
          ]);

        return send(res, 200, {
          success: true,
          stats: {
            students: students.users.length,
            orders: orders.data().count,
            researches: researches.data().count,
            codes: codes.data().count
          },
          settings: settings.exists ? settings.data() : {
            price: 30,
            vodafoneCash: "",
            whatsapp: "201035649512"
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
            createdAt: user.metadata.creationTime
          }))
        });
      }

      return send(res, 400, {
        success: false,
        message: "طلب غير معروف."
      });
    }

    if (req.method === "POST") {
      const { action } = req.body || {};

      // مراجعة طلب دفع
      if (action === "reviewOrder") {
        const { orderId, status } = req.body;

        if (
          typeof orderId !== "string" ||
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
            const uid = order.userId;

            if (
              typeof uid !== "string" ||
              !Number.isInteger(credits) ||
              credits < 1
            ) {
              throw new Error("INVALID_ORDER_DATA");
            }

            const userRef = adminDb.collection("users").doc(uid);
            const userSnap = await transaction.get(userRef);
            const currentCredits = Number(
              userSnap.exists ? userSnap.data().credits || 0 : 0
            );

            transaction.set(userRef, {
              credits: currentCredits + credits,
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
            ? "تم قبول الطلب وإضافة الرصيد."
            : "تم رفض الطلب."
        });
      }

      // تعديل إعدادات الموقع
      if (action === "updateSettings") {
        const { price, vodafoneCash, whatsapp } = req.body;

        const updates = {};

        if (price !== undefined) {
          const value = Number(price);
          if (!Number.isFinite(value) || value < 1 || value > 10000) {
            return send(res, 400, {
              success: false,
              message: "السعر غير صحيح."
            });
          }
          updates.price = value;
        }

        if (vodafoneCash !== undefined) {
          if (
            typeof vodafoneCash !== "string" ||
            !/^[0-9+ ]{8,20}$/.test(vodafoneCash)
          ) {
            return send(res, 400, {
              success: false,
              message: "رقم فودافون كاش غير صحيح."
            });
          }
          updates.vodafoneCash = vodafoneCash;
        }

        if (whatsapp !== undefined) {
          if (
            typeof whatsapp !== "string" ||
            !/^[0-9]{10,15}$/.test(whatsapp)
          ) {
            return send(res, 400, {
              success: false,
              message: "رقم واتساب غير صحيح."
            });
          }
          updates.whatsapp = whatsapp;
        }

        await adminDb.collection("settings").doc("main").set(
          {
            ...updates,
            updatedAt: FieldValue.serverTimestamp()
          },
          { merge: true }
        );

        return send(res, 200, {
          success: true,
          message: "تم حفظ الإعدادات."
        });
      }

      // إنشاء أكواد رصيد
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
            message: "عدد الأكواد أو الرصيد غير صحيح."
          });
        }

        const batch = adminDb.batch();
        const generatedCodes = [];

        for (let i = 0; i < count; i++) {
          const code = "ALS-" + randomBytes(18).toString("base64url").toUpperCase();
          const codeHash = hashCode(code);
          const ref = adminDb.collection("codes").doc(codeHash);

          batch.set(ref, {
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
          message: "تم إنشاء الأكواد. احفظها الآن؛ لن نعرضها مرة أخرى."
        });
      }

      return send(res, 400, {
        success: false,
        message: "العملية غير معروفة."
      });
    }

    res.setHeader("Allow", "GET, POST");
    return send(res, 405, {
      success: false,
      message: "طريقة الطلب غير مسموحة."
    });

  } catch (error) {
    const messages = {
      UNAUTHORIZED: [401, "يجب تسجيل الدخول."],
      FORBIDDEN: [403, "ليس لديك صلاحية المدير."],
      ORDER_NOT_FOUND: [404, "الطلب غير موجود."],
      ORDER_ALREADY_REVIEWED: [409, "تمت مراجعة هذا الطلب من قبل."],
      INVALID_ORDER_DATA: [400, "بيانات الطلب غير صحيحة."]
    };

    const known = messages[error.message];

    if (known) {
      return send(res, known[0], {
        success: false,
        message: known[1]
      });
    }

    console.error("Admin API error:", error);

    return send(res, 500, {
      success: false,
      message: "حدث خطأ داخلي."
    });
  }
}
