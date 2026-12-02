/** Minimal, dependency-free ABI and hex helpers used by the evidence tools. */

export const MASK160 = (1n << 160n) - 1n;
export const MASK256 = (1n << 256n) - 1n;
export const UINT64_MAX = (1n << 64n) - 1n;

export function strip0x(value) {
  if (typeof value !== "string") throw new TypeError("hex value must be a string");
  return value.startsWith("0x") || value.startsWith("0X") ? value.slice(2) : value;
}

export function assertHex(value, label = "value") {
  if (typeof value !== "string") throw new TypeError(`${label} must be a hex string`);
  const body = strip0x(value);
  if (body.length % 2 !== 0) throw new Error(`${label}: odd-length hex`);
  if (!/^[0-9a-fA-F]*$/.test(body)) throw new Error(`${label}: non-hex characters`);
  return body.toLowerCase();
}

export function hexBytes(value, label = "value") {
  const body = assertHex(value, label);
  return Uint8Array.from(body.match(/.{2}/g) ?? [], (pair) => Number.parseInt(pair, 16));
}

export function hexOfBytes(bytes) {
  return `0x${Buffer.from(bytes).toString("hex")}`;
}

export function isAddress(value) {
  return typeof value === "string" && /^0x[0-9a-fA-F]{40}$/.test(value);
}

export function isBytes32(value) {
  return typeof value === "string" && /^0x[0-9a-fA-F]{64}$/.test(value);
}

export function isTxHash(value) {
  return isBytes32(value);
}

export function normalizeAddress(value, label = "address") {
  if (!isAddress(value)) throw new Error(`${label}: must be a 20-byte 0x address`);
  return value.toLowerCase();
}

export function normalizeBytes32(value, label = "bytes32") {
  if (!isBytes32(value)) throw new Error(`${label}: must be a 32-byte 0x value`);
  return value.toLowerCase();
}

export function big(value, label = "number") {
  try {
    if (typeof value === "bigint") return value;
    if (typeof value === "number") {
      if (!Number.isSafeInteger(value) || value < 0) throw new Error("unsafe number");
      return BigInt(value);
    }
    if (typeof value === "string" && /^(0x[0-9a-fA-F]+|[0-9]+)$/.test(value)) return BigInt(value);
  } catch (error) {
    throw new Error(`${label}: invalid integer (${error.message})`);
  }
  throw new Error(`${label}: expected a decimal, 0x hex, or BigInt integer`);
}

export function word(value, label = "word") {
  let n = big(value, label);
  if (n < 0n) n = (1n << 256n) + n;
  if (n < 0n || n > MASK256) throw new Error(`${label}: integer does not fit uint256/int256`);
  return n.toString(16).padStart(64, "0");
}

export function addressWord(value) {
  return word(BigInt(normalizeAddress(value)));
}

export function abiEncodeWords(words, label = "ABI word") {
  return `0x${words.map((value, index) =>
    typeof value === "string" && /^[0-9a-fA-F]{64}$/.test(value)
      ? value.toLowerCase()
      : word(value, `${label}[${index}]`)
  ).join("")}`;
}

export function bytesTail(value, label = "bytes") {
  const body = assertHex(value, label);
  const bytesLength = body.length / 2;
  const padded = body.padEnd(Math.ceil(bytesLength / 32) * 64, "0");
  return word(bytesLength) + padded;
}

export function wordAt(data, index, label = "ABI data") {
  const body = assertHex(data, label);
  const start = index * 64;
  if (index < 0 || start + 64 > body.length) throw new Error(`${label}: word ${index} is out of bounds`);
  return body.slice(start, start + 64);
}

export function wordStartingAt(data, offsetBytes, label = "ABI data") {
  const body = assertHex(data, label);
  if (!Number.isSafeInteger(offsetBytes) || offsetBytes < 0) throw new Error(`${label}: invalid offset`);
  const start = offsetBytes * 2;
  if (start + 64 > body.length) throw new Error(`${label}: offset ${offsetBytes} is out of bounds`);
  return body.slice(start, start + 64);
}

export function uintAt(data, index, label = "ABI data") {
  return BigInt(`0x${wordAt(data, index, label)}`);
}

export function addressAt(data, index, label = "ABI data") {
  return `0x${BigInt(`0x${wordAt(data, index, label)}`).toString(16).padStart(40, "0")}`;
}

export function bytes32At(data, index, label = "ABI data") {
  return `0x${wordAt(data, index, label)}`;
}

export function dynamicBytesAt(data, index, label = "ABI data") {
  const body = assertHex(data, label);
  const offset = Number(uintAt(data, index, label));
  if (!Number.isSafeInteger(offset)) throw new Error(`${label}: dynamic offset is too large`);
  const lengthWord = wordStartingAt(body, offset, label);
  const length = Number(BigInt(`0x${lengthWord}`));
  if (!Number.isSafeInteger(length)) throw new Error(`${label}: dynamic length is too large`);
  const start = (offset + 32) * 2;
  const end = start + length * 2;
  if (end > body.length) throw new Error(`${label}: truncated dynamic bytes`);
  return `0x${body.slice(start, end)}`;
}

export function decodeAddress(selectorData, label = "return data") {
  return addressAt(selectorData, 0, label);
}

export function decodeUint(selectorData, label = "return data") {
  return uintAt(selectorData, 0, label);
}

export function decodeBytes32(selectorData, label = "return data") {
  return bytes32At(selectorData, 0, label);
}

export function decodeBool(selectorData, label = "return data") {
  const n = decodeUint(selectorData, label);
  if (n !== 0n && n !== 1n) throw new Error(`${label}: invalid bool ${n}`);
  return n === 1n;
}

export function decimal(value) {
  return big(value).toString();
}

const KECCAK_MASK = (1n << 64n) - 1n;
const KECCAK_RC = [
  "0000000000000001", "0000000000008082", "800000000000808a", "8000000080008000",
  "000000000000808b", "0000000080000001", "8000000080008081", "8000000000008009",
  "000000000000008a", "0000000000000088", "0000000080008009", "000000008000000a",
  "000000008000808b", "800000000000008b", "8000000000008089", "8000000000008003",
  "8000000000008002", "8000000000000080", "000000000000800a", "800000008000000a",
  "8000000080008081", "8000000000008080", "0000000080000001", "8000000080008008",
].map((value) => BigInt(`0x${value}`));
const KECCAK_ROT = [
  0x00, 0x01, 0x3e, 0x1c, 0x1b, 0x24, 0x2c, 0x06, 0x37, 0x14,
  0x03, 0x0a, 0x2b, 0x19, 0x27, 0x29, 0x2d, 0x0f, 0x15, 0x08,
  0x12, 0x02, 0x3d, 0x38, 0x0e,
];

function rotateLane(value, count) {
  const n = BigInt(count);
  if (n === 0n) return value;
  return ((value << n) | (value >> (64n - n))) & KECCAK_MASK;
}

function keccakPermutation(state) {
  for (let round = 0; round < 24; round++) {
    const c = [0n, 0n, 0n, 0n, 0n];
    for (let x = 0; x < 5; x++) {
      c[x] = state[x] ^ state[x + 5] ^ state[x + 10] ^ state[x + 15] ^ state[x + 20];
    }
    for (let x = 0; x < 5; x++) {
      const d = c[(x + 4) % 5] ^ rotateLane(c[(x + 1) % 5], 1);
      for (let y = 0; y < 5; y++) state[x + 5 * y] = (state[x + 5 * y] ^ d) & KECCAK_MASK;
    }
    const b = new Array(25).fill(0n);
    for (let x = 0; x < 5; x++) {
      for (let y = 0; y < 5; y++) {
        b[y + 5 * ((2 * x + 3 * y) % 5)] = rotateLane(state[x + 5 * y], KECCAK_ROT[x + 5 * y]);
      }
    }
    for (let x = 0; x < 5; x++) {
      for (let y = 0; y < 5; y++) {
        const index = x + 5 * y;
        const bx1 = b[((x + 1) % 5) + 5 * y];
        const bx2 = b[((x + 2) % 5) + 5 * y];
        state[index] = (b[index] ^ ((~bx1 & KECCAK_MASK) & bx2)) & KECCAK_MASK;
      }
    }
    state[0] = (state[0] ^ KECCAK_RC[round]) & KECCAK_MASK;
  }
}

/** Keccak-256. Even 0x-prefixed strings are bytes; other strings are UTF-8. */
export function keccak256(input) {
  const data = typeof input === "string"
    ? (/^0x([0-9a-fA-F]{2})*$/.test(input) ? hexBytes(input) : new TextEncoder().encode(input))
    : Uint8Array.from(input);
  const rate = 136;
  const state = new Array(25).fill(0n);
  let offset = 0;
  for (; offset + rate <= data.length; offset += rate) {
    for (let i = 0; i < rate / 8; i++) {
      let lane = 0n;
      for (let j = 7; j >= 0; j--) lane = (lane << 8n) | BigInt(data[offset + i * 8 + j]);
      state[i] ^= lane;
    }
    keccakPermutation(state);
  }
  const block = new Uint8Array(rate);
  block.set(data.subarray(offset));
  block[data.length - offset] ^= 0x01;
  block[rate - 1] ^= 0x80;
  for (let i = 0; i < rate / 8; i++) {
    let lane = 0n;
    for (let j = 7; j >= 0; j--) lane = (lane << 8n) | BigInt(block[i * 8 + j]);
    state[i] ^= lane;
  }
  keccakPermutation(state);
  const out = new Uint8Array(32);
  for (let i = 0; i < 4; i++) {
    let lane = state[i];
    for (let j = 0; j < 8; j++) {
      out[i * 8 + j] = Number(lane & 0xffn);
      lane >>= 8n;
    }
  }
  return out;
}

export function keccakHex(input) {
  return hexOfBytes(keccak256(input));
}

export function eventTopic(signature) {
  return keccakHex(signature);
}

export function functionSelector(signature) {
  return hexOfBytes(keccak256(signature).slice(0, 4));
}
