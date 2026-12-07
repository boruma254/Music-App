import { describe, expect, it } from "vitest";
import { messageOf } from "./errors";

describe("messageOf", () => {
  it("uses the error's message", () => {
    expect(messageOf(new Error("Email already exists"), "Failed")).toBe(
      "Email already exists",
    );
  });

  it("falls back when the error has no message or isn't an Error", () => {
    expect(messageOf(new Error(""), "Failed")).toBe("Failed");
    expect(messageOf("boom", "Failed")).toBe("Failed");
    expect(messageOf(undefined, "Failed")).toBe("Failed");
  });
});
