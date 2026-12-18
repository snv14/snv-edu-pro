# تقرير الفحص الإلزامي — «رفيق علوم الطبيعة والحياة» / SNV EDU PRO

> المرحلة الأولى من البرومنت الرئيسي (نسخة محسّنة هندسياً): كل ما ورد هنا مبني على فحص فعلي
> للكود والإعدادات في المستودع، لا على افتراضات. المسارات أعلاه نسبية إلى جذر المشروع.

## 1. بنية المشروع (React / Vite / Express)

| العنصر | الحقيقة الفعلية |
| --- | --- |
| الواجهة | React 19 + Vite 6 (`src/main.tsx`, `src/App.tsx`) |
| الخادم | Express مدمج (`server.ts` → `src/server/api.ts`) يخدم `/api/*` (توليد، قراءة مستندات، مصادقة) |
| البناء | `vite build` + سكربتات تحضير الخطوط/OCR |
| الاختبارات | `node --import tsx --test tests/*.test.ts` |
| النشر | Vercel (وفق تعريف المستودع) |

المجلدات الرئيسية: `src/components/` (الواجهات)، `src/services/` (المنطق)، `src/dailydb/` (قاعدة الدفتر اليومي المستقلة)، `src/assessment/` (التقويم)، `src/data/` (بيانات المناهج والتدرجات)، `src/server/` (الخادم)، `tests/`.

## 2. واجهة «رفيق» الحالية

- المكوّن: `src/components/AIAssistantChat.tsx` (يُصدَّر باسم `AIAssistantDrawer`) — محادثة RTL، Avatar (`AssistantAvatar`)، محادثات محفوظة، مرفقات، مصادر قابلة للفتح، وضع محلي/متصل.
- المحرك: `src/services/assistantOrchestrator.ts` (تخطيط + استرجاع + صياغة)، `assistantConnectors.ts`، `knowledgeBase.ts` (فهرسة مذكرات/تدرجات/وثائق)، سياسة المحادثة `assistantConversationPolicy.ts`.
- الذاكرة المكتسبة: `src/services/acquiredKnowledgeStore.ts` (اعتماد/تعديل/حذف + بصمة منع التكرار + صلاحيات المالك).
- مستوى المحادثة: `src/services/assistantLevelScope.ts` (فصل صارم بين السنوات — مُنفَّذ ومختبَر).

## 3. الاتصال بـ Firebase

| العنصر | الحقيقة الفعلية |
| --- | --- |
| SDK | العميل الرسمي `firebase@^12.18.0` (`src/firebase.ts`) |
| الإعداد | متغيرات `VITE_FIREBASE_*` (API_KEY, AUTH_DOMAIN, PROJECT_ID, STORAGE_BUCKET, MESSAGING_SENDER_ID, APP_ID) + `VITE_FIREBASE_DATABASE_ID` اختياري لقاعدة Firestore مسماة |
| المشروع | مشروع واحد: `gen-lang-client-0279238166` (`.firebaserc`) — **وليس مشروعاً منفصلين** |
| الخادم | لا يستعمل Admin SDK ولا حساب خدمة إطلاقاً؛ يتحقق من Firebase ID Token (RS256 عبر `jose` + مفاتيح Google العامة) في `src/server/auth.ts` |

## 4. نوع قاعدة البيانات الفعلي

- **Firestore** (وليس Realtime Database): `getFirestore` في `src/firebase.ts`، كتابة/قراءة عبر `firebase/firestore` في `FirebaseDataSync.tsx` و`AssessmentCloudSync.tsx`.
- **مخطط تحقق**: `firestore.rules` + `firestore.indexes.json` + سكربت `npm run deploy:rules`.
- **تخزين محلي موازٍ** (localforage/localStorage): مذكرات، معرفة، محادثات، مذكرات التصحيح، والدفتر اليومي — انظر الأسفل.

## 5. Firebase Authentication

- `src/components/Auth.tsx`: دخول **Google** (`signInWithPopup(GoogleAuthProvider)`)، جلسات عبر `onAuthStateChanged`، خروج `signOut`. لا أدوار مخزّنة؛ العزل عبر `uid`.
- الخادم: `API_AUTH_MODE` = `required | optional | off` (الافتراضي `required` في الإنتاج مع Firebase)، تحقق من المُصدِر والجمهور، حماية من القوة الغاشمة (`src/server/security.ts`).

## 6. المسارات الفعلية (Collections / Paths)

### أ. قاعدة المنصة التعليمية (Firestore — المستخدم `users/{uid}/...`)

| المسار | المحتوى |
| --- | --- |
| `users/{uid}/data/{docId}` حيث `docId ∈ {config, annualDist, curriculum, logbook, timetable}` | بيانات المستخدم العامة (إعدادات، توزيع سنوي، منهج، دفتر، جدول) |
| `users/{uid}/assessmentItems` | بنك أسئلة التقويم |
| `users/{uid}/assessments` | تقويمات مُنشأة |
| `users/{uid}/memoAssessments` | تقويمات المذكرات |
| `users/{uid}/assessmentTemplates` | قوالب |
| `users/{uid}/assessmentCategories` | تصنيفات |

**الحقول** (من `firestore.rules` — قائمة بيضاء صارمة لكل مجموعة): `assessmentItems` مثلًا: `id, userId, subject, level, domain, unit, lesson, objective, competency, concept, type, question, expectedAnswer, difficulty, keywords, tags, templateId, active, points, updatedAt, syncedAt` مع تحقق من القيم (`level ∈ 1am..4am`، `type ∈ ...`). وثائق `users/{uid}/data` تسمح فقط بـ `{userId, config, items, lessons, data, updatedAt}` مع `updatedAt == request.time` (طابع زمني من الخادم فقط).

### ب. قاعدة الدفتر اليومي (مستقلة — `src/dailydb/`)

Namespace محلي منفصل `snv_dailydb_v1::` (طبقة `storage.ts`) مع بنية (`schema.ts`) وعمليات (`db.ts`) وتحقق مستقلان:

| Collection | المحتوى |
| --- | --- |
| `dailyProgressions` | التدرجات الرسمية (نسخة مرجعية لكل مستوى — read-only مرجعيًا) |
| `dailyFields` / `dailyLearningSections` / `dailyLearningResources` / `dailyLearningItems` / `dailyActivities` | تسلسل التدرج: الميدان ← المقطع ← المورد ← التعلم ← المشكلة/النشاط/الإرساء/التقويم |
| `dailySourceFiles` | الملفات المصدرية للتدرجات |
| `dailyClasses` | الأقسام |
| `dailyLessons` | الحصص الفعلية (تاريخ، حالة: planned/completed/cancelled/postponed/rescheduled، رابط `learningItemId`) |
| `dailyLessonHistory` | سجل العمليات على الحصص (created/edited/cancelled/restored/… مع الحالة السابقة والجديدة) |

**المستقلة التامة مثبتة في الكود**: تعليقات وحدات `src/dailydb/*` تنص صراحة على عدم الاستعلام من collections المنصة، والبادئة تمنع تداخل المفاتيح.

### ج. التخزين المحلي لباقي وحدات المنصة

مفاتيح منفصلة لكل وحدة: مذكرات (`algeria_sciences_*`/`mizaniyati_*` وغيرها)، معرفة مكتسبة (`snv-edu-pro.acquired-knowledge.v1`)، محادثات (`snv-edu-pro.assistant-threads.v1`)، مذكرات التصحيح (local)، مسارات المعرفة (`knowledgeSpaces`) — كلها محلية مع مزامنة اختيارية سحابية حيث توجد.

## 7. Firebase Storage / Cloud Functions

- **Storage**: غير مستخدم فعلياً (السطر `storageBucket` في الإعداد فقط؛ لا استدعاءات `getStorage` في الكود).
- **Cloud Functions**: غير موجودة (لا مجلد `functions/`). العمليات الخلفية تمر عبر `src/server/api.ts` (Express على Vercel).

## 8. الصلاحيات الحالية (Security Rules)

`firestore.rules`: `isOwner(userId)` — كل قراءة/كتابة مقصورة على صاحب البيانات (`request.auth.uid == userId`)، قوائم حقول بيضاء، معرفات متحقق منها، `serverTimestamp` إلزامي، ومانع تعديل `userId`. تحقق مستقل عن الواجهة (ينفَّذ على خوادم Google). **الوحدات المحلية** تعزز العزل بصلاحيات المالك داخل المتاجر (مثل `requireOwnership` في `acquiredKnowledgeStore`).

## 9. العلاقات الفعلية بين البيانات

```
المستوى (1am..4am / 1AM..4AM)
  ├─ المذكرات: src/data/memos/* (مرتبطة بالمستوى والميدان والمقطع والمورد والتعلّم)
  ├─ التدرجات: تسلسل ميدان ← مقطع ← مورد ← تعلّم (معرّفات مشتركة)
  ├─ الدفتر اليومي: dailyProgressions.levelCode ↔ dailyLessons.levelCode
  │    └─ dailyLessons.learningItemId → dailyLearningItems (معرّف مرجعي فقط، لا نسخ محتوى)
  └─ مذكرة التصحيح: مستوى/مادة/ميدان + أسئلة بعلامات (CorrectionMemoData)
```

الربط بين قاعدتي المنصة والدفتر اليومي يتم **عبر معرفات مرجعية موحدة** (رموز المستويات، معرفات التعلّم) فقط.

## 10. التقويم ومذكرة التصحيح — الآلية الحالية

- التقويم: `src/assessment/*` (AssessmentWorkspace، AssessmentEngine، assessmentStore) — محلي + مزامنة سحابية (`AssessmentCloudSync.tsx`) إلى collections المستخدم أعلاه.
- مذكرة التصحيح: `CorrectionMemoDrawer` + `correctionMemoModel` (القالب المعتمد) + `correctionMemoLocal` (استيراد محلي) + تصدير DOCX/PDF. «رفيق» ينقل المسودات إليها عبر `initialData` (منفَّذ ومختبَر).

## 11. المكونات القابلة لإعادة الاستخدام (بدل إعادة الكتابة)

`DailyLogbookDB` (API كامل للحصص والسجل)، `acquiredKnowledgeStore`، `knowledgeBase`/`assistantOrchestrator`، `correctionMemoModel`، `firebase.ts` (تهيئة موحدة)، `src/server/auth.ts` (تحقق الهوية)، `firestore.rules`، طبقات التخزين المحلي المُ Namespaced.

## 12. الفجوات مقابل البرومنت (ما يجب بناؤه)

| المطلوب في البرومنت | الحالة |
| --- | --- |
| Database Management Layer (نقطة عبور واحدة) | **غير موجود** → يُبنى (`src/services/databaseManagementLayer.ts`) |
| وكيل بحلقة عمل كاملة (تنفيذ + تأكيد فعلي) | **جزئي** (المساعد يجيب وينتج؛ لا ينفّذ عمليات) → يُبنى |
| موافقة صريحة قبل أي إضافة/تعديل/حذف/أرشفة + تراجع | **غير موجود** → يُبنى |
| RBAC لكل قاعدة وكل عملية + سجل تدقيق | **جزئي** (عزل المالك + rules) → يُبنى |
| Allow-list للوظائف ومنع الاستعلامات الحرة | **غير موجود** → يُبنى |
| Firebase Admin SDK / Cloud Functions | **غير موجودان فعلاً** — لا يُفترضان؛ التحقق الخلفي القائم (jose + rules) كافٍ وموثّق |

> قيد الفحص: لا توجد قواعد بيانات مكررة؛ لا يلزم تغيير بنية المشروع الحالية — كل ما سيُبنى يلتف حول الموجود دون لمس بياناته.
