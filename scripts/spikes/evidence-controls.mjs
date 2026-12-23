import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {writeFileSync, mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {BASE_FEE, Contract, Keypair, Networks, TransactionBuilder, nativeToScVal, rpc, xdr} from '@stellar/stellar-sdk';

const url = 'http://127.0.0.1:8000/rpc';
const passphrase = Networks.STANDALONE;
const config = resolve('.secrets/quickstart');
const cli = (...args) => execFileSync('stellar', ['--quiet','--no-cache','--config-dir',config,...args], {encoding:'utf8', env:{PATH:process.env.PATH, HOME:config, STELLAR_RPC_URL:url, STELLAR_NETWORK_PASSPHRASE:passphrase}, stdio:['ignore','pipe','pipe']}).trim();
const server = new rpc.Server(url,{allowHttp:true});
async function call(method, params={}) {
  const response = await fetch(url,{method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}), signal:AbortSignal.timeout(5000),redirect:'error'});
  assert(response.ok); const body=await response.json(); assert(body.result && !body.error); return body.result;
}
async function main() {
  const network=await call('getNetwork'); assert.equal(network.passphrase,passphrase); assert.equal(network.protocolVersion,30);
  const version=await call('getVersionInfo');
  const a=Keypair.fromSecret(cli('keys','secret','actor-a')); const b=Keypair.fromSecret(cli('keys','secret','actor-b')); assert.notEqual(a.publicKey(),b.publicKey());
  const contract=new Contract(cli('contract','alias','show','counter','--rpc-url',url,'--network-passphrase',passphrase));
  async function prepare(signer, method, args=[]) {
    const account=await server.getAccount(signer.publicKey());
    const tx=new TransactionBuilder(account,{fee:BASE_FEE,networkPassphrase:passphrase}).addOperation(contract.call(method,...args)).setTimeout(120).build();
    const simulation=await call('simulateTransaction',{transaction:tx.toXDR()});
    return {tx,simulation};
  }
  function sanitizeSimulation(s) {
    const {results,...rest}=s;
    return {...rest,...(results===undefined?{}:{results:results.map(({auth,...r})=>({...r,authCount:auth===undefined?null:auth.length}))})};
  }
  async function assembleAndSign(signer, prepared) {
    assert(!prepared.simulation.error); const tx=rpc.assembleTransaction(prepared.tx,{...prepared.simulation,id:'1'}).build(); tx.sign(signer); return tx;
  }
  async function submit(tx) {
    const hash=Buffer.from(tx.hash()).toString('hex'); const sent=await call('sendTransaction',{transaction:tx.toXDR()}); assert.equal(sent.hash,hash); assert(['PENDING','DUPLICATE'].includes(sent.status));
    for(let i=0;i<60;i++) { const found=await call('getTransaction',{hash}); if(['SUCCESS','FAILED'].includes(found.status)) {const {envelopeXdr,...safe}=found; assert.equal(envelopeXdr,tx.toXDR()); return safe;} await new Promise(r=>setTimeout(r,500)); } throw Error('Inclusion not confirmed');
  }
  async function set(value) { const p=await prepare(b,'set',[nativeToScVal(value,{type:'u32'})]); const done=await submit(await assembleAndSign(b,p)); assert.equal(done.status,'SUCCESS'); return done; }
  async function counter() {const e=await server.getContractData(contract,nativeToScVal('counter',{type:'symbol'}),rpc.Durability.Persistent); assert.equal(e.val.type,'contractData'); return {value:e.val.value.val.value,ledger:e.lastModifiedLedgerSeq};}
  await set(10); const original=await counter(); const get=await prepare(a,'get'); assert(!get.simulation.error);
  assert.deepEqual(await counter(), original);
  assert.equal(get.simulation.stateChanges, undefined);
  assert((get.simulation.events ?? []).every(value => xdr.DiagnosticEvent.fromXdr(value,'base64').event.type.name === 'diagnostic'));
  const candidate=await prepare(a,'increment'); assert(!candidate.simulation.error); const signed=await assembleAndSign(a,candidate); const bytes=signed.toXDR(); const hash=Buffer.from(signed.hash()).toString('hex');
  const change=await set(4294967295); const before=await counter(); assert.equal(before.value,4294967295); assert.equal(before.ledger,change.ledger);
  const failedSimulation=await prepare(b,'increment'); assert(failedSimulation.simulation.error);
  assert.equal(signed.toXDR(),bytes); assert.equal(Buffer.from(signed.hash()).toString('hex'),hash);
  const failed=await submit(signed); assert.equal(failed.status,'FAILED'); const after=await counter(); assert.equal(after.value,before.value);
  await set(10); assert.equal((await counter()).value,10);
  const evidence={network:'Quickstart standalone',version,contract:contract.contractId(),actors:{a:a.publicKey(),b:b.publicKey()},readOnlySimulation:sanitizeSimulation(get.simulation),preparedSimulation:sanitizeSimulation(candidate.simulation),interleaver:{status:change.status,ledger:change.ledger,txHash:change.txHash,state:before},failedSimulation:sanitizeSimulation(failedSimulation.simulation),includedFailure:failed,stateAfter:after};
  mkdirSync('artifacts',{recursive:true,mode:0o700}); writeFileSync('artifacts/TMP-004.json',JSON.stringify(evidence,null,2)+'\n',{mode:0o600});
  console.log(JSON.stringify({readOnlyFields:Object.keys(get.simulation),failedSimulation:!!failedSimulation.simulation.error,includedFailure:failed.status,ledger:failed.ledger,txHash:failed.txHash,stateAfter:after}));
}
main().catch(()=>{console.error('Evidence control stopped. Check local Quickstart and fixture state.');process.exitCode=1;});
