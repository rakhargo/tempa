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

// Obtain only the local fixture aliases. Keep signing keys in process memory.
function fixtureCli(...args) {
  try {
    return execFileSync("stellar", ["--quiet", "--no-cache", "--config-dir", configDir, ...args], {
      encoding: "utf8",
      env: { PATH: process.env.PATH, HOME: configDir, STELLAR_RPC_URL: endpoint, STELLAR_NETWORK_PASSPHRASE: network },
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch {
    throw new Error("Could not access local fixture aliases. Run fixtures/scripts/quickstart.sh setup-all first.");
  }
}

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

async function readU32Entry(contract, keySymbol) {
  const entry = await server.getContractData(
    contract,
    nativeToScVal(keySymbol, { type: "symbol" }),
    rpc.Durability.Persistent,
  );
  assert.equal(entry.val.type, "contractData");
  return { value: u32(entry.val.value.val), lastModifiedLedger: entry.lastModifiedLedgerSeq };
}

async function prepare(label, signer, contractId, method, args = []) {
  return prepareInvocation({
    source: signer.publicKey(),
    contractId,
    method,
    args,
  }, {
    getAccount: (source) => server.getAccount(source),
    simulate: (raw) => call(label, "simulateTransaction", { transaction: raw.toXDR() }, {
      candidateHash: Buffer.from(raw.hash()).toString("hex"),
    }),
  });
}

async function signed(label, signer, contractId, method, args = []) {
  const { assembled, baseline } = await prepare(label, signer, contractId, method, args);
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

function decodeResult(included) {
  const tr = xdr.TransactionResult.fromXDR(included.resultXdr, "base64");
  const opCode = (tr.result.type === "txSuccess" || tr.result.type === "txFailed") && tr.result.value[0]?.type === "opInner"
    ? tr.result.value[0].value.value.type
    : null;
  const meta = xdr.TransactionMeta.fromXdr(included.resultMetaXdr, "base64");
  assert.equal(meta.type, "v4");
  const returnVal = meta.value.sorobanMeta?.returnValue?.type === "scvU32"
    ? u32(meta.value.sorobanMeta.returnValue)
    : null;
  return {
    txCode: tr.result.type,
    opCode,
    operationCount: meta.value.operations.length,
    returnValue: returnVal,
  };
}

async function runFixtureSuite(config) {
  const { name, contract, keySymbol, setupMethod, initialVal, aMethod, bMethod, bVal, expectedInterleavedStatus, expectedInterleavedReturn } = config;
  const contractId = contract.contractId();

  async function reset() {
    const { frozen } = await signed("setup", config.actorB, contractId, setupMethod, [{ type: "u32", value: String(initialVal) }]);
    accepted(await send("setup", frozen));
    assert.equal((await waitIncluded("setup", frozen)).status, "SUCCESS");
    assert.equal((await readU32Entry(contract, keySymbol)).value, initialVal);
  }

  const attempts = [];
  for (const mode of ["control", "interleaved", "rejected_b", "unconfirmed_b"]) {
    trace = [];
    await reset();
    trace = [];
    const before = await readU32Entry(contract, keySymbol);
    const a = await signed("A", config.actorA, contractId, aMethod);
    const predicted = u32(xdr.ScVal.fromXdr(a.baseline.results[0].xdr, "base64"));
    assert.equal(predicted, initialVal);
    const record = { fixture: name, mode, before, original: identity(a.frozen), predicted, simulation: a.baseline };

    let unconfirmedB;
    const confirmB = async () => {
      if (mode === "control") return;
      const { assembled, baseline } = await prepare("B", config.actorB, contractId, bMethod, [{ type: "u32", value: String(bVal) }]);
      record.interleaverSimulation = baseline;
      if (mode === "rejected_b") {
        const response = await call("B", "sendTransaction", { transaction: assembled.toXDR() });
        assert.equal(response.status, "ERROR");
        record.interleaver = { status: "REJECTED", response };
        throw new Error("Interleaver rejected");
      }
      assembled.sign(config.actorB);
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
      const state = await readU32Entry(contract, keySymbol);
      assert.equal(state.value, bVal);
      assert.equal(state.lastModifiedLedger, included.ledger);
      record.interleaver = { status: included.status, identity: identity(b), included, state };
    };

    const submitA = async (envelope) => {
      accepted(await send("A", a.frozen, envelope));
      return waitIncluded("A", a.frozen);
    };

    if (mode === "rejected_b" || mode === "unconfirmed_b") {
      const expectedErr = mode === "rejected_b" ? /Interleaver rejected/ : /inclusion unconfirmed/;
      await assert.rejects(submitAfterInterleaver(a.frozen, confirmB, submitA), expectedErr);
      if (unconfirmedB) {
        const eventual = await waitIncluded("B-cleanup", unconfirmedB);
        assert.equal(eventual.status, "SUCCESS");
        record.interleaver.eventualStatus = eventual.status;
        record.interleaver.eventualLedger = eventual.ledger;
      }
      record.status = "STOPPED";
      record.after = await readU32Entry(contract, keySymbol);
      assert.equal(record.after.value, mode === "rejected_b" ? initialVal : bVal);
    } else {
      const actual = await submitAfterInterleaver(a.frozen, confirmB, submitA);
      const decoded = decodeResult(actual);
      if (record.interleaver) assert(actual.ledger > record.interleaver.included.ledger);
      record.execution = { ...actual, decoded };
      record.after = await readU32Entry(contract, keySymbol);
      const expectedStatus = mode === "control" ? "SUCCESS" : expectedInterleavedStatus;
      assert.equal(actual.status, expectedStatus);
      if (expectedStatus === "SUCCESS") {
        const expectedRet = mode === "control" ? initialVal : expectedInterleavedReturn;
        assert.equal(decoded.opCode, "invokeHostFunctionSuccess");
        assert.equal(decoded.returnValue, expectedRet);
        assert.equal(decoded.operationCount, 1);
      } else {
        assert.equal(decoded.txCode, "txFailed");
        assert.equal(decoded.opCode, "invokeHostFunctionTrapped");
        assert.equal(decoded.operationCount, 0);
      }
      record.status = expectedStatus;
    }

    const count = (method) => trace.filter((entry) => entry.actor === "A" && entry.method === method).length;
    assert.equal(count("simulateTransaction"), 1);
    assert.equal(count("sendTransaction"), record.status === "STOPPED" ? 0 : 1);
    record.trace = trace;
    attempts.push(record);
    console.log(`${name}.${mode}: status=${record.status}, ledger=${record.execution?.ledger ?? "-"}, predicted=${record.predicted}, return=${record.execution?.decoded.returnValue ?? "-"}, opCode=${record.execution?.decoded.opCode ?? "-"}, stateAfter=${record.after.value}`);
  }
  await reset();
  return { contract: contractId, attempts };
}

async function main() {
  const actualNetwork = await call("network", "getNetwork");
  assert.equal(actualNetwork.passphrase, network);
  assert.equal(actualNetwork.protocolVersion, 30);
  const version = await call("network", "getVersionInfo");
  const actorA = Keypair.fromSecret(fixtureCli("keys", "secret", "actor-a"));
  const actorB = Keypair.fromSecret(fixtureCli("keys", "secret", "actor-b"));
  assert.notEqual(actorA.publicKey(), actorB.publicKey());

  const priceContract = new Contract(fixtureCli("contract", "alias", "show", "price", "--rpc-url", endpoint, "--network-passphrase", network));
  const gateContract = new Contract(fixtureCli("contract", "alias", "show", "gate", "--rpc-url", endpoint, "--network-passphrase", network));

  const fx02 = await runFixtureSuite({
    name: "FX-02",
    actorA,
    actorB,
    contract: priceContract,
    keySymbol: "price",
    setupMethod: "set_price",
    initialVal: 100,
    aMethod: "quote",
    bMethod: "set_price",
    bVal: 80,
    expectedInterleavedStatus: "SUCCESS",
    expectedInterleavedReturn: 80,
  });

  const fx03 = await runFixtureSuite({
    name: "FX-03",
    actorA,
    actorB,
    contract: gateContract,
    keySymbol: "enabled",
    setupMethod: "set_enabled",
    initialVal: 1,
    aMethod: "execute",
    bMethod: "set_enabled",
    bVal: 0,
    expectedInterleavedStatus: "FAILED",
    expectedInterleavedReturn: null,
  });

  const outPath = process.env.TEMPA_FX02_FX03_OUT || "artifacts/TMP-012.json";
  mkdirSync(resolve(outPath, ".."), { recursive: true, mode: 0o700 });
  const evidence = {
    network: "Quickstart standalone",
    version,
    actors: { a: actorA.publicKey(), b: actorB.publicKey() },
    fx02,
    fx03,
  };
  writeFileSync(outPath, JSON.stringify(evidence, null, 2) + "\n", { mode: 0o600 });
  console.log(`Sanitized FX-02/FX-03 captures saved to ${outPath}`);
}

main().catch((error) => {
  console.error("FX-02/FX-03 spike stopped:", error instanceof assert.AssertionError ? error.message : error?.message ?? "error");
  process.exitCode = 1;
});
