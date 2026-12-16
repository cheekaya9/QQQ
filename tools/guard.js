#!/usr/bin/env node
// فحوص حماية قبل النشر (لا تغيّر أي كود):
//  1) مفاتيح الأعمدة العربية المستخدمة في js/ يجب أن تبقى موجودة كما في tools/keys.baseline.json
//     وكل مفتاح عربي يجب أن يكون عموداً في قاعدة البيانات (tools/db-columns.json) أو تسمية معروفة (tools/non-column-keys.json)
//  2) ترميز سليم: لا رمز استبدال U+FFFD ولا نص عربي مكسور (Ø/Ù/Ã/â€) في الملفات
//  3) الملفات المحمية لا تتغير إلا بعد موافقة صريحة (tools/protected.sha256.json)
// التحديث بعد الموافقة فقط:  node tools/guard.js --update-baseline  |  --update-protected
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const JS_DIR = path.join(ROOT, 'js');
const KEYS_FILE = path.join(ROOT, 'tools', 'keys.baseline.json');
const PROT_FILE = path.join(ROOT, 'tools', 'protected.sha256.json');
const PROTECTED = ['js/05-auth.js', 'js/09-page-login.js', 'js/01-config.js', 'js/04-supabase-service.js', 'supabase', 'android'];
const ARABIC = /[؀-ۿ]/;
const MOJIBAKE = /[ØÙÃ]|â€/;

const args = process.argv.slice(2);
const UPDATE_KEYS = args.includes('--update-baseline');
const UPDATE_PROT = args.includes('--update-protected');
const failures = [];
const notes = [];

const jsFiles = fs.readdirSync(JS_DIR).filter((f) => f.endsWith('.js')).map((f) => path.join(JS_DIR, f));
const textFiles = jsFiles.concat(['index.html', 'sw.js'].map((f) => path.join(ROOT, f)).filter(fs.existsSync));

// 1) مفاتيح عربية: ['...'] أو ["..."]
const keyRe = /\[\s*(['"])([^'"\n]+)\1\s*\]/g;
const currentKeys = new Set();
for (const f of jsFiles) {
  const s = fs.readFileSync(f, 'utf8');
  let m;
  keyRe.lastIndex = 0;
  while ((m = keyRe.exec(s))) if (ARABIC.test(m[2])) currentKeys.add(m[2]);
}
const sortedKeys = [...currentKeys].sort();
if (UPDATE_KEYS || !fs.existsSync(KEYS_FILE)) {
  fs.writeFileSync(KEYS_FILE, JSON.stringify(sortedKeys, null, 2) + '\n', 'utf8');
  notes.push('تم حفظ قائمة المفاتيح المرجعية: ' + sortedKeys.length + ' مفتاح');
} else {
  const baseline = JSON.parse(fs.readFileSync(KEYS_FILE, 'utf8'));
  const missing = baseline.filter((k) => !currentKeys.has(k));
  const added = sortedKeys.filter((k) => !baseline.includes(k));
  missing.forEach((k) => failures.push('مفتاح عربي اختفى من الكود: «' + k + '»'));
  if (added.length) notes.push('مفاتيح عربية جديدة (غير مرجعية بعد): ' + added.join(' | '));
}

// 1ب) كل مفتاح عربي يجب أن يكون عموداً في قاعدة البيانات (tools/db-columns.json)
// أو قيمة معروفة غير عمود (tools/non-column-keys.json: حالات وتسميات)، وإلا فهو خطأ كتابة أو عمود غير موجود
const DB_COLS = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, "tools", "db-columns.json"), "utf8")));
const NON_COLS = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, "tools", "non-column-keys.json"), "utf8")));
for (const k of sortedKeys) {
  if (!DB_COLS.has(k) && !NON_COLS.has(k)) failures.push("مفتاح عربي غير موجود في قاعدة البيانات ولا في قائمة التسميات: «" + k + "»");
}

// 2) ترميز
for (const f of textFiles) {
  const s = fs.readFileSync(f, 'utf8');
  const rel = path.relative(ROOT, f);
  if (s.includes('�')) failures.push(rel + ': يحتوي رمز الاستبدال � (ترميز مكسور)');
  const lines = s.split('\n');
  lines.forEach((line, i) => {
    if (MOJIBAKE.test(line)) failures.push(rel + ':' + (i + 1) + ': نص عربي مكسور (ترميز مزدوج)');
  });
}

// 3) الملفات المحمية
function listFiles(p) {
  const full = path.join(ROOT, p);
  if (!fs.existsSync(full)) return [];
  if (fs.statSync(full).isFile()) return [p];
  const out = [];
  for (const e of fs.readdirSync(full, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.git') continue;
    out.push(...listFiles(path.join(p, e.name)));
  }
  return out;
}
const currentHashes = {};
for (const p of PROTECTED) {
  for (const f of listFiles(p)) {
    currentHashes[f.split(path.sep).join('/')] = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, f))).digest('hex');
  }
}
if (UPDATE_PROT || !fs.existsSync(PROT_FILE)) {
  fs.writeFileSync(PROT_FILE, JSON.stringify(currentHashes, null, 2) + '\n', 'utf8');
  notes.push('تم حفظ بصمات الملفات المحمية: ' + Object.keys(currentHashes).length + ' ملف');
} else {
  const saved = JSON.parse(fs.readFileSync(PROT_FILE, 'utf8'));
  for (const f of Object.keys(saved)) {
    if (!(f in currentHashes)) failures.push('ملف محمي حُذف: ' + f);
    else if (saved[f] !== currentHashes[f]) failures.push('ملف محمي تغيّر دون موافقة: ' + f);
  }
  for (const f of Object.keys(currentHashes)) if (!(f in saved)) failures.push('ملف محمي جديد دون موافقة: ' + f);
}

notes.forEach((n) => console.log('ملاحظة: ' + n));
if (failures.length) {
  console.log('فشل الفحص (' + failures.length + '):');
  failures.forEach((f) => console.log('  - ' + f));
  process.exit(1);
}
console.log('GUARD OK: مفاتيح عربية، وترميز، وملفات محمية');
