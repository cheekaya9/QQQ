# جرد المشروع التفصيلي - INVENTORY.md

## ملاحظة مهمة
**كود المصدر الكامل متوفر** في `app/src/` — لا نعتمد على الكود المصغّر. التحويل سيكون من TypeScript/React أصلي إلى HTML/CSS/JS عادي.

---

## 1. البنية العامة للمشروع (Architecture)

### التوجيه (Routing)
| المسار | الصفحة | الحماية |
|--------|--------|---------|
| `#/login` | تسجيل الدخول / التسجيل | عام |
| `#/` | لوحة التحكم الرئيسية | خاص (يحتاج تسجيل دخول) |
| `#/dev` | إعدادات المطور | خاص (حساب المطور فقط `dev-account`) |
| `*` (أي مسار آخر) | يُعاد توجيهه إلى `#/` | - |

### الأدوار (Roles)
| الدور | الرمز | الصلاحيات |
|-------|-------|-----------|
| مدير النظام | `admin` | رؤية إحصائيات عامة + إدارة حسابات المناديب + فلتر اليوميات + فلتر النشطة/المؤرشفة |
| مندوب توصيل | `rep` | رؤية شحناته فقط + تعديل حالاتها + فلتر باليومية والزون والراسل والمندوب + المفضلة + بحاجة لمتابعة |
| متابعة | `follower` | رؤية شحنات اليومية فقط (بدون أزرار تعديل الحالة) + أزرار اتصال/واتساب + إحصائيات متابعة خاصة |
| مطور | (حساب محلي `dev-account`) | الوصول لصفحة `#/dev` فقط |
| تجريبي | `demo-rep` | بيانات وهمية مخزنة محليًا فقط |

---

## 2. صفحة تسجيل الدخول (`/login`)

### الواجهة
- **كarte رئيسي:** شاحنة (Truck icon) + عنوان "إدارة الشحnaات" + وصف ديناميكي
- **زر تبديل الوضع الداكن/العادي** (أعلى يسار)
- **زخارف خلفية:** two glowing orbs (primary/20 + blue-600/20)

### وضع تسجيل الدخول (Default)
| الحقل | النوع | ملاحظات |
|-------|-------|---------|
| رقم الموبايل | text | يُحفظ في localStorage إذا "تذكر تسجيل الدخول" |
| كلمة المرور | password (مع زر إظهار/إخفاء) | يُحفظ في localStorage إذا "تذكر" |
| تذكر تسجيل الدخول | checkbox | القيمة الافتراضية: `true` |

### أحداث تسجيل الدخول
1. **حساب المطور:** إذا الموبايل وكلمة المرور يطابقان `DEV_PHONE`/`DEV_PASS` (المخزنة base64 مع `__dev__` prefix)، يتم تسجيل الدخول كـ `dev-account` والتحويل لـ `#/dev`
2. **حساب عادي:** استعلام Supabase `users` table بـ `phone.eq` أو `username.eq` أو `email.eq`
   - كلمة المرور تُقارَن باستخدام bcrypt (إذا كانت مشفّرة بـ `$2`) أو نص عادي
   - إذا الحساب غير `approved`، رسالة خطأ: "حسابك موجود ولكنه غير مفعل بعد من قبل الإدارة"
3. **نجاح:** يُحفظ المستخدم في `localStorage.courier_user` (إذا "تذكر") أو `sessionStorage` (إذا لا)

### وضع التسجيل (Register)
| الحقل | النوع | التحقق |
|-------|-------|--------|
| اسم صاحب الحساب | text | مطلوب |
| رقم الموبايل | tel (dir=ltr) | مطلوب |
| البريد الإلكتروني | email (dir=ltr) | مطلوب |
| كلمة المرور | password (مع إظهار/إخفاء) | مطلوب + 6 أحرف على الأقل |
| تأكيد كلمة المرور | password (مع إظهار/إخفاء) | يجب تطابق الأول |

**حدث التسجيل:**
- `INSERT` في Supabase `users` table بـ `role: 'rep'` و `approved: false`
- رسالة نجاح: "تم إنشاء الحساب بنجاح، يرجى انتظار موافقة المدير"
- يعود لوضع تسجيل الدخول مع ملء رقم الموبايل

### التبديل بين الوضعين
- زر "ليس لديك حساب؟ إنشاء حساب جديد" / "لديك حساب بالفعل؟ تسجيل الدخول"
- عند التبديل: جميع الحقول تُفرَّغ

---

## 3. صفحة لوحة التحكم الرئيسية (`/` Dashboard)

### الهيكل العام
```
Header (ثابت - sticky top-0)
├── يسار: أيقونة شاحنة + "APK LITE" + "مرحباً، [اسم المستخدم]"
└── يمين: أزرار الإشعارات + الوضع + تحديث + القائمة
Main Content
├── Admin View (role=admin)
│   ├── Tab: إحصائيات عامة / إدارة الحسابات
│   └── ...
└── Rep/Follower View
    ├── Stats/Progress (rep only)
    ├── Filter Section (sticky)
    ├── Shipment Cards list
    └── "عرض المزيد" button
```

### Header (الرأس)
| الزر | الوظيفة |
|------|---------|
| Bell (🔔) | فتح/إغلاق لوحة الإشعارات (dropdown). badge أحمر بعدد الإشعارات (>99 = "99+") |
| Sun/Moon | تبديل الوضع الداكن/العادي |
| RefreshCw | تحديث البيانات (ي دوران أثناء التحديث) |
| Menu (☰) | قائمة منسدلة: "لوحة المطور" (لمطور فقط) + "تعديل الحساب" + "تسجيل الخروج" |

### نظام الإشعارات
- يقارن `الحالة` الحالية مع snapshot مخزنة في `localStorage.repNotifSnapshot`
- إذا تغيرت حالة شحنة: "تحديث حالة: [اسم العميل]" مع `[الحالة القديمة] ← [الحالة الجديدة] • [الوقت]`
- إذا شحنة جديدة (لم يكن لها snapshot): "شحنة جديدة: [اسم العميل]" مع "الحالة: [الحالة] • [الوقت]"
- maximum 50 إشعار، الأحدث أولاً
- **Auto-polling:** كل 60 ثانية للمناديب فقط (ليس للمدير) — يجلب البيانات ويعمل snapshot جديد

---

### 3A. لوحة الإحصائيات العامة (Admin Stats Tab)

#### فلتر اليومية (Header)
| الفلتر | النوع | ملاحظات |
|--------|-------|---------|
| اليومية | select | تجميع: نشطة أولاً، ثم مؤرشفة باللون الأحمر. يعرض `اليومية (العدد)` |
| نشطة/مؤرشفة | select | `نشطة (عدد)` / `مؤرشفة (عدد)` — يُصفّر اليومية المحددة عند التغيير |

**منطق الفرز:**
- النشطة أولاً (non-archived)
- داخل كل مجموعة: فرز تاريخي تنازلي (MM-YYYY) أو `localeCompare` كـ fallback

#### بطاقات إحصائية عامة (Status Distribution)
| البطاقة | الحساب |
|---------|--------|
| الشحنات | مجموع كل الشحنات (إذا "الكل": مجموع `adminDailyCounts`) |
| بدون مندوب | عدد الشحنات التي `المندوب` فارغ |
| المدفوع | `sum(المدفوع)` للشحنات بأحالة "تم" فقط |
| عمولة المندوب | `sum(عمولة المندوب)` للشحنات بأحالة "تم" فقط |
| التوريد | `المدفوع - عمولة المندوب` |

**بطاقات الحالات التفصيلية (6 حالات):**
| الحالة | اللون |
|--------|-------|
| قيد التوصيل | amber-500 |
| تم | emerald-500 |
| تعديل سعر | gray-400 |
| شحن | blue-500 |
| الغاء | red-500 |
| مؤجل | orange-500 |

كل بطاقة تُظهر: عدد + مبلغ المدفوع (إذا وجد). **قابلة للنقر** كفلتر على جدول المناديب.

#### إحصائيات المناديب بالتفصيل (Courier Breakdown)
- **جدول:** يُظهر كل مندوب مع: اسم + عدد الشحنات + نسبة التسليم + progress bar
- **فرز:** أعلى نسبة / أدنى نسبة / أعلى شحنات / أدنى شحنات
- **بحث:** بالاسم
- **توسيع:** عند النقر يعرض تفصيل حالات كل مندوب (6 حالات + المدفوع + العمولة + التوريد)

**نسبة التسليم = `round((delivered / total) * 100)`** حيث `delivered` = حالات ['تم', 'تم التسليم', 'تعديل سعر', 'شحن', 'استلم جزئي']

#### فلتر الحالات (Status Filter)
يظهر كنقر على أي حالة في شبكة 2x3 — يُفلتر جدول المناديب حسب الحالة المختارة (toggle).

---

### 3B. إدارة الحسابات (Admin Users Tab)

#### إضافة/تعديل حساب
| الحقل | النوع |
|-------|-------|
| اسم المندوب (الكامل) | text |
| رقم الموبايل | tel |
| البريد الإلكتروني | email |
| كلمة المرور | password (اختياري عند التعديل) |
| صلاحية الحساب | select: rep / follower / admin |
| تفعيل الحساب مباشرة | checkbox |

- ** emailed حساب جديد:** `INSERT` في `users` table
- **تعديل حساب:** `UPDATE` في `users` table — كلمة المرور فقط إذا مملوءة
- **تحقق:** الاسم + الهاتف + البريد مطلوبين. البريد يجب أن يحتوي `@`. كلمة المرور مطلوبة للحسابات الجديدة

#### قائمة الحسابات
- **فلتر بالدور:** الكل / مدراء / مناديب / متابعة
- **بحث:** بالاسم أو الهاتف أو البريد
- **لكل حساب:**
  - الاسم + badge "أنت" (إذا كان المستخدم الحالي) + badge الدور
  - تاريخ الإنشاء
  - أزرار: تفعيل/إيقاف (toggle) + تعديل + حذف
- **تفعيل/إيقاف:** Optimistic update — يُحدّث فورًا ثم يُرسل للخادم. يرجع rollback عند الخطأ
- **حذف:** `confirm()` أولاً ثم `DELETE`

---

### 3C. واجهة المندوب/المتابعة (Rep/Follower View)

#### إحصائيات المندوب (rep only)
| البطاقة | الحساب |
|---------|--------|
| المدفوع | `sum(المدفوع)` للشحنات المؤهلة (`['تم', 'تم التسليم', 'شحن', 'تعديل سعر', 'استلم جزئي']`) من `dailyBase` فقط |
| العمولة | `sum(عمولة المندوب)` للشحنات المؤهلة من `dailyBase` |
| التوريد | `المدفوع - العمولة` |
| الشحنات | العدد الإجمالي من `dailyBase` |

**شريط نسبة الإنجاز:**
- `pct = round((done / total) * 100)` حيث `done` = شحنات مؤهلة من `dailyBase`

#### إحصائيات المتابعة (follower only)
- **3 بطاقات:** إجمالي الشحنات / بحاجة لمتابعة / تم المتابعة
- **7 بطاقات حالة** (grid): قيد التوصيل / بدون مندوب / تم / تعديل سعر / شحن / الغاء / مؤجل
- **كل بطاقة قابلة للنقر** كفلتر (toggle)

#### فلتر الشحنات (FilterSection)
| الفلتر | نوع |
|--------|-----|
| البحث | input text — يبحث في: اسم العميل، الهاتف، الهاتف البديل، كود الشحنة، المندوب |
| إظهار/إخفاء الأزرار | زر Eye/EyeOff |
| نشطة/مؤرشفة | select: نشطة / مؤرشفة (مع عددين) |
| اليومية | select — فقط يوميات بها حالات مسموحة + فلتر حسب النشطة/المؤرشفة |
| المندوب | select |
| الزون | select |
| الراسل | select |

**منطق الفلتر الهرمي:**
1. `repArchiveFilter` (نشطة/مؤرشفة) → يُحدد أي يوميات تظهر
2. `filters.daily` → يُحدد `dailyBase` (جميع الشحنات بتلك اليومية)
3. باقي الفلاتر تعمل على `dailyBase` فقط
4. إذا اختار "المفضلة": يعرض الشحنات المفضلة فقط
5. إذا اختار "بحاجة لمتابعة": يعرض حالات `['الغاء', 'مؤجل', 'تعديل سعر', 'شحن']` غير المُهملة

**filtration منطق المفضلة:**
- إذا الفلتر ليس "المفضلة"، الشحنات المفضلة تُخفي من القائمة
- التبديل يُخزَّن في `localStorage.repFavorites`

**filtration منطق "بحاجة لمتابعة":**
- الحالات: `['الغاء', 'مؤجل', 'تعديل سعر', 'شحن']`
- يُستبعد المُهمل (مخزون في `localStorage.repFollowupsDismissed` أو `follower_[username]_dismissed`)

**عدادات الفلاتر:**
- كل فلتر يعرض عدد النتائج بين قوسين `(n)`
- العدادات تُحسب من `dailyBase` فقط (إذا اختار يومية) أو من كل الشحنات غير المؤرشفة

---

### 4. بطاقة الشحنة (ShipmentCard)

#### البيانات المعروضة
| الحقل | الأيقونة | ملاحظات |
|-------|----------|---------|
| الحالة | - | اللون يعتمد على: تم=green, قيد التوصيل=amber, مؤجل=orange, الغاء=red, تعديل سعر/شحن=blue |
| نسخ التفاصيل | Copy | ينسخ: كود الشحنة + العميل + الهاتف + العنوان + الزون + المبلغ + المدفوع + الحالة + الراسل + المندوب |
| إضافة للمفضلة | Heart | فقط لحالات `['قيد التوصيل', 'مؤجل']` + غير مؤرشفة |
| متابعة | زر أحمر | يظهر في فلتر "بحاجة لمتابعة" فقط + إذا لم يُرسل بعد |
| العميل | MessageCircle | |
| العنوان | MapPin | الزون بـ primary + العنوان بعده |
| المنتج | Box | |
| الراسل | FileText | في grid سفلي |
| ملاحظات | MessageSquare | بلون amber إذا موجودة |
| المبلغ المطلوب | CreditCard | `المدفوع` إذا الحالة مؤهلة، وإلا `المبلغ` |

#### أزرار الحالة (تظهر حسب الحالة + الدور)
| الزر | الحالة | اللون | الفعل |
|------|--------|-------|-------|
| تم ✓ | تظهر إذا الحالة ليست في `['تم', 'تم التسليم', 'تعديل سعر', 'شحن', 'الغاء', 'استلم جزئي']` + غير مؤرشفة | emerald | `UPDATE الحالة='تم', المدفوع=المبلغ` |
| تعديل سعر 💰 | كما أعلاه | purple | فتح dialog مع toggle "تعديل سعر"/"شحن" + حقل رقمي |
| مؤجل ⏰ | كما أعلاه | orange | فتح dialog أسباب: "مؤجل غداً" / "مؤجل الأحد أو الاثنين" / "مؤجل الاربع أو الخميس أو الجمعه" |
| الغاء ❌ | كما أعلاه | red | فتح dialog أسباب (8 خيارات) |
| اتصال 📞 | دائمًا | blue | رقم واحد: `tel:` / عدة أرقام: dialog اختيار |
| واتساب 💬 | دائمًا | green | رسالة WhatsApp جاهزة بالعربية مع كل تفاصيل الشحنة |

**رسالة WhatsApp:**
```
مساء الخير يافندم حضرتك ليك معايا اوردر 
🧾 كود الشحنة: [code]
👤 اسم العميل: [name]
📍 العنوان: [address]
📦 الزون: [zone]
📦 المنتج: [product]
📞 الهاتف: [phone] / [alt_phone]
💰 المبلغ: [amount] ج
🏢 الراسل: [sender]

برجاء الاستعداد لاستلام الشحنة اليوم 
```

**أزرار التعديل المخفية إذا:**
- الحالة في `['تم', 'تم التسليم', 'تعديل سعر', 'شحن', 'الغاء', 'استلم جزئي']`
- الشحنة مؤرشفة
- المستخدم `follower`

**أزرار الاتصال والواتساب تظهر دائمًا** (حتى للـ follower والشحنات المنتهية)

#### تحديث الحالة (Supabase)
- `UPDATE invoices SET الحالة=[status], [extra fields] WHERE id=[id] أو m=[m]`
- إذا الحالة `تم` و `المدفوع` فارغ: يُملأ تلقائيًا بـ `المبلغ`
- للحساب التجريبي: يُحدّث `localStorage.demo_shipments` فقط

---

### 5. صفحة إعدادات المطور (`/dev`)

#### التبويبات
1. **الإعدادات (Config)**
   - Supabase URL + Anon Key + اسم جدول الشحنات + اسم جدول المستخدمين
   - حفظ مشفّر في localStorage
   - إعادة افتراضي
   - كود التعديل الدائم (يُعرض بعد الحفظ)
   - بيانات دخول المطور (رقم + كلمة مرور)

2. **SQL**
   - `CREATE TABLE` for invoices (with all columns)
   - `CREATE TABLE` for users (with all columns)
   - نسخ SQL

#### SQL Schemas المخزنة
- **invoices:** 28 عمود (id, m, اسم العميل, العنوان, الزون, المنتج, الهاتف, هاتف بديل, المبلغ, الراسل, كود الشحنة, المندوب, الحالة, سبب الحالة, المدفوع, عمولة المندوب, الصافي, الشحن, التاريخ, تقفيل, اليومية, الموظف, ملاحظات, نوع المندوب, ارشيف, حدث, created_at, عدد)
- **users:** 9 أعمدة (id, username, email, password, phone, approved, role, created_at, parent_id, tracking_enabled)

---

## 6. خدمة Supabase (services/supabase.ts)

### الاتصال
- **URL الافتراضي:** مشفّر base64 مع salt `__supa__`
- **Key الافتراضي:** مشفّر base64 مع salt `__supa__`
- **_dev credentials:** مشفّر base64 مع prefix `__dev__`

### دوال التشفير/فك التشفير
- `encode(raw)` → `btoa('__supa__' + raw)`
- `decode(encoded)` → `atob(encoded)` ثم إزالة `__supa__` إذا وُجد

### اسم الجدول الافتراضي
- `invoices` (شحنات)
- `users` (مستخدمين)

### يمكن تغييره من صفحة Dev Settings ويخزَّن في:
- `localStorage.dev_supabase_url`
- `localStorage.dev_supabase_key`
- `localStorage.dev_invoices_table`
- `localStorage.dev_users_table`

---

## 7. أنواع البيانات (Types)

### Shipment
```typescript
{
  id?: number;
  m: string; // id or serial
  'اسم العميل': string;
  'العنوان': string;
  'الزون': string;
  'المنتج': string;
  'الهاتف': string;
  'هاتف بديل': string;
  'المبلغ': number;
  'الراسل': string;
  'كود الشحنة': string;
  'المندوب': string;
  'الحالة': string;
  'سبب الحالة': string | null;
  'السعر بعد التعديل': number | null;
  'ملاحظات': string | null;
  'تاريخ التحديث': string | null;
  'الصافي': number | null;
  'الشحن': number | null;
  'عدد': number | null;
  'تقفيل': string | null;
  'عمولة المندوب': number | null;
  'اسم الموظف'?: string | null;
  'الموظف'?: string | null;
  'حدث': string | null;
  'اليومية': string | null;
  'نوع المندوب': string | null;
  'ارشيف': boolean | null | string;
  'المندوب الفرعي': string | null;
  'عمولة المندوب الفرعي': number | null;
}
```

### User
```typescript
{
  id: string;
  username: string;
  email: string | null;
  phone: string;
  role: 'rep' | 'admin' | 'follower';
  approved: boolean;
  parent_id: string | null;
  created_at: string;
}
```

---

## 8. الاستعلامات على Supabase

### جلب الشحنات
```
SELECT * FROM invoices
WHERE المندوب = '[username]' OR المندوب = '[phone]' OR المندوب = '[email]'
ORDER BY id DESC
```
- **للمدير/المتابع:** بدون فلتر مندوب (كل الشحنات)
- **لفلتر اليومية:** يُضاف `AND اليومية = '[daily]'`
- **للعرض التجريبي:** يُقرأ من `localStorage.demo_shipments`

### تحديث الحالة
```
UPDATE invoices SET الحالة='[status]', [additional_fields] WHERE id=[id] OR m=[m]
```

### جلب المستخدمين
```
SELECT * FROM users ORDER BY created_at DESC
```

### تسجيل الدخول
```
SELECT * FROM users
WHERE phone = '[input]' OR username = '[input]' OR email = '[input]'
LIMIT 1
```

### إنشاء حساب (تسجيل)
```
INSERT INTO users (username, phone, email, password, role, approved)
VALUES ('[values]')
```

### تحديث حساب
```
UPDATE users SET username=..., phone=..., email=..., role=..., approved=... WHERE id=[id]
```

### حذف حساب
```
DELETE FROM users WHERE id=[id]
```

### جلب اليوميات (Admin)
```
SELECT اليومية, ارشيف FROM invoices
WHERE اليومية IS NOT NULL
ORDER BY id DESC (paginated by 1000)
```

---

## 9. المكتبات المطلوبة (CDN في النسخة المحوَّلة)

| المكتبة | البديل | ملاحظات |
|---------|--------|---------|
| React + ReactDOM | لا يُستخدم | نكتب DOM عادي |
| react-router-dom | Hash-based routing يدوي | `window.location.hash` + `hashchange` event |
| react-hot-toast | Toast عادي بـ CSS + JS | custom implementation |
| lucide-react | Lucide Icons CDN | `https://unpkg.com/lucide@latest` |
| @supabase/supabase-js | Supabase JS CDN | `https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2` |
| bcryptjs | bcrypt.js CDN | `https://cdn.jsdelivr.net/npm/bcryptjs@3` |
| date-fns | date-fns CDN | `https://cdn.jsdelivr.net/npm/date-fns@4` |
| Tailwind CSS v4 | Tailwind CSS CDN | `https://cdn.tailwindcss.com` (v3 stable) أو CSS يدوي |
| clsx + tailwind-merge | لا نحتاج | نكتب الكلاسات مباشرة |
| @vis.gl/react-google-maps | Google Maps JS API | `https://maps.googleapis.com/maps/api/js` |
| motion | CSS animations | keyframes يدوية |

---

## 10. ألوان السمة (Theme)

### الوضع الداكن (الافتراضي)
```css
--bg-main: #121212;
--bg-surface: #1e1e1e;
--text-main: #f3f4f6;
--text-muted: #9ca3af;
--border-subtle: rgba(255, 255, 255, 0.05);
--border-strong: rgba(255, 255, 255, 0.1);
```

### الوضع الفاتح
```css
--bg-main: #f4f6f9;
--bg-surface: #ffffff;
--text-main: #1e293b;
--text-muted: #64748b;
--border-subtle: rgba(0, 0, 0, 0.05);
--border-strong: rgba(0, 0, 0, 0.1);
```

### اللون الأساسي
- Primary: `#0ea5e9` (Sky 500)
- Primary Hover: `#0284c7` (Sky 600)

### الخط
- Cairo (Google Fonts): 400, 500, 600, 700, 800

---

## 11. القيادات المخزنة في localStorage

| المفتاح | الاستخدام |
|---------|-----------|
| `courier_user` | بيانات المستخدم الحالي (JSON) |
| `theme` | `dark` أو `light` |
| `repFilters` | فلاتر المندوب الحالية |
| `repFavorites` | `{[shipmentId]: true}` — المفضلة |
| `repScrollPos` | موضع التمرير |
| `rep-actions-hidden` | إخفاء أزرار الحالة |
| `repNotifSnapshot` | snapshot الحالات للإشعارات |
| `repArchiveFilter` | `نشطة` أو `مؤرشفة` |
| `adminDailyFilter` | اليومية المحددة للمدير |
| `adminArchiveFilter` | فلتر الأرشيف للمدير |
| `demo_shipments` | شحنات تجريبية |
| `dev_phone` / `dev_pass` | بيانات المطور (base64) |
| `dev_supabase_url` / `dev_supabase_key` | إعدادات Supabase المعدلة |
| `dev_invoices_table` / `dev_users_table` | أسماء الجداول المعدلة |
| `loginPhone` / `loginPassword` | بيانات تسجيل الدخول المحفوظة |
| `loginRemember` | `true` أو `false` |
| `repFollowupsDismissed` | شحنات المتابعة المُهملة (للمندوب) |
| `repFollowupsSent` | شحنات المتابعة المُرسلة (للمندوب) |
| `follower_[username]_dismissed` | شحنات المتابعة المُهملة (للمتابع) |
| `follower_[username]_sent` | شحنات المتابعة المُرسلة (للمتابع) |
| `user` | (مستخدم في ShipmentCard لتحديد الدور — قد يكون قديمًا) |

---

## 12. القيم الثابتة

### أسباب التأجيل (3 خيارات)
1. "مؤجل غداً"
2. "مؤجل الأحد أو الاثنين"
3. "مؤجل الاربع أو الخميس أو الجمعه"

### أسباب الرفض/الغاء (8 خيارات)
1. "العميل طلب الالغاء"
2. "العميل مسافر"
3. "المنطقه خارج نطاق التوصيل"
4. "العنوان غير صحيح"
5. "المنتج غير مطابق"
6. "المنتج تالف"
7. "تهرب بعد التنسيق"
8. "رقم الموبيل او الواتساب غير صحيح"

### حالات الشحنات المؤهلة (للحسابات المالية)
```javascript
['تم', 'تم التسليم', 'شحن', 'تعديل سعر', 'استلم جزئي']
```

### حالات إخفاء أزرار الحالة
```javascript
['تم', 'تم التسليم', 'تعديل سعر', 'شحن', 'الغاء', 'استلم جزئي']
```

### الحالات الستة الأساسية
```javascript
['تم', 'قيد التوصيل', 'مؤجل', 'الغاء', 'شحن', 'تعديل سعر']
```

### ألوان الحالات (للكروت)
| الحالة | Border Color | Text Color |
|--------|-------------|------------|
| تم | green-500 | emerald-500 |
| قيد التوصيل | amber-500 | amber-500 |
| مؤجل | orange-500 | orange-500 |
| الغاء | red-500 | red-500 |
| تعديل سعر | green-500 | blue-500 |
| شحن | green-500 | blue-500 |

---

## 13. بيانات Supabase

| المفتاح | القيمة |
|---------|--------|
| Supabase URL | `https://evrqxgnqwngokukqerps.supabase.co` |
| Anon Key | `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV2cnF4Z25xd25nb2t1a3FlcnBzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY5ODE3NjgsImV4cCI6MjA5MjU1Nzc2OH0.2Ym96D5j5iuTZ43rdxlZk8EMu6Pyg4XfX2NOdMhqqr4` |

---

## 14. ملخص الملفات الناتجة المتوقعة

```
converted-html-project/
├── index.html          (نقطة الدخول)
├── css/
│   └── style.css       (الكل custom CSS + أنيميشن + scrollbar + responsive)
├── js/
│   ├── app.js          (المحرك الرئيسي: routing + state management + supabase + auth)
│   ├── login.js        (صفحة تسجيل الدخول/التسجيل)
│   ├── dashboard.js    (لوحة التحكم + كل الأقسام)
│   ├── shipments.js    (بطاقات الشحنات + أزرار الحالة + Dialogs)
│   ├── filters.js      (نظام الفلاتر الهرمي)
│   ├── admin.js        (إحصائيات عامة + إدارة حسابات)
│   ├── settings.js     (إعدادات المطور)
│   └── utils.js        (cn, enNum, supabase client, toast)
└── INVENTORY.md        (هذا الملف)
```

---

## 15. ملاحظات على الكود الأصلي (ليست أخطاء — سلوك موجود)

1. **`isEligibleStatus` و `isDeliveredStatus` متطابقتان تمامًا** — كلاهما يتحقق من same 5 statuses. هذا سلوك موجود في الأصل.

2. **الحالة "إلغاء" تتحول لـ "الغاء"** — يتم normalization في `ShipmentCard` و `Dashboard` (statusCounts).

3. **`ShipmentCard` يقرأ `localStorage.user`** (وليس `courier_user`) في دوال `getFollowerKey` و `getFollowupsSent` و `getFollowupsDismissed`. هذا قد يكون bug في الأصل لكن سنحافظ عليه.

4. **Auto-polling every 60s** (ليس 30s كما ذكر البرومت) — الكود الفعلي: `setInterval(..., 60000)`

5. **Pagination batching:** جميع الاستعلامات الكبيرة تستخدم `range(start, start + 999)` batching بـ 1000 سجل.

6. **`repArchiveFilter` يُصفّر `filters.daily`** عند التغيير.

7. **المفضلة مخفية من القائمة العامة** إلا إذا اختار فلتر "المفضلة".

8. **الشحنات المؤهلة للحساب المالي:** `['تم', 'تم التسليم', 'شحن', 'تعديل سعر', 'استلم جزئي']` — معاملة كلها كـ "تم التسليم" للغرض المالي.

---

## 16. ما لا يحتاجه التحويل

- لا يوجد صور محلية (كل الأيقونات من Lucide)
- لا يوجد ملفات chunk منفصلة في المصدر (لكن `github-upload` يحتوي على 76 ملف asset)
- لا يوجد خطوط محلية (Cairo من Google Fonts)
- لا يوجد `.env` آخر مهم除了 Supabase (Gemini API غير مستخدم في الكود)

---

## 17. خطة التحويل المقترحة

### المرحلة 1: الهيكل الأساسي + CSS
- `index.html` مع CDN links
- `css/style.css` مع custom properties + animations + scrollbar + responsive

### المرحلة 2: utils.js + supabase service
- `enNum` function
- Supabase client setup مع config/encryption/decode
- Toast notification system
- Hash-based router

### المرحلة 3: login.js
- صفحة تسجيل الدخول بالكامل

### المرحلة 4: dashboard.js (Part 1) — Header + Rep View
- Header مع أزرار الإشعارات والقائمة
- StatsSection
- FilterSection
- ShipmentCard مع كل Dialogs

### المرحلة 5: dashboard.js (Part 2) — Admin View
- Admin tabs
- Status distribution
- Courier breakdown
- User management

### المرحلة 6: settings.js + follower view
- DevSettings page
- Follower-specific UI

### المرحلة 7: التحقق والمراجعة
- مقارنة مع النسخة الأصلية
- اختبار كل السيناريوهات
