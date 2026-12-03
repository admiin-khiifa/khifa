import { mountSharedUI } from './auth-ui.js';
import { escapeHtml, formatMoney, mapSupabaseError, projectTypeNames } from './core.js';
import { AVATAR_BUCKET, supabase } from './supabase.js';
import { mountDashboardShell } from './dashboard-shell.js';

void (async () => {
const context = await mountSharedUI({ requiredRole: 'seller' });
if (!context) return;
mountDashboardShell({ sidebarId: 'sellerSidebar', backdropId: 'sellerSidebarBackdrop', openButtonId: 'sellerSidebarOpen', closeButtonId: 'sellerSidebarClose' });
const $ = (id) => document.getElementById(id);
const statusNames = { draft: 'مسودة', published: 'منشور', sold: 'تم البيع', archived: 'مؤرشف' };
const moderationNames = { pending: 'بانتظار المراجعة', approved: 'معتمد', rejected: 'مرفوض', changes_requested: 'يحتاج تعديلات' };
const offerNames = { pending: 'بانتظار الرد', accepted: 'مقبول', rejected: 'مرفوض', withdrawn: 'مسحوب' };
let projects = [];
let offers = [];
let serviceRequests = [];

function statusClass(status) {
  if (status === 'published') return 'published';
  if (status === 'draft') return 'draft';
  return 'review';
}

function renderProject(project) {
  const moderation = Array.isArray(project.project_moderation) ? project.project_moderation[0] : project.project_moderation;
  const canSubmit = project.status === 'draft' && moderation?.status !== 'pending';
  const archiveButton = project.status === 'archived'
    ? `<button class="small-btn" data-restore-project="${escapeHtml(project.id)}">استعادة كمسودة</button>`
    : project.status === 'sold' ? '' : `<button class="small-btn" data-archive-project="${escapeHtml(project.id)}">أرشفة</button>`;
  return `<div class="project"><div class="project-info"><h3>${escapeHtml(project.title)}</h3><p>${escapeHtml(projectTypeNames[project.project_type] || 'أصل رقمي')} · ${formatMoney(project.price_amount, project.currency)} · ${project.monthly_visits == null ? 'الزيارات غير محددة' : `${Number(project.monthly_visits).toLocaleString('ar-DZ')} زيارة`}</p><span class="status ${statusClass(project.status)}">${statusNames[project.status] || project.status}</span>${moderation ? `<small style="display:block;margin-top:5px;color:#64748b">${moderationNames[moderation.status] || ''}${moderation.moderation_note ? ` · ${escapeHtml(moderation.moderation_note)}` : ''}</small>` : ''}</div><div class="project-actions"><a class="small-btn" href="/add-project?id=${encodeURIComponent(project.id)}">تعديل</a>${project.status === 'published' ? `<a class="small-btn" href="/project?id=${encodeURIComponent(project.id)}">عرض الإعلان</a>` : ''}${canSubmit ? `<button class="small-btn" data-submit-project="${escapeHtml(project.id)}">إرسال للمراجعة</button>` : ''}${archiveButton}</div></div>`;
}

function renderProjects() {
  $('totalProjects').textContent = projects.filter((project) => project.status !== 'archived').length;
  const soldCount = projects.filter((project) => project.status === 'sold').length;
  $('navBadgeProjects').textContent = projects.filter((project) => project.status !== 'archived').length;
  $('navBadgeSales').textContent = String(soldCount);
  const cards = document.querySelectorAll('#overview .stat-card');
  if (cards[1]) cards[1].querySelector('h2').textContent = 'غير متاح';
  if (cards[3]) cards[3].querySelector('h2').textContent = String(soldCount);
  const ordered = [...projects].sort((a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at));
  const empty = '<p class="empty">لا توجد مشاريع بعد. أضف مشروعك الأول ليظهر هنا.</p>';
  $('projectList').innerHTML = ordered.length ? ordered.map(renderProject).join('') : empty;
  $('latestProjects').innerHTML = ordered.length ? ordered.filter((project) => project.status !== 'archived').slice(0, 3).map(renderProject).join('') : empty;
  bindProjectButtons();
}

function renderOffers() {
  $('offersCount').textContent = String(offers.length);
  $('navBadgeOffers').textContent = String(offers.length);
  $('navBadgeServices').textContent = String(serviceRequests.length);
  const cards = document.querySelectorAll('#overview .stat-card');
  if (cards[2]) cards[2].querySelector('h2').textContent = String(offers.length);
  const empty = '<p class="empty">لا توجد عروض شراء على مشاريعك حالياً.</p>';
  const offerList = offers.length ? offers.map(renderOffer).join('') : empty;
  const serviceRequestList = serviceRequests.length ? serviceRequests.map(renderServiceRequest).join('') : '<p class="empty">لا توجد طلبات خدمة جديدة.</p>';
  const latestOffers = offers.slice(0, 3);
  $('latestOffers').innerHTML = latestOffers.length ? latestOffers.map(renderOffer).join('') : empty;
  $('offersList').innerHTML = offerList;
  $('serviceRequestsList').innerHTML = serviceRequestList;
  bindOfferButtons();
}

function renderOffer(offer) {
  const buyerName = offer.profiles?.display_name || 'مشتري على خِفّة';
  const buyerAvatarPath = offer.profiles?.avatar_url;
  const buyerAvatarUrl = buyerAvatarPath
    ? (/^https?:\/\//i.test(buyerAvatarPath) ? buyerAvatarPath : supabase.storage.from(AVATAR_BUCKET).getPublicUrl(buyerAvatarPath).data.publicUrl)
    : '';
  const lastUpdated = new Date(offer.updated_at || offer.created_at).toLocaleDateString('ar-DZ');
  const canRespond = offer.status === 'pending';
  const chatLink = ['pending', 'accepted'].includes(offer.status)
    ? `<a class="conversation-link" href="/conversation?offerId=${encodeURIComponent(offer.id)}&amp;back=%2Fseller-dashboard%3Fview%3Doffers">فتح المحادثة مع المشتري</a>`
    : '';
  const avatarMarkup = buyerAvatarUrl
    ? `<img class="offer-avatar" src="${escapeHtml(buyerAvatarUrl)}" alt="">`
    : `<span class="offer-avatar">${escapeHtml(buyerName.trim().charAt(0) || 'م')}</span>`;
  return `<div class="offer"><div class="offer-main">${avatarMarkup}<div><h3>${escapeHtml(offer.projects?.title || 'مشروعك')}</h3><p>عرض من المشتري: ${escapeHtml(buyerName)}<br>${escapeHtml(offer.message || 'بدون رسالة')}<br><span class="status">${offerNames[offer.status] || offer.status}</span><br><small>آخر تحديث: ${escapeHtml(lastUpdated)}</small></p>${chatLink}</div></div><div><div class="offer-price">${formatMoney(offer.price_amount, offer.currency)}</div>${canRespond ? `<div class="offer-actions"><button class="btn accept" data-offer-action="accepted" data-offer-id="${escapeHtml(offer.id)}">قبول</button><button class="btn reject" data-offer-action="rejected" data-offer-id="${escapeHtml(offer.id)}">رفض</button></div>` : ''}</div></div>`;
}

function renderServiceRequest(request) {
  const date = new Date(request.created_at).toLocaleDateString('ar-DZ');
  return `<article class="service-request"><strong>${escapeHtml(request.profiles?.display_name || 'مشتري على خِفّة')}</strong><p>${escapeHtml(request.message)}</p><small>${escapeHtml(date)} · ${escapeHtml(request.status || 'جديد')}</small></article>`;
}

function renderSales() {
  const sold = projects.filter((project) => project.status === 'sold');
  $('soldCount').textContent = String(sold.length);
  $('salesList').innerHTML = sold.length ? sold.map(renderProject).join('') : '<p class="empty">ستظهر هنا المشاريع التي اكتمل بيعها.</p>';
}

function bindProjectButtons() {
  document.querySelectorAll('[data-submit-project]').forEach((button) => button.addEventListener('click', () => submitForReview(button.dataset.submitProject, button)));
  document.querySelectorAll('[data-archive-project]').forEach((button) => button.addEventListener('click', () => setArchive(button.dataset.archiveProject, true, button)));
  document.querySelectorAll('[data-restore-project]').forEach((button) => button.addEventListener('click', () => setArchive(button.dataset.restoreProject, false, button)));
}

function bindOfferButtons() {
  document.querySelectorAll('[data-offer-action]').forEach((button) => button.addEventListener('click', () => respondToOffer(button)));
}

async function submitForReview(projectId, button) {
  button.disabled = true;
  const { error } = await supabase.rpc('khifa_submit_project_for_review', { p_project_id: projectId });
  if (error) {
    button.disabled = false;
    alert(error.message || 'تعذر إرسال المشروع للمراجعة.');
    return;
  }
  await load();
}

async function setArchive(projectId, archived, button) {
  const message = archived ? 'سيُخفى الإعلان ويحفظ كأرشيف، ويمكنك استعادته لاحقاً. متابعة؟' : 'استعادة المشروع كمسودة؟';
  if (!confirm(message)) return;
  button.disabled = true;
  const { error } = await supabase.rpc('khifa_seller_set_project_archived', { p_project_id: projectId, p_archived: archived });
  if (error) {
    button.disabled = false;
    alert(error.message || 'تعذر تحديث حالة المشروع.');
    return;
  }
  await load();
}

async function respondToOffer(button) {
  const action = button.dataset.offerAction;
  const label = action === 'accepted' ? 'قبول' : 'رفض';
  if (!confirm(`هل تريد ${label} العرض؟`)) return;
  button.disabled = true;
  try {
    const { data, error } = await supabase.from('offers').update({ status: action })
      .eq('id', button.dataset.offerId).eq('status', 'pending').select('id').maybeSingle();
    if (error) throw error;
    if (!data) {
      alert('لم يعد العرض بانتظار الرد. تم تحديث قائمة العروض.');
      await load();
      return;
    }
    await load();
  } catch (error) {
    console.error('Seller offer response failed', error);
    button.disabled = false;
    alert(`تعذر ${label} العرض: ${mapSupabaseError(error)}`);
  }
}

let currentSection = 'overview';
const sectionHistory = [];
const sectionDetails = {
  overview: ['لوحة التحكم', 'مشاريعك وعروض المشترين والمبيعات المكتملة'],
  projects: ['مشاريعي', 'إدارة الإعلانات ومتابعة حالة المراجعة والنشر'],
  offers: ['عروض الشراء', 'راجع عروض المشترين وتواصل معهم مباشرة'],
  sales: ['المبيعات المكتملة', 'المشاريع التي سجلت حالتها كمباعة'],
  services: ['طلبات الخدمات', 'طلبات المشترين المرسلة إلى حسابك كمقدم خدمة'],
  account: ['الملف الشخصي', 'إدارة معلومات حساب البائع'],
};

function showSection(sectionId, element, updateHistory = true) {
  if (!document.getElementById(sectionId)) sectionId = 'overview';
  document.querySelectorAll('main section').forEach((section) => section.classList.add('hidden'));
  document.getElementById(sectionId)?.classList.remove('hidden');
  document.querySelectorAll('.nav-link,.dashboard-nav-link').forEach((link) => link.classList.remove('active'));
  const target = element || document.querySelector(`.dashboard-tab[data-dashboard-section="${sectionId}"]`);
  target?.classList.add('active');
  document.querySelectorAll('.dashboard-tab').forEach((button) => button.classList.toggle('active', button.dataset.dashboardSection === sectionId));
  currentSection = sectionId;
  const [title, subtitle] = sectionDetails[sectionId] || sectionDetails.overview;
  $('topHeaderTitle').textContent = title;
  $('topHeaderSubtitle').textContent = subtitle;
  $('dashboardBackBtn').hidden = sectionId === 'overview';
  if (updateHistory) {
    if (sectionHistory.at(-1) !== sectionId) sectionHistory.push(sectionId);
    const url = new URL(location.href);
    url.searchParams.set('view', sectionId);
    history.pushState({ sellerSection: sectionId }, '', url);
  }
}
window.showSection = showSection;
window.goBackInsideDashboard = () => {
  if (sectionHistory.length > 1) sectionHistory.pop();
  const previous = sectionHistory.at(-1) || 'overview';
  showSection(previous, null, false);
  const url = new URL(location.href);
  if (previous === 'overview') url.searchParams.delete('view');
  else url.searchParams.set('view', previous);
  history.replaceState({ sellerSection: previous }, '', url);
};

async function load() {
  const [projectResult, offerResult, serviceRequestResult] = await Promise.all([
    supabase.from('projects').select('id,title,project_type,status,price_amount,currency,monthly_visits,created_at,updated_at,project_moderation(status,moderation_note)')
      .eq('seller_id', context.user.id).order('updated_at', { ascending: false }),
    supabase.from('offers').select('id,project_id,buyer_id,price_amount,currency,message,status,created_at,updated_at,projects!inner(title,seller_id),profiles!offers_buyer_id_fkey(display_name,avatar_url)')
      .eq('projects.seller_id', context.user.id).order('updated_at', { ascending: false }),
    supabase.from('service_requests').select('id,message,status,created_at,profiles!service_requests_buyer_id_fkey(display_name)')
      .eq('seller_id', context.user.id).order('created_at', { ascending: false }),
  ]);
  const error = projectResult.error || offerResult.error || serviceRequestResult.error;
  if (error) {
    console.error('Seller dashboard load failed', error);
    $('projectList').innerHTML = '<p class="empty">تعذر تحميل بيانات اللوحة. أعد المحاولة بعد قليل.</p>';
    return;
  }
  projects = projectResult.data || [];
  offers = offerResult.data || [];
  serviceRequests = serviceRequestResult.data || [];
  renderProjects();
  renderOffers();
  renderSales();
  const topAvatar = $('sellerTopAvatar');
  const name = context.profile?.display_name || 'مستخدم خِفّة';
  const path = context.profile?.avatar_url;
  const src = path ? (/^https?:\/\//i.test(path) ? path : supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl) : '';
  const avatarMarkup = src ? `<img src="${escapeHtml(src)}" alt="">` : escapeHtml(name.trim().charAt(0) || 'خ');
  if (topAvatar) topAvatar.innerHTML = avatarMarkup;
  $('sidebarSellerAvatar').innerHTML = avatarMarkup;
  $('sidebarSellerName').textContent = name;
  $('sidebarSellerBio').textContent = context.profile?.bio || 'حساب بائع على خِفّة';
  const accountSection = document.querySelector('#account .section');
  if (accountSection) accountSection.innerHTML = `<h2>معلومات الحساب</h2><br><p>الاسم: ${escapeHtml(context.profile?.display_name || 'مستخدم خِفّة')}</p><br><p>البريد الإلكتروني: ${escapeHtml(context.user.email || '')}</p><br><p>نوع الحساب: بائع</p><br><a class="btn primary" href="/profile">تعديل الملف الشخصي</a>`;
}

document.querySelectorAll('.dashboard-tab').forEach((button) => button.addEventListener('click', () => showSection(button.dataset.dashboardSection, button)));
window.addEventListener('popstate', (event) => {
  const sectionId = event.state?.sellerSection || new URLSearchParams(location.search).get('view') || 'overview';
  const index = sectionHistory.lastIndexOf(sectionId);
  if (index >= 0) sectionHistory.length = index + 1;
  else sectionHistory.push(sectionId);
  showSection(sectionId, null, false);
});
const initialSection = new URLSearchParams(location.search).get('view') || 'overview';
if (initialSection !== 'overview') sectionHistory.push('overview');
sectionHistory.push(initialSection);
showSection(initialSection, null, false);
await load();
window.addEventListener('pageshow', load);
})();
