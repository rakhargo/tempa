import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  Contract,
  Keypair,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  xdr,
} from "@stellar/stellar-sdk";
import {
  envelopeSha256,
  freezeSignedEnvelope,
  submitAfterInterleaver,
} from "../../packages/core/dist/stellar/frozen-envelope.js";
import { prepareInvocation } from "../../packages/core/dist/stellar/prepare-invocation.js";

const endpoint = "http://127.0.0.1:8000/rpc";
const network = Networks.STANDALONE;
const configDir = resolve(".secrets/quickstart");
const server = new rpc.Server(endpoint, { allowHttp: true, timeout: 5_000 });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function fixtureCli(...args) {
  try {
    return execFileSync("stellar", ["--quiet", "--no-cache", "--config-dir", configDir, ...args], {
      encoding: "utf8",
      env: { PATH: process.env.PATH, HOME: configDir, STELLAR_RPC_URL: endpoint, STELLAR_NETWORK_PASSPHRASE: network },
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch {
    throw new Error("Could not access local fixture aliases. Run the Quickstart deploy-resource step first.");
  }
}

let actorA;
let actorB;
let contract;
let currentMode = "setup";
let trace = [];
let requestId = 0;

async function call(actor, method, params = {}, identity = {}) {
  const entry = { actor, method, ...identity };
  trace.push(entry);
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++requestId, method, params }),
    signal: AbortSignal.timeout(5_000),
    redirect: "error",
  });
  assert(response.ok, `RPC HTTP failure for ${method}`);
  const body = await response.json();
  assert(body.result && !body.error, `RPC response failed for ${method}`);
  entry.status = body.result.status ?? (body.result.error ? "ERROR" : "OK");
  if (body.result.ledger !== undefined) entry.ledger = body.result.ledger;
  return body.result;
}

function u32(value) {
  assert.equal(value?.type, "scvU32", "Expected a u32 value");
  return value.value;
}

async function payloadState() {
  const entry = await server.getContractData(
    contract,
    nativeToScVal("payload", { type: "symbol" }),
    rpc.Durability.Persistent,
  );
  assert.equal(entry.val.type, "contractData");
  assert.equal(entry.val.value.val.type, "scvBytes");
  const bytes = Buffer.from(entry.val.value.val.bytes.value);
  return {
    size: bytes.length,
    head: bytes.length > 0 ? bytes[0] : null,
    lastModifiedLedger: entry.lastModifiedLedgerSeq,
    liveUntilLedger: entry.liveUntilLedgerSeq ?? null,
  };
}

async function prepare(label, signer, method, args = []) {
  return prepareInvocation({
    source: signer.publicKey(),
    contractId: contract.contractId(),
    method,
    args,
  }, {
    getAccount: (source) => server.getAccount(source),
    simulate: (raw) => call(label, "simulateTransaction", { transaction: raw.toXDR() }, {
      candidateHash: Buffer.from(raw.hash()).toString("hex"),
    }),
  });
}

async function signed(label, signer, method, args = []) {
  const { assembled, baseline } = await prepare(label, signer, method, args);
  assembled.sign(signer);
  const frozen = freezeSignedEnvelope(assembled);
  trace.push({ actor: label, method: "freeze", hash: frozen.hash, envelopeSha256: frozen.envelopeSha256 });
  return { frozen, baseline };
}

function identity(frozen) {
  return { hash: frozen.hash, envelopeSha256: frozen.envelopeSha256 };
}

async function send(label, frozen, envelope = frozen.xdr) {
  assert.equal(envelope, frozen.xdr);
  assert.equal(envelopeSha256(envelope), frozen.envelopeSha256);
  const response = await call(label, "sendTransaction", { transaction: envelope }, identity(frozen));
  assert.equal(response.hash, frozen.hash, "RPC returned a different transaction hash");
  return response;
}

function accepted(response) {
  assert(["PENDING", "DUPLICATE"].includes(response.status), "Transaction rejected before inclusion");
}

async function waitIncluded(label, frozen, attempts = 40) {
  for (let i = 0; i < attempts; i++) {
    const result = await call(label, "getTransaction", { hash: frozen.hash }, { hash: frozen.hash });
    if (result.status === "SUCCESS" || result.status === "FAILED") {
      assert(result.envelopeXdr, "Included transaction did not expose its envelope");
      assert.equal(result.envelopeXdr, frozen.xdr, "Landed envelope bytes differ");
      assert.equal(envelopeSha256(result.envelopeXdr), frozen.envelopeSha256);
      const landed = TransactionBuilder.fromXDR(result.envelopeXdr, network);
      assert.equal(Buffer.from(landed.hash()).toString("hex"), frozen.hash);
      const { envelopeXdr: _envelope, ...sanitized } = result;
      return { ...sanitized, landedIdentity: identity(frozen) };
    }
    assert.equal(result.status, "NOT_FOUND", "Unexpected transaction status");
    await sleep(500);
  }
  throw new Error("Interleaver or original inclusion unconfirmed");
}

function decodeTxData(b64) {
  const td = xdr.SorobanTransactionData.fromXDR(b64, "base64");
  return {
    instructions: String(td.resources.instructions),
    diskReadBytes: td.resources.diskReadBytes,
    writeBytes: td.resources.writeBytes,
    resourceFee: td.resourceFee.toString(),
    readOnlyCount: td.resources.footprint.readOnly.length,
    readWriteCount: td.resources.footprint.readWrite.length,
  };
}

function decodeResultCode(resultXdr) {
  const tr = xdr.TransactionResult.fromXDR(resultXdr, "base64");
  const feeCharged = tr.feeCharged.toString();
  const txCode = tr.result.type;
  const opCodes = [];
  if (txCode === "txSuccess" || txCode === "txFailed") {
    for (const op of tr.result.value) {
      if (op.type === "opInner" && op.value.type === "invokeHostFunction") {
        opCodes.push({ operation: "invokeHostFunction", code: op.value.value.type });
      }
    }
  }
  return { feeCharged, txCode, opCodes };
}

function decodeDiagnostics(metaXdr) {
  const meta = xdr.TransactionMeta.fromXDR(metaXdr, "base64");
  assert.equal(meta.type, "v4", "Expected TransactionMetaV4");
  const metrics = {};
  const errors = [];
  for (const de of meta.value.diagnosticEvents) {
    const topics = de.event.body.v0.topics;
    const data = de.event.body.v0.data;
    const t0 = topics[0]?.type === "scvSymbol" ? topics[0].value.toString() : null;
    if (t0 === "core_metrics" && topics[1]?.type === "scvSymbol" && data.type === "scvU64") {
      metrics[topics[1].value.toString()] = data.value.toString();
    }
    if (t0 === "error" && topics[1]?.type === "scvError") {
      errors.push({
        inSuccessfulCall: de.inSuccessfulContractCall,
        errorType: topics[1].value.type,
        errorCode: topics[1].value.value?.name ?? String(topics[1].value.value),
        detail: JSON.stringify(data),
      });
    }
  }
  return {
    operationCount: meta.value.operations.length,
    returnValue: meta.value.sorobanMeta?.returnValue?.type === "scvU32" ? u32(meta.value.sorobanMeta.returnValue) : null,
    metrics,
    errors,
  };
}

async function reset() {
  const { frozen } = await signed("setup", actorB, "set_size", [{ type: "u32", value: "32" }]);
  accepted(await send("setup", frozen));
  assert.equal((await waitIncluded("setup", frozen)).status, "SUCCESS");
  const state = await payloadState();
  assert.equal(state.size, 32);
  assert.equal(state.head, 0x61);
}

async function readArchivalSetting() {
  const key = xdr.LedgerKey.configSetting(new xdr.LedgerKeyConfigSetting({
    configSettingId: xdr.ConfigSettingId.configSettingStateArchival,
  })).toXDR("base64");
  const res = await call("network", "getLedgerEntries", { keys: [key] });
  const entry = xdr.LedgerEntryData.fromXDR(res.entries[0].xdr, "base64");
  const archival = JSON.parse(JSON.stringify(entry, (k, v) => typeof v === "bigint" ? v.toString() : v)).config_setting.state_archival;
  return {
    minTemporaryTtl: archival.min_temporary_ttl,
    minPersistentTtl: archival.min_persistent_ttl,
    maxEntryTtl: archival.max_entry_ttl,
  };
}

async function attempt(mode, targetSize) {
  trace = [];
  await reset();
  trace = []; // Setup is outside the experiment.
  const before = await payloadState();
  const a = await signed("A", actorA, "touch_write");
  const predicted = u32(xdr.ScVal.fromXdr(a.baseline.results[0].xdr, "base64"));
  assert.equal(predicted, 32);
  const declaredResources = decodeTxData(a.baseline.transactionData);
  const record = {
    mode,
    before,
    original: identity(a.frozen),
    predicted,
    declaredResources,
    simulation: a.baseline,
  };

  let unconfirmedB;
  const confirmB = async () => {
    if (mode === "control") return;
    const { assembled, baseline } = await prepare("B", actorB, "set_size", [{ type: "u32", value: String(targetSize) }]);
    record.interleaverSimulation = baseline;
    if (mode === "rejected_b") {
      const response = await call("B", "sendTransaction", { transaction: assembled.toXDR() });
      assert.equal(response.status, "ERROR");
      record.interleaver = { status: "REJECTED", response };
      throw new Error("Interleaver rejected");
    }
    assembled.sign(actorB);
    const b = freezeSignedEnvelope(assembled);
    const response = await send("B", b);
    accepted(response);
    if (mode === "unconfirmed_b") {
      unconfirmedB = b;
      record.interleaver = { status: "UNCONFIRMED", response };
      await waitIncluded("B", b, 0);
    }
    const included = await waitIncluded("B", b);
    assert.equal(included.status, "SUCCESS");
    const state = await payloadState();
    assert.equal(state.size, targetSize);
    assert.equal(state.head, 0x61);
    assert.equal(state.lastModifiedLedger, included.ledger, "State write must match B's ledger");
    record.interleaver = { status: included.status, identity: identity(b), included, state };
  };

  const submitA = async (envelope) => {
    accepted(await send("A", a.frozen, envelope));
    return waitIncluded("A", a.frozen);
  };

  if (mode === "rejected_b" || mode === "unconfirmed_b") {
    const expected = mode === "rejected_b" ? /Interleaver rejected/ : /inclusion unconfirmed/;
    await assert.rejects(submitAfterInterleaver(a.frozen, confirmB, submitA), expected);
    if (unconfirmedB) {
      const eventual = await waitIncluded("B-cleanup", unconfirmedB);
      assert.equal(eventual.status, "SUCCESS");
      record.interleaver.eventualStatus = eventual.status;
      record.interleaver.eventualLedger = eventual.ledger;
    }
    record.status = "STOPPED";
    record.after = await payloadState();
    assert.equal(record.after.size, mode === "rejected_b" ? 32 : targetSize);
  } else {
    const actual = await submitAfterInterleaver(a.frozen, confirmB, submitA);
    const decodedResult = decodeResultCode(actual.resultXdr);
    const diagnostics = decodeDiagnostics(actual.resultMetaXdr);
    if (record.interleaver) assert(actual.ledger > record.interleaver.included.ledger);
    record.execution = { ...actual, decodedResult, diagnostics };
    record.after = await payloadState();
    if (mode === "control" || mode === "same_size") {
      assert.equal(actual.status, "SUCCESS");
      assert.equal(decodedResult.txCode, "txSuccess");
      assert.equal(decodedResult.opCodes[0]?.code, "invokeHostFunctionSuccess");
      assert.equal(diagnostics.returnValue, 32);
      assert.equal(record.after.size, 32);
      assert.equal(record.after.head, 0x62);
      assert.equal(record.after.lastModifiedLedger, actual.ledger);
      record.status = "SUCCESS";
    } else {
      assert.equal(actual.status, "FAILED");
      assert.equal(decodedResult.txCode, "txFailed");
      assert.equal(decodedResult.opCodes[0]?.code, "invokeHostFunctionResourceLimitExceeded");
      assert.equal(diagnostics.operationCount, 0);
      assert(diagnostics.errors.some((e) => e.errorType === "sceBudget" && e.errorCode === "scecExceededLimit"));
      assert.equal(record.after.size, targetSize);
      assert.equal(record.after.head, 0x61);
      assert.equal(record.after.lastModifiedLedger, record.interleaver.included.ledger);
      record.status = "FAILED";
    }
  }

  const count = (method) => trace.filter((entry) => entry.actor === "A" && entry.method === method).length;
  assert.equal(count("simulateTransaction"), 1);
  assert.equal(count("sendTransaction"), record.status === "STOPPED" ? 0 : 1);
  record.trace = trace;
  return record;
}

async function main() {
  const actualNetwork = await call("network", "getNetwork");
  assert.equal(actualNetwork.passphrase, network);
  assert.equal(actualNetwork.protocolVersion, 30);
  const version = await call("network", "getVersionInfo");
  const archivalConfig = await readArchivalSetting();
  actorA = Keypair.fromSecret(fixtureCli("keys", "secret", "actor-a"));
  actorB = Keypair.fromSecret(fixtureCli("keys", "secret", "actor-b"));
  contract = new Contract(fixtureCli("contract", "alias", "show", "resource",
    "--rpc-url", endpoint, "--network-passphrase", network));
  assert.notEqual(actorA.publicKey(), actorB.publicKey());

  const cases = [
    ["control", 32],
    ["same_size", 32],
    ["write_bytes_exceeded", 1024],
    ["instructions_exceeded", 4096],
    ["rejected_b", 1024],
    ["unconfirmed_b", 1024],
  ];
  const attempts = [];
  for (const [mode, size] of cases) {
    currentMode = mode;
    const record = await attempt(mode, size);
    attempts.push(record);
    const code = record.execution?.decodedResult?.opCodes?.[0]?.code ?? record.status;
    console.log(`${mode}: status=${record.status}, code=${code}, size=${record.after.size}, head=${record.after.head}`);
  }
  currentMode = "final reset";
  await reset();

  const evidence = {
    network: "Quickstart standalone",
    version,
    archivalConfig,
    contract: contract.contractId(),
    actors: { a: actorA.publicKey(), b: actorB.publicKey() },
    attempts,
  };
  mkdirSync("artifacts", { recursive: true, mode: 0o700 });
  writeFileSync("artifacts/TMP-005.json", JSON.stringify(evidence, null, 2) + "\n", { mode: 0o600 });
  console.log("Sanitized captures saved to artifacts/TMP-005.json");
}

main().catch((error) => {
  console.error(`${currentMode}: ${error instanceof assert.AssertionError ? error.message : "stopped"}`);
  const last = trace.at(-1);
  if (last) console.error(`Last RPC stage: ${last.actor} ${last.method} ${last.status ?? "unknown"}`);
  process.exitCode = 1;
});
