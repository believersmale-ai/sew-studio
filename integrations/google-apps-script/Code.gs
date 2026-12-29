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
  if (p.type === 'studio_registration_verification' && (mode !== 'transactional' || props.getProperty('SEWSINESS_STUDIO_REGISTRATION_ENABLED') !== 'true')) return reply(false, 'registration_not_enabled');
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
    // Render only server-controlled HTML from the already-validated text.
    // Never trust a request's htmlBody or image/markup input.
    var html = brandedEmail_(p);
    if (current === from) {
      MailApp.sendEmail({to: p.recipient, subject: p.title, body: p.body, htmlBody: html, name: 'Sewsiness', replyTo: 'hello@sewsiness.com'});
    } else {
      // Gmail only accepts a verified Send mail as alias. Never fall back
      // to the deployment account or substitute a Reply-To header.
      var alias = GmailApp.getAliases().filter(function(v) { return v.toLowerCase() === from; })[0];
      if (!alias) return reply(false, 'sender_unverified');
      GmailApp.sendEmail(p.recipient, p.title, p.body, { htmlBody: html, name: 'Sewsiness', from: alias, replyTo: 'hello@sewsiness.com' });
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
  if (p.type === 'studio_registration_verification') {
    return parts.length === 3 && p.title === 'Confirm your Sewsiness studio email' &&
      parts[0] === 'Confirm your studio email to finish registering. This link works once and expires in 24 hours. You will sign in with the password you chose.' &&
      /^https:\/\/www\.sewsiness\.com\/studio\/confirm\?token=[A-Za-z0-9_-]{43}$/.test(parts[1]) &&
      parts[2] === 'If you did not create this account, ignore this message.';
  }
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

// Validate the optional display names independently, preserving legacy emails.
function validDigestIdentity_(label, limit) {
  return typeof label === 'string' && label.length > 0 && label.length <= limit && label === label.trim() &&
    /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} .,'’&()_-]*$/u.test(label) &&
    !/\b(?:www\.|[a-z0-9-]+\.[a-z]{2,}\b)/i.test(label);
}
function validDailyDigest_(p, parts) {
  var greeting = /^(Good morning|Good afternoon|Good evening|Hello),(?: (.+),)?$/.exec(parts[0] || '');
  var intro = 'Here is what needs your attention in Sewsiness today:';
  var studio = /^Studio: (.+)\nHere is what needs your attention in Sewsiness today:$/.exec(parts[1] || '');
  if (!greeting || (greeting[2] && !validDigestIdentity_(greeting[2],80)) ||
      (parts[1] !== intro && (!studio || !validDigestIdentity_(studio[1],120)))) return false;
  var hasOptOut = parts.length === 7 && parts[5] === 'To stop daily reminder emails, open Studio Settings → Operations → Daily reminder email and turn it off.';
  if ((!hasOptOut && parts.length !== 6) || p.title !== 'Sewsiness: Your studio needs attention today' ||
      parts[3] !== 'Open your Dashboard for details:' || parts[4] !== 'https://www.sewsiness.com/app' ||
      parts[hasOptOut ? 6 : 5] !== 'Warm regards,\nOffice of the CEO, Sewsiness') return false;
  var labels = ['Overdue orders', 'Orders due within 7 days', "Today's fittings", 'Overdue tasks'];
  var lines = parts[2].split('\n');
  if (lines.length < 1 || lines.length > 28) return false;
  // Older count-only clients remain valid. Detailed rows contain no free text
  // and only same-site, identifier-only links. Never accept arbitrary URLs.
  var patterns = [
    /^- Order #([a-f0-9]{8}): overdue by [1-9][0-9]{0,8} days? \(due [0-9]{4}-[0-9]{2}-[0-9]{2}\)$/,
    /^- Order #([a-f0-9]{8}): (?:due today|due tomorrow|due in [2-7] days) \([0-9]{4}-[0-9]{2}-[0-9]{2}\)$/,
    /^- Fitting #([a-f0-9]{8})(?: \(order #[a-f0-9]{8}\))?: [0-9]{4}-[0-9]{2}-[0-9]{2}(?: at (?:[01][0-9]|2[0-3]):[0-5][0-9] GMT|, time not specified \(GMT\))$/,
    /^- Task #([a-f0-9]{8})(?: \(order #[a-f0-9]{8}\))?: overdue by [1-9][0-9]{0,8} days? \(due [0-9]{4}-[0-9]{2}-[0-9]{2}\)$/
  ];
  var link = /^https:\/\/www\.sewsiness\.com\/app#attention=(order|fitting|task):([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}):([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/;
  var kinds = ['order', 'order', 'fitting', 'task'];
  var last = -1, i = 0, shop = null, seen = {};
  while (i < lines.length) {
    var heading = lines[i++];
    var cut = heading.lastIndexOf(': ');
    var index = labels.indexOf(heading.slice(0, cut));
    var count = heading.slice(cut + 2);
    if (index <= last || !/^[1-9][0-9]{0,9}$/.test(count)) return false;
    last = index;
    var n = 0;
    while (i < lines.length && lines[i].indexOf('- ') === 0) {
      var fields = lines[i++].split(' | ');
      if (fields.length !== 2 || ++n > 5) return false;
      var row = patterns[index].exec(fields[0]), target = link.exec(fields[1]);
      if (!row || !target || target[1] !== kinds[index] || target[3].slice(0,8) !== row[1] ||
          (shop && shop !== target[2]) || seen[target[1]+':'+target[3]]) return false;
      shop = target[2]; seen[target[1]+':'+target[3]] = true;
    }
    if (n > 0) {
      if (n !== Math.min(Number(count),5)) return false;
      if (Number(count) > n && lines[i++] !== 'And '+(Number(count)-n)+' more in your Dashboard.') return false;
    }
  }
  return true;
}

function escapeEmail_(value) {
  return String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
function brandedEmail_(p) {
  var host = 'https://www.sewsiness.com';
  var label = {
    password_reset:'Reset password', platform_studio_recovery:'Choose new password',
    admin_password_reset:'Reset password', studio_owner_welcome:'Open your studio', studio_registration_verification:'Confirm studio email',
    studio_invitation:'Open your studio', 'academy-sign-in':'Open learning portal',
    freelancer_verification:'Verify account', 'training-registration':'Open training',
    daily_digest:'Open Dashboard'
  }[p.type] || 'Open secure link';
  var section = ({
    password_reset:'ACCOUNT SECURITY', platform_studio_recovery:'ACCOUNT SECURITY',
    admin_password_reset:'ACCOUNT SECURITY', studio_owner_welcome:'STUDIO ACCOUNT', studio_registration_verification:'STUDIO ACCOUNT',
    studio_invitation:'STUDIO TEAM', 'academy-sign-in':'ACADEMY',
    'training-registration':'ACADEMY', freelancer_verification:'FREELANCER ACCOUNT',
    'customer-verification':'CUSTOMER ACCOUNT', 'customer-studio-invitation':'CUSTOMER ACCOUNT',
    daily_digest:'STUDIO OPERATIONS'
  })[p.type] || 'OFFICIAL EMAIL';
  var heading = p.type === 'daily_digest' ? 'Your studio needs attention today' :
    p.type === 'academy-sign-in' ? 'Your Academy sign-in code' : p.title;
  var linkSafe = function(u) {
    return /^https:\/\/(?:www\.)?sewsiness\.com(?:\/[^\s<>"']*)?$/.test(u) ||
      (p.type === 'training-registration' && /^https:\/\/(?:meet\.google\.com|(?:[a-z0-9-]+\.)?zoom\.us|(?:www\.)?youtube\.com|youtu\.be|teams\.microsoft\.com|chat\.whatsapp\.com)(?:\/[^\s<>"']*)?$/.test(u));
  };
  var button = function(url,text) {
    return '<a href="'+escapeEmail_(url)+'" style="display:inline-block;background:#800020;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;padding:12px 18px;border-radius:5px;line-height:20px">'+escapeEmail_(text)+'</a>';
  };
  var selectableCode = function(code, shortCode) {
    return '<code style="display:inline-block;font-family:Consolas,Monaco,monospace;font-weight:700;user-select:all;-webkit-user-select:all;'+
      (shortCode?'font-size:28px;letter-spacing:3px':'font-size:15px;word-break:break-all;overflow-wrap:anywhere')+
      ';color:#391019">'+escapeEmail_(code)+'</code><br><span style="font-size:12px;color:#765d63">Select the code to copy it (press and hold on mobile).</span>';
  };
  var lineHtml = function(line) {
    if (p.type === 'daily_digest') {
      if (/^(Overdue orders|Orders due within 7 days|Today's fittings|Overdue tasks): [1-9][0-9]*$/.test(line)) {
        return '<div style="margin:12px 0 2px;border-top:1px solid #e9e0df;padding-top:9px;font-size:13px;font-weight:700;color:#800020">'+escapeEmail_(line)+'</div>';
      }
      var row = /^(.*?) \| (https:\/\/[^\s]+)$/.exec(line);
      if (row && linkSafe(row[2])) {
        return '<div style="margin:0;padding:7px 0 9px;line-height:1.45;font-size:14px;color:#402a2e">'+escapeEmail_(row[1].replace(/^- /,''))+'<br><a href="'+escapeEmail_(row[2])+'" style="color:#800020;font-size:13px;font-weight:700;text-decoration:underline">View record</a></div>';
      }
    }
    if (linkSafe(line)) return '<div style="margin:8px 0 12px">'+button(line,label)+'</div>';
    var academyLink = /^Or open this link on the same device: (https:\/\/[^\s]+)$/.exec(line);
    if (p.type === 'academy-sign-in' && academyLink && linkSafe(academyLink[1])) return '<div style="margin:8px 0 12px"><p>Or open this link on the same device:</p>'+button(academyLink[1],label)+'</div>';
    if (/^Your sign-in code is [0-9]{6}\. It works for 15 minutes\.$/.test(line)) {
      var code = /[0-9]{6}/.exec(line)[0];
      return '<div style="padding:12px 15px;background:#faf7f3;border-left:3px solid #bf974d;text-align:left;color:#391019">'+selectableCode(code,true)+'<br><span style="font-size:13px">Your sign-in code works for 15 minutes.</span></div>';
    }
    if ((p.type === 'customer-verification' || p.type === 'customer-studio-invitation') && /^[A-Za-z0-9_-]{43}$/.test(line)) {
      return '<div style="padding:10px 12px;background:#faf7f3;border-left:3px solid #bf974d">'+selectableCode(line,false)+'</div>';
    }
    return line.split(/(https:\/\/[^\s<>"']+)/g).map(function(piece,i) {
      return i%2 && linkSafe(piece) ? '<a href="'+escapeEmail_(piece)+'" style="color:#800020;word-break:break-all;text-decoration:underline">'+escapeEmail_(piece)+'</a>' : escapeEmail_(piece);
    }).join('');
  };
  var content = p.body.split('\n\n').filter(function(part,index) { return index !== 0 || part !== p.title; }).map(function(part) {
    var detailBlock = p.type === 'daily_digest' && /^(Overdue orders|Orders due within 7 days|Today's fittings|Overdue tasks): [1-9]/.test(part);
    return '<div style="margin:0 0 11px;line-height:1.55;font-size:15px;color:#3f2027">'+part.split('\n').map(lineHtml).join(detailBlock ? '' : '<br>')+'</div>';
  }).join('');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escapeEmail_(p.title)+'</title></head>'+
    '<body style="margin:0;background:#f6f3f1;padding:12px 6px;color:#3f2027;font-family:Arial,Helvetica,sans-serif">'+
    '<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:540px;margin:0 auto;background:#fff;border:1px solid #e8dce0;border-radius:5px;overflow:hidden"><tr><td style="height:3px;background:#bd9650"></td></tr>'+
    '<tr><td style="padding:12px 20px;border-bottom:1px solid #e9e0df"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="vertical-align:middle;width:125px"><img src="'+host+'/brand/sewsiness-wordmark.png" alt="Sewsiness" width="122" style="display:block;width:122px;max-width:100%;height:auto"></td><td align="right" style="vertical-align:middle;color:#800020;font-size:10px;font-weight:700;letter-spacing:1px;padding-left:8px">'+section+'</td></tr></table></td></tr>'+
    '<tr><td style="padding:19px 20px 8px"><h1 style="font-family:Georgia,Times,serif;margin:0 0 13px;font-size:23px;font-weight:700;line-height:1.25;color:#391019">'+escapeEmail_(heading)+'</h1>'+content+'</td></tr>'+
    '<tr><td style="border-top:1px solid #e9e0df;padding:12px 20px;color:#765d63;font-size:11px;line-height:1.55"><strong style="color:#800020">Sewsiness</strong> · Design · Manage · Grow<br>Official communication · <a href="'+host+'/" style="color:#800020;text-decoration:underline">sewsiness.com</a></td></tr></table></body></html>';
}
