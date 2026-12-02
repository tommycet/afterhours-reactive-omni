const GRANULARITY = "block headers, one-second precision";

function latency(from, to, label) {
  const seconds = BigInt(to.blockTimestamp) - BigInt(from.blockTimestamp);
  if (seconds < 0n) throw new Error(`${label}: negative cross-chain block-header delta; clocks cannot certify this latency`);
  return seconds;
}

export function deriveTiming(close, open, {structuralOnly, budgetSeconds}) {
  if (structuralOnly) {
    return {
      deltas: null,
      closeOriginToOpenCallbackSeconds: null,
      budgetSeconds: null,
      budgetPassed: null,
    };
  }

  const stages = [
    ["closeOriginToReactive", close.origin, close.reactive],
    ["closeReactiveToCallback", close.reactive, close.callback],
    ["closeCallbackToOpenOrigin", close.callback, open.origin],
    ["openOriginToReactive", open.origin, open.reactive],
    ["openReactiveToCallback", open.reactive, open.callback],
  ];
  const deltas = Object.fromEntries(stages.map(([label, from, to]) => [
    label,
    {
      seconds: latency(from, to, label).toString(),
      granularity: GRANULARITY,
      operatorWorkIncluded: label === "closeCallbackToOpenOrigin",
    },
  ]));
  const total = latency(close.origin, open.callback, "closeOriginToOpenCallback");
  const budget = BigInt(budgetSeconds);
  return {
    deltas,
    closeOriginToOpenCallbackSeconds: total.toString(),
    budgetSeconds: budget.toString(),
    budgetPassed: total <= budget,
  };
}
