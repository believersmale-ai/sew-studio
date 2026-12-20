const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const test = require('node:test');
const code = fs.readFileSync('integrations/google-apps-script/Code.gs', 'utf8');

test('pilot sends one fixed-scope test and rejects non-test, invalid and quota-limited messages', () => {
  const messages = [];
  const values = { SEWSINESS_SECRET:'fixture-secret-not-valid-in-production', SEWSINESS_TEST_RECIPIENT:'owner@example.invalid' };
  let quota = 1;
  const sandbox = vm.createContext({
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>values[k]})},
    ContentService:{MimeType:{JSON:'application/json'},createTextOutput:t=>({setMimeType:()=>JSON.parse(t)})},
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
  quota=0;
  assert.equal(post({}).code,'quota_exhausted');
  assert.equal(messages.length,1);
});
