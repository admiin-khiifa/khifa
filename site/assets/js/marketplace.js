import { mountSharedUI, openKhifaAuth } from './auth-ui.js';
import { escapeHtml, formatMoney, getContext, projectIcons, projectTypeNames } from './core.js';
import { PROJECT_IMAGES_BUCKET, supabase } from './supabase.js';

const context = await mountSharedUI();
const searchInput = document.getElementById('search');
const grid = document.getElementById('projectGrid');
const emptyBox = document.getElementById('empty');
const heroCategories = document.querySelector('.categories');
const verifiedFilter = document.getElementById('verifiedOnly');
if (verifiedFilter) verifiedFilter.hidden = true;

let projects = [];
let categories = [];
let favorites = new Set();
let selectedCategory = null;

function projectImage(project) {
  const storagePath = project.project_images?.[0]?.storage_path;
  if (!storagePath) return `<div class="cover">${projectIcons[project.project_type] || '💼'}</div>`;
  const { data } = supabase.storage.from(PROJECT_IMAGES_BUCKET).getPublicUrl(storagePath);
  return `<div class="cover" style="background-image:url('${escapeHtml(data.publicUrl)}');background-size:cover;background-position:center"><span class="sr-only">صورة ${escapeHtml(project.title)}</span></div>`;
}

function renderProject(project) {
  const category = project.project_categories?.name || projectTypeNames[project.project_type] || 'مشروع رقمي';
  const saved = favorites.has(project.id);
  return `<article class="card">
    ${projectImage(project)}
    <div class="card-body">
      <div class="card-top"><span class="tag">${escapeHtml(category)}</span><span class="verified">✓ منشور</span></div>
      <h3>${escapeHtml(project.title)}</h3>
      <p class="desc">${escapeHtml(project.description)}</p>
      <div class="metrics">
        <div class="metric"><strong>${project.monthly_profit == null ? 'غير محدد' : formatMoney(project.monthly_profit, project.currency)}</strong><small>الربح الشهري</small></div>
        <div class="metric"><strong>${project.monthly_visits == null ? 'غير محدد' : Number(project.monthly_visits).toLocaleString('ar-DZ')}</strong><small>الزيارات الشهرية</small></div>
        <div class="metric"><strong>${project.project_age ? escapeHtml(project.project_age) : 'غير محدد'}</strong><small>عمر المشروع</small></div>
      </div>
      <div class="card-footer"><span class="price">${formatMoney(project.price_amount, project.currency)}</span><a class="btn dark" href="/project?id=${encodeURIComponent(project.id)}">التفاصيل</a></div>
      <button class="chip favorite-toggle${saved ? ' saved' : ''}" type="button" data-favorite-id="${escapeHtml(project.id)}">${saved ? '♥ في المفضلة' : '♡ أضف للمفضلة'}</button>
    </div>
  </article>`;
}

function render() {
  const query = (searchInput?.value || '').trim().toLocaleLowerCase('ar');
  const filtered = projects.filter((project) => {
    const categoryMatch = !selectedCategory || project.category_id === selectedCategory;
    const haystack = `${project.title} ${project.description} ${project.project_categories?.name || ''}`.toLocaleLowerCase('ar');
    return categoryMatch && haystack.includes(query);
  });
  grid.innerHTML = filtered.map(renderProject).join('');
  emptyBox.textContent = projects.length
    ? 'لا توجد مشاريع تطابق البحث أو التصنيف المختار.'
    : 'لا توجد مشاريع منشورة حالياً. عُد لاحقاً للاطلاع على الإعلانات الجديدة.';
  emptyBox.style.display = filtered.length ? 'none' : 'block';
  grid.querySelectorAll('[data-favorite-id]').forEach((button) => {
    button.addEventListener('click', () => toggleFavorite(button.dataset.favoriteId, button));
  });
}

async function toggleFavorite(projectId, button) {
  if (!context) {
    openKhifaAuth('choose');
    return;
  }
  if (context.suspended) {
    alert('الحساب موقوف مؤقتاً ولا يمكنه تعديل المفضلة.');
    return;
  }
  if (context.profile?.account_type !== 'buyer') {
    alert('المفضلة متاحة لحساب المشتري فقط.');
    return;
  }
  button.disabled = true;
  const { data: matches, error: readError } = await supabase.from('favorites')
    .select('id').eq('buyer_id', context.user.id).eq('project_id', projectId).limit(1);
  if (readError) {
    button.disabled = false;
    alert('تعذر تحديث المفضلة. حاول مرة أخرى.');
    return;
  }
  if (matches?.[0]) {
    const { error } = await supabase.from('favorites').delete().eq('id', matches[0].id);
    if (!error) favorites.delete(projectId);
    else alert('تعذر إزالة المشروع من المفضلة.');
  } else {
    const { error } = await supabase.from('favorites').insert({ buyer_id: context.user.id, project_id: projectId });
    if (!error) favorites.add(projectId);
    else alert('تعذر إضافة المشروع إلى المفضلة.');
  }
  button.disabled = false;
  render();
}

async function load() {
  grid.innerHTML = '<p class="khifa-page-status">جارٍ تحميل المشاريع المنشورة…</p>';
  const [categoriesResult, projectsResult] = await Promise.all([
    supabase.from('project_categories').select('id,name,slug').eq('is_active', true).order('sort_order'),
    supabase.from('projects')
      .select('id,seller_id,category_id,title,description,project_type,price_amount,currency,monthly_profit,monthly_visits,project_age,published_at,project_categories(name),project_images(storage_path)')
      .eq('status', 'published').order('published_at', { ascending: false }),
  ]);
  if (categoriesResult.error || projectsResult.error) {
    grid.innerHTML = '';
    emptyBox.textContent = 'تعذر الاتصال بالسوق الآن. أعد تحميل الصفحة بعد قليل.';
    emptyBox.style.display = 'block';
    console.error('Marketplace load failed', categoriesResult.error || projectsResult.error);
    return;
  }
  categories = categoriesResult.data || [];
  projects = projectsResult.data || [];

  if (heroCategories) {
    heroCategories.innerHTML = [
      '<button class="chip active" type="button" data-category="">الكل</button>',
      ...categories.map((category) => `<button class="chip" type="button" data-category="${escapeHtml(category.id)}">${escapeHtml(category.name)}</button>`),
    ].join('');
    heroCategories.querySelectorAll('[data-category]').forEach((button) => button.addEventListener('click', () => {
      selectedCategory = button.dataset.category || null;
      heroCategories.querySelectorAll('.chip').forEach((chip) => chip.classList.toggle('active', chip === button));
      render();
    }));
  }
  if (context?.profile?.account_type === 'buyer') {
    const { data, error } = await supabase.from('favorites').select('project_id').eq('buyer_id', context.user.id);
    if (!error) favorites = new Set((data || []).map((row) => row.project_id));
  }
  render();
}

searchInput?.addEventListener('input', render);
document.getElementById('allProjects')?.addEventListener('click', () => {
  selectedCategory = null;
  heroCategories?.querySelectorAll('.chip').forEach((chip, index) => chip.classList.toggle('active', index === 0));
  render();
});
document.querySelector('.search .primary')?.addEventListener('click', render);
window.filterProjects = render;

function mountHowDialog() {
  const backdrop = document.createElement('div');
  backdrop.className = 'khifa-how-backdrop';
  backdrop.id = 'khifaHowBackdrop';
  backdrop.innerHTML = `<section class="khifa-how-dialog" role="dialog" aria-modal="true" aria-labelledby="khifaHowTitle">
    <button type="button" class="khifa-how-close" aria-label="إغلاق">×</button>
    <h2 id="khifaHowTitle">كيف تعمل منصة خِفّة؟</h2>
    <p class="khifa-how-lead">تجمع خِفّة أصحاب المشاريع الرقمية والباحثين عن فرص جاهزة للبيع والشراء في مكان واحد.</p>
    <div class="khifa-how-grid">
      <article class="khifa-how-card"><span class="num">01</span><h3>استكشف المشاريع</h3><p>تصفح الإعلانات المنشورة واستخدم البحث والتصنيفات.</p></article>
      <article class="khifa-how-card"><span class="num">02</span><h3>أنشئ حسابك المناسب</h3><p>اختر حساب مشتري لتقديم العروض أو حساب بائع لإدارة مشاريعك.</p></article>
      <article class="khifa-how-card"><span class="num">03</span><h3>قدّم عرضاً</h3><p>راجع بيانات المشروع وأرسل عرض شراء لصاحبه.</p></article>
      <article class="khifa-how-card"><span class="num">04</span><h3>تابع المراجعة</h3><p>تخضع الإعلانات لمراجعة الإدارة قبل نشرها في السوق.</p></article>
    </div>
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

mountHowDialog();
await load();
