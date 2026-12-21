import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  BASE_FEE,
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

const endpoint = "http://127.0.0.1:8000/rpc";
const network = Networks.STANDALONE;
const configDir = resolve(".secrets/quickstart");
const server = new rpc.Server(endpoint, { allowHttp: true, timeout: 5_000 });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

// Obtain only the local fixture aliases. Keep signing keys in process memory.
function fixtureCli(...args) {
  try {
    return execFileSync("stellar", ["--quiet", "--no-cache", "--config-dir", configDir, ...args], {
      encoding: "utf8",
      env: { PATH: process.env.PATH, HOME: configDir, STELLAR_RPC_URL: endpoint, STELLAR_NETWORK_PASSPHRASE: network },
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch {
    throw new Error("Could not access local fixture aliases. Run the Quickstart deploy step first.");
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

async function counter() {
  const entry = await server.getContractData(contract, nativeToScVal("counter", { type: "symbol" }), rpc.Durability.Persistent);
  assert.equal(entry.val.type, "contractData");
  return { value: u32(entry.val.value.val), lastModifiedLedger: entry.lastModifiedLedgerSeq };
}

async function prepare(label, signer, method, args = []) {
  const account = await server.getAccount(signer.publicKey());
  const raw = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: network })
    .addOperation(contract.call(method, ...args))
    .setTimeout(120)
    .build();
  const simulation = await call(label, "simulateTransaction", { transaction: raw.toXDR() }, {
    candidateHash: Buffer.from(raw.hash()).toString("hex"),
  });
  assert(!simulation.error && !simulation.restorePreamble && simulation.transactionData, "Simulation did not prepare a usable transaction");
  assert.equal(simulation.results?.length, 1);
  assert(!simulation.results[0].auth?.length, "Unexpected authorization requirements in the fixture");
  const assembled = rpc.assembleTransaction(raw, simulation).build();
  // This fixture has no address authorization signatures. Remove the auth
  // field from shared captures and preserve whether RPC supplied that field.
  const { results, ...baseline } = simulation;
  baseline.results = results.map(({ auth, ...result }) => ({
    ...result, authCount: auth === undefined ? null : auth.length,
  }));
  return { assembled, baseline };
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

function returnValue(included) {
  assert.equal(included.status, "SUCCESS");
  assert(included.resultMetaXdr);
  const meta = xdr.TransactionMeta.fromXdr(included.resultMetaXdr, "base64");
  assert(["v3", "v4"].includes(meta.type));
  return { value: u32(meta.value.sorobanMeta?.returnValue), metadataVariant: meta.type };
}

async function reset() {
  const { frozen } = await signed("setup", actorB, "set", [nativeToScVal(10, { type: "u32" })]);
  accepted(await send("setup", frozen));
  assert.equal((await waitIncluded("setup", frozen)).status, "SUCCESS");
  assert.equal((await counter()).value, 10);
}

async function attempt(mode) {
  trace = [];
  await reset();
  trace = []; // Setup is outside the experiment.
  const before = await counter();
  const a = await signed("A", actorA, "increment");
  const predicted = u32(xdr.ScVal.fromXdr(a.baseline.results[0].xdr, "base64"));
  assert.equal(predicted, 11);
  const record = { mode, before, original: identity(a.frozen), predicted, simulation: a.baseline };
  let unconfirmedB;
  const confirmB = async () => {
    if (mode === "control") return;
    const { assembled, baseline } = await prepare("B", actorB, "set", [nativeToScVal(20, { type: "u32" })]);
    record.interleaverSimulation = baseline;
    if (mode === "rejected") {
      // Send an unsigned B deliberately. The test must observe an RPC rejection.
      const response = await call("B", "sendTransaction", { transaction: assembled.toXDR() });
      assert.equal(response.status, "ERROR");
      record.interleaver = { status: "REJECTED", response };
      throw new Error("Interleaver rejected");
    }
    assembled.sign(actorB);
    const b = freezeSignedEnvelope(assembled);
    const response = await send("B", b);
    accepted(response);
    if (mode === "unconfirmed") {
      // Zero polling budget models a caller that cannot establish inclusion.
      unconfirmedB = b;
      record.interleaver = { status: "UNCONFIRMED", response };
      await waitIncluded("B", b, 0);
    }
    const included = await waitIncluded("B", b);
    assert.equal(included.status, "SUCCESS");
    const state = await counter();
    assert.equal(state.value, 20);
    assert.equal(state.lastModifiedLedger, included.ledger, "State write must match B's ledger");
    record.interleaver = { status: included.status, identity: identity(b), included, state };
  };
  const submitA = async (envelope) => {
    accepted(await send("A", a.frozen, envelope));
    return waitIncluded("A", a.frozen);
  };
  if (mode === "rejected" || mode === "unconfirmed") {
    const expected = mode === "rejected" ? /Interleaver rejected/ : /inclusion unconfirmed/;
    await assert.rejects(submitAfterInterleaver(a.frozen, confirmB, submitA), expected);
    if (unconfirmedB) {
      // Observe B to completion after the stopped attempt, before the next reset.
      const eventual = await waitIncluded("B-cleanup", unconfirmedB);
      assert.equal(eventual.status, "SUCCESS");
      record.interleaver.eventualStatus = eventual.status;
      record.interleaver.eventualLedger = eventual.ledger;
    }
    record.status = "STOPPED";
    record.after = await counter();
    assert.equal(record.after.value, mode === "rejected" ? 10 : 20);
  } else {
    const actual = await submitAfterInterleaver(a.frozen, confirmB, submitA);
    const returned = returnValue(actual);
    const expected = mode === "control" ? 11 : 21;
    assert.equal(returned.value, expected);
    if (record.interleaver) assert(actual.ledger > record.interleaver.included.ledger);
    record.execution = { ...actual, return: returned };
    record.after = await counter();
    assert.equal(record.after.value, expected);
    assert.equal(record.after.lastModifiedLedger, actual.ledger);
    record.status = "SUCCESS";
  }
  const count = (method) => trace.filter((entry) => entry.actor === "A" && entry.method === method).length;
  assert.equal(count("simulateTransaction"), 1);
  assert.equal(count("sendTransaction"), record.status === "SUCCESS" ? 1 : 0);
  record.trace = trace;
  return record;
}

async function main() {
  const actualNetwork = await call("network", "getNetwork");
  assert.equal(actualNetwork.passphrase, network);
  assert.equal(actualNetwork.protocolVersion, 30);
  const version = await call("network", "getVersionInfo");
  actorA = Keypair.fromSecret(fixtureCli("keys", "secret", "actor-a"));
  actorB = Keypair.fromSecret(fixtureCli("keys", "secret", "actor-b"));
  contract = new Contract(fixtureCli("contract", "alias", "show", "counter",
    "--rpc-url", endpoint, "--network-passphrase", network));
  assert.notEqual(actorA.publicKey(), actorB.publicKey());
  const attempts = [];
  for (const mode of ["control", "interleaved", "rejected", "unconfirmed"]) {
    currentMode = mode;
    const record = await attempt(mode);
    attempts.push(record);
    console.log(`${mode}: ${record.status}, prediction=${record.predicted}, counter=${record.after.value}`);
  }
  currentMode = "final reset";
  await reset();
  const evidence = {
    network: "Quickstart standalone",
    version,
    contract: contract.contractId(),
    actors: { a: actorA.publicKey(), b: actorB.publicKey() },
    attempts,
  };
  mkdirSync("artifacts", { recursive: true, mode: 0o700 });
  writeFileSync("artifacts/TMP-003.json", JSON.stringify(evidence, null, 2) + "\n", { mode: 0o600 });
  console.log("Sanitized captures saved to artifacts/TMP-003.json");
}

main().catch((error) => {
  // RPC errors can contain request bodies. Print only assertion or fixed messages.
  console.error(`${currentMode}: ${error instanceof assert.AssertionError ? "assertion failed" : "stopped"}`);
  const last = trace.at(-1);
  if (last) console.error(`Last RPC stage: ${last.actor} ${last.method} ${last.status ?? "unknown"}`);
  process.exitCode = 1;
});
