// Paste into an owner-controlled Apps Script project; configure Script Properties.
function doPost(e) {
  var reply = function(ok, code) {
    return ContentService.createTextOutput(JSON.stringify({ok: ok, code: code}))
      .setMimeType(ContentService.MimeType.JSON);
  };
  var data = e && e.postData && e.postData.contents;
  if (typeof data !== 'string' || data.length > 32000) return reply(false, 'bad_request');
  var p;
  try { p = JSON.parse(data); } catch (_) { return reply(false, 'bad_request'); }
  if (!p || typeof p !== 'object' || Array.isArray(p)) return reply(false, 'bad_request');
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('SEWSINESS_SECRET');
  if (!key || key.length < 32 || !sameSecret_(key, p.secret)) return reply(false, 'unauthorized');
  if (p.channel !== 'email') return reply(false, 'unsupported_channel');
  if (typeof p.recipient !== 'string' || !mailbox_(p.recipient) ||
      typeof p.title !== 'string' || !p.title.trim() || p.title.length > 180 || /[\r\n]/.test(p.title) ||
      typeof p.body !== 'string' || !p.body.trim() || p.body.length > 12000) return reply(false, 'bad_message');

  var mode = props.getProperty('SEWSINESS_MODE') || 'pilot';
  // Pilot blocks real customer delivery even if an application setting is changed by mistake.
  if (mode === 'pilot') {
    var testTo = props.getProperty('SEWSINESS_TEST_RECIPIENT');
    if (!testTo || !mailbox_(testTo) || testTo.toLowerCase() !== p.recipient.toLowerCase() ||
        p.type !== 'integration_test') return reply(false, 'pilot_only');
  } else if (mode !== 'live') {
    return reply(false, 'not_enabled');
  }
  try {
    if (MailApp.getRemainingDailyQuota() < 1) return reply(false, 'quota_exhausted');
    var from = props.getProperty('SEWSINESS_FROM') || 'sewsinessapp@gmail.com';
    if (from !== 'sewsinessapp@gmail.com' && from !== 'hello@sewsiness.com') return reply(false, 'sender_unverified');
    var current = String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
    if (current === from) {
      MailApp.sendEmail({to: p.recipient, subject: p.title, body: p.body, name: 'Sewsiness', replyTo: 'hello@sewsiness.com'});
    } else {
      // Gmail only accepts a verified Send mail as alias. Never fall back
      // to the deployment account or substitute a Reply-To header.
      var alias = GmailApp.getAliases().filter(function(v) { return v.toLowerCase() === from; })[0];
      if (!alias) return reply(false, 'sender_unverified');
      GmailApp.sendEmail(p.recipient, p.title, p.body, { name: 'Sewsiness', from: alias, replyTo: 'hello@sewsiness.com' });
    }
    return reply(true, 'accepted');
  } catch (_) {
    return reply(false, 'send_unconfirmed');
  }
}
function mailbox_(v) {
  return v.length <= 254 && /^[^\s<>,;@]+@[^\s<>,;@]+\.[^\s<>,;@]+$/.test(v);
}
function sameSecret_(a, b) {
  if (typeof b !== 'string' || b.length !== a.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
