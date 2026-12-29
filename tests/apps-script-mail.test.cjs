const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const test = require('node:test');
const code = fs.readFileSync('integrations/google-apps-script/Code.gs', 'utf8');

test('pilot sends one fixed-scope test and rejects non-test, invalid and quota-limited messages', () => {
  const messages = [];
  const values = { SEWSINESS_SECRET:'fixture-secret-not-valid-in-production', SEWSINESS_TEST_RECIPIENT:'owner@example.invalid' };
  let quota = 1;
  let effective = "sewsinessapp@gmail.com";
  let aliases = [];
  const sandbox = vm.createContext({
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>values[k]})},
    ContentService:{MimeType:{JSON:'application/json'},createTextOutput:t=>({setMimeType:()=>JSON.parse(t)})},
    Session:{getEffectiveUser:()=>({getEmail:()=>effective})},
    GmailApp:{getAliases:()=>aliases,sendEmail:(to,subject,body,opts)=>messages.push({to,subject,body,...opts})},
    MailApp:{getRemainingDailyQuota:()=>quota,sendEmail:m=>messages.push(m)},
  });
  vm.runInContext(code,sandbox);
  const payload = { secret:values.SEWSINESS_SECRET, channel:'email', recipient:'owner@example.invalid', title:'Sewsiness email delivery test', body:'Synthetic test', type:'integration_test' };
  const post=overrides=>sandbox.doPost({postData:{contents:JSON.stringify({...payload,...overrides})}});
  assert.equal(post({secret:'wrong'}).code,'unauthorized');
  assert.equal(post({recipient:'customer@example.invalid'}).code,'pilot_only');
  assert.equal(post({type:'status_change'}).code,'pilot_only');
  assert.equal(post({channel:'sms'}).code,'unsupported_channel');
  assert.equal(post({recipient:'a@example.invalid,b@example.invalid'}).code,'bad_message');
  assert.equal(post({title:'Hello\nBcc: x@example.invalid'}).code,'bad_message');
  assert.equal(post({}).code,'accepted');
  assert.equal(messages.length,1);
  assert.equal(messages[0].name,'Sewsiness');
  assert.match(messages[0].htmlBody,/https:\/\/www.sewsiness.com\/brand\/sewsiness-wordmark.png/);
  assert.match(messages[0].htmlBody,/Synthetic test/);
  assert.doesNotMatch(messages[0].htmlBody,/<script>/);
  assert.equal(messages[0].replyTo,"hello@sewsiness.com");
  values.SEWSINESS_FROM="hello@sewsiness.com";
  effective="owner@example.invalid";
  assert.equal(post({}).code,"sender_unverified");
  assert.equal(messages.length,1);
  aliases=["hello@sewsiness.com"];
  assert.equal(post({}).code,"accepted");
  assert.equal(messages[1].from,"hello@sewsiness.com");
  quota=0;
  assert.equal(post({}).code,'quota_exhausted');
  assert.equal(messages.length,2);
});

test('verification codes use selectable contiguous text and keep the original plain text', () => {
  const out = [];
  const values = {SEWSINESS_SECRET:'fixture-secret-not-valid-in-production', SEWSINESS_MODE:'transactional'};
  const sandbox = vm.createContext({
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>values[k]})},
    ContentService:{MimeType:{JSON:'application/json'},createTextOutput:t=>({setMimeType:()=>JSON.parse(t)})},
    Session:{getEffectiveUser:()=>({getEmail:()=>'sewsinessapp@gmail.com'})},
    MailApp:{getRemainingDailyQuota:()=>1,sendEmail:m=>out.push(m)},
  });
  vm.runInContext(code,sandbox);
  const post=payload=>sandbox.doPost({postData:{contents:JSON.stringify({secret:values.SEWSINESS_SECRET,channel:'email',recipient:'owner@example.invalid',...payload})}});
  const otp={type:'academy-sign-in',title:'Your Sewsiness Academy code: 012345',body:"Hello Learner,\n\nYour sign-in code is 012345. It works for 15 minutes.\n\nOr open this link on the same device: https://www.sewsiness.com/api/academy/auth/link?t="+'x'.repeat(43)+"&next=%2Facademy\n\nIf you did not ask for this, you can ignore this email.\n\nThe Sewsiness team"};
  assert.equal(post(otp).code,'accepted');
  assert.equal(out[0].body,otp.body);
  assert.match(out[0].htmlBody,/<code[^>]+>012345<\/code>/);
  assert.match(out[0].htmlBody,/press and hold on mobile/);
  assert.doesNotMatch(out[0].htmlBody,/<script|onclick=|javascript:/i);
  const verification={type:'customer-verification',title:'Verify your Sewsiness customer account',body:'Complete your customer registration using this verification code. It expires in 30 minutes.\n\n'+'z'.repeat(43)+'\n\nIf you did not request this, ignore this email.'};
  assert.equal(post(verification).code,'accepted');
  assert.equal(out[1].body,verification.body);
  assert.match(out[1].htmlBody,new RegExp('<code[^>]+>'+ 'z'.repeat(43)+'</code>'));
});
