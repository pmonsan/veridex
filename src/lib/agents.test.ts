import { describe, expect, it } from "vitest";
import { autoAppliedStatus, DEFAULT_AGENT_SETTINGS } from "./agents";

const auto = { ...DEFAULT_AGENT_SETTINGS.triage, mode: "auto" as const, autoThreshold: 0.9 };

describe("triage autonomy", () => {
  it("suggestion mode never changes an issue", () => {
    expect(autoAppliedStatus({ status: "OPEN" }, "CONFIRMED", 0.99, DEFAULT_AGENT_SETTINGS.triage)).toBeNull();
  });
  it("auto mode applies a decision at or above the threshold", () => {
    expect(autoAppliedStatus({ status: "OPEN" }, "FALSE_POSITIVE", 0.9, auto)).toBe("FALSE_POSITIVE");
  });
  it("auto mode leaves decisions below the threshold as suggestions", () => {
    expect(autoAppliedStatus({ status: "OPEN" }, "CONFIRMED", 0.89, auto)).toBeNull();
  });
  it("never overrides a reviewer's decision", () => {
    expect(autoAppliedStatus({ status: "RESOLVED" }, "CONFIRMED", 1, auto)).toBeNull();
  });
  it("needs-review is never applied", () => {
    expect(autoAppliedStatus({ status: "OPEN" }, "NEEDS_REVIEW", 1, auto)).toBeNull();
  });
});
