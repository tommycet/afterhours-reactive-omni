import test from "node:test";
import assert from "node:assert/strict";
import {
  addressWord, abiEncodeWords, eventTopic, functionSelector, keccakHex, normalizeBytes32,
} from "./lib/afterhours.mjs";
import {
  readOriginAction, readCallbackRequest, readDestinationAck, readDebtAndReserve, checkBindings,
} from "./lib/correlation.mjs";

const zero = "0x" + "0".repeat(64);
const txHash = "0x" + "11".repeat(32);
const blockHash = "0x" + "22".repeat(32);
const originAddress = "0x1000000000000000000000000000000000000001";
const coordinatorAddress = "0x2000000000000000000000000000000000000002";
const bookAddress = "0x3000000000000000000000000000000000000003";
const instrumentKey = "0x" + "44".repeat(32);
const config = {
  origin: {chainId: 84532n, session: originAddress},
  reactive: {chainId: 5318007n, coordinator: coordinatorAddress},
  destination: {chainId: 1301n, book: bookAddress},
  instrument: {instrumentKey},
};
const record = {
  sessionId: 1n, roundId: 1n, action: 1n, price: 100n, basis: 100n,
  effectiveAt: 1_700_000_000n, orderCutoff: 1_700_003_600n, closeReason: 0n,
};
const payload = [instrumentKey, record.sessionId, record.roundId, record.action,
  record.price, record.basis, record.effectiveAt, record.orderCutoff, record.closeReason];
const recordDigest = keccakHex(abiEncodeWords([
  keccakHex("AFTERHOURS_REFERENCE_RECORD_V1"), config.origin.chainId,
  addressWord(originAddress), ...payload, zero,
]));
const evidenceKey = keccakHex("local-correlation-test-evidence");
const data = abiEncodeWords([
  record.roundId, record.price, record.basis, record.effectiveAt, record.orderCutoff,
  record.closeReason, recordDigest, evidenceKey, zero,
]);

function receipt(address, topics, logData) {
  return {
    transactionHash: txHash, blockHash, status: "0x1",
    logs: [{address, topics, data: logData, transactionHash: txHash, blockHash, logIndex: "0x0", removed: false}],
  };
}

function originEvidence() {
  return receipt(originAddress, [eventTopic(
    "SessionAction(bytes32,uint64,uint8,uint64,int256,int256,uint256,uint256,uint8,bytes32,bytes32,bytes32)",
  ), normalizeBytes32(instrumentKey), "0x" + 1n.toString(16).padStart(64, "0"), "0x" + record.action.toString(16).padStart(64, "0")], data);
}

function callbackEvidence(origin, gasLimit = 350_000n) {
  return receipt(coordinatorAddress, [
    eventTopic("CallbackRequested(bytes32,bytes32,uint8,uint64,uint64,uint256,address,uint64,uint8)"),
    origin.transitionKey, origin.digest, "0x" + origin.record.action.toString(16).padStart(64, "0"),
  ], abiEncodeWords([1n, 1n, 1301n, addressWord(bookAddress), gasLimit, 1n]));
}

test("correlates exact origin payload and callback request", () => {
  const origin = readOriginAction(originEvidence(), config, 1n, "synthetic-open");
  assert.equal(origin.record.price, 100n);
  assert.equal(origin.record.recordDigest, recordDigest);
  const request = readCallbackRequest(callbackEvidence(origin), config, origin, "synthetic-request");
  assert.equal(request.recipient, bookAddress);
  assert.equal(request.requestOrdinal, "1");
});

test("correlates zero-deficit acknowledgement accounting without inventing claims", () => {
  const origin = readOriginAction(originEvidence(), config, 1n, "synthetic-open");
  const ackReceipt = receipt(bookAddress, [
    eventTopic("Acknowledgement(bytes32,bytes32,uint8,uint64,uint64,bool,uint256,uint256,uint256,uint256,uint256)"),
    origin.transitionKey, origin.digest, "0x" + origin.record.action.toString(16).padStart(64, "0"),
  ], abiEncodeWords([1n, 1n, 0n, 100n, 100n, 5n, 205n, 0n]));
  const ack = readDestinationAck(ackReceipt, config, origin, "synthetic-ack");
  const claims = BigInt(ack.longClaim) + BigInt(ack.shortClaim) + BigInt(ack.feeClaim);
  assert.equal(claims, BigInt(ack.accountedEscrow) + BigInt(ack.outstandingDeficit));
  assert.equal(ack.replayed, false);
});

test("rejects acknowledgement deficits and broken accounting identities", () => {
  const origin = readOriginAction(originEvidence(), config, 1n, "synthetic-open");
  const topics = [
    eventTopic("Acknowledgement(bytes32,bytes32,uint8,uint64,uint64,bool,uint256,uint256,uint256,uint256,uint256)"),
    origin.transitionKey, origin.digest, "0x" + origin.record.action.toString(16).padStart(64, "0"),
  ];
  const deficit = receipt(bookAddress, topics, abiEncodeWords([1n, 1n, 0n, 100n, 100n, 5n, 200n, 5n]));
  assert.throws(() => readDestinationAck(deficit, config, origin, "deficit"), /outstanding deficit/);
  const broken = receipt(bookAddress, topics, abiEncodeWords([1n, 1n, 0n, 100n, 100n, 5n, 204n, 0n]));
  assert.throws(() => readDestinationAck(broken, config, origin, "broken-accounting"), /accounting identity/);
});

test("rejects a changed record digest", () => {
  const invalid = structuredClone(originEvidence());
  const words = invalid.logs[0].data.slice(2).match(/.{64}/g);
  words[6] = "0".repeat(64);
  invalid.logs[0].data = "0x" + words.join("");
  assert.throws(() => readOriginAction(invalid, config, 1n, "bad-digest"), /record digest/);
});

test("rejects unauthorized emitters and removed logs", () => {
  const invalid = originEvidence();
  invalid.logs[0].address = "0x4000000000000000000000000000000000000004";
  assert.throws(() => readOriginAction(invalid, config, 1n, "wrong-emitter"), /one canonical/);
  const removed = originEvidence();
  removed.logs[0].removed = true;
  assert.throws(() => readOriginAction(removed, config, 1n, "removed-log"), /one canonical/);
});

test("rejects an oversized callback request or replayed acknowledgement", () => {
  const origin = readOriginAction(originEvidence(), config, 1n, "synthetic-open");
  assert.throws(() => readCallbackRequest(callbackEvidence(origin, 900_001n), config, origin, "bad-gas"), /gas mismatch/);
  const replay = receipt(bookAddress, [
    eventTopic("Acknowledgement(bytes32,bytes32,uint8,uint64,uint64,bool,uint256,uint256,uint256,uint256,uint256)"),
    origin.transitionKey, origin.digest, "0x" + origin.record.action.toString(16).padStart(64, "0"),
  ], abiEncodeWords([1n, 1n, 1n, 105n, 95n, 0n, 200n, 0n]));
  assert.throws(() => readDestinationAck(replay, config, origin, "replayed"), /not proof/);
});

test("rejects a receipt with mismatched log transaction identity", () => {
  const invalid = originEvidence();
  invalid.logs[0].transactionHash = "0x" + "55".repeat(32);
  assert.throws(() => readOriginAction(invalid, config, 1n, "noncanonical"), /one canonical/);

});

test("reads provider-held reserves and debt at the same block, never account balances", async () => {
  const callbackProxy = "0x4000000000000000000000000000000000000004";
  const reactiveSystem = "0x5000000000000000000000000000000000000005";
  for (const [role, expected] of [["reactive", reactiveSystem], ["destination", callbackProxy]]) {
    let missingBlockOnce = role === "destination";
    const client = {
      role,
      chain: {callbackProxy, reactiveSystem},
      async block(tag) {
        assert.ok(tag === "latest" || tag === "0x2a");
        return {number: "0x2a", hash: blockHash};
      },
      async call() {
        throw new Error("account balance must not be used as a protocol reserve");
      },
      async ethCall(target, data, tag) {
        assert.equal(target, expected);
        assert.equal(tag, "0x2a");
        const targetWord = addressWord(bookAddress);
        assert.equal(data.length, 2 + 8 + 64);
        if (data === functionSelector("reserves(address)") + targetWord) {
          return "0x" + (42n).toString(16).padStart(64, "0");
        }
        assert.equal(data, functionSelector("debt(address)") + targetWord);
        if (missingBlockOnce) {
          missingBlockOnce = false;
          throw new Error("destination eth_call: RPC error block not found");
        }
        return "0x" + (7n).toString(16).padStart(64, "0");
      },
    };
    const result = await readDebtAndReserve(client, bookAddress, expected);
    assert.equal(result.reserveWei, "42");
    assert.equal(result.outstandingDebtWei, "7");
    assert.equal(result.debtProvider, expected);
    assert.equal(result.reserveMechanism, "eth_call reserves(address) on protocol provider");
    assert.equal(result.debtMechanism, "eth_call debt(address) on protocol provider");
  }
  await assert.rejects(
    readDebtAndReserve({role: "destination", chain: {callbackProxy}}, bookAddress, reactiveSystem),
    /debt provider binding mismatch/,
  );
  await assert.rejects(
    readDebtAndReserve({role: "origin", chain: {}}, bookAddress),
    /unsupported debt provider role: origin/,
  );
});
test("rejects provider values when their observation block hash changes", async () => {
  const callbackProxy = "0x4000000000000000000000000000000000000004";
  const client = {
    role: "destination",
    chain: {callbackProxy},
    async block(tag) {
      return {number: "0x2a", hash: tag === "latest" ? blockHash : `0x${"9".repeat(64)}`};
    },
    async ethCall(target, data) {
      assert.equal(target, callbackProxy);
      return data === functionSelector("reserves(address)") + addressWord(bookAddress)
        ? "0x" + (42n).toString(16).padStart(64, "0")
        : "0x" + (7n).toString(16).padStart(64, "0");
    },
  };
  await assert.rejects(readDebtAndReserve(client, bookAddress, callbackProxy), /provider observation block hash changed/);
});

test("verifies provider and checksummed deployment bindings onchain", async () => {
  const session = "0x6D9ea9E5a932088eceC35F24917Bb21E60c6C9e0";
  const coordinator = "0x47ba1994186C66E5Dc291E0078e40a658baAa875";
  const book = "0xf26F35d91B824Db5b777ba1d9B66756AE397eEe5";
  const reactiveSystem = "0x8888888888888888888888888888888888888888";
  const wrongSystem = "0x6000000000000000000000000000000000000006";
  const callbackProxy = "0x775c9B990ADe401060B78D0e98684eEf8d2466C1";
  const collateral = "0xA7EBcCeC9ee7A1C59065142DF400B7f08cFf649d";
  const labels = [11n, 22n, 33n, 44n, 55n].map((n) => "0x" + n.toString(16).padStart(64, "0"));
  const word = (n) => "0x" + n.toString(16).padStart(64, "0");
  const deployment = {
    origin: {session},
    reactive: {coordinator, reactiveSystem, closeCallbackGas: 600000n, openCallbackGas: 350000n},
    destination: {book, callbackProxy, collateral},
    instrument: {instrumentKey: keccakHex(abiEncodeWords(labels))},
  };
  const replies = new Map([
    [coordinator, new Map([
      [functionSelector("book()"), addressWord(book)],
      [functionSelector("originEmitter()"), addressWord(session)],
      [functionSelector("reactiveSystem()"), addressWord(reactiveSystem)],
      [functionSelector("instrumentKey()"), deployment.instrument.instrumentKey],
      [functionSelector("closeCallbackGasLimit()"), word(600000n)],
      [functionSelector("openCallbackGasLimit()"), word(350000n)],
    ])],
    [book, new Map([
      [functionSelector("coordinator()"), addressWord(coordinator)],
      [functionSelector("originEmitter()"), addressWord(session)],
      [functionSelector("instrumentKey()"), deployment.instrument.instrumentKey],
      [functionSelector("callbackProxy()"), addressWord(callbackProxy)],
      [functionSelector("collateral()"), addressWord(collateral)],
      [functionSelector("assertAccounting()"), "0x"],
    ])],
    [session, new Map([[functionSelector("instrument()"), abiEncodeWords(labels)]])],
  ]);
  const client = (address) => ({
    async getCode(target) { assert.equal(target, address); return "0x01"; },
    async ethCall(target, data) {
      assert.equal(target, address);
      const reply = replies.get(address).get(data);
      assert.notEqual(reply, undefined, `unexpected eth_call ${data}`);
      return reply;
    },
  });
  await checkBindings(client(session), client(coordinator), client(book), deployment);
  replies.get(coordinator).set(functionSelector("reactiveSystem()"), addressWord(wrongSystem));
  await assert.rejects(
    checkBindings(client(session), client(coordinator), client(book), deployment),
    /system\/proxy\/collateral binding mismatch/,
  );
});
