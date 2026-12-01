import { mountSharedUI, openKhifaAuth } from './auth-ui.js';
import { escapeHtml, formatMoney, mapSupabaseError, projectIcons } from './core.js';
import { AVATAR_BUCKET, PROJECT_IMAGES_BUCKET, supabase } from './supabase.js';

const context = await mountSharedUI();
const searchInput = document.getElementById('search');
const categoryChips = document.getElementById('categoryChips');
const categorySections = document.getElementById('categorySections');
const emptyBox = document.getElementById('empty');
const searchToggle = document.getElementById('searchToggle');
const searchPanel = document.getElementById('navSearchPanel');
const typeToggle = document.getElementById('typeMenuToggle');
const typeMenu = document.getElementById('typeMenu');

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
  '<svg viewBox="0 0 72 64" fill="none" aria-hidden="true"><rect x="5" y="7" width="39" height="31" rx="5" fill="#E0F2FE" stroke="#0284C7" stroke-width="2"/><path d="M13 16h8m5 0h10M13 23h11m5 0h7M13 30h5m7 0h11" stroke="#38BDF8" stroke-width="3" stroke-linecap="round"/><circle cx="48" cy="40" r="12" fill="#fff" stroke="#F59E0B" stroke-width="4"/><path d="m57 49 9 9" stroke="#B45309" stroke-width="5" stroke-linecap="round"/></svg>',
  '<svg viewBox="0 0 72 64" fill="none" aria-hidden="true"><circle cx="30" cy="18" r="10" fill="#FDE68A" stroke="#D97706" stroke-width="2"/><path d="M12 52c1-12 8-19 18-19s17 7 18 19" fill="#DBEAFE" stroke="#0284C7" stroke-width="3"/><rect x="45" y="28" width="22" height="25" rx="4" fill="#fff" stroke="#0EA5E9" stroke-width="2"/><path d="M50 28v-5h12v5m-12 11h12m-12 6h8" stroke="#0EA5E9" stroke-width="2" stroke-linecap="round"/></svg>',
  '<svg viewBox="0 0 72 64" fill="none" aria-hidden="true"><path d="m7 20 13-8 13 8-8 8-6-4-6 5-6-9Zm58 0-13-8-13 8 8 8 6-4 6 5 6-9Z" fill="#FEF3C7" stroke="#D97706" stroke-width="2" stroke-linejoin="round"/><path d="m22 31 8 9c3 3 7-1 5-4l-5-6m6 1 6 8c2 3 7 0 5-3l-6-8m7 3 5 7c2 3 6 0 4-3l-8-12m-25 3-4 5c-2 3 2 6 5 3l4-4m18 16c7-1 11-5 12-12" stroke="#0F766E" stroke-width="3" stroke-linecap="round"/></svg>',
  '<svg viewBox="0 0 72 64" fill="none" aria-hidden="true"><path d="M36 5 59 14v16c0 14-9 23-23 29C22 53 13 44 13 30V14L36 5Z" fill="#ECFDF5" stroke="#059669" stroke-width="3"/><path d="m25 32 8 8 16-18" stroke="#10B981" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="61" cy="9" r="3" fill="#F59E0B"/><circle cx="9" cy="43" r="2" fill="#F59E0B"/></svg>',
];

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
  if (!image?.storage_path) return `<div class="cover" aria-hidden="true">${projectIcons[project.project_type] || '💼'}</div>`;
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

function render() {
  const query = (searchInput?.value || '').trim().toLocaleLowerCase('ar');
  const orderedCategories = CATEGORY_ORDER
    .map((item) => ({ ...item, category: categories.find((category) => category.slug === item.slug) }))
    .filter((item) => item.category);
  let visibleItems = 0;

  categoryChips.innerHTML = orderedCategories.map(({ slug, name }) =>
    `<a class="chip" href="#category-${slug}">${escapeHtml(name)}</a>`
  ).join('');
  categoryChips.querySelectorAll('a').forEach((link) => link.addEventListener('click', (event) => {
    event.preventDefault();
    if (searchInput.value) searchInput.value = '';
    render();
    document.getElementById(link.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' });
  }));

  categorySections.innerHTML = orderedCategories.map(({ slug, name, category }) => {
    const categoryProjects = projects.filter((project) => {
      const text = `${project.title} ${project.description || ''} ${project.project_categories?.name || ''}`.toLocaleLowerCase('ar');
      return project.category_id === category.id && text.includes(query);
    });
    const providers = slug === 'saas' && !query
      ? serviceProviders
      : slug === 'saas'
        ? serviceProviders.filter((profile) => `${profile.display_name || ''} ${profile.bio || ''}`.toLocaleLowerCase('ar').includes(query))
        : [];
    const itemCount = categoryProjects.length + providers.length;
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
await load();
