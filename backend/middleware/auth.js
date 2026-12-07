const crypto = require("crypto");
const { Session } = require("../models");

const SESSION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

// "Authorization: Bearer <token>"
function readToken(req) {
  const match = (req.get("authorization") || "").match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
}

async function findSession(token) {
  if (!token) {
    return null;
  }

  return Session.findOne({
    tokenHash: hashToken(token),
    expiresAt: { $gt: new Date() },
  }).lean();
}

/** Starts a session for the user and returns the token for the browser. */
async function createSession(userId, req) {
  const token = crypto.randomBytes(32).toString("base64url");

  await Session.create({
    tokenHash: hashToken(token),
    userId,
    expiresAt: new Date(Date.now() + SESSION_DAYS * DAY_MS),
    userAgent: (req.get("user-agent") || "").slice(0, 200),
  });

  return token;
}

/** Ends the session the request was made with, if any. */
async function destroySession(req) {
  const token = readToken(req);

  if (token) {
    await Session.deleteOne({ tokenHash: hashToken(token) });
  }
}

/**
 * Rejects requests without a valid session. Sets req.userId to the signed-in
 * user: routes must use it instead of any userId sent by the browser.
 */
async function requireAuth(req, res, next) {
  try {
    const token = readToken(req);
    const session = await findSession(token);

    if (!session) {
      return res.status(401).json({
        error: token
          ? "Your session has expired. Please log in again."
          : "Please log in first.",
        code: "unauthenticated",
      });
    }

    req.userId = String(session.userId);
    next();
  } catch (err) {
    next(err);
  }
}

/** Like requireAuth, but lets signed-out requests through without req.userId. */
async function optionalAuth(req, res, next) {
  try {
    const session = await findSession(readToken(req));

    if (session) {
      req.userId = String(session.userId);
    }

    next();
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createSession,
  destroySession,
  requireAuth,
  optionalAuth,
};
