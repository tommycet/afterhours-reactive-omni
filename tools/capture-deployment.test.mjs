import {describe, expect, test} from "bun:test";
import {
  CaptureError,
  parseArgs,
  readBroadcastChainId,
  readBroadcastFacts,
  readBroadcastReceipt,
  readSingleBroadcastTransaction,
  requireCodeAtContract,
  requireTransactionArgument,
  validateCaptureInputs,
} from "./capture-deployment.ts";

const transactionHash = `0x${"11".repeat(32)}`;
const blockHash = `0x${"22".repeat(32)}`;
const contractAddress = `0x${"33".repeat(20)}`;
const from = `0x${"44".repeat(20)}`;
const facts = {
  transactionHash,
  from,
  contractAddress,
  blockNumber: 42n,
  blockHash,
  gasUsed: 21000n,
  effectiveGasPrice: 7n,
  status: 1n,
};
const rpcReceipt = () => ({
  transactionHash,
  status: "0x1",
  blockNumber: "0x2a",
  blockHash,
  contractAddress,
  from,
  gasUsed: "0x5208",
  effectiveGasPrice: "0x7",
});
const validate = (receipt = rpcReceipt()) => validateCaptureInputs({
  facts, rpcReceipt: receipt, expectedContract: contractAddress, expectedDeployer: from,
});
const selectedTransactionHash = "0xd585926f6e81774db035ae45ac493f9ca168f8f66d71d2576393f7f4ff03618f";
const collateralTransactionHash = "0x2bec24d44640e437ae449c40fdd7b2fc022921ad8bb8a1b96cb12021e4f7494c";
const collateralContractAddress = `0x${"55".repeat(20)}`;
const broadcastTransactions = [
  {hash: collateralTransactionHash, contractName: "MockUSD"},
  {hash: selectedTransactionHash, contractName: "SessionBook"},
];
const broadcastReceipts = [
  {...rpcReceipt(), transactionHash: collateralTransactionHash, contractAddress: collateralContractAddress},
  {...rpcReceipt(), transactionHash: selectedTransactionHash},
];


describe("capture deployment receipt validation", () => {
  test("prints help without requiring deployment arguments", () => {
    expect(parseArgs(["--help"]).help).toBe("1");
  });

  test("accepts matching broadcast, RPC receipt, contract and deployer", () => {
    expect(() => validate()).not.toThrow();
    expect(() => readBroadcastChainId(84532, "84532", "run.json")).not.toThrow();
    expect(requireCodeAtContract("0x6000").codeHash).toMatch(/^0x[0-9a-f]{64}$/);
    expect(() => validate({...rpcReceipt(), effectiveGasPrice: null})).not.toThrow();
  });

  test("rejects a wrong broadcast chain", () => {
    expect(() => readBroadcastChainId(1301, "84532", "run.json")).toThrow(/does not match/);
  });

  test("rejects failed or transaction-mismatched RPC receipts", () => {
    expect(() => validate({...rpcReceipt(), status: "0x0"})).toThrow(/status 0 is not success/);
    expect(() => validate({...rpcReceipt(), transactionHash: `0x${"99".repeat(32)}`})).toThrow(/transaction hash/);
  });

  test("rejects block and numeric receipt mismatches", () => {
    expect(() => validate({...rpcReceipt(), blockHash: `0x${"99".repeat(32)}`})).toThrow(/blockHash/);
    expect(() => validate({...rpcReceipt(), blockNumber: "0x2b"})).toThrow(/blockNumber 43/);
    expect(() => validate({...rpcReceipt(), gasUsed: "0x5209"})).toThrow(/gasUsed 21001/);
    expect(() => validate({...rpcReceipt(), effectiveGasPrice: "0x8"})).toThrow(/effectiveGasPrice 8/);
  });

  test("rejects wrong contract or deployer identity", () => {
    expect(() => validate({...rpcReceipt(), contractAddress: `0x${"55".repeat(20)}`})).toThrow(/contractAddress/);
    expect(() => validate({...rpcReceipt(), from: `0x${"66".repeat(20)}`})).toThrow(/from/);
  });

  test("selects only the requested transaction and matching receipt", () => {
    const options = parseArgs([
      "--broadcast", "run.json", "--rpc", "http://localhost:8545", "--chain-id", "1301",
      "--role", "destination", "--contract", contractAddress, "--deployer", from,
      "--output", "receipt.json", "--transaction", selectedTransactionHash,
    ]);
    const selectedHash = requireTransactionArgument(`0x${options.transaction.slice(2).toUpperCase()}`);
    const transaction = readSingleBroadcastTransaction(broadcastTransactions, "run.json", selectedHash);
    const receipt = readBroadcastReceipt(broadcastReceipts, "run.json", selectedHash);
    const selectedFacts = readBroadcastFacts(receipt, "run.json");

    expect(selectedHash).toBe(selectedTransactionHash);
    expect(transaction.contractName).toBe("SessionBook");
    expect(selectedFacts.transactionHash).toBe(selectedTransactionHash);
    expect(selectedFacts.contractAddress).toBe(contractAddress);
    expect(selectedFacts.contractAddress).not.toBe(collateralContractAddress);
  });

  test("retains exactly-one behavior without a transaction selection", () => {
    expect(() => readSingleBroadcastTransaction(broadcastTransactions, "run.json"))
      .toThrow(/exactly one broadcast transaction, found 2/);
    expect(() => readBroadcastReceipt(broadcastReceipts, "run.json"))
      .toThrow(/exactly one broadcast receipt, found 2/);
  });

  test("rejects wrong or missing transaction selections", () => {
    const missingHash = `0x${"99".repeat(32)}`;
    expect(() => readSingleBroadcastTransaction(broadcastTransactions, "run.json", missingHash))
      .toThrow(/transaction matching --transaction .* found 0/);
    expect(() => readBroadcastReceipt([broadcastReceipts[0]], "run.json", selectedTransactionHash))
      .toThrow(/receipt matching --transaction .* found 0/);
    expect(() => requireTransactionArgument("0x1234")).toThrow(/--transaction/);
  });

  test("rejects ambiguous transaction or receipt selections with CaptureError", () => {
    const upperSelectedHash = `0x${selectedTransactionHash.slice(2).toUpperCase()}`;
    for (const select of [
      () => readSingleBroadcastTransaction([...broadcastTransactions, {hash: upperSelectedHash}], "run.json", selectedTransactionHash),
      () => readBroadcastReceipt([...broadcastReceipts, broadcastReceipts[1]], "run.json", selectedTransactionHash),
    ]) {
      let thrown;
      try {
        select();
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(CaptureError);
      expect(thrown.code).toBe("invalid-broadcast-file");
      expect(thrown.message).toMatch(/found 2/);
    }
  });

  test("rejects empty or malformed deployed code", () => {
    expect(() => requireCodeAtContract("0x")).toThrow(/no deployed bytecode/);
    expect(() => requireCodeAtContract(null)).toThrow(/non-string/);
  });
});
