import type { Env } from '../env.ts';
import { HttpError, isValidEmail, jsonResponse, normalizeText } from '../http.ts';

/** Dashboard can enable only a time-limited consenting test inbox, never live
 * sending. Missing, expired or malformed test settings fail closed. */
const KEY='controlled_reply_test';
const MAX_TEST_MS=2*60*60*1000;
export type ReplyTestConfig={mode:'off'|'test',email?:string,expiresAt?:number};
export async function readReplyTest(env:Env):Promise<ReplyTestConfig|null>{
  const row=await env.DB.prepare('SELECT value FROM config WHERE key=?1').bind(KEY).first<{value:string}>();
  if(!row)return null;
  try{
    const c=JSON.parse(row.value) as ReplyTestConfig;
    if(c.mode==='off')return {mode:'off'};
    if(c.mode==='test'&&c.email&&isValidEmail(c.email)&&Number.isFinite(c.expiresAt)&&c.expiresAt!>Date.now()) return c;
  }catch{}
  return {mode:'off'};
}
export async function effectiveReplyEnv(env:Env):Promise<Env>{
  const test=await readReplyTest(env);
  if(!test)return env;
  return {...env,AUTO_REPLY_MODE:test.mode,AUTO_REPLY_TEST_RECIPIENT:test.email};
}
export async function handleReplyTestGet(env:Env):Promise<Response>{
  const test=await readReplyTest(env);
  return jsonResponse({ok:true,mode:test?.mode??env.AUTO_REPLY_MODE??'off',
    testEmail:test?.email??(env.AUTO_REPLY_MODE==='test'?env.AUTO_REPLY_TEST_RECIPIENT:null),
    expiresAt:test?.expiresAt??null,dryRun:env.DRY_RUN!=='false'});
}
export async function handleReplyTestPost(env:Env,body:Record<string,unknown>):Promise<Response>{
  let config:ReplyTestConfig;
  if(body.mode==='off') config={mode:'off'};
  else if(body.mode==='test'){
    const email=normalizeText(body.email,180).toLowerCase();
    if(!isValidEmail(email)||email===env.FROM_EMAIL?.toLowerCase()||
        body.authorize!==true||normalizeText(body.confirmEmail,180).toLowerCase()!==email) {
      throw new HttpError(400,'Confirm the exact consenting test email before enabling the rehearsal.');
    }
    if(env.DRY_RUN!=='false')throw new HttpError(409,'Deployed sending is in dry-run mode; a real inbox rehearsal cannot start.');
    config={mode:'test',email,expiresAt:Date.now()+MAX_TEST_MS};
  }else throw new HttpError(400,'Only off or single-inbox test mode is available from this control.');
  await env.DB.prepare("INSERT INTO config(key,value,updated_at) VALUES(?1,?2,datetime('now')) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=datetime('now')")
    .bind(KEY,JSON.stringify(config)).run();
  return handleReplyTestGet(env);
}
