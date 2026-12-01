import { mountSharedUI, openKhifaAuth } from './auth-ui.js';
import { escapeHtml, formatMoney, mapSupabaseError } from './core.js';
import { AVATAR_BUCKET, PROJECT_IMAGES_BUCKET, supabase } from './supabase.js';

const context = await mountSharedUI();
const searchInput = document.getElementById('search');
const categorySections = document.getElementById('categorySections');
const emptyBox = document.getElementById('empty');
const searchToggle = document.getElementById('searchToggle');
const searchPanel = document.getElementById('navSearchPanel');
const typeToggle = document.getElementById('typeMenuToggle');
const typeMenu = document.getElementById('typeMenu');
const categoryChips = document.getElementById('categoryChips');
const bentoCardsGrid = document.getElementById('bentoCardsGrid');
const hero = document.getElementById('heroInteractiveContainer');
const heroCanvas = document.getElementById('heroNodeCanvas');

const CATEGORY_ORDER = [
  { slug: 'websites', name: 'المواقع الإلكترونية' },
  { slug: 'ecommerce', name: 'المتاجر الإلكترونية' },
  { slug: 'mobile-apps', name: 'تطبيقات الهاتف' },
  { slug: 'saas', name: 'البرمجيات كخدمة' },
  { slug: 'domains', name: 'النطاقات' },
  { slug: 'templates', name: 'القوالب والواجهات' },
  { slug: 'digital-tools', name: 'الأدوات الرقمية' },
];
const BUYER_STEPS = [
  ['استكشف المشاريع', 'تصفح الإعلانات المنشورة واستخدم البحث والتصنيفات.'],
  ['أنشئ حسابك المناسب', 'اختر حساب مشتري لتقديم العروض أو حساب بائع لإدارة مشاريعك.'],
  ['قدّم عرضاً', 'راجع بيانات المشروع وأرسل عرض شراء لصاحبه.'],
  ['تابع المراجعة', 'تخضع الإعلانات لمراجعة الإدارة قبل نشرها في السوق.'],
];
const SELLER_STEPS = [
  ['جهّز ملفك الشخصي', 'أضف صورة ونبذة قصيرة تعرّف المشترين بك وبنشاطك.'],
  ['أضف مشروعك', 'أكمل بيانات مشروعك وأرسل الإعلان لمراجعة الإدارة.'],
  ['استقبل عروض المشترين وتفاوض عبر المحادثة', 'تابع العروض الواردة وناقش التفاصيل مباشرةً مع المهتمين.'],
  ['أتمم البيع بأمان', 'اتفقا على الأصول وخطوات النقل وتحققا من التسليم.'],
];
const STEP_ICONS = [
  '<svg viewBox="0 0 72 64" fill="none" aria-hidden="true"><rect x="5" y="7" width="39" height="31" rx="5" fill="#FFFFFF" stroke="#0B0F19" stroke-width="2.5"/><path d="M13 16h8m5 0h10M13 23h11m5 0h7M13 30h5m7 0h11" stroke="#2563EB" stroke-width="3" stroke-linecap="round"/><circle cx="48" cy="40" r="12" fill="#F3F5F9" stroke="#2563EB" stroke-width="3.5"/><path d="m57 49 9 9" stroke="#0B0F19" stroke-width="4" stroke-linecap="round"/></svg>',
  '<svg viewBox="0 0 72 64" fill="none" aria-hidden="true"><circle cx="30" cy="18" r="10" fill="#FFFFFF" stroke="#0B0F19" stroke-width="2.5"/><path d="M12 52c1-12 8-19 18-19s17 7 18 19" fill="#F3F5F9" stroke="#2563EB" stroke-width="3"/><rect x="45" y="28" width="22" height="25" rx="4" fill="#FFFFFF" stroke="#0B0F19" stroke-width="2"/><path d="M50 28v-5h12v5m-12 11h12m-12 6h8" stroke="#2563EB" stroke-width="2" stroke-linecap="round"/></svg>',
  '<svg viewBox="0 0 72 64" fill="none" aria-hidden="true"><path d="m7 20 13-8 13 8-8 8-6-4-6 5-6-9Zm58 0-13-8-13 8 8 8 6-4 6 5 6-9Z" fill="#F3F5F9" stroke="#0B0F19" stroke-width="2.5" stroke-linejoin="round"/><path d="m22 31 8 9c3 3 7-1 5-4l-5-6m6 1 6 8c2 3 7 0 5-3l-6-8m7 3 5 7c2 3 6 0 4-3l-8-12m-25 3-4 5c-2 3 2 6 5 3l4-4m18 16c7-1 11-5 12-12" stroke="#2563EB" stroke-width="3" stroke-linecap="round"/><path d="M34 24h4" stroke="#0B0F19" stroke-width="3" stroke-linecap="round"/></svg>',
  '<svg viewBox="0 0 72 64" fill="none" aria-hidden="true"><path d="M36 5 59 14v16c0 14-9 23-23 29C22 53 13 44 13 30V14L36 5Z" fill="#F3F5F9" stroke="#0B0F19" stroke-width="3"/><path d="m25 32 8 8 16-18" stroke="#2563EB" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="61" cy="9" r="3" fill="#2563EB"/><circle cx="9" cy="43" r="2" fill="#0B0F19"/></svg>',
];

const CATEGORY_ART = {
  websites: '<svg viewBox="0 0 180 140" fill="none" aria-hidden="true"><rect x="22" y="20" width="136" height="96" rx="15" fill="#FFFFFF" stroke="#0B0F19" stroke-width="5"/><path d="M22 42h136" stroke="#0B0F19" stroke-width="5"/><circle cx="39" cy="31" r="4" fill="#2563EB"/><circle cx="53" cy="31" r="4" fill="#0B0F19"/><circle cx="67" cy="31" r="4" fill="#F3F5F9" stroke="#0B0F19" stroke-width="2"/><rect x="38" y="58" width="42" height="42" rx="8" fill="#2563EB"/><path d="M93 62h46M93 75h34M93 89h40" stroke="#0B0F19" stroke-width="6" stroke-linecap="round"/></svg>',
  ecommerce: '<svg viewBox="0 0 180 140" fill="none" aria-hidden="true"><rect x="32" y="24" width="116" height="92" rx="16" fill="#FFFFFF" stroke="#0B0F19" stroke-width="5"/><path d="M32 50h116" stroke="#0B0F19" stroke-width="5"/><rect x="49" y="66" width="34" height="33" rx="7" fill="#2563EB"/><rect x="93" y="66" width="37" height="8" rx="4" fill="#0B0F19"/><rect x="93" y="82" width="29" height="7" rx="3.5" fill="#2563EB"/><rect x="93" y="96" width="37" height="6" rx="3" fill="#0B0F19"/></svg>',
  'mobile-apps': '<svg viewBox="0 0 180 140" fill="none" aria-hidden="true"><rect x="57" y="8" width="66" height="124" rx="17" fill="#0B0F19"/><rect x="63" y="20" width="54" height="99" rx="9" fill="#FFFFFF"/><rect x="70" y="34" width="19" height="19" rx="5" fill="#2563EB"/><rect x="94" y="34" width="16" height="19" rx="5" fill="#F3F5F9" stroke="#0B0F19" stroke-width="2"/><rect x="70" y="60" width="40" height="7" rx="3.5" fill="#0B0F19"/><rect x="70" y="74" width="31" height="6" rx="3" fill="#2563EB"/><rect x="70" y="88" width="40" height="20" rx="6" fill="#F3F5F9" stroke="#0B0F19" stroke-width="2"/></svg>',
  saas: '<svg viewBox="0 0 180 140" fill="none" aria-hidden="true"><path d="m90 18 59 31-59 31-59-31 59-31Z" fill="#FFFFFF" stroke="#0B0F19" stroke-width="4"/><path d="m31 64 59 31 59-31" fill="#2563EB" stroke="#0B0F19" stroke-width="4" stroke-linejoin="round"/><path d="m31 80 59 31 59-31" fill="#F3F5F9" stroke="#0B0F19" stroke-width="4" stroke-linejoin="round"/></svg>',
  domains: '<svg viewBox="0 0 180 140" fill="none" aria-hidden="true"><circle cx="90" cy="67" r="49" fill="#FFFFFF" stroke="#0B0F19" stroke-width="5"/><path d="M41 67h98M90 18c14 14 21 30 21 49s-7 35-21 49c-14-14-21-30-21-49s7-35 21-49Z" stroke="#2563EB" stroke-width="4"/><path d="M53 42h74M53 92h74" stroke="#0B0F19" stroke-width="3"/><rect x="65" y="103" width="50" height="23" rx="11.5" fill="#0B0F19"/><circle cx="127" cy="28" r="8" fill="#2563EB"/></svg>',
  templates: '<svg viewBox="0 0 180 140" fill="none" aria-hidden="true"><rect x="25" y="22" width="112" height="84" rx="12" fill="#FFFFFF" stroke="#0B0F19" stroke-width="4" transform="rotate(-8 25 22)"/><rect x="47" y="32" width="111" height="83" rx="12" fill="#F3F5F9" stroke="#0B0F19" stroke-width="4"/><rect x="61" y="47" width="30" height="26" rx="5" fill="#2563EB"/><path d="M101 50h41M101 61h31M61 84h81M61 96h62" stroke="#0B0F19" stroke-width="5" stroke-linecap="round"/></svg>',
  'digital-tools': '<svg viewBox="0 0 180 140" fill="none" aria-hidden="true"><path d="m90 15 19 17 24-2 5 24 18 17-18 18-5 24-24-2-19 17-19-17-24 2-5-24-18-18 18-17 5-24 24 2 19-17Z" fill="#F3F5F9" stroke="#0B0F19" stroke-width="4"/><circle cx="90" cy="73" r="28" fill="#FFFFFF" stroke="#2563EB" stroke-width="5"/><path d="M90 53v40M70 73h40" stroke="#0B0F19" stroke-width="7" stroke-linecap="round"/><circle cx="137" cy="31" r="8" fill="#2563EB"/></svg>',
};

let projects = [];
let categories = [];
let serviceProviders = [];
let serviceRequestTarget = null;

function currentSteps() {
  return context?.profile?.account_type === 'seller' ? SELLER_STEPS : BUYER_STEPS;
}

function avatarMarkup(profile, className = 'provider-avatar') {
  const name = profile?.display_name || 'بائع';
  const path = profile?.avatar_url;
  const src = path
    ? (/^https?:\/\//i.test(path) ? path : supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl)
    : '';
  return `<span class="${className}">${src ? `<img src="${escapeHtml(src)}" alt="" loading="lazy">` : escapeHtml(name.trim().charAt(0) || 'ب')}</span>`;
}

function projectImage(project) {
  const image = [...(project.project_images || [])].sort((a, b) => a.sort_order - b.sort_order)[0];
  if (!image?.storage_path) return `<div class="cover project-placeholder" aria-hidden="true"><svg viewBox="0 0 64 64"><rect x="8" y="10" width="48" height="42" rx="6"/><path d="M8 22h48M17 16h1m7 0h1m7 0h1M17 31h13m-13 7h28m-28 7h21"/></svg></div>`;
  const { data } = supabase.storage.from(PROJECT_IMAGES_BUCKET).getPublicUrl(image.storage_path);
  return `<div class="cover"><img src="${escapeHtml(data.publicUrl)}" alt="صورة ${escapeHtml(project.title)}" loading="lazy"></div>`;
}

function renderProject(project) {
  return `<a class="market-card" href="/project?id=${encodeURIComponent(project.id)}" aria-label="تفاصيل ${escapeHtml(project.title)}">
    ${projectImage(project)}
    <div class="card-body"><h4>${escapeHtml(project.title)}</h4><div class="price">${formatMoney(project.price_amount, project.currency)}</div></div>
  </a>`;
}

function renderProvider(profile) {
  return `<article class="provider-card">
    ${avatarMarkup(profile)}
    <div class="provider-info"><strong>${escapeHtml(profile.display_name || 'مقدم خدمة')}</strong><p>${escapeHtml((profile.bio || 'مقدم خدمة على خِفّة').slice(0, 30))}</p></div>
    <button type="button" data-service-request="${escapeHtml(profile.id)}">طلب خدمة</button>
  </article>`;
}

function renderCategoryCard({ slug, name, count }) {
  return `<article class="bento-card" data-category-card="${slug}">
    <div class="bento-card-heading"><h3><a href="#category-${slug}">${escapeHtml(name)}</a></h3><span class="category-count">${count.toLocaleString('ar-DZ')} مشروع</span></div>
    <div class="category-illustration">${CATEGORY_ART[slug] || CATEGORY_ART.websites}</div>
    <div class="card-cutout-corner"><a class="card-cutout-link" href="#category-${slug}" aria-label="استكشف مشاريع ${escapeHtml(name)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m0 0 6-6m-6 6 6 6"/></svg></a></div>
  </article>`;
}

function render() {
  const query = (searchInput?.value || '').trim().toLocaleLowerCase('ar');
  const visibleCategories = CATEGORY_ORDER.map(({ slug, name }) => {
    const category = categories.find((entry) => entry.slug === slug);
    const categoryProjects = category
      ? projects.filter((project) => {
        const text = `${project.title} ${project.description || ''} ${project.project_categories?.name || ''}`.toLocaleLowerCase('ar');
        return project.category_id === category.id && text.includes(query);
      })
      : [];
    const providers = slug === 'saas'
      ? serviceProviders.filter((profile) => `${profile.display_name || ''} ${profile.bio || ''}`.toLocaleLowerCase('ar').includes(query))
      : [];
    return { slug, name, category, categoryProjects, providers, count: categoryProjects.length + providers.length };
  });
  if (categoryChips) {
    categoryChips.innerHTML = CATEGORY_ORDER.map(({ slug, name }) =>
      `<a class="category-pill" href="#category-${slug}">${escapeHtml(name)}</a>`
    ).join('');
  }
  if (bentoCardsGrid) bentoCardsGrid.innerHTML = visibleCategories.map(renderCategoryCard).join('');
  let visibleItems = 0;

  categorySections.innerHTML = visibleCategories.filter(({ category }) => category).map(({ slug, name, categoryProjects, providers, count: itemCount }) => {
    visibleItems += itemCount;
    const rowContent = itemCount
      ? `${categoryProjects.map(renderProject).join('')}${providers.map(renderProvider).join('')}`
      : '<p class="category-empty">لا توجد مشاريع منشورة في هذا التصنيف حالياً.</p>';
    return `<section class="category-section" id="category-${slug}" data-category-section="${slug}">
      <div class="category-heading"><h3>${escapeHtml(name)}</h3><button class="view-more" type="button" data-view-more="${slug}" aria-expanded="false" ${itemCount ? '' : 'disabled'}>عرض المزيد</button></div>
      <div class="category-row" data-category-row="${slug}">${rowContent}</div>
    </section>`;
  }).join('');

  categorySections.querySelectorAll('[data-view-more]').forEach((button) => button.addEventListener('click', () => {
    const row = categorySections.querySelector(`[data-category-row="${CSS.escape(button.dataset.viewMore)}"]`);
    const expanded = row.classList.toggle('expanded');
    button.setAttribute('aria-expanded', String(expanded));
    button.textContent = expanded ? 'عرض أقل' : 'عرض المزيد';
  }));
  categorySections.querySelectorAll('[data-service-request]').forEach((button) => button.addEventListener('click', () => openServiceRequest(button.dataset.serviceRequest)));

  emptyBox.textContent = query && !visibleItems ? 'لا توجد نتائج تطابق البحث في التصنيفات المتاحة.' : '';
  emptyBox.style.display = query && !visibleItems ? 'block' : 'none';
}

function renderTypeMenu() {
  const orderedCategories = CATEGORY_ORDER
    .map((item) => ({ ...item, category: categories.find((category) => category.slug === item.slug) }))
    .filter((item) => item.category);
  typeMenu.innerHTML = orderedCategories.map(({ slug, name }) =>
    `<a href="#category-${slug}" role="menuitem" data-type-link>${escapeHtml(name)}</a>`
  ).join('');
  typeMenu.querySelectorAll('[data-type-link]').forEach((link) => link.addEventListener('click', (event) => {
    event.preventDefault();
    if (searchInput.value) searchInput.value = '';
    render();
    document.getElementById(link.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' });
    typeMenu.hidden = true;
    typeToggle.setAttribute('aria-expanded', 'false');
  }));
}

function setSteps() {
  const steps = currentSteps();
  const root = document.getElementById('dealSteps');
  if (!root) return;
  root.innerHTML = steps.map(([title, subtitle], index) =>
    `<article class="step"><b>${String(index + 1).padStart(2, '0')}</b>${STEP_ICONS[index]}<h3>${escapeHtml(title)}</h3><p>${escapeHtml(subtitle)}</p></article>`
  ).join('');
  const lead = document.getElementById('stepsLead');
  if (lead) lead.textContent = context?.profile?.account_type === 'seller'
    ? 'خطوات واضحة لعرض مشروعك والتفاوض مع المشترين.'
    : 'من استكشاف المشروع إلى متابعة المراجعة، كل خطوة واضحة.';
}

function mountServiceRequestDialog() {
  const backdrop = document.createElement('div');
  backdrop.className = 'service-request-backdrop';
  backdrop.id = 'serviceRequestBackdrop';
  backdrop.innerHTML = `<section class="service-request-dialog" role="dialog" aria-modal="true" aria-labelledby="serviceRequestTitle">
    <h2 id="serviceRequestTitle">طلب خدمة من البائع</h2>
    <p>اكتب ما تحتاجه وسنرسل طلبك مباشرةً إلى مقدم الخدمة.</p>
    <form id="serviceRequestForm"><label for="serviceRequestMessage">تفاصيل طلبك</label><textarea id="serviceRequestMessage" maxlength="2000" required placeholder="اشرح الخدمة المطلوبة والنتيجة التي تبحث عنها…"></textarea><p id="serviceRequestStatus" role="status" aria-live="polite"></p><div class="service-request-actions"><button class="service-request-submit" type="submit">إرسال الطلب</button><button class="service-request-cancel" id="serviceRequestCancel" type="button">إلغاء</button></div></form>
  </section>`;
  document.body.append(backdrop);
  const form = document.getElementById('serviceRequestForm');
  const message = document.getElementById('serviceRequestMessage');
  const status = document.getElementById('serviceRequestStatus');
  const close = () => backdrop.classList.remove('open');
  document.getElementById('serviceRequestCancel').addEventListener('click', close);
  backdrop.addEventListener('click', (event) => { if (event.target === backdrop) close(); });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(); });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!context) return openKhifaAuth('choose');
    if (context.suspended) { status.textContent = 'الحساب موقوف مؤقتاً ولا يمكنه إرسال طلبات.'; return; }
    if (context.profile?.account_type !== 'buyer') { status.textContent = 'إرسال طلب الخدمة متاح لحساب المشتري فقط.'; return; }
    const details = message.value.trim();
    if (!details) { status.textContent = 'اكتب تفاصيل الخدمة المطلوبة أولاً.'; return; }
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    status.textContent = 'جارٍ إرسال طلبك…';
    try {
      const { error } = await supabase.from('service_requests').insert({
        buyer_id: context.user.id,
        seller_id: serviceRequestTarget,
        message: details,
      });
      if (error) throw error;
      status.textContent = 'تم إرسال طلب الخدمة إلى البائع.';
      form.reset();
      window.setTimeout(close, 1200);
    } catch (error) {
      console.error('Service request could not be sent.', error);
      status.textContent = mapSupabaseError(error);
    } finally {
      button.disabled = false;
    }
  });
}

function openServiceRequest(sellerId) {
  if (!context) return openKhifaAuth('choose');
  if (context.profile?.account_type !== 'buyer') return alert('طلب الخدمات متاح لحساب المشتري فقط.');
  serviceRequestTarget = sellerId;
  const status = document.getElementById('serviceRequestStatus');
  if (status) status.textContent = '';
  document.getElementById('serviceRequestBackdrop')?.classList.add('open');
  document.getElementById('serviceRequestMessage')?.focus();
}

function mountHowDialog() {
  const backdrop = document.createElement('div');
  backdrop.className = 'khifa-how-backdrop';
  backdrop.id = 'khifaHowBackdrop';
  const cards = currentSteps().map(([title, subtitle], index) =>
    `<article class="khifa-how-card"><span class="num">${String(index + 1).padStart(2, '0')}</span><h3>${escapeHtml(title)}</h3><p>${escapeHtml(subtitle)}</p></article>`
  ).join('');
  backdrop.innerHTML = `<section class="khifa-how-dialog" role="dialog" aria-modal="true" aria-labelledby="khifaHowTitle">
    <button type="button" class="khifa-how-close" aria-label="إغلاق">×</button>
    <h2 id="khifaHowTitle">كيف تعمل منصة خِفّة؟</h2>
    <p class="khifa-how-lead">تجمع خِفّة أصحاب المشاريع الرقمية والباحثين عن فرص جاهزة للبيع والشراء في مكان واحد.</p>
    <div class="khifa-how-grid">${cards}</div>
    <div class="khifa-how-note">لا تتضمن خِفّة حالياً خدمة حجز أو تحويل أموال؛ اتفق الطرفان على شروط الصفقة خارج المنصة.</div>
  </section>`;
  document.body.append(backdrop);
  const close = () => backdrop.classList.remove('open');
  backdrop.querySelector('button').addEventListener('click', close);
  backdrop.addEventListener('click', (event) => { if (event.target === backdrop) close(); });
  document.querySelectorAll('a').forEach((link) => {
    if ((link.textContent || '').includes('كيف تعمل المنصة')) {
      link.addEventListener('click', (event) => { event.preventDefault(); backdrop.classList.add('open'); });
    }
  });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(); });
}

function initHeroInteractiveBackground() {
  if (!hero || !heroCanvas) return;
  const context2d = heroCanvas.getContext('2d', { alpha: true });
  if (!context2d) return;

  const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const cards = [...hero.querySelectorAll('[data-parallax-depth]')];
  const nodes = [];
  let width = 0;
  let height = 0;
  let pixelRatio = 1;
  let pointer = null;
  let inViewport = false;
  let frame = 0;
  let seeded = false;

  const quietZone = (x, y) => {
    const nx = x / Math.max(width, 1);
    const ny = y / Math.max(height, 1);
    return nx > 0.26 && nx < 0.74 && ny > 0.22 && ny < 0.78;
  };

  function seedNodes() {
    nodes.length = 0;
    const target = Math.max(32, Math.min(76, Math.round((width * height) / 14500)));
    let attempts = 0;
    while (nodes.length < target && attempts < target * 8) {
      attempts += 1;
      const x = Math.random() * width;
      const y = Math.random() * height;
      if (!quietZone(x, y)) nodes.push({ x, y, vx: (Math.random() - .5) * .22, vy: (Math.random() - .5) * .22, radius: 1.2 + Math.random() * 1.5 });
    }
    seeded = true;
  }

  function resize() {
    const rect = hero.getBoundingClientRect();
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    heroCanvas.width = Math.round(width * pixelRatio);
    heroCanvas.height = Math.round(height * pixelRatio);
    context2d.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    seedNodes();
    draw();
  }

  function draw() {
    if (!seeded) return;
    context2d.clearRect(0, 0, width, height);
    const pointerCanAttract = pointer && !quietZone(pointer.x, pointer.y);
    for (const node of nodes) {
      if (pointerCanAttract) {
        const dx = pointer.x - node.x;
        const dy = pointer.y - node.y;
        const distance = Math.hypot(dx, dy);
        if (distance > 10 && distance < 185) {
          const pull = (1 - distance / 185) * .0022;
          node.vx += dx * pull;
          node.vy += dy * pull;
        }
      }
      const nextX = node.x + node.vx;
      const nextY = node.y + node.vy;
      if (quietZone(nextX, nextY)) {
        node.vx *= -.8;
        node.vy *= -.8;
      } else {
        node.x = nextX;
        node.y = nextY;
      }
      node.vx *= .985;
      node.vy *= .985;
      const speed = Math.hypot(node.vx, node.vy);
      if (speed > .65) { node.vx *= .65 / speed; node.vy *= .65 / speed; }
    }

    for (let index = 0; index < nodes.length; index += 1) {
      const first = nodes[index];
      for (let next = index + 1; next < nodes.length; next += 1) {
        const second = nodes[next];
        const dx = second.x - first.x;
        const dy = second.y - first.y;
        const distance = Math.hypot(dx, dy);
        if (distance >= 142 || quietZone((first.x + second.x) / 2, (first.y + second.y) / 2)) continue;
        context2d.beginPath();
        context2d.moveTo(first.x, first.y);
        context2d.lineTo(second.x, second.y);
        context2d.strokeStyle = `rgba(37,99,235,${(1 - distance / 142) * .22})`;
        context2d.lineWidth = 1;
        context2d.stroke();
      }
    }
    for (const node of nodes) {
      if (quietZone(node.x, node.y)) continue;
      context2d.beginPath();
      context2d.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
      context2d.fillStyle = '#2563EB';
      context2d.shadowColor = 'rgba(37,99,235,.24)';
      context2d.shadowBlur = 9;
      context2d.fill();
    }
    context2d.shadowBlur = 0;
  }

  function animate() {
    frame = 0;
    draw();
    if (inViewport && !document.hidden && !motionPreference.matches) frame = requestAnimationFrame(animate);
  }

  function start() {
    inViewport = true;
    if (motionPreference.matches) { draw(); return; }
    if (!frame) frame = requestAnimationFrame(animate);
  }

  function stop() {
    inViewport = false;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }

  hero.addEventListener('pointermove', (event) => {
    const rect = hero.getBoundingClientRect();
    const nx = (event.clientX - rect.left) / rect.width;
    const ny = (event.clientY - rect.top) / rect.height;
    pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    if (!motionPreference.matches) {
      cards.forEach((card) => {
        const depth = Number(card.dataset.parallaxDepth || 0);
        card.style.setProperty('--parallax-x', `${((nx - .5) * depth / 3.5).toFixed(2)}px`);
        card.style.setProperty('--parallax-y', `${((ny - .5) * depth / 3.5).toFixed(2)}px`);
        card.style.setProperty('--parallax-rx', `${((.5 - ny) * depth * .08).toFixed(2)}deg`);
        card.style.setProperty('--parallax-ry', `${((nx - .5) * depth * .08).toFixed(2)}deg`);
      });
    }
  }, { passive: true });
  hero.addEventListener('pointerleave', () => {
    pointer = null;
    cards.forEach((card) => {
      card.style.setProperty('--parallax-x', '0px');
      card.style.setProperty('--parallax-y', '0px');
      card.style.setProperty('--parallax-rx', '0deg');
      card.style.setProperty('--parallax-ry', '0deg');
    });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    } else if (inViewport) {
      if (motionPreference.matches) draw();
      else if (!frame) frame = requestAnimationFrame(animate);
    }
  });
  motionPreference.addEventListener?.('change', () => {
    if (motionPreference.matches) {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      draw();
    } else if (inViewport && !document.hidden && !frame) frame = requestAnimationFrame(animate);
  });

  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(hero);
  else window.addEventListener('resize', resize, { passive: true });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) start();
      else stop();
    }, { threshold: 0.02 }).observe(hero);
  } else start();
  resize();
}

async function load() {
  categorySections.innerHTML = '<p class="khifa-page-status">جارٍ تحميل المشاريع المنشورة…</p>';
  const [categoriesResult, projectsResult, providersResult] = await Promise.all([
    supabase.from('project_categories').select('id,name,slug').eq('is_active', true).order('sort_order'),
    supabase.from('projects')
      .select('id,seller_id,category_id,title,description,project_type,price_amount,currency,published_at,project_categories(name),project_images(storage_path,alt_text,sort_order)')
      .eq('status', 'published').order('published_at', { ascending: false }),
    supabase.from('profiles').select('id,display_name,avatar_url,bio')
      .eq('account_type', 'seller').eq('is_service_provider', true).order('display_name'),
  ]);
  if (categoriesResult.error || projectsResult.error) {
    categorySections.innerHTML = '';
    emptyBox.textContent = 'تعذر الاتصال بالسوق الآن. أعد تحميل الصفحة بعد قليل.';
    emptyBox.style.display = 'block';
    console.error('Marketplace load failed', categoriesResult.error || projectsResult.error);
    return;
  }
  categories = categoriesResult.data || [];
  projects = projectsResult.data || [];
  serviceProviders = providersResult.error ? [] : (providersResult.data || []).filter((profile) => profile.id !== context?.user?.id);
  if (providersResult.error) console.error('Service providers could not be loaded.', providersResult.error);
  renderTypeMenu();
  render();
}

searchInput?.addEventListener('input', render);
searchToggle?.addEventListener('click', () => {
  searchPanel.hidden = !searchPanel.hidden;
  searchToggle.setAttribute('aria-expanded', String(!searchPanel.hidden));
  if (!searchPanel.hidden) searchInput.focus();
});
searchPanel?.addEventListener('submit', (event) => {
  event.preventDefault();
  render();
  searchPanel.hidden = true;
  searchToggle.setAttribute('aria-expanded', 'false');
  document.getElementById('projects')?.scrollIntoView({ behavior: 'smooth' });
});
function toggleTypeMenu() {
  typeMenu.hidden = !typeMenu.hidden;
  typeToggle.setAttribute('aria-expanded', String(!typeMenu.hidden));
}
typeToggle?.addEventListener('click', toggleTypeMenu);
document.addEventListener('click', (event) => {
  if (!event.target.closest('.nav-search')) {
    searchPanel.hidden = true;
    searchToggle?.setAttribute('aria-expanded', 'false');
  }
  if (!event.target.closest('.type-menu')) {
    typeMenu.hidden = true;
    typeToggle?.setAttribute('aria-expanded', 'false');
  }
});
window.filterProjects = render;

setSteps();
mountServiceRequestDialog();
mountHowDialog();
initHeroInteractiveBackground();
render();
await load();
