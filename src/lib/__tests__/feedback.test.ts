import assert from "node:assert/strict";
import test from "node:test";
import { cleanFeedback, FEEDBACK_MAX } from "../feedback";

test("feedback is trimmed, and nothing but spaces isn't sent", () => {
  assert.equal(cleanFeedback("  Love the planner!\n"), "Love the planner!");
  assert.equal(cleanFeedback("   \n\t "), null);
  assert.equal(cleanFeedback(""), null);
  assert.equal(cleanFeedback("line one\r\nline two"), "line one\nline two");
});

test("feedback is kept to the character limit", () => {
  assert.equal(FEEDBACK_MAX, 1000);
  assert.equal(cleanFeedback("a".repeat(1500))!.length, FEEDBACK_MAX);
  assert.equal(cleanFeedback("b".repeat(FEEDBACK_MAX)), "b".repeat(FEEDBACK_MAX));
});
