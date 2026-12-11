
import { adminAuth } from "./firebaseAdmin.js";

export async function verifyUser(req) {
  const authorization = req.headers.authorization || "";

  if (!authorization.startsWith("Bearer ")) {
    throw new Error("UNAUTHORIZED");
  }

  const token = authorization.slice(7).trim();

  if (!token) {
    throw new Error("UNAUTHORIZED");
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(token, true);

    return {
      uid: decodedToken.uid,
      email: decodedToken.email || null,
      isAdmin: decodedToken.admin === true
    };
  } catch {
    throw new Error("UNAUTHORIZED");
  }
}

export async function verifyAdmin(req) {
  const user = await verifyUser(req);

  if (!user.isAdmin) {
    throw new Error("FORBIDDEN");
  }

  return user;
}
