/**
 * Shared setup for the API tests. The backend is CommonJS, so it is loaded
 * with require(): the tests then share its mongoose and axios instances.
 */
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

// Read when the Spotify routes load. Tests never reach the real Spotify:
// they stub axios wherever a call would go out.
process.env.SPOTIFY_CLIENT_ID ||= "test-client-id";
process.env.SPOTIFY_CLIENT_SECRET ||= "test-client-secret";

export const mongoose = require("mongoose");
export const bcrypt = require("bcryptjs");
export const axios = require("axios");
export const request = require("supertest");
export const app = require("../app");
export const models = require("../models");

const TEST_URI =
  process.env.MONGODB_TEST_URI || "mongodb://127.0.0.1:27017/music-app-test";

/** Connects to the test database, refusing any database not named for tests. */
export async function connectTestDb() {
  await mongoose.connect(TEST_URI);

  const name = mongoose.connection.name;
  if (!/test/i.test(name)) {
    await mongoose.disconnect();
    throw new Error(
      `Refusing to run tests against the "${name}" database: tests delete data, so its name must contain "test".`,
    );
  }

  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
}

export async function clearTestDb() {
  const { collections } = mongoose.connection;
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})));
}

export const disconnectTestDb = () => mongoose.disconnect();

/** Adds a user straight to the database, as if they had signed up. */
export async function createUser({
  email = "listener@example.com",
  password = "a-good-password",
  name = "Lee",
  ...fields
} = {}) {
  const user = await models.User.create({
    email,
    name,
    password: await bcrypt.hash(password, 4),
    ...fields,
  });
  return { user, email, password };
}

/** Signs a user in through the API and returns their session token. */
export async function signIn({ email, password }) {
  const res = await request(app)
    .post("/api/auth/login")
    .send({ email, password });
  if (res.status !== 200) {
    throw new Error(`Sign-in failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body.token;
}
