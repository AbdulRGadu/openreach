import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { registerHooks } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && !/\.(ts|js|json|sql)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.endsWith('.sql') || url.endsWith('/covera.json')) {
      const text = readFileSync(new URL(url),'utf8');
      return {format:'module',shortCircuit:true,source:'export default '+(url.endsWith('.sql')?JSON.stringify(text):text)};
    }
    return next(url,context);
  }
});
const {handleReplyIngest,handleReplyPost,handleRepliesList}=await import('../src/replies.ts');
const {explicitInterest,alternateContacts,autoReplyGate}=await import('../src/services/controlledReply.ts');
const {parseZohoJson,verifiedReplyHeaders}=await import('../src/zoho.ts');
const sender='owner@prospect.example', mailbox='team@covera.example';
const subject='New staffing enquiries', parent='original@covera.example', incoming='inbound@prospect.example';
const id='1799999999999999999', folder='1899999999999999999';
function fixture(){
  const sql=new DatabaseSync(':memory:');
  for(const f of readdirSync('migrations').filter(f=>f.endsWith('.sql')).sort()) sql.exec(readFileSync('migrations/'+f,'utf8'));
  const DB={prepare(query) {
    const s=sql.prepare(query);let args=[];
    return {bind(...values){args=query.includes('?1')?[Object.fromEntries(values.map((v,i)=>['?'+(i+1),v]))]:values;return this;},
      async first(){return s.get(...args)||null;},async all(){return {results:s.all(...args)};},async run(){return {meta:s.run(...args)};}};
  },async batch(rows){return Promise.all(rows.map(r=>r.run()));}};
  sql.prepare("INSERT INTO workspace_profile(id,business_name) VALUES('default','Covera Tech Limited')").run();
  sql.prepare("INSERT INTO leads(id,email,domain,company,industry,status,first_name) VALUES('lead',?,?,'Fictional Recruiting','Recruitment','sent','Ada')").run(sender,'prospect.example');
  sql.prepare("INSERT INTO messages(id,lead_id,direction,status,from_email,to_email,subject,body,zoho_message_id,sent_at) VALUES('original','lead','outbound','sent',?,?,?,?,?,datetime('now'))")
    .run(mailbox,sender,subject,'This system finds potential customers and emails them. Just reply “yes” and I’ll send it over.','<'+parent+'>');
  const env={DB,FROM_EMAIL:mailbox,OUTREACH_CC_EMAIL:'',REPLY_BASED_OPT_OUT_ENABLED:'true',AUTO_REPLY_MODE:'test',AUTO_REPLY_TEST_RECIPIENT:sender,
    DRY_RUN:'false',N8N_WEBHOOK_SECRET:'test-only',ZOHO_MAIL_BASE:'https://mail.example',ZOHO_ACCOUNTS_BASE:'https://accounts.example',
    ZOHO_ACCOUNT_ID:'123',ZOHO_CLIENT_ID:'mock',ZOHO_CLIENT_SECRET:'mock',ZOHO_REFRESH_TOKEN:'mock',AVAILABLE_AI_MODELS:'mock',DEFAULT_AI_MODEL:'mock',
    CF_AI_TOKEN:'mock',CF_ACCOUNT_ID:'mock',AI_GATEWAY_ID:'mock',PUBLIC_BASE_URL:'https://demo.example',UNSUB_SECRET:'fixture'};
  const payload={from_email:sender,subject:'Re: '+subject,body:'Yes',message_id:'<'+incoming+'>',in_reply_to:'<'+parent+'>'};
  const post=(p=payload)=>handleReplyIngest(new Request('https://demo.example/replies/ingest',{method:'POST',headers:{'x-n8n-webhook-secret':'test-only'},body:JSON.stringify(p)}),env);
  const headers=(extra='')=>`From: Ada <${sender}>\r\nTo: ${mailbox}\r\nMessage-ID: <${incoming}>\r\nIn-Reply-To: <${parent}>\r\n${extra}`;
  return {sql,env,payload,post,headers};
}
for(const scenario of ['yes','duplicate','dry run','disabled','outside allowlist','unmatched parent','alternate sender','spoofed provider','different Reply-To','auto-submitted','provider denied','unknown delivery','already suppressed','quoted only','manual API','OOO two alternatives','opt-out','live DMARC absent','live DMARC pass','native parent ID','native parent mismatch','prior conversation']){
  test('reply ingress: '+scenario,async t=>{
    const f=fixture();t.after(()=>f.sql.close());let sent=0;let body:any;
    t.mock.method(globalThis,'fetch',async (url,init)=>{
      const address=String(url);
      if(address.endsWith('/oauth/v2/token')) return Response.json({access_token:'mock-reply-token',expires_in:3600});
      if(address.includes('/originalmessage')) return Response.json({data:{content:'From: '+mailbox+'\r\nTo: '+sender+'\r\nMessage-ID: <'+(scenario==='native parent mismatch'?'other@covera.example':parent)+'>\r\n\r\nOriginal email'}});
      if(address.includes('/messages/search?')) {
        if(scenario==='provider denied')return new Response('denied',{status:403});
        return new Response('{"data":[{"messageId":'+id+',"folderId":'+folder+',"fromAddress":"'+sender+'"}]}');
      }
      if(address.includes('/header?raw=true')){
        assert.match(address,new RegExp(id));
        const raw=f.headers(scenario==='different Reply-To'?'Reply-To: stranger@other.example':scenario==='auto-submitted'?'Auto-Submitted: auto-replied':scenario==='live DMARC pass'?'Authentication-Results: mx.zoho.com; dmarc=pass header.from=prospect.example':'');
        return Response.json({data:{headerContent:scenario==='spoofed provider'?raw.replace(incoming,'other@prospect.example'):raw}});
      }
      if(address.endsWith('/messages/'+id)&&init?.method==='POST'){
        sent++;body=JSON.parse(String(init.body));
        if(scenario==='unknown delivery')throw Error('connection timeout');
        return new Response('{"data":{"messageId":1799999999999999998}}');
      }
      // Non-deterministic AI classification is unavailable; ambiguous replies stay in review.
      throw Error('Unexpected provider call');
    });
    let p={...f.payload};
    if(scenario==='native parent ID'||scenario==='native parent mismatch')f.sql.prepare("UPDATE messages SET zoho_message_id=? WHERE id='original'").run(id);
    if(scenario==='prior conversation')f.sql.exec("INSERT INTO messages(id,lead_id,direction,status,created_at) VALUES('old','lead','inbound','received','2020-01-01 00:00:00')");
    if(scenario==='dry run')f.env.DRY_RUN='true';
    if(scenario==='disabled')f.env.AUTO_REPLY_MODE='off';
    if(scenario==='outside allowlist')f.env.AUTO_REPLY_TEST_RECIPIENT='nobody@prospect.example';
    if(scenario==='unmatched parent')p.in_reply_to='<different@covera.example>';
    if(scenario==='alternate sender')p.from_email='someone@prospect.example';
    if(scenario==='already suppressed')f.sql.exec("INSERT INTO suppression(id,kind,value,reason) VALUES('s','domain','prospect.example','manual')");
    if(scenario==='quoted only')p.body='> Yes';
    if(scenario==='OOO two alternatives'){p.subject='Automatic reply: '+subject;p.body='I am away until January 4. Please contact a@prospect.example or b@prospect.example.\nOn Dec 30 wrote:\n> contact x@prospect.example';}
    if(scenario==='opt-out')p.body='Stop';
    if(scenario.startsWith('live DMARC'))f.env.AUTO_REPLY_MODE='live';
    const result=await (scenario==='manual API'?handleReplyPost(p,f.env):f.post(p));assert.equal(result.status,200);
    const data=await result.json();
    if(['yes','duplicate','live DMARC pass','native parent ID','prior conversation'].includes(scenario)){
      assert.equal(data.automatic_reply.state,'sent');assert.equal(sent,1);
      assert.equal(body.toAddress,sender);assert.equal(body.action,'reply');assert.equal(body.ccAddress,undefined);
      assert.match(body.content,/Alex/);assert.match(body.content,/Fictional Recruiting/);assert.match(body.content,/employers/);
      assert.equal(f.sql.prepare("SELECT state FROM reply_dispatches").get().state,'sent');
      const repeat=await f.post(p);assert.equal((await repeat.json()).duplicate,true);assert.equal(sent,1);
      const newer=await f.post({...p,message_id:'<second@prospect.example>'});assert.equal(newer.status,200);assert.equal(sent,1);
      const list=await (await handleRepliesList(new URL('https://demo.example/api/replies'),f.env)).json();
      assert.ok(list.replies.some(r=>r.auto_reply_state==='sent'));
    }else if(scenario==='unknown delivery'){
      assert.equal(sent,1);assert.equal(data.automatic_reply.state,'unknown');
      await f.post(p);assert.equal(sent,1);
      assert.equal(f.sql.prepare("SELECT state FROM reply_dispatches").get().state,'unknown');
    }else {
      assert.equal(sent,0,JSON.stringify(data));
      assert.notEqual(data.automatic_reply.state,'sent');
      if(scenario==='OOO two alternatives'){
        assert.equal(data.classification,'out_of_office');assert.equal(data.isPositive,false);
        assert.deepEqual(data.alternate_contacts,['a@prospect.example','b@prospect.example']);
        assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM leads').get().n,1);
      }
      if(scenario==='opt-out')assert.equal(f.sql.prepare("SELECT status FROM leads").get().status,'suppressed');
      if(scenario==='alternate sender')assert.equal(f.sql.prepare("SELECT status FROM leads").get().status,'sent');
    }
  });
}
test('strict affirmative language rejects requests, quoted content, and negotiation',()=>{
  for (const s of ['Yes','yes please','Yes, send it over','Sure, please send the details']) assert.ok(explicitInterest(s),s);
  for (const s of ['Yes, but not now','yes what is the price?','No','yes please unsubscribe','> Yes','Please contact a@other.example','Yes\nAlso arrange a call']) assert.equal(explicitInterest(s),false,s);
});
test('Zoho IDs preserve all decimal digits',()=>assert.equal(parseZohoJson('{"messageId":'+id+'}').messageId,id));
test('admin test mode is explicit, expires and cannot enable live',async()=>{
  const f=fixture();try{
    const {handleReplyTestPost,effectiveReplyEnv}=await import('../src/services/replyTestSettings.ts');
    f.env.AUTO_REPLY_MODE='off';
    await assert.rejects(()=>handleReplyTestPost(f.env,{mode:'live',authorize:true}),/Only off or single-inbox/);
    await assert.rejects(()=>handleReplyTestPost(f.env,{mode:'test',email:sender,confirmEmail:'incorrect@prospect.example',authorize:true}),/Confirm the exact/);
    const result=await handleReplyTestPost(f.env,{mode:'test',email:sender,confirmEmail:sender,authorize:true});
    assert.equal((await result.json()).mode,'test');
    assert.equal((await effectiveReplyEnv(f.env)).AUTO_REPLY_TEST_RECIPIENT,sender);
    f.sql.prepare("UPDATE config SET value=? WHERE key='controlled_reply_test'").run(JSON.stringify({mode:'test',email:sender,expiresAt:Date.now()-100}));
    assert.equal((await effectiveReplyEnv(f.env)).AUTO_REPLY_MODE,'off');
    await handleReplyTestPost(f.env,{mode:'off'});assert.equal((await effectiveReplyEnv(f.env)).AUTO_REPLY_MODE,'off');
  }finally{f.sql.close();}
});
