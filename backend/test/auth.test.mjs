import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  app,
  clearTestDb,
  connectTestDb,
  createUser,
  disconnectTestDb,
  models,
  request,
  signIn,
} from "./helpers.mjs";

beforeAll(connectTestDb);
beforeEach(clearTestDb);
afterAll(disconnectTestDb);

describe("sign-up", () => {
  const signUp = (body) => request(app).post("/api/auth/register").send(body);

  it("creates the account, stores a hashed password, and signs the user in", async () => {
    const res = await signUp({
      email: "  New.Listener@Example.com ",
      password: "a-good-password",
      name: "Sam",
    });

    expect(res.status).toBe(201);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toEqual({
      id: expect.any(String),
      email: "new.listener@example.com",
      name: "Sam",
    });

    const stored = await models.User.findOne({ email: "new.listener@example.com" })
      .select("+password")
      .lean();
    expect(stored.password).not.toBe("a-good-password");

    const me = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${res.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe("new.listener@example.com");
  });

  it("refuses an email that already has an account", async () => {
    await createUser({ email: "taken@example.com" });

    const res = await signUp({
      email: "Taken@example.com",
      password: "a-good-password",
      name: "Sam",
    });

    expect(res.status).toBe(400);
    expect(res.body.token).toBeUndefined();
  });

  it("refuses a short password, a bad email and a missing name", async () => {
    const ok = { email: "sam@example.com", password: "a-good-password", name: "Sam" };

    for (const body of [
      { ...ok, password: "12345" },
      { ...ok, email: "not-an-email" },
      { ...ok, name: "" },
      { ...ok, email: { $gt: "" } },
    ]) {
      const res = await signUp(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }

    expect(await models.User.countDocuments()).toBe(0);
  });
});

describe("sign-in", () => {
  it("returns a session token for the right password", async () => {
    const account = await createUser();

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "LISTENER@example.com", password: account.password });

    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({ email: account.email });
    expect(res.body.user).not.toHaveProperty("password");
  });

  it("refuses a wrong password and an unknown email the same way", async () => {
    const account = await createUser();

    const wrong = await request(app)
      .post("/api/auth/login")
      .send({ email: account.email, password: "not-the-password" });
    const unknown = await request(app)
      .post("/api/auth/login")
      .send({ email: "nobody@example.com", password: account.password });

    for (const res of [wrong, unknown]) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ error: "Invalid credentials" });
    }
  });
});

describe("protected routes", () => {
  const getPlaylists = (token) => {
    const req = request(app).get("/api/playlists");
    return token ? req.set("Authorization", `Bearer ${token}`) : req;
  };

  it("accept a valid session", async () => {
    const token = await signIn(await createUser());

    const res = await getPlaylists(token);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("refuse a request without a session", async () => {
    const res = await getPlaylists();

    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ code: "unauthenticated", error: "Please log in first." });
  });

  it("refuse a token that was never issued", async () => {
    const res = await getPlaylists("made-up-token");

    expect(res.status).toBe(401);
    expect(res.body.code).toBe("unauthenticated");
  });

  it("refuse an expired session", async () => {
    const token = await signIn(await createUser());
    await models.Session.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });

    const res = await getPlaylists(token);

    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({
      code: "unauthenticated",
      error: "Your session has expired. Please log in again.",
    });
  });

  it("refuse a session after sign-out", async () => {
    const token = await signIn(await createUser());

    const out = await request(app)
      .post("/api/auth/logout")
      .set("Authorization", `Bearer ${token}`);
    expect(out.status).toBe(200);

    expect((await getPlaylists(token)).status).toBe(401);
  });
});
