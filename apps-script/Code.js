/**
 * תקציב אישי: קליטת תשלומים מ-Gmail וסיכום שבועי.
 * רץ בחשבון Google שלך בלבד (script.google.com). אחרי ההדבקה: לבחור בפונקציה setup וללחוץ "הפעלה" פעם אחת.
 */
const TOKEN = '__TOKEN__';
const API = 'https://luaskkbuajonbzsbjatg.supabase.co/rest/v1/rpc/';
const KEY = 'sb_publishable_8jqnW0cAdhWWFha-ek5QLw_gI4dovE-';
const APP_URL = 'https://taktziv-ishi.vercel.app';
const LABEL = 'תקציב-נקלט';
const QUERY =
  'newer_than:3d -label:' + LABEL + ' -category:promotions -category:social ' +
  '("סכום כולל" OR "לתשלום" OR "סכום תשלום" OR "סה״כ" OR Total OR "שולם")';

/** Run once: creates the schedules and checks mail right away. */
function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('checkMail').timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger('weeklySummary').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(8).inTimezone('Asia/Jerusalem').create();
  checkMail();
}

function checkMail() {
  const label = GmailApp.getUserLabelByName(LABEL) || GmailApp.createLabel(LABEL);
  const since = Date.now() - 3 * 24 * 3600 * 1000;
  GmailApp.search(QUERY, 0, 40).forEach(function (thread) {
    thread.getMessages().forEach(function (msg) {
      if (msg.getDate().getTime() < since) return;
      const p = parseReceipt(msg.getFrom(), msg.getSubject(), msg.getPlainBody());
      if (!p) return;
      rpc('ingest_txn', {
        p_token: TOKEN,
        p_external_id: 'gmail:' + msg.getId(),
        p_date: Utilities.formatDate(msg.getDate(), 'Asia/Jerusalem', 'yyyy-MM-dd'),
        p_amount: p.amount,
        p_merchant: p.merchant,
        p_note: p.note,
        p_source: 'gmail',
      });
    });
    thread.addLabel(label);
  });
}

const NUM = '([0-9][0-9,]*(?:\\.[0-9]{1,2})?)';
const SH = '(?:₪|ש["״]?ח|ILS|NIS)';
const PATTERNS = [
  new RegExp('סכום כולל ששולם[\\s*:]*' + SH + '?\\s*' + NUM),
  new RegExp('סה["״]כ לתשלום[\\s*:]*' + SH + '?\\s*' + NUM),
  new RegExp('סכום תשלום[\\s*:]*' + SH + '?\\s*' + NUM),
  new RegExp('סכום (?:החיוב|העסקה|לחיוב)[\\s*:]*' + SH + '?\\s*' + NUM),
  new RegExp('לקוח סה["״]כ[\\s*:]*' + SH + '?\\s*' + NUM),
  new RegExp('סה["״]כ[\\s*:]*' + SH + '\\s*' + NUM),
  new RegExp('סה["״]כ[\\s*:]*' + NUM + '\\s*' + SH),
  new RegExp('Total[\\s*:]*' + SH + '\\s*' + NUM, 'i'),
  new RegExp('Total[\\s*:]*' + NUM + '\\s*' + SH, 'i'),
];
// Subscriptions renew every month and are already in the fixed expenses.
const SKIP = /subscription[^.]*continues|auto-renewing|מנוי מתחדש|חידוש מנוי|פרסומת|ביטול עסקה בוצע|זיכוי/i;

function parseReceipt(from, subject, body) {
  const text = String(body || '').replace(/‏|‎/g, '');
  if (SKIP.test(subject + '\n' + text)) return null;
  let amount = null;
  for (let i = 0; i < PATTERNS.length && amount == null; i++) {
    const m = text.match(PATTERNS[i]);
    if (m) amount = Number(m[1].replace(/,/g, ''));
  }
  if (!amount || !isFinite(amount) || amount <= 0) return null;
  const name = String(from).replace(/<.*>/, '').replace(/["']/g, '').trim();
  const domain = (String(from).match(/@([^>\s]+)/) || [])[1] || '';
  const merchant = name && name.indexOf('@') < 0 ? name : domain.replace(/^(mail|email|e|notification|noreply|no-reply)\./, '').split('.')[0];
  return { amount: amount, merchant: merchant || 'תשלום', note: String(subject || '').slice(0, 80) };
}

function rpc(name, body) {
  const res = UrlFetchApp.fetch(API + name, {
    method: 'post',
    contentType: 'application/json',
    headers: { apikey: KEY, Authorization: 'Bearer ' + KEY },
    payload: JSON.stringify(body),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() >= 300) throw new Error(name + ': ' + res.getContentText());
  return JSON.parse(res.getContentText());
}

function weeklySummary() {
  const s = rpc('weekly_summary', { p_token: TOKEN });
  const ils = function (n) { return '₪' + Math.round(Number(n)).toLocaleString('he-IL'); };
  const rows = s.categories
    .filter(function (c) { return Number(c.budget) > 0 || Number(c.spent) > 0; })
    .map(function (c) {
      const pct = Number(c.budget) > 0 ? Math.round((Number(c.spent) / Number(c.budget)) * 100) : null;
      const color = pct == null ? '#444' : pct >= 100 ? '#d64545' : pct >= 80 ? '#c58a00' : '#1e9e5a';
      return '<tr><td>' + c.name + '</td><td>' + ils(c.week) + '</td><td>' + ils(c.spent) + ' / ' + ils(c.budget) +
        '</td><td style="color:' + color + '">' + (pct == null ? '' : pct + '%') + '</td></tr>';
    }).join('');
  const html =
    '<div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px">' +
    '<h2 style="margin:0 0 8px">סיכום שבועי</h2>' +
    '<p>השבוע הוצאת <b>' + ils(s.week_spent) + '</b>. מתחילת החודש נכנסו ' + ils(s.income_actual) + ' ויצאו ' + ils(s.out_actual) + '.</p>' +
    '<table cellpadding="6" style="border-collapse:collapse"><tr style="color:#777"><td>קטגוריה</td><td>השבוע</td><td>החודש / תקציב</td><td></td></tr>' + rows + '</table>' +
    (Number(s.pending) > 0 ? '<p>יש ' + s.pending + ' תנועות שממתינות לאישור באפליקציה.</p>' : '') +
    '<p><a href="' + APP_URL + '">פתיחת האפליקציה</a></p></div>';
  MailApp.sendEmail({ to: Session.getEffectiveUser().getEmail(), subject: 'תקציב אישי: סיכום שבועי', htmlBody: html, name: 'תקציב אישי' });
}

/** Debug: shows what the search finds and how each mail is read (read-only, sends nothing). */
function debugMail() {
  const threads = GmailApp.search(QUERY, 0, 40);
  Logger.log('threads: ' + threads.length);
  threads.forEach(function (t) {
    t.getMessages().forEach(function (m) {
      Logger.log(m.getDate().toISOString() + ' | ' + m.getSubject().slice(0, 50) + ' => ' + JSON.stringify(parseReceipt(m.getFrom(), m.getSubject(), m.getPlainBody())));
    });
  });
}

if (typeof module !== 'undefined') module.exports = { parseReceipt: parseReceipt };
