import test from 'node:test';import assert from 'node:assert/strict';import {generateKeyPairSync,sign} from 'node:crypto';import {MemoryStore} from '../server/store.mjs';import {issueSession,displayCookieName,digest} from '../server/security.mjs';import {createAPI} from '../server/api.mjs';
const origin='https://display.test',env={ADVENTURESDISPLAY_MODE:'household',CONFIG_ENCRYPTION_KEY:'f'.repeat(64)};
function request(path,body,token,source=origin){return new Request(origin+'/api/'+path,{method:body?'POST':'GET',headers:{origin:source,...(token?{cookie:displayCookieName+'='+token}:{}),'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});}
test('device proof restores only read-only sessions, rejects replay and honors device revocation',async()=>{
 const store=new MemoryStore(),api=createAPI(store,env),device=await issueSession(store,'display'),pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
 const enrollment=await api(request('device-enroll',{publicKey:pair.publicKey.export({format:'jwk'})},device.token));assert.equal(enrollment.status,200);const {deviceId}=await enrollment.json();assert.equal(deviceId,digest(device.token));
 const challenge=await (await api(request('device-challenge',{deviceId}))).json();const signature=sign('sha256',Buffer.from(challenge.challenge),{key:pair.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');const body={deviceId,challengeId:challenge.challengeId,signature};
 assert.equal((await api(request('device-restore',body,null,'https://evil.example'))).status,403);
 assert.equal((await api(request('device-restore',{...body,signature:'a'.repeat(86)}))).status,401);
 const restored=await api(request('device-restore',body));assert.equal(restored.status,200);const token=restored.headers.get('set-cookie').split(';')[0].split('=')[1];
 assert.equal((await api(request('device-restore',body))).status,401);assert.equal((await api(request('snapshot',null,token))).status,200);assert.equal((await api(request('config',null,token))).status,403);
 await store.delete('sessions/'+deviceId);assert.equal((await api(request('snapshot',null,token))).status,401);assert.equal((await api(request('device-challenge',{deviceId}))).status,401);
});
