/** Client-only, standard-library WebSocket connect/TLS/upgrade baseline. */
import net from "node:net";
import tls from "node:tls";
import dns from "node:dns/promises";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";

export async function measureWebsocket(rawUrl, {timeoutMs = 10000} = {}) {
  const url = new URL(rawUrl);
  if (!["ws:", "wss:", "http:", "https:"].includes(url.protocol)) throw new Error("baseline URL must be ws, wss, http, or https");
  if (url.username || url.password) throw new Error("embedded RPC credentials are not supported");
  const secure = ["wss:", "https:"].includes(url.protocol);
  const websocket = ["ws:", "wss:"].includes(url.protocol);
  const port = Number(url.port || (secure ? 443 : 80));
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("invalid endpoint port");
  const display = `${url.protocol}//${url.host}`;
  const sample = {endpoint: display, pathRedacted: url.pathname === "/" && url.search === "", network: "PUBLIC_RPC",
    secureTransport: secure, tcpMillisecondLatency: null, tlsHandshakeMilliseconds: null,
    httpHandshakeMilliseconds: null, webSocketUpgradeMilliseconds: null, connected: false};
  const wallTime = new Date().toISOString();
  const start = performance.now();
  let timer;
  try {
    const resolved = await dns.lookup(url.hostname, {all: true});
    sample.addressFamily = resolved[0]?.family ?? null;
    sample.upgradeAttempted = websocket;
    const result = await new Promise((resolve, reject) => {
      let settled = false;
      const fail = (error) => {
        if (settled) return;
        settled = true;
        reject(error);
      };
      const socket = secure ? tls.connect({host: url.hostname, port, servername: url.hostname, ALPNProtocols: ["http/1.1"]}) :
        net.connect({host: url.hostname, port});
      timer = setTimeout(() => {
        socket.destroy(new Error("baseline socket timeout"));
      }, timeoutMs);
      socket.once("error", fail);
      socket.once("connect", () => {
        sample.tcpMillisecondLatency = elapsed(start);
        sample.remoteAddressFamily = socket.remoteFamily ?? null;
        sample.connected = true;
      });
      const onSecure = () => {
        sample.tlsHandshakeMilliseconds = elapsed(start);
        sample.authorizationProtocol = socket.authorizationError ? String(socket.authorizationError) : "TLS_VERIFIED";
        sendRequest();
      };
      const sendRequest = () => {
        sample.httpRequestStarted = true;
        const requestStart = performance.now();
        const nonce = crypto.randomBytes(16).toString("base64");
        const expected = crypto.createHash("sha1").update(nonce + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
        const lines = [
          `GET ${url.pathname}${url.search} HTTP/1.1`, `Host: ${url.host}`,
          "User-Agent: afterhours-public-baseline/1", "Connection: close", "Accept: application/json",
        ];
        if (websocket) lines.push("Connection: Upgrade", "Upgrade: websocket", "Sec-WebSocket-Version: 13", `Sec-WebSocket-Key: ${nonce}`);
        socket.write(lines.join("\r\n") + "\r\n\r\n");
        let text = "";
        socket.on("data", (part) => {
          text += Buffer.from(part).toString("latin1");
          const end = text.indexOf("\r\n\r\n");
          if (end === -1) {
            if (text.length > 16384) fail(new Error("oversize HTTP baseline response"));
            return;
          }
          const status = Number(text.match(/^HTTP\/1\.[10]\s+(\d+)/)?.[1]);
          if (!Number.isInteger(status)) { fail(new Error("missing HTTP status")); return; }
          sample.status = status;
          sample.httpStatus = status;
          sample.httpHandshakeMilliseconds = elapsed(requestStart);
          sample.webSocketUpgradeMilliseconds = null;
          sample.websocketUpgrade = status === 101 ? "UNVERIFIED_ACCEPT_HEADER" : "NOT_UPGRADED";
          if (websocket && status === 101) {
            const accept = text.split("\r\n").find((line) => line.toLowerCase().startsWith("sec-websocket-accept:"))?.split(":")[1].trim();
            if (accept !== expected) { fail(new Error("Sec-WebSocket-Accept mismatch")); return; }
            sample.websocketUpgrade = "ACCEPTED";
            sample.webSocketUpgradeMilliseconds = elapsed(requestStart);
          }
          sample.tcpConnectionVerified = true;
          socket.destroy();
          if (!settled) { settled = true; resolve(sample); }
        });
      };
      if (secure) socket.once("secureConnect", onSecure);
      else socket.once("connect", sendRequest);
    });
    return {...sample, ...result, wallTime, totalMilliseconds: elapsed(start), successful: websocket ? result.websocketUpgrade === "ACCEPTED" : result.connected && result.status > 0};
  } catch (error) {
    sample.error = error.message;
    return {...sample, wallTime, totalMilliseconds: elapsed(start), successful: false};
  } finally {
    clearTimeout(timer);
  }
}

function elapsed(start) {
  return Number((performance.now() - start).toFixed(3));
}

export async function writeBaseline(results, output) {
  const report = {
    schemaVersion: 1, suite: "SOCKET_BASELINE_ONLY", publicExecutionVerified: false,
    methodology: "single client socket, TCP connect then HTTP/1.1 request; no synthetic consensus clock or load test",
    caveat: "A WebSocket upgrade is not event delivery, finality, throughput, or an RPC subscription benchmark. HTTP baselines do not claim WebSocket support.",
    results,
  };
  await fs.mkdir(path.dirname(output), {recursive: true});
  await fs.writeFile(output, JSON.stringify(report, null, 2) + "\n", {encoding: "utf8"});
  return report;
}
