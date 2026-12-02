import test from "node:test";
import assert from "node:assert/strict";
import {deriveTiming} from "./timing.mjs";

function events([closeOrigin, closeReactive, closeCallback, openOrigin, openReactive, openCallback]) {
  const event = (blockTimestamp) => ({blockTimestamp: String(blockTimestamp)});
  return {
    close: {origin: event(closeOrigin), reactive: event(closeReactive), callback: event(closeCallback)},
    open: {origin: event(openOrigin), reactive: event(openReactive), callback: event(openCallback)},
  };
}

const timestamps = [100n, 102n, 105n, 135n, 137n, 141n];

test("derives exact canonical delta keys and decimal values", () => {
  const {close, open} = events(timestamps);
  assert.deepEqual(deriveTiming(close, open, {structuralOnly: false, budgetSeconds: 120n}), {
    deltas: {
      closeOriginToReactive: {
        seconds: "2", granularity: "block headers, one-second precision", operatorWorkIncluded: false,
      },
      closeReactiveToCallback: {
        seconds: "3", granularity: "block headers, one-second precision", operatorWorkIncluded: false,
      },
      closeCallbackToOpenOrigin: {
        seconds: "30", granularity: "block headers, one-second precision", operatorWorkIncluded: true,
      },
      openOriginToReactive: {
        seconds: "2", granularity: "block headers, one-second precision", operatorWorkIncluded: false,
      },
      openReactiveToCallback: {
        seconds: "4", granularity: "block headers, one-second precision", operatorWorkIncluded: false,
      },
    },
    closeOriginToOpenCallbackSeconds: "41",
    budgetSeconds: "120",
    budgetPassed: true,
  });
});

test("uses the inclusive budget boundary and fails above it", () => {
  const {close, open} = events(timestamps);
  assert.equal(deriveTiming(close, open, {structuralOnly: false, budgetSeconds: 41n}).budgetPassed, true);
  assert.equal(deriveTiming(close, open, {structuralOnly: false, budgetSeconds: 40n}).budgetPassed, false);
});

test("returns null timing and budget fields in structural-only mode", () => {
  const {close, open} = events(timestamps);
  assert.deepEqual(deriveTiming(close, open, {structuralOnly: true, budgetSeconds: 120n}), {
    deltas: null,
    closeOriginToOpenCallbackSeconds: null,
    budgetSeconds: null,
    budgetPassed: null,
  });
});

test("rejects negative block-header deltas", () => {
  const {close, open} = events([100n, 99n, 105n, 135n, 137n, 141n]);
  assert.throws(
    () => deriveTiming(close, open, {structuralOnly: false, budgetSeconds: 120n}),
    /closeOriginToReactive: negative cross-chain block-header delta; clocks cannot certify this latency/,
  );
});
