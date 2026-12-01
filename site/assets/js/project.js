import { mountSharedUI, openKhifaAuth } from './auth-ui.js';
import { escapeHtml, formatMoney, mapSupabaseError, projectIcons, projectTypeNames } from './core.js';
import { AVATAR_BUCKET, PROJECT_IMAGES_BUCKET, supabase } from './supabase.js';

const context = await mountSharedUI();
const layout = document.querySelector('main .layout');
const id = new URLSearchParams(location.search).get('id');
const safeEmpty = (title, body) => {
  document.querySelector('.sticky')?.style.setProperty('display', 'none', 'important');
  layout.innerHTML = `<section class="card"><h1>${escapeHtml(title)}</h1><p class="description">${escapeHtml(body)}</p><a class="btn primary" href="/#projects">العودة إلى المشاريع</a></section>`;
};

if (!id) {
  safeEmpty('اختر مشروعاً من السوق', 'افتح صفحة التفاصيل من أحد الإعلانات المنشورة.');
} else {
  layout.innerHTML = '<section class="card khifa-page-status">جارٍ تحميل تفاصيل المشروع…</section>';
  await loadProject();
}

async function loadProject() {
  const fields = 'id,seller_id,category_id,title,description,project_type,price_amount,currency,project_url,demo_url,monthly_profit,monthly_visits,project_age,income_source,sale_reason,status,published_at,created_at,project_categories(name),profiles(display_name,avatar_url,bio,created_at),project_images(storage_path,alt_text,sort_order)';
  let query = supabase.from('projects').select(fields).eq('id', id);
  if (context?.profile?.account_type === 'seller') query = query.or(`status.eq.published,seller_id.eq.${context.user.id}`);
  else query = query.eq('status', 'published');
  const { data: project, error } = await query.maybeSingle();
  if (error || !project) {
    safeEmpty('لم يتم العثور على المشروع', 'قد يكون الإعلان غير منشور أو أن الرابط غير صحيح.');
    return;
  }
  document.title = `${project.title} | خِفّة`;
  layout.innerHTML = detailMarkup();
  fillProject(project);
  bindActions(project);
}

function detailMarkup() {
  return `<div><section class="card"><div class="gallery" id="projectGallery"></div><div class="tags"><span class="tag" id="projectCategory"></span><span class="tag verified" id="projectStatus"></span></div><h1 id="projectTitle"></h1><p class="description" id="projectDescription"></p><div class="metrics"><div class="metric"><strong id="projectProfit"></strong><small>الربح الشهري المعلن</small></div><div class="metric"><strong id="projectVisits"></strong><small>زيارة شهرياً</small></div><div class="metric"><strong id="projectAge"></strong><small>عمر المشروع</small></div></div></section>
    <section class="card"><h2>نبذة عن المشروع</h2><p class="description" id="projectLongDescription"></p></section>
    <section class="card"><h2>معلومات المشروع</h2><div class="info-list"><div class="info-row"><span>نوع الأصل</span><strong id="projectType"></strong></div><div class="info-row"><span>رابط المشروع</span><strong id="projectUrl"></strong></div><div class="info-row"><span>تاريخ النشر</span><strong id="projectPublishedAt"></strong></div><div class="info-row"><span>مصدر الدخل</span><strong id="projectIncome"></strong></div><div class="info-row"><span>سبب البيع</span><strong id="projectSaleReason"></strong></div></div></section>
    <section class="card"><h2>معلومات البائع</h2><div class="seller"><div class="avatar" id="sellerAvatar">👤</div><div><strong id="sellerName"></strong><small id="sellerBio">عضو على خِفّة</small></div></div><p class="disclaimer">لا تعرض خِفّة بيانات التواصل الخاصة بالبائع.</p></section>
    <section class="card" id="offer"><h2>تقديم عرض شراء</h2><form id="offerForm"><div class="form-group"><label for="offerPrice">السعر الذي تقترحه (دج)</label><input type="number" id="offerPrice" min="1" required placeholder="أدخل عرضك"></div><div class="form-group"><label for="offerMessage">رسالة للبائع</label><textarea id="offerMessage" maxlength="2000" placeholder="اكتب رسالتك..."></textarea></div><button class="btn primary" type="submit">إرسال العرض</button></form><p class="disclaimer" id="offerStatus" role="status" aria-live="polite"></p></section>
    </div><aside><section class="card price-card"><div class="tags"><span class="tag">السعر المطلوب</span></div><div class="price" id="projectPrice"></div><p class="note" id="priceNote"></p><button class="btn primary" id="scrollToOffer" type="button">قدّم عرض شراء</button><button class="btn secondary" id="favoriteProjectBtn" type="button">♡ أضف إلى المفضلة</button><button class="btn secondary" type="button" disabled>المراسلات غير متاحة حالياً</button><hr style="border:0;border-top:1px solid #E2E8F0;margin:20px 0"><h2>حماية الصفقة</h2><div class="feature"><b>✓</b> خضع الإعلان لمراجعة الإدارة قبل نشره.</div><div class="feature"><b>✓</b> راجع الأصول وشروط النقل مع البائع.</div><p class="disclaimer">لا توفر خِفّة حالياً خدمة حجز أو تحويل الأموال.</p></section></aside>`;
}

function setText(idName, value) {
  const element = document.getElementById(idName);
  if (element) element.textContent = value || 'غير محدد';
}

function fillProject(project) {
  const category = project.project_categories?.name || projectTypeNames[project.project_type] || 'مشروع رقمي';
  const photos = (project.project_images || []).sort((a, b) => a.sort_order - b.sort_order);
  const gallery = document.getElementById('projectGallery');
  if (photos.length) {
    const { data } = supabase.storage.from(PROJECT_IMAGES_BUCKET).getPublicUrl(photos[0].storage_path);
    const image = document.createElement('img');
    image.src = data.publicUrl;
    image.alt = photos[0].alt_text || `صورة ${project.title}`;
    image.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:12px';
    gallery.replaceChildren(image);
  } else {
    gallery.textContent = projectIcons[project.project_type] || '💼';
  }
  setText('projectCategory', category);
  setText('projectStatus', project.status === 'published' ? 'منشور' : 'مسودة خاصة بالبائع');
  setText('projectTitle', project.title);
  setText('projectDescription', project.description);
  setText('projectLongDescription', project.description);
  setText('projectProfit', project.monthly_profit == null ? 'غير محدد' : formatMoney(project.monthly_profit, project.currency));
  setText('projectVisits', project.monthly_visits == null ? 'غير محددة' : Number(project.monthly_visits).toLocaleString('ar-DZ'));
  setText('projectAge', project.project_age);
  setText('projectType', projectTypeNames[project.project_type] || 'مشروع رقمي');
  setText('projectUrl', project.project_url || project.demo_url);
  setText('projectPublishedAt', project.published_at ? new Date(project.published_at).toLocaleDateString('ar-DZ') : 'غير محدد');
  setText('projectIncome', project.income_source);
  setText('projectSaleReason', project.sale_reason);
  setText('sellerName', project.profiles?.display_name || 'بائع على خِفّة');
  const avatar = document.getElementById('sellerAvatar');
  const avatarPath = project.profiles?.avatar_url;
  if (avatarPath) {
    const src = /^https?:\/\//i.test(avatarPath) ? avatarPath : supabase.storage.from(AVATAR_BUCKET).getPublicUrl(avatarPath).data.publicUrl;
    avatar.innerHTML = `<img src="${escapeHtml(src)}" alt="الصورة الشخصية للبائع" style="width:100%;height:100%;object-fit:cover;border-radius:50%">`;
  }
  setText('sellerBio', project.profiles?.bio || 'عضو على خِفّة');
  setText('projectPrice', formatMoney(project.price_amount, project.currency));
  setText('priceNote', project.monthly_profit == null ? 'بيانات السعر مقدمة من البائع.' : `الربح الشهري المعلن: ${formatMoney(project.monthly_profit, project.currency)} — لم تتحقق خِفّة من الأرقام.`);

  const ownProject = context?.user?.id === project.seller_id;
  if (project.status !== 'published' || ownProject) {
    document.getElementById('offer').innerHTML = '<h2>هذا الإعلان غير متاح للشراء</h2><p class="disclaimer">لا يمكن تقديم عرض على مسودتك أو على إعلان غير منشور.</p>';
    document.querySelectorAll('.price-card button').forEach((button) => { if (button.id !== 'favoriteProjectBtn') button.disabled = true; });
  }
  document.getElementById('stickyPrice')?.replaceChildren(document.createTextNode(formatMoney(project.price_amount, project.currency)));
}

function bindActions(project) {
  document.getElementById('scrollToOffer')?.addEventListener('click', () => document.getElementById('offer').scrollIntoView({ behavior: 'smooth' }));
  document.getElementById('stickyOffer')?.addEventListener('click', () => document.getElementById('offer').scrollIntoView({ behavior: 'smooth' }));
  document.getElementById('favoriteProjectBtn')?.addEventListener('click', () => toggleFavorite(project));
  document.getElementById('offerForm')?.addEventListener('submit', (event) => submitOffer(event, project));
  const favoriteButton = document.getElementById('favoriteProjectBtn');
  if (context?.profile?.account_type === 'buyer') {
    supabase.from('favorites').select('id').eq('buyer_id', context.user.id).eq('project_id', project.id).limit(1)
      .then(({ data }) => { if (data?.length) favoriteButton.textContent = '♥ تمت الإضافة للمفضلة'; });
  }
}

async function toggleFavorite(project) {
  if (!context) return openKhifaAuth('choose');
  if (context.suspended) return alert('الحساب موقوف مؤقتاً ولا يمكنه تعديل المفضلة.');
  if (context.profile?.account_type !== 'buyer') return alert('إضافة المشروع للمفضلة متاحة لحساب المشتري فقط.');
  const button = document.getElementById('favoriteProjectBtn');
  button.disabled = true;
  const { data, error } = await supabase.from('favorites').select('id').eq('buyer_id', context.user.id).eq('project_id', project.id).limit(1);
  if (error) {
    button.disabled = false;
    return alert('تعذر تحميل المفضلة. حاول مرة أخرى.');
  }
  if (data?.[0]) {
    const { error: deleteError } = await supabase.from('favorites').delete().eq('id', data[0].id);
    if (deleteError) alert('تعذر إزالة المشروع من المفضلة.');
    else button.textContent = '♡ أضف إلى المفضلة';
  } else {
    const { error: insertError } = await supabase.from('favorites').insert({ buyer_id: context.user.id, project_id: project.id });
    if (insertError) alert('تعذر إضافة المشروع إلى المفضلة.');
    else button.textContent = '♥ تمت الإضافة للمفضلة';
  }
  button.disabled = false;
}

async function submitOffer(event, project) {
  event.preventDefault();
  const form = event.currentTarget;
  const status = document.getElementById('offerStatus');
  if (!context) return openKhifaAuth('choose');
  if (context.suspended) return statusMessage('الحساب موقوف مؤقتاً ولا يمكنه تقديم عروض.', true);
  if (context.profile?.account_type !== 'buyer') return statusMessage('تقديم العروض متاح لحساب المشتري فقط.', true);
  if (project.seller_id === context.user.id) return statusMessage('لا يمكنك تقديم عرض على مشروعك.', true);
  const price = Number(document.getElementById('offerPrice').value);
  if (!Number.isFinite(price) || price <= 0) return statusMessage('أدخل سعراً صحيحاً.', true);
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  statusMessage('جارٍ إرسال العرض…');
  try {
    const { error } = await supabase.rpc('khifa_submit_offer', {
      p_project_id: project.id,
      p_price_amount: price,
      p_message: document.getElementById('offerMessage').value.trim() || null,
    });
    if (error) throw error;
    form.reset();
    statusMessage('تم إرسال العرض إلى البائع. تم تحديث عرضك المعلّق إن وجد. يمكنك متابعة حالته من لوحة المشتري.');
  } catch (error) {
    console.error('Offer submission failed', error);
    const message = error?.code === '42501'
      ? 'تعذر إرسال العرض وفق صلاحيات الحساب. تأكد أن حسابك مشتري وأن الإعلان منشور.'
      : mapSupabaseError(error);
    statusMessage(message, true);
  } finally {
    button.disabled = false;
  }
}

function statusMessage(message, isError = false) {
  const status = document.getElementById('offerStatus');
  status.textContent = message;
  status.style.color = isError ? '#b91c1c' : '#047857';
}
