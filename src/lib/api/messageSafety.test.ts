import { describe, expect, it } from "vitest";
import {
  getContactDetailTypes,
  getContactDetailWarning,
  redactContactDetails,
} from "./messageSafety";

describe("message contact safety", () => {
  it.each([
    ["https://example.com/booking", ["link"]],
    ["www.example.org", ["link"]],
    ["Send this to learner@example.com", ["email"]],
    ["email me at learner [at] example [dot] com", ["email"]],
    ["Call me at +1 (415) 555-0198", ["phone"]],
    ["My number is 07700 900123", ["phone"]],
  ] as const)("detects contact details in %s", (content, expected) => {
    expect(getContactDetailTypes(content)).toEqual(expected);
  });

  it("allows normal messages without contact details", () => {
    expect(getContactDetailTypes("I finished the course and can meet tomorrow.")).toEqual([]);
  });

  it("explains why messages with contact details are blocked", () => {
    expect(getContactDetailWarning(["email", "phone"])).toContain("email addresses and phone numbers");
  });

  it("redacts contact details from existing conversation previews", () => {
    expect(redactContactDetails("Email me at learner@example.com")).toBe(
      "Email me at [contact details hidden]",
    );
    expect(redactContactDetails("Email me at learner [at] example [dot] com")).toBe(
      "Email me at [contact details hidden]",
    );
    expect(redactContactDetails("Visit example [dot] com")).toBe(
      "Visit [contact details hidden]",
    );
    expect(redactContactDetails("Send it to learner@example [dot] com")).toBe(
      "Send it to [contact details hidden]",
    );
  });
});
