import test from "node:test";
import assert from "node:assert/strict";
import { releaseSubmissionLock, tryAcquireSubmissionLock } from "../src/lib/submission-lock.ts";

test("allows one booking submission while rejecting repeated in-flight clicks", () => {
  const lock = { current: false };
  assert.equal(tryAcquireSubmissionLock(lock), true);
  assert.equal(tryAcquireSubmissionLock(lock), false);
  assert.equal(tryAcquireSubmissionLock(lock), false);
});

test("releases the submission guard after a request finishes or fails", () => {
  const lock = { current: false };
  assert.equal(tryAcquireSubmissionLock(lock), true);
  releaseSubmissionLock(lock);
  assert.equal(tryAcquireSubmissionLock(lock), true);
  releaseSubmissionLock(lock);
  assert.equal(lock.current, false);
});
