import { mountSharedUI } from './auth-ui.js';
import { escapeHtml, formatMoney, projectTypeNames } from './core.js';
import { AVATAR_BUCKET, PROJECT_IMAGES_BUCKET, supabase } from './supabase.js';
import { mountDashboardShell } from './dashboard-shell.js';

void (async () => {
const context = await mountSharedUI({ requiredRole: 'buyer' });
if (!context) return;
mountDashboardShell({ sidebarId: 'buyerSidebar', backdropId: 'buyerSidebarBackdrop', openButtonId: 'buyerSidebarOpen', closeButtonId: 'buyerSidebarClose' });

const $ = (id) => document.getElementById(id);
const favoritePanel = $('favoritesList');
const offersPanel = $('offersList');
let favorites = [];
let offers = [];
const buyerAvatar = $('buyerTopAvatar');
const buyerAvatarPath = context.profile?.avatar_url;
const buyerAvatarUrl = buyerAvatarPath
  ? (/^https?:\/\//i.test(buyerAvatarPath) ? buyerAvatarPath : supabase.storage.from(AVATAR_BUCKET).getPublicUrl(buyerAvatarPath).data.publicUrl)
  : '';
if (buyerAvatar) buyerAvatar.innerHTML = buyerAvatarUrl
  ? `<img src="${escapeHtml(buyerAvatarUrl)}" alt="">`
  : escapeHtml((context.profile?.display_name || 'خ').trim().charAt(0) || 'خ');
const buyerName = context.profile?.display_name || 'مستخدم خِفّة';
$('sidebarBuyerName').textContent = buyerName;
$('sidebarBuyerAvatar').innerHTML = buyerAvatarUrl
  ? `<img src="${escapeHtml(buyerAvatarUrl)}" alt="">`
  : escapeHtml(buyerName.trim().charAt(0) || 'خ');

const buyerViewDetails = {
  overview: ['نظرة عامة', 'تابع مشاريعك المحفوظة وعروض الشراء التي قدمتها.'],
  favorites: ['المفضلة', 'المشاريع التي أضفتها إلى قائمة المفضلة.'],
  offers: ['عروضي', 'تابع حالات عروضك وافتح المحادثة مع البائع.'],
};

function setBuyerView(view, pushHistory = true) {
  const panels = document.querySelectorAll('[data-buyer-panel]');
  if (![...panels].some((panel) => panel.dataset.buyerPanel === view)) view = 'overview';
  panels.forEach((panel) => { panel.hidden = panel.dataset.buyerPanel !== view; });
  document.querySelectorAll('.dashboard-nav [data-buyer-view]').forEach((button) => {
    const active = button.dataset.buyerView === view;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  const [title, subtitle] = buyerViewDetails[view];
  $('buyerViewTitle').textContent = title;
  $('buyerViewSubtitle').textContent = subtitle;
  if (pushHistory) {
    const url = new URL(location.href);
    url.searchParams.set('view', view);
    history.pushState({ buyerView: view }, '', url);
  }
}

document.querySelectorAll('[data-buyer-view]').forEach((button) => {
  button.addEventListener('click', () => setBuyerView(button.dataset.buyerView));
});
window.addEventListener('popstate', (event) => {
  setBuyerView(event.state?.buyerView || new URLSearchParams(location.search).get('view') || 'overview', false);
});

function imageMarkup(project) {
  const path = project?.project_images?.[0]?.storage_path;
  if (!path) return '';
  const { data } = supabase.storage.from(PROJECT_IMAGES_BUCKET).getPublicUrl(path);
  return `<img src="${escapeHtml(data.publicUrl)}" alt="صورة ${escapeHtml(project.title || 'المشروع')}" loading="lazy" style="width:88px;height:72px;object-fit:cover;border-radius:10px">`;
}

function renderFavorites() {
  $('favCount').textContent = favorites.length;
  $('navBadgeFavorites').textContent = favorites.length;
  if (!favorites.length) {
    favoritePanel.innerHTML = '<div class="empty">لا توجد مشاريع في المفضلة بعد. تصفح السوق وأضف المشاريع التي تهمك.</div>';
    return;
  }
  favoritePanel.innerHTML = favorites.map((row) => {
    const project = row.projects;
    if (!project) return `<article class="item"><div><h3>لم يعد هذا الإعلان منشوراً</h3><p>احتفظنا بالمفضلة في حسابك.</p><button class="btn light" data-remove-favorite="${escapeHtml(row.id)}">إزالة من المفضلة</button></div></article>`;
    return `<article class="item"><div style="display:flex;gap:12px;align-items:center">${imageMarkup(project)}<div><h3>${escapeHtml(project.title)}</h3><p>${escapeHtml(projectTypeNames[project.project_type] || 'مشروع رقمي')} · ${escapeHtml(project.description || '')}</p><div class="actions"><a class="btn primary" href="/project?id=${encodeURIComponent(project.id)}">عرض التفاصيل</a><button class="btn light" data-remove-favorite="${escapeHtml(row.id)}">إزالة</button></div></div></div><strong class="price">${formatMoney(project.price_amount, project.currency)}</strong></article>`;
  }).join('');
  favoritePanel.querySelectorAll('[data-remove-favorite]').forEach((button) => button.addEventListener('click', () => removeFavorite(button.dataset.removeFavorite)));
}

function renderOffers() {
  $('offerCount').textContent = offers.length;
  $('navBadgeOffers').textContent = offers.length;
  $('pendingCount').textContent = offers.filter((offer) => offer.status === 'pending').length;
  if (!offers.length) {
    offersPanel.innerHTML = '<div class="empty">لم تقدم أي عروض بعد. افتح تفاصيل مشروع منشور لتقديم عرض شراء.</div>';
    return;
  }
  const labels = { pending: 'بانتظار الرد', accepted: 'مقبول', rejected: 'مرفوض', withdrawn: 'مسحوب' };
  offersPanel.innerHTML = offers.map((offer) => `<article class="item"><div><h3>${escapeHtml(offer.projects?.title || 'إعلان لم يعد منشوراً')}</h3><p>عرضك: ${formatMoney(offer.price_amount, offer.currency)}<br>${escapeHtml(offer.message || 'بدون رسالة')}</p><span class="status">${labels[offer.status] || 'قيد المتابعة'}</span>${['pending', 'accepted'].includes(offer.status) ? `<div class="actions"><a class="btn primary" href="/conversation?offerId=${encodeURIComponent(offer.id)}&amp;back=%2Fbuyer-dashboard">فتح المحادثة مع البائع</a></div>` : ''}</div><strong class="price">${new Date(offer.updated_at || offer.created_at).toLocaleDateString('ar-DZ')}<small>آخر تحديث</small></strong></article>`).join('');
}

function renderOverview() {
  const favorite = favorites.find((row) => row.projects)?.projects;
  $('buyerLatestFavorite').textContent = favorite?.title || 'لا توجد مشاريع محفوظة بعد.';
  const latestOffer = offers[0];
  $('buyerLatestOffer').textContent = latestOffer
    ? `${latestOffer.projects?.title || 'مشروع'} · ${formatMoney(latestOffer.price_amount, latestOffer.currency)} · ${latestOffer.status === 'pending' ? 'بانتظار الرد' : latestOffer.status === 'accepted' ? 'مقبول' : latestOffer.status === 'rejected' ? 'مرفوض' : 'مسحوب'}`
    : 'لم تقدم أي عرض بعد.';
}

async function removeFavorite(id) {
  const button = favoritePanel.querySelector(`[data-remove-favorite="${CSS.escape(id)}"]`);
  if (button) button.disabled = true;
  const { error } = await supabase.from('favorites').delete().eq('id', id).eq('buyer_id', context.user.id);
  if (error) {
    if (button) button.disabled = false;
    alert('تعذر إزالة المشروع من المفضلة. حاول مرة أخرى.');
    return;
  }
  favorites = favorites.filter((item) => item.id !== id);
  renderFavorites();
  renderOverview();
}

async function load() {
  const [favoriteResult, offerResult] = await Promise.all([
    supabase.from('favorites')
      .select('id,project_id,created_at,projects(id,title,project_type,description,price_amount,currency,project_images(storage_path))')
      .eq('buyer_id', context.user.id).order('created_at', { ascending: false }),
    supabase.from('offers')
      .select('id,project_id,price_amount,currency,message,status,created_at,updated_at,projects(title)')
      .eq('buyer_id', context.user.id).order('updated_at', { ascending: false }),
  ]);
  const error = favoriteResult.error || offerResult.error;
  if (error) {
    favoritePanel.innerHTML = '<div class="empty">تعذر تحميل بيانات الحساب. أعد المحاولة بعد قليل.</div>';
    offersPanel.innerHTML = '<div class="empty">تعذر تحميل عروض الشراء. أعد المحاولة بعد قليل.</div>';
    favorites = [];
    offers = [];
    $('favCount').textContent = '—';
    $('offerCount').textContent = '—';
    $('pendingCount').textContent = '—';
    $('navBadgeFavorites').textContent = '—';
    $('navBadgeOffers').textContent = '—';
    $('buyerLatestFavorite').textContent = 'تعذر تحميل المفضلة.';
    $('buyerLatestOffer').textContent = 'تعذر تحميل العروض.';
    console.error('Buyer dashboard load failed', error);
    return;
  }
  favorites = favoriteResult.data || [];
  offers = offerResult.data || [];
  renderFavorites();
  renderOffers();
  renderOverview();
}

window.addEventListener('pageshow', load);
setBuyerView(new URLSearchParams(location.search).get('view') || 'overview', false);
await load();
})();
