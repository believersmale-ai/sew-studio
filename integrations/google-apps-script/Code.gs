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
  if (p.type === 'daily_digest' &&
      (mode !== 'transactional' || props.getProperty('SEWSINESS_DAILY_DIGEST_ENABLED') !== 'true')) {
    return reply(false, 'digest_not_enabled');
  }
  if (p.type === 'studio_owner_welcome' && mode === 'live') return reply(false, 'template_not_enabled');
  // Pilot blocks real customer delivery even if an application setting is changed by mistake.
  if (mode === 'pilot') {
    var testTo = props.getProperty('SEWSINESS_TEST_RECIPIENT');
    if (!testTo || !mailbox_(testTo) || testTo.toLowerCase() !== p.recipient.toLowerCase() ||
        p.type !== 'integration_test') return reply(false, 'pilot_only');
  } else if (mode === 'recovery' || mode === 'transactional') {
    var isTest = p.type === 'integration_test' &&
      p.recipient.toLowerCase() === String(props.getProperty('SEWSINESS_TEST_RECIPIENT') || '').toLowerCase() &&
      p.title === 'Sewsiness email delivery test' &&
      p.body === 'This is a one-time test of Sewsiness email delivery through Google Apps Script. No customer data or action is involved.';
    if (!isTest && !validRecovery_(p) && !(mode === 'transactional' && validTransactional_(p))) {
      return reply(false, mode === 'recovery' ? 'recovery_only' : 'template_not_enabled');
    }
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

function validRecovery_(p) {
  var parts = p.body.split('\n\n');
  if (parts.length !== 3) return false;
  if (p.type === 'password_reset') {
    return p.title === 'Reset your Sewsiness password' &&
      parts[0] === 'Use this link to choose a new password. It works once and expires in one hour.' &&
      /^https:\/\/www\.sewsiness\.com\/auth\/callback\?next=\/reset-password&code=[A-Za-z0-9_-]{43}$/.test(parts[1]) &&
      parts[2] === 'If you did not ask for this, you can ignore this message.';
  }
  if (p.type === 'platform_studio_recovery') {
    return p.title === 'Choose a new Sewsiness password' &&
      parts[0] === 'Sewsiness support requested a password reset for your Studio account. To continue, open this single-use link within 30 minutes and choose a new password. Your password will not change until you submit the form.' &&
      /^https:\/\/www\.sewsiness\.com\/reset-password\?assisted=1#code=[A-Za-z0-9_-]{43}$/.test(parts[1]) &&
      parts[2] === 'If you did not request help with your account, ignore this email.';
  }
  return false;
}
function validTransactional_(p) {
  var parts = p.body.split('\n\n');
  var textLine = function(s, limit) { return typeof s === 'string' && s.length > 0 && s.length <= limit && !/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(s) && !/https?:\/\//i.test(s); };
  var host = 'https://www.sewsiness.com';
  if (p.type === 'daily_digest') return validDailyDigest_(p, parts);
  if (p.type === 'studio_owner_welcome') {
    var name = p.title.slice('Welcome to Sewsiness, '.length, -1);
    return textLine(name,120) && p.title === 'Welcome to Sewsiness, ' + name + '!' &&
      p.body === p.title+'\n\nYour studio is ready. Use the email and password you chose at registration to sign in. If you forget your password, select Forgot password on the sign-in page.\n\n'+host+'/app\n\nWarm regards,\nOffice of the CEO, Sewsiness';
  }
  if (p.type === 'admin_password_reset') {
    return parts.length === 3 && p.title === 'Reset your Sewsiness administrator password' &&
      parts[0] === 'A password reset was requested for your Sewsiness administrator account. This link expires in 30 minutes:' &&
      /^https:\/\/(?:www\.)?sewsiness\.com\/admin\/reset-password\?token=[a-f0-9]{64}$/.test(parts[1]) &&
      parts[2] === 'If you did not request this, ignore this message.';
  }
  if (p.type === 'freelancer_verification') {
    return parts.length === 4 && p.title === 'Verify your Sewsiness freelancer account' &&
      parts[0].slice(0,3) === 'Hi ' && parts[0].slice(-1) === ',' && textLine(parts[0].slice(3,-1),120) &&
      parts[1] === 'Confirm your email to get your Verified badge and start applying for jobs:' &&
      /^https:\/\/(?:www\.)?sewsiness\.com\/freelancer\/verify\?token=[A-Za-z0-9_-]{43}$/.test(parts[2]) &&
      parts[3] === "This link works once and expires in 24 hours. If you didn't create this account, you can ignore this message.";
  }
  if (p.type === 'academy-sign-in') {
    var code = p.title.slice('Your Sewsiness Academy code: '.length);
    return parts.length === 5 && /^\d{6}$/.test(code) && p.title === 'Your Sewsiness Academy code: '+code &&
      parts[0].slice(0,6) === 'Hello ' && parts[0].slice(-1) === ',' && textLine(parts[0].slice(6,-1),160) &&
      parts[1] === 'Your sign-in code is '+code+'. It works for 15 minutes.' &&
      /^Or open this link on the same device: https:\/\/(?:www\.)?sewsiness\.com\/api\/academy\/auth\/link\?t=[A-Za-z0-9_-]{43}&next=[A-Za-z0-9%_.~!()*'-]{1,1500}$/.test(parts[2]) &&
      parts[3] === 'If you did not ask for this, you can ignore this email.' && parts[4] === 'The Sewsiness team';
  }
  if (p.type === 'customer-verification') {
    return parts.length === 3 && p.title === 'Verify your Sewsiness customer account' &&
      parts[0] === 'Complete your customer registration using this verification code. It expires in 30 minutes.' &&
      /^[A-Za-z0-9_-]{43}$/.test(parts[1]) && parts[2] === 'If you did not request this, ignore this email.';
  }
  if (p.type === 'customer-studio-invitation') {
    return parts.length === 3 && p.title === 'Your Sewsiness studio invitation' &&
      parts[0] === 'Sign in to your verified Sewsiness customer account and enter this studio invitation code within 48 hours.' &&
      /^[A-Za-z0-9_-]{43}$/.test(parts[1]) && parts[2] === 'Only accept invitations from studios you recognise.';
  }
  if (p.type === 'studio_invitation') {
    var match = /^(.*) invited you as (staff|trainer|trainee)\. Sign in with your existing account and open Notification Centre to accept or decline\.$/.exec(parts[0]||'');
    return parts.length === 2 && p.title === 'Sewsiness studio invitation' && !!match &&
      textLine(match[1],160) && /^https:\/\/(?:www\.)?sewsiness\.com\/studio$/.test(parts[1]);
  }
  if (p.type === 'training-registration') {
    var t = p.title.slice('You are signed up: '.length);
    var registeredPrefix = 'You are signed up for "'+t+'" (';
    var when = (parts[1]||'').slice(registeredPrefix.length,-2);
    var join = /^(?:Watch the replay|Join here): (https:\/\/[^\s]+)(?:\n\(You will sign in with a code we email you\. No password needed\.\))?$/.exec(parts[2]||'');
    // Only canonical Sewsiness and known meeting/video provider links; unknown destinations need review.
    var linkOK = join && /^https:\/\/(?:(?:www\.)?sewsiness\.com|meet\.google\.com|(?:[a-z0-9-]+\.)?zoom\.us|(?:www\.)?youtube\.com|youtu\.be|teams\.microsoft\.com|chat\.whatsapp\.com)(?:\/[^\s]*)?$/.test(join[1]);
    return parts.length === 4 && textLine(t,150) && p.title === 'You are signed up: '+t &&
      (parts[0]||'').slice(0,6) === 'Hello ' && parts[0].slice(-1) === ',' && textLine(parts[0].slice(6,-1),120) &&
      parts[1] === registeredPrefix+when+').' && textLine(when,150) &&
      (parts[2] === 'We will send the joining link before the session starts.' || !!linkOK) &&
      parts[3] === 'See you there,\nThe Sewsiness team';
  }
  return false;
}

function validDailyDigest_(p, parts) {
  var hasOptOut = parts.length === 7 && parts[5] === 'To stop daily reminder emails, open Studio Settings → Operations → Daily reminder email and turn it off.';
  if ((!hasOptOut && parts.length !== 6) || p.title !== 'Sewsiness: Your studio needs attention today' ||
      ['Good morning,', 'Good afternoon,', 'Good evening,', 'Hello,'].indexOf(parts[0]) < 0 || parts[1] !== 'Here is what needs your attention in Sewsiness today:' ||
      parts[3] !== 'Open your Dashboard for details:' || parts[4] !== 'https://www.sewsiness.com/app' ||
      parts[hasOptOut ? 6 : 5] !== 'Warm regards,\nOffice of the CEO, Sewsiness') return false;
  var labels = ['Overdue orders', 'Orders due within 7 days', "Today's fittings", 'Overdue tasks'];
  var lines = parts[2].split('\n');
  if (lines.length < 1 || lines.length > 4) return false;
  var last = -1;
  return lines.every(function(line) {
    var index = labels.indexOf(line.slice(0, line.lastIndexOf(': ')));
    if (index <= last || !/^[1-9][0-9]{0,9}$/.test(line.slice(line.lastIndexOf(': ') + 2))) return false;
    last = index;
    return true;
  });
}
