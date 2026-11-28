import {randomBytes,createPublicKey,verify} from 'node:crypto';
import {issueSession} from './security.mjs';
export function publicDeviceKey(value) {
  if (!value || value.kty!=='EC' || value.crv!=='P-256' || value.d || !/^[a-zA-Z0-9_-]{43}$/.test(value.x || '') || !/^[a-zA-Z0-9_-]{43}$/.test(value.y || '')) throw new Error('Invalid device key');
  const key={kty:'EC',crv:'P-256',x:value.x,y:value.y};createPublicKey({key,format:'jwk'});return key;
}
export async function challengeDevice(storage,deviceId,origin,now=Date.now()) {
  if (!/^[a-f0-9]{64}$/.test(deviceId || '')) return null;
  const device=await storage.get('sessions/'+deviceId,{type:'json'}),key=await storage.get('device-keys/'+deviceId,{type:'json'});if(!device || device.role!=='display' || !key?.publicKey || device.expires<=now)return null;
  const challengeId=randomBytes(32).toString('hex'),challenge='AdventuresDisplay device recovery\n'+origin+'\n'+deviceId+'\n'+challengeId;
  await storage.setJSON('device-challenges/'+challengeId,{deviceId,challenge,expires:now+60000});return {challengeId,challenge};
}
export async function restoreDevice(storage,body,origin,now=Date.now()) {
  if(!/^[a-f0-9]{64}$/.test(body.deviceId || '') || !/^[a-f0-9]{64}$/.test(body.challengeId || '') || !/^[a-zA-Z0-9_-]{86}$/.test(body.signature || ''))return null;
  const device=await storage.get('sessions/'+body.deviceId,{type:'json'}),key=await storage.get('device-keys/'+body.deviceId,{type:'json'}),challenge=await storage.get('device-challenges/'+body.challengeId,{type:'json'});
  if(!device || device.role!=='display' || !key?.publicKey || device.expires<=now || !challenge || challenge.expires<=now || challenge.deviceId!==body.deviceId || challenge.challenge!=='AdventuresDisplay device recovery\n'+origin+'\n'+body.deviceId+'\n'+body.challengeId)return null;
  if(!verify('sha256',Buffer.from(challenge.challenge),{key:createPublicKey({key:key.publicKey,format:'jwk'}),dsaEncoding:'ieee-p1363'},Buffer.from(body.signature,'base64url')))return null;
  if(!(await storage.setJSON('used-device-challenges/'+body.challengeId,{expires:challenge.expires},{onlyIfNew:true})).modified)return null;
  await storage.delete('device-challenges/'+body.challengeId);
  return issueSession(storage,'display',device.label,now,{deviceId:body.deviceId,expires:device.expires});
}
