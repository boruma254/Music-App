/**
 * The OAuth `state` check for connecting Spotify.
 *
 * Without it, someone could send a signed-in user a link carrying a Spotify
 * code from the attacker's own account, and the app would link the attacker's
 * Spotify to the victim (their plays would land in the victim's history).
 *
 * Pressing Connect creates a random state tied to the signed-in user; Spotify
 * hands it back with the code, and the callback only accepts a code whose
 * state matches that user's latest one. Each state works once and expires.
 */
const crypto = require("crypto");
const { User } = require("../models");

// Long enough to sign in to Spotify and approve; short enough to go stale.
const STATE_TTL_MS = 10 * 60 * 1000;

function hashState(state) {
  return crypto.createHash("sha256").update(state).digest("hex");
}

/** A new state for the user's Connect click. Replaces any earlier one. */
async function createConnectState(userId) {
  const state = crypto.randomBytes(24).toString("base64url");

  await User.updateOne(
    { _id: userId },
    {
      $set: {
        "spotify.pendingStateHash": hashState(state),
        "spotify.pendingStateExpiresAt": new Date(Date.now() + STATE_TTL_MS),
      },
    },
  );

  return state;
}

/**
 * True if `state` is the user's current, unexpired one. Matching and clearing
 * happen in one update, so a state can't be used twice.
 */
async function consumeConnectState(userId, state) {
  if (typeof state !== "string" || !state) {
    return false;
  }

  const matched = await User.findOneAndUpdate(
    {
      _id: userId,
      "spotify.pendingStateHash": hashState(state),
      "spotify.pendingStateExpiresAt": { $gt: new Date() },
    },
    {
      $unset: {
        "spotify.pendingStateHash": "",
        "spotify.pendingStateExpiresAt": "",
      },
    },
    { projection: { _id: 1 } },
  ).lean();

  return !!matched;
}

module.exports = { createConnectState, consumeConnectState };
