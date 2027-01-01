/* ============================================================
   الحالة العامة (State)
   ============================================================ */
const state = {
  meta: {
    willaya: 'مستغانم',
    school: '...............',
    level: 'السنة الثالثة متوسط',
    year: '2027 / 2026',
    subject: 'علوم الطبيعة والحياة',
    teacher: 'بن قدادرة محمد',
    duration: 'ساعة',
    term: 'الأول'
  },
  type: 'اختبار',
  exercises: [
    { name:'التمرين الأول', total:'06', domain:'', resources:'', criteria:'',
      questions:[{q:'',a:'',mark:''},{q:'',a:'',mark:''},{q:'',a:'',mark:''}] },
    { name:'التمرين الثاني', total:'06', domain:'', resources:'', criteria:'',
      questions:[{q:'',a:'',mark:''},{q:'',a:'',mark:''},{q:'',a:'',mark:''}] }
  ],
  situational: {
    total:'08',
    criteria: [
      { name:'الوجاهة', indicators:[{l:'1ت',t:'',m:''},{l:'2ت',t:'',m:''},{l:'3ت',t:'',m:''}], total:'' },
      { name:'الاستعمال السليم لأدوات المادة', indicators:[{l:'1ت',t:'',m:''},{l:'2ت',t:'',m:''},{l:'3ت',t:'',m:''}], total:'' },
      { name:'الانسجام', indicators:[{l:'1ت',t:'',m:''},{l:'2ت',t:'',m:''},{l:'3ت',t:'',m:''}], total:'' }
    ],
    mastery: { text:'نظافة الورقة - وضوح الخط - نصائح قيمة إضافية. الإبداع والتميز في الإجابة', mark:'01 ن', total:'01' }
  },
  post: {
    count:'', passed:'', rate:'', average:'',
    errors: [ {ex:'',err:'',type:'',n:'',why:''}, {ex:'',err:'',type:'',n:'',why:''} ],
    plan: [ {goal:'',act:'',tool:'',who:''},{goal:'',act:'',tool:'',who:''},{goal:'',act:'',tool:'',who:''},{goal:'',act:'',tool:'',who:''} ],
    notes:['','','']
  }
};

/* ============================================================
   أدوات مساعدة
   ============================================================ */
function esc(s){
  return (s==null?'':String(s)).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function D(n){ return '<span class="dots">' + '’'.repeat(0) + '.'.repeat(n) + '</span>'; }
function dotsOr(txt,n){
  if(txt && String(txt).trim()) return esc(txt);
  return D(n||30);
}
function normalize(s){
  return (s||'').toString()
    .replace(/[\u064B-\u065F\u0670\u0640]/g,'')
    .replace(/[أإآٱ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي')
    .replace(/[^\u0600-\u06FF0-9a-zA-Z ]/g,' ')
    .replace(/\s+/g,' ').trim();
}
function numOr(s){ const m = String(s).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).match(/\d+(?:[.,]\d+)?/); return m? parseFloat(m[0].replace(',','.')) : 0; }

/* ============================================================
   قاعدة المعارف المقترحة (البرنامج الجزائري)
   ============================================================ */
const KB = [
  // 1م
  { lv:'السنة الأولى متوسط', keys:['الوسط الحي'], a:'الوسط الحي هو المحيط الذي تتواجد فيه الكائنات الحية وتتفاعل فيما بينها وبين العناصر غير الحية.' },
  { lv:'السنة الأولى متوسط', keys:['التركيب الضوئي','النبات الأخضر'], a:'التركيب الضوئي هو عملية تصنيع المادة العضوية عند النبات الأخضر انطلاقاً من الماء والأملاح المعدنية وثاني أكسيد الكربون بوجود الضوء.' },
  { lv:'السنة الأولى متوسط', keys:['المادة العضوية'], a:'المادة العضوية هي كل مادة ينتجها الكائن الحي الأخضر انطلاقاً من مواد معدنية بسيطة بوجود الضوء.' },
  { lv:'السنة الأولى متوسط', keys:['سلسلة غذائية'], a:'السلسلة الغذائية تتابع غذائي يربط الكائنات الحية في وسط معين، تبدأ بالمنتج (النبات الأخضر) وتنتهي بالمستهلك الأخير.' },
  { lv:'السنة الأولى متوسط', keys:['المنتج','منتج'], a:'المنتج هو الكائن الحي الذي يصنع مادته العضوية بنفسه انطلاقاً من مواد معدنية، مثل النبات الأخضر.' },
  { lv:'السنة الأولى متوسط', keys:['المستهلك','مستهلك'], a:'المستهلك هو الكائن الحي الذي يتغذى على غيره من الكائنات الحية (مستهلك أول، مستهلك ثانٍ...).' },
  { lv:'السنة الأولى متوسط', keys:['المحلل','محلل'], a:'المحلل هو الكائن الحي الذي يحلل بقايا الكائنات الحية والمادة العضوية ويحولها إلى مواد معدنية.' },
  { lv:'السنة الأولى متوسط', keys:['التغذية','تغذي'], a:'تتغذى الكائنات الحية لتلبية حاجاتها الغذائية: النبات الأخضر تصنع غذاءها (منتج) والحيوانات تتغذى على غيرها (مستهلكات).' },
  { lv:'السنة الأولى متوسط', keys:['التنفس','يتنفس'], a:'التنفس هو عملية يدخل فيها ثنائي الأكسجين إلى الجسم في طرح ثاني أكسيد الكربون خارجاً، وهو ضروري لجميع الكائنات الحية.' },
  { lv:'السنة الأولى متوسط', keys:['التكاثر','يتكاثر'], a:'التكاثر هو قدرة الكائنات الحية على إنتاج أفراد جديدة تضمن استمرار النوع.' },

  // 2م - 3م
  { lv:'السنة الثانية متوسط', keys:['الهضم'], a:'الهضم هو عملية تحويل الأغذية المركبة إلى مغذيات بسيطة قابلة للامتصاص بفعل العصارات الهضمية والإنزيمات في الأنبوب الهضمي.' },
  { lv:'السنة الثانية متوسط', keys:['المغذيات'], a:'المغذيات هي مواد بسيطة ناتجة عن الهضم: الغلوكوز، الأحماض الأمينية، الأحماض الدسمة، الغليسرول، الأملاح المعدنية والماء، وهي قابلة للامتصاص.' },
  { lv:'السنة الثانية متوسط', keys:['الأنبوب الهضمي'], a:'الأنبوب الهضمي أنبوب يبدأ بالفم ويمر بالمريء والمعدة والمعي الدقيق والمعي الغليظ وينتهي بالشرج.' },
  { lv:'السنة الثانية متوسط', keys:['العصارة الهضمية','الإنزيمات المحللة'], a:'العصارة الهضمية سائل تفرزه الغدد الهضمية يحتوي على إنزيمات تحلل الأغذية المركبة إلى مواد بسيطة.' },
  { lv:'السنة الثانية متوسط', keys:['الامتصاص المعوي','المعي الدقيق'], a:'الامتصاص المعوي هو انتقال المغذيات عبر جدار المعي الدقيق إلى الدم واللمف ثم توزيعها على كامل الجسم.' },
  { lv:'السنة الثالثة متوسط', keys:['الطريق الدموي','الطريق البابي'], a:'الطريق الدموي طريق تمر فيه المغذيات (الغلوكوز، الأحماض الأمينية، الماء، الأملاح) عبر الشعيرات الدموية نحو الوريد البابي الكبدي ثم القلب.' },
  { lv:'السنة الثالثة متوسط', keys:['الطريق اللمفاوي','اللمف'], a:'الطريق اللمفاوي طريق تمر فيه الأحماض الدسمة والغليسرول عبر الأوعية اللمفاوية نحو القناة الصدرية ثم القلب.' },
  { lv:'السنة الثانية متوسط', keys:['التنفس الرئوي','الحويصلات الهوائية','الرئتان'], a:'التنفس الرئوي هو تبادل الغازات بين هواء الحويصلات الهوائية والدم: امتصاص ثنائي الأكسجين وطرح ثاني أكسيد الكربون.' },
  { lv:'السنة الثانية متوسط', keys:['المبادلات الغازية'], a:'المبادلات الغازية هي تبادل الغازات بين الوسط الخارجي والوسط الداخلي: دخول ثنائي الأكسجين O2 وطرح ثاني أكسيد الكربون CO2.' },
  { lv:'السنة الثانية متوسط', keys:['الحجاب الحاجز'], a:'الحجاب الحاجز عضلة تفصل الصدر عن البطن، تشارك في حركة التنفس (الدخول والسحب).' },
  { lv:'السنة الثانية متوسط', keys:['الدورة الدموية الصغرى'], a:'الدورة الدموية الصغرى هي الدورة التي ينتقل فيها الدم من القلب إلى الرئتين ثم يعود إليه محمّلاً بالأكسجين.' },
  { lv:'السنة الثانية متوسط', keys:['الدورة الدموية الكبرى'], a:'الدورة الدموية الكبرى هي الدورة التي ينقل فيها الدم المحمّل بالأكسجين والمغذيات من القلب إلى أعضاء الجسم ثم يعود محمّلاً بثاني أكسيد الكربون والفضلات.' },
  { lv:'السنة الثانية متوسط', keys:['القلب'], a:'القلب عضلة تعمل كمضخة للدم، يدفع الدم إلى الأعضاء ودوره في الدورة الدموية الصغرى والكبرى.' },
  { lv:'السنة الثانية متوسط', keys:['الشرايين','الأوردة'], a:'الشرايين أوعية دموية تنقل الدم من القلب إلى الأعضاء، والأوردة أوعية تنقل الدم من الأعضاء إلى القلب.' },
  { lv:'السنة الثانية متوسط', keys:['الإطراح','الطرح'], a:'الإطراح هو التخلص من الفضلات الناتجة عن النشاط الخلوي (البولينا، الماء الزائد، الأملاح) عبر الأعضاء المطروحة: الكليتان، الرئتان والجلد.' },
  { lv:'السنة الثانية متوسط', keys:['الكليتان'], a:'الكليتان عضوان إطراحيان يرشحان الدم وينتجان البول للتخلص من الفضلات.' },
  { lv:'السنة الثانية متوسط', keys:['الجهاز العصبي','العصبون','النخاع الشوكي'], a:'الجهاز العصبي يتكون من الدماغ والنخاع الشوكي والأعصاب، ويقوم باستقبال المنبهات وتحليلها وتوليد الاستجابات.' },
  { lv:'السنة الثالثة متوسط', keys:['الدوران'], a:'الدوران هو سير الدم في العروق والشرايين لنقل المغذيات وثنائي الأكسجين إلى الخلايا وإرجاع الفضلات إلى أعضاء الإطراح.' },
  { lv:'السنة الثالثة متوسط', keys:['التنسيق الوظيفي'], a:'التنسيق الوظيفي هو تعاون الأعضاء والأجهزة على أداء وظائف العضوية بشكل متناسق ومتكامل.' },
  { lv:'السنة الثالثة متوسط', keys:['الهيموغلوبين'], a:'الهيموغلوبين صبغة حمراء موجودة في الكريات الحمراء، تربط ثنائي الأكسجين وتنقله نحو الخلايا.' },
  { lv:'السنة الثالثة متوسط', keys:['المناعة'], a:'المناعة هي قدرة الجسم على الدفاع عن نفسه ضد الميكروبات والأجسام الغريبة عن طريق خطوط دفاعية.' },
  { lv:'السنة الثالثة متوسط', keys:['الكريات البيضاء'], a:'الكريات البيضاء خلايا دموية تلعب دوراً في الدفاع عن الجسم (البلعمة وإنتاج الأجسام المضادة).' },
  { lv:'السنة الثالثة متوسط', keys:['الأجسام المضادة'], a:'الأجسام المضادة مواد بروتينية تنتجها اللمفاويات لتحييد الميكروبات والأجسام الغريبة.' },
  { lv:'السنة الثالثة متوسط', keys:['البلعمة'], a:'البلعمة عملية ابتلاع وإتلاف الميكروبات من طرف الخلايا الدفاعية (البلعميات).' },
  { lv:'السنة الثالثة متوسط', keys:['التنظيم العصبي','الهرموني'], a:'التنظيم العصبي والهرموني هو مجموعه الآليات التي تنظم عمل الأجهزة وتنسق نشاطها في العضوية.' },

  // 4م
  { lv:'السنة الرابعة متوسط', keys:['الصبغيات','صبغي'], a:'الصبغيات هي صبغيات موجودة في نواة الخلية تحمل المعلومات الوراثية على شكل مورثات.' },
  { lv:'السنة الرابعة متوسط', keys:['المورثة','مورث'], a:'المورثة جزء من الصبغي يحمل المعلومة الوراثية الخاصة بصفة معينة.' },
  { lv:'السنة الرابعة متوسط', keys:['الصفات الوراثية'], a:'الصفات الوراثية خصائص يكتسبها الفرد عن طريق وراثتها من أبويه عبر الصبغيات.' },
  { lv:'السنة الرابعة متوسط', keys:['الشجرة الوراثية','التوارث'], a:'الشجرة الوراثية تمثيل لتوارث صفة ما عبر الأجيال باستعمال الرموز.' },
  { lv:'السنة الرابعة متوسط', keys:['الاستنساخ'], a:'الاستنساخ عملية إنتاج فرد مطابق وراثياً للفرد الأصلي.' },
  { lv:'السنة الرابعة متوسط', keys:['البروتينات'], a:'البروتينات بنية كيميائية مشتركة عند كل الكائنات الحية وتدل على وحدة بنيوية للكائنات.' },
  { lv:'السنة الرابعة متوسط', keys:['الأمراض الوراثية'], a:'الأمراض الوراثية أمراض تنتقل عن طريق المورثات عبر الأجيال مثل الناعور وفقر الدم المنجلي.' }
];

/* ============================================================
   قاعدة التعلّم (التعلم من إجابات الأساتذة)
   ============================================================ */
const LEARN_KEY = 'pac_sc_learned_v1';
let LEARNED = [];
try { LEARNED = JSON.parse(localStorage.getItem(LEARN_KEY) || '[]') || []; } catch(e){ LEARNED = []; }
function saveLearned(){
  try{ localStorage.setItem(LEARN_KEY, JSON.stringify(LEARNED)); }catch(e){ console.warn('تعذر حفظ التعلم', e); }
}
function stem(w){
  return normalize(w).replace(/^(ال|وال|بال|فال|كال|لل)/,'').replace(/(ات|ون|ين|ية|يه|ها|ه|الم)$/,'');
}
function tokens(s){
  return normalize(s).split(' ').map(stem).filter(w=>w.length>2 && !['على','في','من','الى','عن','هذا','هذه','التي','الذي','ما','مع','او','ثم','ان'].includes(w));
}
function overlapRatio(q, key){
  const qa = new Set(tokens(q));
  const kb = new Set(tokens(key));
  if(!qa.size || !kb.size) return 0;
  let inter=0; for(const t of kb) if(qa.has(t)) inter++;
  return inter / Math.max(qa.size, kb.size);
}
function matchLearned(q, level){
  let best=null, bestScore=0;
  for(const e of LEARNED){
    for(const key of (e.keys||[])){
      const r = overlapRatio(q, key);
      const bonus = (e.lv && e.lv===level) ? 1.15 : 1;
      const sc = r * bonus;
      if(sc > bestScore){ bestScore=sc; best=e; }
    }
  }
  if(best && bestScore >= 0.55) return { a: best.a, conf: bestScore>=0.8?'عالي':'متوسط' };
  return null;
}
function addLearned(question, answer, level, source){
  const q = (question||'').trim(), a = (answer||'').trim();
  if(!q || !a || a === '..............') return false;
  const keys = [q];
  const existing = LEARNED.find(e =>
    normalize(e.a)===normalize(a) && (e.keys||[]).some(k=>overlapRatio(k,q)>=0.7)
  );
  if(existing){
    existing.hits = (existing.hits||0) + 1;
    existing.lv = level || existing.lv;
    return true;
  }
  LEARNED.unshift({ keys, a, lv: level||'', source: source||'memo', hits:1, ts:Date.now() });
  if(LEARNED.length > 800) LEARNED = LEARNED.slice(0,800);
  return true;
}

/* ============================================================
   التوليف الآلي للإجابة النموذجية (يتعلم + يتكيف)
   ============================================================ */
function genAnswerFor(q, level){
  // 1) تفضيل ما تعلّمه النظام من إجابات الأساتذة
  const learned = matchLearned(q, level);
  if(learned){
    return { a: learned.a, conf: learned.conf, ai:false, learned:true };
  }
  // 2) الرجوع إلى قاعدة المعارف البرمجية
  const qn = normalize(q||'');
  let best=null, bestScore=0;
  for(const e of KB){
    let sc=0;
    for(const k of e.keys){
      const kn = normalize(k);
      if(kn && qn.includes(kn)) sc += kn.length;
    }
    if(e.lv && e.lv === level) sc *= 1.15;
    if(sc > bestScore){ bestScore=sc; best=e; }
  }
  if(best && bestScore >= 3){
    return { a: best.a, conf: bestScore >= 8 ? 'عالي' : 'متوسط', ai:true };
  }
  // 3) توليد إرشادي حسب نوع الفعل (وضع الحالة)
  return { a: fallbackAnswer(q, level), conf:'منخفض', ai:true };
}
function fallbackAnswer(q){
  const qn = normalize(q||'');
  if(/احسب|احسبي|استخرج/.test(qn)) return 'الحل: نطبق العلاقة المناسبة ثم نحسب النتيجة .............. (مقترح آلي: يُستكمل بالحساب).';
  if(/علل|فسر|اشرح|بين/.test(qn)) return 'التفسير: يرجع ذلك إلى .............. (يُستكمل من طرف الأستاذ).';
  if(/استنتج|استخلص/.test(qn)) return 'الاستنتاج: نستنتج من المعطيات أن ..............';
  if(/عرف|اشرح المصطلح|ما هو|ما هي|ماهو|ماهي/.test(qn)) return 'التعريف: ..............';
  if(/اذكر|سم|عدد|صنف|حدد/.test(qn)) return 'الجواب: ..............';
  return '..............';
}

/* ============================================================
   التحليل الذكي للموضوع (يقترح ويشرح ويتكيف)
   ============================================================ */
function detectKeywords(text, level){
  const t = normalize(text);
  const hits = [];
  for(const e of KB){
    for(const k of e.keys){
      if(t.includes(normalize(k))){
        hits.push({ k, lv:e.lv, cross: e.lv && e.lv!==level });
      }
    }
  }
  return hits;
}
function analyzeSubject(text, level){
  const parsed = parseSubject(text||'');
  const qs = [];
  parsed.exercises.forEach(ex=>ex.questions.forEach(q=>qs.push(q)));
  const kw = detectKeywords(text||'', level);
  const verbs = {
    'تعريف': ['عرف','اشرح'],
    'تفسير': ['علل','فسر','اشرح'],
    'استنتاج': ['استنتج','استخلص'],
    'حساب': ['احسب','استخرج'],
    'تصنيف': ['صنف','حدد','اذكر','عدد']
  };
  const vHits = {};
  for(const [k,arr] of Object.entries(verbs)){
    vHits[k] = qs.filter(q=>arr.some(v=>normalize(q).includes(v))).length;
  }
  return { parsed, qs, kw, verbs:vHits };
}
function renderSmartAnalysis(text, level){
  const el = document.getElementById('smart-analysis');
  const stats = document.getElementById('smart-stats');
  if(!el) return;
  const a = analyzeSubject(text, level);
  const chips = [];
  const add = (k,v,cls)=>chips.push(`<span class="chip ${cls||''}"><span class="k">${k}</span>${v}</span>`);

  add('نوع التقويم', a.parsed.type === 'فرض' ? 'فرض (دون وضعية إدماجية)' : 'اختبار', 'ok');
  add('المستوى', a.parsed.level || level);
  add('الفصل', a.parsed.term || 'غير محدد', a.parsed.term ? '' : 'warn');
  add('عدد التمارين', a.parsed.exercises.length || '—', a.parsed.exercises.length ? 'ok' : 'bad');
  add('عدد الأسئلة', a.qs.length || '—', a.qs.length ? 'ok' : 'bad');

  if(a.parsed.type === 'فرض' && a.parsed.exercises.length > 3){
    add('تنبيه', 'الفرض يتجاوز 3 تمارين — سيقوم النظام بالاحتفاظ بالأول 3 فقط', 'warn');
  }
  if(a.parsed.type === 'فرض' && a.parsed.situational){
    add('تنبيه', 'الفرض لا يتضمن وضعية إدماجية — تم تجاهلها', 'warn');
  }
  if(a.parsed.type === 'اختبار' && !a.parsed.situational){
    add('ملاحظة', 'لم تظهر وضعية إدماجية في النص', 'warn');
  }

  const cross = a.kw.filter(h=>h.cross).map(h=>h.k);
  if(cross.length) add('مفردات خارج المستوى', [...new Set(cross)].slice(0,5).join('، '), 'warn');
  if(a.kw.length) add('كلمات مفتاحية', [...new Set(a.kw.map(h=>h.k))].slice(0,6).join('، '), 'ok');

  const vSummary = Object.entries(a.verbs).filter(([,n])=>n>0).map(([k,n])=>k+': '+n);
  if(vSummary.length) add('الأفعال التقويمية', vSummary.join(' · '));

  el.innerHTML = chips.join('');

  if(stats){
    const learnedCount = LEARNED.length;
    const withLevel = LEARNED.filter(e=>e.lv).length;
    stats.innerHTML = '📚 قاعدة التعلم: <b>'+learnedCount+'</b> إجابة محفوظة — منها <b>'+withLevel+'</b> مصنّفة بالمستوى. ' +
      'ستُستخدم تلقائياً في الاقتراحات (باللون الأخضر) وتُفضَّل على الاقتراحات الآلية (الأصفر).';
  }
}

/* ============================================================
   التعلم من إجابات الأستاذ (المذكرة الحالية / ملف)
   ============================================================ */
function learnFromMemo(){
  let count = 0;
  document.querySelectorAll('.sheet table.tpl .ans-txt').forEach(el=>{
    const cell = el.closest('td');
    const row = cell ? cell.closest('tr') : null;
    if(!row) return;
    const q = row.getAttribute('data-q') || (row.querySelector('.q-ref')?.textContent || '');
    const a = el.textContent.trim();
    if(q && a && a !== '..............'){
      if(addLearned(q, a, state.meta.level, 'memo')) count++;
    }
  });
  saveLearned();
  if(count>0){
    setStatus('✅ تم تعلّم '+count+' إجابة من المذكرة الحالية وحفظها في قاعدة التعلم.', 'ok');
    renderSmartAnalysis(document.getElementById('txt-input').value || '', state.meta.level);
  } else {
    setStatus('لم توجد إجابات غير مكتوبة يدوياً لتعلمها. اكتب إجابتك في الخلايا الصفراء ثم اضغط التعلّم.', 'err');
  }
}

function learnFromFile(){
  const inp = document.createElement('input');
  inp.type='file'; inp.accept='.txt,.pdf,.docx,.json,.jpg,.jpeg,.png';
  inp.onchange = async ()=>{
    const file = inp.files[0]; if(!file) return;
    setStatus('⏳ جاري قراءة ملف الإجابات للتعلم...');
    try{
      let text = '';
      const name = file.name.toLowerCase();
      if(name.endsWith('.json')){
        const data = JSON.parse(await file.text());
        if(Array.isArray(data)){ data.forEach(d=>{ if(d.a && (d.keys||d.q)) addLearned((d.keys||[d.q]).join(' '), d.a, d.lv, 'file'); }); }
        saveLearned();
        setStatus('✅ تم استيراد '+data.length+' إجابة من ملف JSON.', 'ok');
        renderSmartAnalysis(document.getElementById('txt-input').value || '', state.meta.level);
        return;
      }
      if(name.endsWith('.pdf')) text = await readPdf(file);
      else if(name.endsWith('.docx')) text = await readDocx(file);
      else if(name.endsWith('.txt')) text = await file.text();
      else if(/\.(jpe?g|png)$/i.test(name)) text = await readImage(file);
      const pairs = parseAnswerKey(text);
      let added=0;
      pairs.forEach(p=>{ if(addLearned(p.q, p.a, state.meta.level, 'file')) added++; });
      saveLearned();
      setStatus('✅ تم تعلّم '+added+' سؤال/جواب من الملف.', added?'ok':'err');
      renderSmartAnalysis(document.getElementById('txt-input').value || '', state.meta.level);
    }catch(err){ setStatus('❌ '+esc(err.message||err),'err'); }
  };
  inp.click();
}

function parseAnswerKey(text){
  const out=[];
  const lines = (text||'').split(/\n/).map(l=>l.trim()).filter(Boolean);
  let curQ=null, curA='';
  const push=()=>{ if(curQ && curA.trim()) out.push({q:curQ, a:curA.trim()}); };
  for(const line of lines){
    const qm = line.match(/^(?:[0-9٠-٩]+|[أ-د])\s*[\.\-\):]\s*(.{8,})/);
    const am = line.match(/^(?:جواب|الجواب|الإجابة|الاجابة|ج|أ|الإجابة النموذجية|الاجابة النموذجية)\s*[:\-]?\s*(.+)$/);
    if(am){ curA += (curA?' ':'') + am[1]; continue; }
    if(qm){ push(); curQ = qm[1].trim(); curA=''; continue; }
    if(curQ) curA += (curA?' ':'') + line;
  }
  push();
  return out;
}

function exportLearned(){
  const blob = new Blob([JSON.stringify(LEARNED,null,2)], {type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href=url; a.download='قاعدة_تعلم_المصحح.json';
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
function importLearnedFile(ev){
  const file = ev.target.files[0]; if(!file) return;
  const fr = new FileReader();
  fr.onload = ()=>{
    try{
      const data = JSON.parse(fr.result);
      if(Array.isArray(data)){
        data.forEach(d=>{
          const keys = d.keys || (d.q? [d.q]:[]);
          if(d.a && keys.length) addLearned(keys.join(' '), d.a, d.lv, d.source||'import');
        });
        saveLearned(); renderSmartAnalysis(document.getElementById('txt-input').value||'', state.meta.level);
        setStatus('✅ تم دمج '+data.length+' إجابة في قاعدة التعلم.', 'ok');
      } else setStatus('❌ ملف JSON غير صالح.', 'err');
    }catch(e){ setStatus('❌ خطأ في الاستيراد: '+esc(e.message), 'err'); }
  };
  fr.readAsText(file);
}
function clearLearned(){
  if(!confirm('هل تريد مسح كل قاعدة التعلم المحفوظة؟')) return;
  LEARNED = []; saveLearned();
  renderSmartAnalysis(document.getElementById('txt-input').value||'', state.meta.level);
  setStatus('تم مسح قاعدة التعلم.', 'ok');
}

function runSmartAnalysis(showStatus){
  const txt = document.getElementById('txt-input').value.trim();
  if(!txt){ setStatus('أدخل نص الموضوع أولاً.', 'err'); return; }
  const level = document.getElementById('sel-level').value;
  renderSmartAnalysis(txt, level);
  if(showStatus) setStatus('✅ تم التحليل المعمّق. راجع البطاقات أعلاه ثم اضغط «تحليل ذكي وتوليد الإجابة».', 'ok');
}

/* ============================================================
   تحليل نص الموضوع
   ============================================================ */
function isExerciseHeader(line){
  return /^(?:التمرين|التمرين\s+الرقم|تمرين)\s*(?:الأول|الثاني|الثالث|الرابع|الخامس|الأولى|الثانية|الثالثة|الرابعة|[0-9٠-٩]+)?/i.test(line) && line.length < 200;
}
function isSitHeader(line){
  return /^(?:الوضعية|الوضعيه)\s*(?:الإدماجية|الادماجية|الادماجيه|الدمجية)?/i.test(line) || /^الجزء\s+الثاني/i.test(line);
}
function splitQuestions(lines){
  const qs=[]; let cur=null;
  for(const raw of lines){
    const line = raw.trim();
    if(!line) continue;
    const isStart = /^(?:[0-9٠-٩]+|[أ-د])\s*[\.\-\)ـ:]/i.test(line) || /^س\s*[0-9٠-٩]+/i.test(line);
    if(isStart){
      if(cur) qs.push(cur.join(' ').trim());
      cur = [line.replace(/^(?:[0-9٠-٩]+|[أ-د]|س\s*[0-9٠-٩]+)\s*[\.\-\)ـ:\s]+/, '').trim()];
    } else {
      if(cur) cur.push(line); else { cur = [line]; }
    }
  }
  if(cur) qs.push(cur.join(' ').trim());
  return qs.filter(x=>x.length>0);
}
function detectTotal(text){
  const m = text.match(/\(([^)]*?)\s*(?:نقاط|نقطة|ن)\s*\)/);
  if(m){
    const n = numOr(m[1]);
    if(n) return String(n).padStart(2,'0');
  }
  return '';
}

function parseSubject(raw){
  const text = raw.replace(/\r/g,'');
  const lines = text.split(/\n/).map(l=>l.trim()).filter(Boolean);

  const res = { level:null, term:null, type:null, exercises:[], situational:null };

  const lm = text.match(/السنة\s+(الأولى|الثانية|الثالثة|الرابعة)\s+متوسط/);
  if(lm) res.level = 'السنة ' + lm[1] + ' متوسط';
  const tm = text.match(/الفصل\s+(الأول|الثاني|الثالث)/);
  if(tm) res.term = tm[1];

  const isFard = /فرض/.test(text) && !/اختبار/.test(text);
  res.type = isFard ? 'فرض' : 'اختبار';

  const blocks = [];
  let cur=null;
  for(const line of lines){
    if(isExerciseHeader(line)){
      cur = { kind:'ex', header:line, lines:[] };
      blocks.push(cur);
    } else if(isSitHeader(line)){
      cur = { kind:'sit', header:line, lines:[] };
      blocks.push(cur);
    } else {
      if(cur) cur.lines.push(line);
    }
  }

  for(const b of blocks){
    const qs = splitQuestions(b.lines);
    if(b.kind==='ex' && qs.length){
      res.exercises.push({
        header:b.header,
        total: detectTotal(b.header) || '',
        questions: qs
      });
    }
    if(b.kind==='sit'){
      res.situational = { header:b.header, lines:b.lines };
    }
  }

  return res;
}

/* ============================================================
   قراءة الملفات
   ============================================================ */
function setStatus(html, cls){
  const el = document.getElementById('reader-status');
  el.innerHTML = cls ? '<span class="'+cls+'">'+html+'</span>' : html;
}

let correctorReadSequence = 0;
const correctorReadRequests = new Map();

function fileAsDataUrl(file){
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('تعذر قراءة الملف'));
    reader.readAsDataURL(file);
  });
}

function ensureExternalScript(src, globalName){
  if(window[globalName]) return Promise.resolve();
  if(window.parent !== window) return Promise.reject(new Error('القارئ المحلي غير متاح داخل المنصة.'));
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = () => window[globalName] ? resolve() : reject(new Error('تعذر تحميل مكتبة القراءة.'));
    script.onerror = () => reject(new Error('تعذر تحميل مكتبة القراءة؛ تحقق من الاتصال بالإنترنت.'));
    document.head.appendChild(script);
  });
}

async function extractFromFile(){
  const fi = document.getElementById('file-input');
  const file = fi.files[0];
  if(!file){ setStatus('اختر ملفاً أولاً.', 'err'); return; }
  setStatus('⏳ جاري قراءة الملف: ' + esc(file.name) + ' ...');
  try{
    // داخل المنصة يستعمل القارئ المحلي الموحّد (PDF/Office/OCR) دون CDNs.
    if(window.parent !== window){
      const requestId = String(++correctorReadSequence);
      correctorReadRequests.set(requestId, file.name);
      const dataUrl = await fileAsDataUrl(file);
      window.parent.postMessage({
        type: 'snv:read-correction-file', requestId, name: file.name,
        mimeType: file.type || '', dataUrl
      }, window.location.origin);
      return;
    }

    let text = '';
    const name = file.name.toLowerCase();
    if(name.endsWith('.pdf')) text = await readPdf(file);
    else if(name.endsWith('.docx')) text = await readDocx(file);
    else if(name.endsWith('.doc')) throw new Error('صيغة .doc القديمة غير مدعومة؛ حوّل الملف إلى .docx أو PDF.');
    else if(name.endsWith('.txt')) text = await file.text();
    else if(/\.(jpe?g|png)$/i.test(name)) text = await readImage(file);
    else throw new Error('صيغة غير مدعومة. المدعوم: PDF، DOCX، TXT، JPG، PNG.');

    text = cleanText(text);
    document.getElementById('txt-input').value = text;
    setStatus('✅ تم استخراج النص (' + text.length + ' حرفاً). اضغط «توليد الإجابة النموذجية» للتحليل.', 'ok');
  }catch(err){
    console.error(err);
    setStatus('❌ ' + esc(err.message || err), 'err');
  }
}
function cleanText(t){
  return (t||'')
    .replace(/\u00A0/g,' ')
    .replace(/[ \t]+/g,' ')
    .replace(/\n[ \t]+/g,'\n')
    .replace(/\n{3,}/g,'\n\n')
    .trim();
}
async function readPdf(file){
  await ensureExternalScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js', 'pdfjsLib');
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const data = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({data}).promise;
  let out='';
  for(let i=1;i<=pdf.numPages;i++){
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const items = content.items.map(it=>it.str);
    out += items.join(' ') + '\n';
  }
  if(!out.trim()) throw new Error('لم يُستخرج أي نص (قد يكون PDF صوراً ممسوحة). حوّل الملف إلى صور ثم استخدم زر قراءة الصور.');
  return out;
}
async function readDocx(file){
  await ensureExternalScript('https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js', 'mammoth');
  const buf = await file.arrayBuffer();
  const r = await mammoth.extractRawText({arrayBuffer: buf});
  return r.value;
}
async function readImage(file){
  await ensureExternalScript('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js', 'Tesseract');
  setStatus('⏳ جاري التعرف الضوئي على النص من الصورة (قد يستغرق دقيقة)...');
  const { data } = await Tesseract.recognize(file, 'ara');
  return data.text;
}

/* ============================================================
   التحليل + التوليد
   ============================================================ */
function applyTypeChange(){
  state.type = document.getElementById('sel-type').value;
  document.getElementById('sel-level').value = state.meta.level;
  if(state.type === 'فرض'){
    ensureFardRules();
  } else {
    if(state.exercises.length < 2) state.exercises.push(cloneExercise(state.exercises[0]));
  }
  renderMemo();
}
function ensureFardRules(){
  if(state.exercises.length > 3) state.exercises = state.exercises.slice(0,3);
  if(state.exercises.length < 2) state.exercises.push(blankExercise(state.exercises.length));
}
function applyMetaChange(){
  state.meta.level = document.getElementById('sel-level').value;
  state.meta.term = document.getElementById('sel-term').value;
  renderMemo();
}
function cloneExercise(ex){
  return JSON.parse(JSON.stringify(ex));
}
function blankExercise(idx){
  return { name: idx===0?'التمرين الأول': idx===1?'التمرين الثاني':'التمرين الثالث',
           total:'06', domain:'', resources:'', criteria:'',
           questions:[{q:'',a:'',mark:''},{q:'',a:'',mark:''},{q:'',a:'',mark:''}] };
}

function runGenerate(){
  const txt = document.getElementById('txt-input').value.trim();
  if(!txt){
    if(document.getElementById('reader-panel').hidden) toggleReader();
    setStatus('أدخل نص الموضوع في الخانة أو اقرأ ملفاً أولاً.', 'err');
    return;
  }
  // apply metadata from selectors
  state.type = document.getElementById('sel-type').value;
  state.meta.level = document.getElementById('sel-level').value;
  state.meta.term = document.getElementById('sel-term').value;

  const parsed = parseSubject(txt);
  if(parsed.level) state.meta.level = parsed.level;
  if(parsed.term) state.meta.term = parsed.term;
  if(state.type === 'فرض') { /* keep user-specified */ } else if(parsed.type === 'فرض') state.type = 'فرض';
  // actually if user selects فرض/اختبار، trust the select.
  state.type = document.getElementById('sel-type').value;

  // Build exercises
  let exs = parsed.exercises.slice();
  if(exs.length === 0){
    // fallback: use whole text as one exercise
    exs = [{ header:'التمرين الأول', total:'', questions: splitQuestions(txt.split(/\n/)) }];
  }
  // for فرض: truncate to 3 max, ensure at least 2
  if(state.type === 'فرض'){
    exs = exs.slice(0,3);
    while(exs.length < 2) exs.push({ header:'', total:'', questions:[] });
  }

  state.exercises = exs.map((ex, i) => {
    const total = ex.total || '';
    const questions = ex.questions.map(q => ({ q: q, a: '', mark: '' }));
    return {
      name: 'التمرين ' + (['الأول','الثاني','الثالث','الرابع'][i] || (i+1)),
      total: total,
      domain:'', resources:'', criteria:'',
      questions: questions
    };
  });

  // Situational (only if اختبار + present)
  if(state.type === 'اختبار' && parsed.situational){
    // keep default criteria structure but attach context? placeholders
    // We leave as-dots for teacher input.
  }

  // Generate model answers
  let aiCount = 0;
  state.exercises.forEach(ex => {
    ex.questions.forEach(q => {
      const g = genAnswerFor(q.q, state.meta.level);
      q.a = g.a; q.ai = g.ai; q.conf = g.conf;
      if(g.ai) aiCount++;
    });
  });

  renderMemo();
  const legend = document.getElementById('ai-legend');
  legend.classList.toggle('show', aiCount>0);
  document.getElementById('sel-level').value = state.meta.level;
  document.getElementById('sel-term').value = state.meta.term;
  document.getElementById('sel-type').value = state.type;
  setStatus('✅ تم تحليل الموضوع: ' + state.exercises.length + ' تمرين، ' + aiCount + ' سؤال. تم توليد إجابات مقترحة آلياً (باللون الأصفر) للمراجعة.', 'ok');
}

/* ============================================================
   الرسم (Rendering) — القالب الرسمي 3 صفحات
   ============================================================ */
function renderMemo(){
  const s = state;
  const docTitle = (s.type === 'فرض'
    ? 'فرض المراقبة المستمرة للفصل ' + s.meta.term
    : 'اختبار الفصل ' + s.meta.term) + ' في مادة ' + s.meta.subject;

  // جدول الموارد
  const resRows = s.exercises.map(ex => `
    <tr>
      <td>${esc(ex.name)}</td>
      <td class="dots">${ex.domain ? esc(ex.domain) : D(14)}</td>
      <td class="dots">${ex.resources ? esc(ex.resources) : D(40)}</td>
      <td class="dots">${ex.criteria ? esc(ex.criteria) : D(14)}</td>
    </tr>`).join('');

  const sitResRow = (s.type === 'اختبار') ? `
    <tr>
      <td>الوضعية الإدماجية</td>
      <td class="dots">${D(14)}</td>
      <td class="dots">${D(40)}</td>
      <td class="dots">${D(14)}</td>
    </tr>` : '';

  // الجزء الأول: التمارين
  const exHtml = s.exercises.map((ex, i) => renderExerciseTable(ex, i)).join('');

  // الجزء الثاني (اختبار فقط)
  const part2 = (s.type === 'اختبار') ? renderSituational() : '';

  // بيانات التصحيح البعدي
  const post = s.post;
  const pCount = post.count || '';
  const pPassed = post.passed || '';
  const pRate = post.rate || '...... %';
  const pAvg = post.average || '... / 20';

  const errorsRows = post.errors.map(e=>`
    <tr>
      <td>${esc(e.ex)}</td>
      <td>${esc(e.err)}</td>
      <td>${esc(e.type)}</td>
      <td>${esc(e.n)}</td>
      <td>${esc(e.why)}</td>
    </tr>`).join('');

  const planRows = post.plan.map(p=>`
    <tr>
      <td>${esc(p.goal)}</td>
      <td>${esc(p.act)}</td>
      <td>${esc(p.tool)}</td>
      <td>${esc(p.who)}</td>
    </tr>`).join('');

  const html = `
  <!-- ================= ورقة 1 ================= -->
  <div class="sheet">
    <div class="head">
      <div class="rep">الجمهورية الجزائرية الديمقراطية الشعبية</div>
      <div class="ministry">وزارة التربية الوطنية</div>
      <div class="meta-row">
        <div class="cell">مديرية التربية لولاية: ${esc(s.meta.willaya)}</div>
        <div class="cell">المتوسطة: ${dotsOr(s.meta.school,16)}</div>
        <div class="cell">المستوى: ${esc(s.meta.level)}</div>
        <div class="cell">السنة الدراسية: ${esc(s.meta.year)}</div>
        <div class="cell">المادة: ${esc(s.meta.subject)}</div>
        <div class="cell">الأستاذ(ة): ${esc(s.meta.teacher)}&nbsp;&nbsp;&nbsp;&nbsp;المدة: ${esc(s.meta.duration)}</div>
      </div>
      <hr class="rule">
    </div>

    <div class="memo-title">مذكرة التصحيح (الإجابة النموذجية وسلّم التنقيط)</div>
    <div class="memo-sub">${esc(docTitle)}</div>

    <div class="section-title">الموارد المعرفية المستهدفة في ${s.type === 'فرض' ? 'الفرض' : 'الاختبار'}</div>

    <table class="tpl">
      <colgroup><col style="width:20%"><col style="width:14%"><col style="width:40%"><col style="width:26%"></colgroup>
      <thead>
        <tr>
          <th>التمرين</th>
          <th>المقطع التعليمي</th>
          <th>الموارد المعرفية</th>
          <th>معايير ومؤشرات التقويم</th>
        </tr>
      </thead>
      <tbody>
        ${resRows}
        ${sitResRow}
      </tbody>
    </table>

    <div class="part-label">الجزء الأول: (12 نقطة)</div>
    ${exHtml}
  </div>

  <!-- ================= ورقة 2 ================= -->
  <div class="sheet">
    ${part2}

    <hr class="rule" style="margin-top:14px;">

    <div class="sub-label">التصحيح البعدي وتحليل النتائج</div>
    <div class="ex-label" style="margin-top:8px;">1) نتائج القسم:</div>
    <table class="tpl">
      <colgroup><col style="width:25%"><col style="width:25%"><col style="width:25%"><col style="width:25%"></colgroup>
      <thead>
        <tr>
          <th>عدد المتعلمين</th>
          <th>المتحصلون على 10/20 فأكثر</th>
          <th>نسبة النجاح</th>
          <th>معدل القسم</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>${esc(pCount)}</td>
          <td>${esc(pPassed)}</td>
          <td>${esc(pRate)}</td>
          <td>${esc(pAvg)}</td>
        </tr>
      </tbody>
    </table>

    <div class="ex-label" style="margin-top:14px;">2) الأخطاء المتكررة (تُسجَّل بعد تصحيح أوراق المتعلمين):</div>
    <table class="tpl">
      <colgroup><col style="width:18%"><col style="width:34%"><col style="width:16%"><col style="width:14%"><col style="width:18%"></colgroup>
      <thead>
        <tr>
          <th>التمرين / السؤال</th>
          <th>الخطأ المتكرر</th>
          <th>نوعه (معرفي / منهجي / لغوي)</th>
          <th>عدد المتعلمين</th>
          <th>سببه المحتمل</th>
        </tr>
      </thead>
      <tbody>
        ${errorsRows}
      </tbody>
    </table>
  </div>

  <!-- ================= ورقة 3 ================= -->
  <div class="sheet">
    <table class="tpl">
      <colgroup><col style="width:18%"><col style="width:34%"><col style="width:16%"><col style="width:14%"><col style="width:18%"></colgroup>
      <thead>
        <tr>
          <th>التمرين / السؤال</th>
          <th>الخطأ المتكرر</th>
          <th>نوعه (معرفي / منهجي / لغوي)</th>
          <th>عدد المتعلمين</th>
          <th>سببه المحتمل</th>
        </tr>
      </thead>
      <tbody>
        <tr><td></td><td></td><td></td><td></td><td></td></tr>
        <tr><td></td><td></td><td></td><td></td><td></td></tr>
      </tbody>
    </table>

    <div class="ex-label" style="margin-top:16px;">3) خطة المعالجة (حلول المعالجة البيداغوجية):</div>
    <table class="tpl">
      <colgroup><col style="width:25%"><col style="width:25%"><col style="width:25%"><col style="width:25%"></colgroup>
      <thead>
        <tr>
          <th>الهدف المعالج (المورد المستهدف)</th>
          <th>النشاط العلاجي المقترح</th>
          <th>الوسيلة / السند</th>
          <th>المتعلمون المعنيون</th>
        </tr>
      </thead>
      <tbody>
        ${planRows}
      </tbody>
    </table>

    <hr class="rule" style="margin-top:18px;">

    <div class="sub-label" style="font-size:14px;text-align:right;color:var(--blue-text);">ملاحظات خاصة بالتصحيح:</div>
    <div class="notes-lines">
      ${post.notes.map(n=> `<div>${esc(n)}</div>`).join('')}
    </div>

    <div class="sign-grid">
      <div>
        الأستاذ(ة) المصحح(ة)
        <div class="line">${esc(s.meta.teacher)}</div>
      </div>
      <div>
        السيد(ة) المفتش(ة)
        <div class="line">....................</div>
      </div>
      <div>
        السيد(ة) المدير(ة)
        <div class="line">....................</div>
      </div>
    </div>
  </div>`;

  document.getElementById('memo-root').innerHTML = html;
  // After re-render, reapply edit mode if needed
  if(editMode) applyEditMode(true);
}

function renderExerciseTable(ex, idx){
  const rows = ex.questions.map((q,i)=>{
    const ansCell = q.a
      ? `<span class="q-ref">${esc(q.q || '')}</span><span class="ans-txt">${esc(q.a)}</span>`
      : D(50);
    return `
      <tr>
        <td class="center">${i+1}</td>
        <td class="${q.ai?'ai':''}">${ansCell}</td>
        <td>${q.mark ? esc(q.mark) : '... ن'}</td>
        <td></td>
      </tr>`;
  }).join('');

  // total from ex.total or computed
  let total = ex.total;
  if(!total){
    const s = ex.questions.reduce((acc,q)=>acc + numOr(q.mark),0);
    total = s ? String(s).padStart(2,'0') : '06';
  }

  return `
    <div class="ex-label">${esc(ex.name)}: (${esc(total)} نقطة)</div>
    <table class="tpl">
      <colgroup><col style="width:10%"><col style="width:52%"><col style="width:18%"><col style="width:20%"></colgroup>
      <thead>
        <tr>
          <th>السؤال</th>
          <th>عناصر الإجابة</th>
          <th>ت. الجزئي</th>
          <th>المجموع</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
      <tfoot>
        <tr>
          <td colspan="3" class="center">مجموع النقاط</td>
          <td class="tot-mark">${esc(total)} ن</td>
        </tr>
      </tfoot>
    </table>`;
}

function renderSituational(){
  const sit = state.situational;
  if(!sit) return '';
  let rows = '';
  sit.criteria.forEach((c, ci) => {
    c.indicators.forEach((ind, ii) => {
      rows += '<tr>';
      if(ii===0){
        rows += `<td rowspan="${c.indicators.length}" class="crit-cell">المعيار<br>:${ci+1}<br>${esc(c.name)}</td>`;
      }
      rows += `<td class="dots">${ind.t ? esc(ind.t) : esc(ind.l) + ' – ' + D(40)}</td>`;
      rows += `<td>${ind.m ? esc(ind.m) : '... ن'}</td>`;
      if(ii===0){
        rows += `<td rowspan="${c.indicators.length}"></td>`;
      }
      rows += '</tr>';
    });
  });
  const m = sit.mastery;
  rows += `
    <tr>
      <td>المعيار<br>:4<br>الإتقان</td>
      <td class="right">${esc(m.text)}</td>
      <td>${esc(m.mark)}</td>
      <td>${esc(m.total)}</td>
    </tr>`;

  return `
    <div class="part-label">الجزء الثاني: الوضعية الإدماجية (${esc(sit.total)} نقطة)</div>
    <table class="tpl">
      <colgroup><col style="width:16%"><col style="width:48%"><col style="width:18%"><col style="width:18%"></colgroup>
      <thead>
        <tr>
          <th>المعيار</th>
          <th>مؤشرات التصحيح (عناصر الإجابة المنتظرة)</th>
          <th>ت. الجزئي</th>
          <th>المجموع</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
      <tfoot>
        <tr>
          <td colspan="3" class="center">مجموع نقاط الوضعية الإدماجية</td>
          <td class="tot-mark">${esc(sit.total)} ن</td>
        </tr>
      </tfoot>
    </table>`;
}

/* ============================================================
   التعديل والتصدير والطباعة
   ============================================================ */
let editMode = false;
function applyEditMode(on){
  document.querySelectorAll('.sheet td, .sheet th, .sheet .dots, .memo-sub, .meta-row .dots').forEach(el=>{
    el.setAttribute('contenteditable', on ? 'true' : 'false');
  });
}
function toggleEdit(){
  editMode = !editMode;
  applyEditMode(editMode);
  document.getElementById('btn-edit').textContent = editMode ? '✅ إنهاء التعديل' : '✏️ وضع التعديل';
}
function toggleReader(){
  const p = document.getElementById('reader-panel');
  p.hidden = !p.hidden;
}
function exportWord(){
  const style = document.querySelector('style').innerHTML;
  const sheets = document.querySelectorAll('.sheet');
  let bodyHtml = '';
  sheets.forEach((s,i)=>{
    bodyHtml += '<div class="sheet">' + s.innerHTML + '</div>';
    if(i < sheets.length-1) bodyHtml += '<br clear="all" style="page-break-before:always" />';
  });
  const html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office"
          xmlns:w="urn:schemas-microsoft-com:office:word"
          xmlns="http://www.w3.org/TR/REC-html40" dir="rtl" lang="ar">
    <head><meta charset="utf-8"><style>${style} @page{size:A4;margin:12mm;} body{background:#fff;} .toolbar,.reader-panel,.ai-legend{display:none;}</style></head>
    <body>${bodyHtml}</body></html>`;
  const blob = new Blob(['\ufeff', html], {type:'application/msword'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'مذكرة_التصحيح_علوم_الطبيعة_والحياة.doc';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
function resetAll(){
  if(confirm('هل تريد استرجاع القالب الأصلي وحذف كل ما كُتب فيه؟')){
    location.reload();
  }
}

/* ============================================================
   نقل مسودة المساعد من المنصة إلى المصحح
   ============================================================ */
function applyPlatformDraft(draft){
  if(!draft || typeof draft !== 'object') return;
  const text = value => value == null ? '' : String(value);
  const list = value => Array.isArray(value) ? value : [];
  const levelLabels = {
    '1am': 'السنة الأولى متوسط',
    '2am': 'السنة الثانية متوسط',
    '3am': 'السنة الثالثة متوسط',
    '4am': 'السنة الرابعة متوسط'
  };
  const termLabels = { '1': 'الأول', '2': 'الثاني', '3': 'الثالث' };
  const resources = list(draft.resources);
  const sourceExercises = list(draft.exercises).filter(ex => !ex.part || ex.part === 1);
  const ordinals = ['الأول', 'الثاني', 'الثالث', 'الرابع'];
  const exerciseCount = draft.examType === 'فرض'
    ? Math.min(3, Math.max(2, sourceExercises.length || 2))
    : Math.max(2, sourceExercises.length);

  state.meta.willaya = text(draft.directorate) || state.meta.willaya;
  state.meta.school = text(draft.schoolName) || state.meta.school;
  state.meta.level = levelLabels[draft.level] || text(draft.level) || state.meta.level;
  state.meta.year = text(draft.schoolYear) || state.meta.year;
  state.meta.teacher = text(draft.teacherName) || state.meta.teacher;
  state.meta.duration = text(draft.duration) || state.meta.duration;
  state.meta.term = termLabels[draft.term] || text(draft.term) || state.meta.term;
  state.meta.subject = 'علوم الطبيعة والحياة';
  state.type = draft.examType === 'فرض' ? 'فرض' : 'اختبار';

  state.exercises = Array.from({ length: exerciseCount }, (_, index) => {
    const source = sourceExercises[index] || {};
    const resource = resources.find(item => item.exerciseLabel === source.label) || resources[index] || {};
    const sourceQuestions = list(source.questions);
    const questions = sourceQuestions.length
      ? sourceQuestions.map(question => ({
          q: text(question.text), a: text(question.expected), mark: text(question.points), ai: false
        }))
      : [{ q: '', a: '', mark: '' }, { q: '', a: '', mark: '' }, { q: '', a: '', mark: '' }];
    return {
      name: text(source.label) || 'التمرين ' + (ordinals[index] || (index + 1)),
      total: text(source.declaredPoints),
      domain: text(resource.maqta),
      resources: text(resource.knowledge),
      criteria: text(resource.criteria),
      questions
    };
  });

  const integration = draft.integration || {};
  const sourceCriteria = list(integration.criteria);
  state.situational.total = text(integration.declaredPoints) || state.situational.total;
  state.situational.criteria = state.situational.criteria.map((base, index) => {
    const source = sourceCriteria.find(item => item.key === base.key) || sourceCriteria[index];
    if(!source) return base;
    return {
      name: text(source.label).replace(/^المعيار\s*\d+\s*:\s*/, '') || base.name,
      indicators: list(source.indicators).map((indicator, indicatorIndex) => ({
        l: (indicatorIndex + 1) + 'ت', t: text(indicator.text), m: text(indicator.points)
      }))
    };
  });
  const itqan = sourceCriteria.find(item => item.key === 'itqan');
  const itqanIndicator = itqan && list(itqan.indicators)[0];
  if(itqanIndicator){
    state.situational.mastery.text = text(itqanIndicator.text);
    state.situational.mastery.mark = text(itqanIndicator.points);
  }

  const results = draft.results || {};
  state.post.count = text(results.learners);
  state.post.passed = text(results.above10);
  state.post.rate = text(results.passRate);
  state.post.average = text(results.average);
  const errors = list(draft.errors).map(error => ({
    ex: text(error.exercise), err: text(error.error), type: text(error.kind),
    n: text(error.learners), why: text(error.cause)
  }));
  state.post.errors = [0, 1].map(index => errors[index] || { ex: '', err: '', type: '', n: '', why: '' });
  const plan = list(draft.remediation).map(item => ({
    goal: text(item.objective), act: text(item.activity), tool: text(item.support), who: text(item.learners)
  }));
  state.post.plan = [0, 1, 2, 3].map(index => plan[index] || { goal: '', act: '', tool: '', who: '' });
  const notes = list(draft.notes);
  state.post.notes = [0, 1, 2].map(index => text(notes[index]));

  const setSelector = (id, value) => {
    const selector = document.getElementById(id);
    if(selector && value) selector.value = value;
  };
  setSelector('sel-type', state.type);
  setSelector('sel-level', state.meta.level);
  setSelector('sel-term', state.meta.term);
  renderMemo();
  document.getElementById('ai-legend').classList.remove('show');
  setStatus('✅ تم نقل مسودة المساعد إلى المصحح. راجع الإجابات والنقاط قبل الاعتماد.', 'ok');
}

window.addEventListener('message', event => {
  if(event.origin !== window.location.origin || event.source !== window.parent) return;
  const data = event.data;
  if(!data) return;
  if(data.type === 'snv:load-correction-draft') applyPlatformDraft(data.draft);
  if(data.type === 'snv:correction-file-result' && correctorReadRequests.has(data.requestId)){
    correctorReadRequests.delete(data.requestId);
    const text = cleanText(data.text || '');
    document.getElementById('txt-input').value = text;
    if(data.error){
      setStatus('❌ ' + esc(data.error), 'err');
    }else if(text){
      const notes = Array.isArray(data.notes) ? data.notes.filter(Boolean).map(esc).join(' ') : '';
      setStatus('✅ تم استخراج النص (' + text.length + ' حرفاً). ' + notes + ' اضغط «توليد الإجابة النموذجية» للتحليل.', 'ok');
    }else{
      setStatus('❌ ' + esc(data.needsVision ? 'لم يُقرأ نص من الملف؛ جرّب صورة أوضح أو أدخل النص يدوياً.' : 'لم يُستخرج نص من الملف؛ راجع صيغته أو أدخل النص يدوياً.'), 'err');
    }
  }
});

/* ============================================================
   التهيئة وروابط الأزرار (بدون event handlers مضمّنة)
   ============================================================ */
renderMemo();
const correctorActions = {
  toggleReader, runGenerate, learnFromMemo, exportWord, toggleEdit, resetAll,
  applyTypeChange, applyMetaChange, extractFromFile, learnFromFile, exportLearned, clearLearned
};
document.querySelectorAll('[data-action]').forEach(element => {
  const action = element.getAttribute('data-action');
  const eventName = element.tagName === 'SELECT' || element.type === 'file' ? 'change' : 'click';
  element.addEventListener(eventName, event => {
    if(action === 'print'){ window.print(); return; }
    if(action === 'runSmartAnalysis'){ runSmartAnalysis(true); return; }
    if(action === 'importLearnedFile'){ importLearnedFile(event); return; }
    if(correctorActions[action]) correctorActions[action]();
  });
});
