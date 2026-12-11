
import { adminDb } from "./_lib/firebaseAdmin.js";
import { verifyUser } from "./_lib/verifyUser.js";
import { FieldValue } from "firebase-admin/firestore";

const MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({ error: "METHOD_NOT_ALLOWED" });
  }

  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return res.status(503).json({
      error: "AI_NOT_CONFIGURED"
    });
  }

  let user;
  let generationRef;
  let charged = false;

  try {
    user = await verifyUser(req);

    const topic = String(req.body?.topic || "").trim();

    if (topic.length < 3 || topic.length > 150) {
      return res.status(400).json({
        error: "INVALID_TOPIC"
      });
    }

    const userRef = adminDb.collection("users").doc(user.uid);
    const settingsRef = adminDb.collection("settings").doc("main");
    generationRef = adminDb.collection("generations").doc();

    await adminDb.runTransaction(async (tx) => {
      const settingsSnap = await tx.get(settingsRef);
      const userSnap = await tx.get(userRef);

      const settings = settingsSnap.exists
        ? settingsSnap.data()
        : {};

      if (settings.siteEnabled === false) {
        throw new Error("SITE_MAINTENANCE");
      }

      if (!userSnap.exists) {
        throw new Error("ACCOUNT_NOT_FOUND");
      }

      const credits = Number(userSnap.data().credits || 0);

      if (!Number.isInteger(credits) || credits < 1) {
        throw new Error("INSUFFICIENT_CREDITS");
      }

      tx.update(userRef, {
        credits: credits - 1,
        updatedAt: FieldValue.serverTimestamp()
      });

      tx.create(generationRef, {
        userId: user.uid,
        topic,
        status: "processing",
        createdAt: FieldValue.serverTimestamp()
      });

      charged = true;
    });

    const prompt = `
أنت مساعد تعليمي متخصص في إعداد الأبحاث المدرسية باللغة العربية.

اكتب بحثًا متكاملًا مناسبًا لطالب الصف الثاني الثانوي.

عنوان البحث: ${topic}

التزم بالتقسيم التالي:
1. عنوان البحث.
2. مقدمة واضحة.
3. أهمية الموضوع.
4. أهداف البحث.
5. عناصر البحث الرئيسية بعناوين فرعية.
6. شرح مفصل بلغة عربية سليمة وسهلة.
7. أمثلة مناسبة.
8. النتائج.
9. التوصيات.
10. خاتمة.
11. المراجع والمصادر.

اجعل البحث منظمًا ومفيدًا وأصلي الصياغة.
لا تخترع أسماء كتب أو مؤلفين أو روابط أو مراجع غير متأكد منها.
إذا لم تتأكد من مرجع، اكتب أن الطالب يحتاج إلى مراجعته والتحقق منه.
أخرج البحث باللغة العربية فقط.
`;

    const response = await fetch(
      \`https://generativelanguage.googleapis.com/v1beta/models/\${MODEL}:generateContent\`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [{ text: prompt }]
            }
          ],
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 5000
          }
        }),
        signal: AbortSignal.timeout(25000)
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error("AI_REQUEST_FAILED");
    }

    const research = (data.candidates?.[0]?.content?.parts || [])
      .map(part => part.text || "")
      .join("\n")
      .trim();

    if (!research) {
      throw new Error("EMPTY_AI_RESPONSE");
    }

    await generationRef.update({
      status: "completed",
      research,
      completedAt: FieldValue.serverTimestamp()
    });

    return res.status(200).json({
      success: true,
      generationId: generationRef.id,
      topic,
      research
    });

  } catch (error) {
    console.error("Research generation error:", error.message);

    if (charged && user && generationRef) {
      try {
        const userRef = adminDb.collection("users").doc(user.uid);

        await adminDb.runTransaction(async (tx) => {
          const userSnap = await tx.get(userRef);
          const generationSnap = await tx.get(generationRef);

          if (
            userSnap.exists &&
            generationSnap.exists &&
            generationSnap.data().status === "processing"
          ) {
            tx.update(userRef, {
              credits: FieldValue.increment(1),
              updatedAt: FieldValue.serverTimestamp()
            });

            tx.update(generationRef, {
              status: "failed",
              failedAt: FieldValue.serverTimestamp()
            });
          }
        });
      } catch (refundError) {
        console.error("Credit refund failed:", refundError.message);
      }
    }

    const errors = {
      UNAUTHORIZED: 401,
      ACCOUNT_NOT_FOUND: 404,
      INSUFFICIENT_CREDITS: 402,
      AI_REQUEST_FAILED: 502,
      EMPTY_AI_RESPONSE: 502,
      SITE_MAINTENANCE: 503
    };

    const status = errors[error.message] || 500;

    return res.status(status).json({
      success: false,
      error: errors[error.message]
        ? error.message
        : "SERVER_ERROR"
    });
  }
}
