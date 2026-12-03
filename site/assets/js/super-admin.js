import { mountSharedUI } from './auth-ui.js';
import { $, escapeHtml, formatMoney, mapSupabaseError, projectTypeNames } from './core.js';
import { PROJECT_IMAGES_BUCKET, PROJECT_VERIFICATION_BUCKET, supabase } from './supabase.js';
import { mountDashboardShell } from './dashboard-shell.js';

void (async () => {
const context = await mountSharedUI({ requireAdmin: true });
if (!context) return;
mountDashboardShell({ sidebarId: 'adminSidebar', backdropId: 'adminSidebarBackdrop', openButtonId: 'adminSidebarOpen', closeButtonId: 'adminSidebarClose' });
const statusBox = $('adminStatus');
const knownPermissions = new Set();
const roles = ['super_admin', 'admin', 'moderator', 'support', 'analyst'];
const roleNames = { super_admin: 'Super Admin', admin: 'مدير', moderator: 'مشرف', support: 'دعم', analyst: 'محلل' };
const projectStatuses = { draft: 'مسودة', pending_review: 'بانتظار المراجعة', published: 'منشور', sold: 'تم البيع', archived: 'مؤرشف' };
const reportStatuses = { open: 'مفتوح', under_review: 'قيد المراجعة', resolved: 'محلول', dismissed: 'مغلق' };
let users = [];
let permissions = [];

function status(message, isError = false) {
  statusBox.hidden = !message;
  statusBox.textContent = message || '';
  statusBox.style.color = isError ? '#1D4ED8' : '#2563EB';
}

function can(permission) { return knownPermissions.has(permission); }

function selectSection(name) {
  document.querySelectorAll('.admin-section').forEach((section) => { section.hidden = section.id !== `section-${name}`; });
  document.querySelectorAll('#adminTabs button').forEach((button) => button.classList.toggle('active', button.dataset.section === name));
  status('');
}

document.querySelectorAll('#adminTabs button').forEach((button) => {
  const permission = button.dataset.permission;
  if (permission && !can(permission)) button.hidden = true;
  button.addEventListener('click', () => selectSection(button.dataset.section));
});

async function callRpc(name, params = {}) {
  const { data, error } = await supabase.rpc(name, params);
  if (error) throw error;
  return data;
}

async function loadCurrentPermissions() {
  const rows = await callRpc('khifa_admin_my_permissions');
  knownPermissions.clear();
  (rows || []).forEach((row) => knownPermissions.add(row.permission_key));
  document.querySelectorAll('#adminTabs button[data-permission]').forEach((button) => {
    button.hidden = !can(button.dataset.permission);
  });
  const displayName = context.profile?.display_name || context.user.email || 'حساب إداري';
  const roleName = roleNames[context.adminRole] || context.adminRole;
  $('adminWelcome').textContent = `مرحباً، ${displayName} · ${roleName}`;
  $('adminSidebarName').textContent = displayName;
  $('adminSidebarRole').textContent = roleName;
  $('adminSidebarAvatar').textContent = displayName.trim().charAt(0) || 'خ';
}

async function loadOverview() {
  let firstError = null;
  const metrics = [
    ['projects', 'statProjects', 'projects.view'],
    ['offers', 'statOffers', 'offers.view'],
    ['reports', 'statReports', 'reports.view'],
    ['profiles', 'statUsers', 'users.view'],
  ];
  for (const [table, elementId, permission] of metrics) {
    if (!can(permission)) { $(elementId).textContent = '—'; continue; }
    const query = supabase.from(table).select('id', { count: 'exact', head: true });
    if (table === 'reports') query.eq('status', 'open');
    const { count, error } = await query;
    if (error) firstError ||= error;
    $(elementId).textContent = error ? '—' : String(count ?? 0);
  }
  const cards = [];
  if (can('projects.view')) cards.push(['مراجعة المشاريع', 'تابع الإعلانات التي تنتظر اعتماد الإدارة.']);
  if (can('reports.view')) cards.push(['البلاغات', 'راجع البلاغات وحدد حالتها وقرارها.']);
  if (can('audit.view')) cards.push(['سجل التدقيق', 'تظهر فيه تغييرات الأدوار والمراجعة والبلاغات والإعدادات.']);
  $('overviewSummary').innerHTML = cards.map(([title, copy]) => `<div class="item"><h3>${title}</h3><p>${copy}</p></div>`).join('') || '<div class="empty">لا توجد صلاحيات عرض مضافة لهذا الدور.</div>';
  if (firstError) {
    status(mapSupabaseError(firstError), true);
    return false;
  }
  return true;
}

function renderProject(project, documents = []) {
  const moderation = Array.isArray(project.project_moderation) ? project.project_moderation[0] : project.project_moderation;
  const uniqueDocsMap = new Map();
  documents
    .filter((file) => file.project_id === project.id)
    .forEach((file) => {
      uniqueDocsMap.set(`${file.document_type}:${file.original_name}`, file);
    });
  const projectDocs = [...uniqueDocsMap.values()];
  const docsHtml = projectDocs.map((file) => `<button class="btn light" data-open-document="${escapeHtml(file.storage_path)}">فتح ${file.document_type === 'ownership' ? 'إثبات الملكية' : 'الإثبات المالي'} · ${escapeHtml(file.original_name)}</button>`).join('');
  const projectImages = [...(project.project_images || [])].filter((image) => image.storage_path)
    .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0));
  const imagesHtml = projectImages.map((image, index) => {
    const url = supabase.storage.from(PROJECT_IMAGES_BUCKET).getPublicUrl(image.storage_path).data.publicUrl;
    return `<img src="${escapeHtml(url)}" alt="${escapeHtml(image.alt_text || `صورة ${index + 1} للمشروع ${project.title}`)}" loading="lazy">`;
  }).join('');
  const detailRows = [
    ['مصدر الدخل', project.income_source || 'غير محدد'],
    ['متوسط الربح الشهري', project.monthly_profit == null ? 'غير محدد' : formatMoney(project.monthly_profit, project.currency)],
    ['عمر المشروع', project.project_age || 'غير محدد'],
    ['الزيارات الشهرية', project.monthly_visits == null ? 'غير محدد' : Number(project.monthly_visits).toLocaleString('ar-DZ')],
    ['رابط المشروع', project.project_url || 'غير محدد'],
    ['رابط العرض التجريبي', project.demo_url || 'غير محدد'],
    ['سبب البيع', project.sale_reason || 'غير محدد'],
    ['تاريخ الإضافة', project.created_at ? new Date(project.created_at).toLocaleDateString('ar-DZ') : 'غير محدد'],
  ];
  const detailsHtml = `<div class="admin-project-data">${detailRows.map(([label, value]) => `<div><strong>${escapeHtml(label)}:</strong> ${escapeHtml(String(value))}</div>`).join('')}</div>`;
  const disabled = ['sold', 'archived'].includes(project.status);
  return `<article class="item"><div class="item-head"><div><h3>${escapeHtml(project.title)}</h3><p>البائع: ${escapeHtml(project.profiles?.display_name || 'حساب بائع')} · ${escapeHtml(projectTypeNames[project.project_type] || 'مشروع رقمي')} · ${formatMoney(project.price_amount, project.currency)}</p><span class="badge">${escapeHtml(projectStatuses[project.status] || project.status)}</span><span class="badge">${escapeHtml(moderation?.status || 'لا توجد مراجعة')}</span></div></div><p>${escapeHtml(project.description)}</p>${imagesHtml ? `<div class="admin-project-images">${imagesHtml}</div>` : ''}${detailsHtml}<p class="note"><strong>الإقرار القانوني:</strong> يتطلب نموذج البائع الإقرار بالملكية قبل إرسال الإعلان للمراجعة.</p>${moderation?.moderation_note ? `<p><strong>ملاحظة المراجعة:</strong> ${escapeHtml(moderation.moderation_note)}</p>` : ''}<div class="item-actions">${docsHtml || '<span class="note">لا توجد ملفات إثبات مرفقة.</span>'}${can('projects.moderate') && !disabled ? `<input aria-label="ملاحظة المراجعة" maxlength="2000" placeholder="ملاحظة للمراجعة" data-review-note="${escapeHtml(project.id)}"><button class="btn good" data-moderate="approved" data-project-id="${escapeHtml(project.id)}">اعتماد ونشر</button><button class="btn" data-moderate="changes_requested" data-project-id="${escapeHtml(project.id)}">طلب تعديلات</button><button class="btn danger" data-moderate="rejected" data-project-id="${escapeHtml(project.id)}">رفض</button>` : ''}</div></article>`;
}

async function loadProjects() {
  if (!can('projects.view')) {
    $('adminProjects').innerHTML = '<div class="empty">لا تملك صلاحية عرض المشاريع.</div>';
    return;
  }
  const { data, error } = await supabase.from('projects')
    .select('id,seller_id,title,description,project_type,status,price_amount,currency,project_url,demo_url,monthly_profit,monthly_visits,project_age,income_source,sale_reason,created_at,profiles(display_name),project_moderation(status,moderation_note),project_images(storage_path,alt_text,sort_order)')
    .order('created_at', { ascending: false }).limit(100);
  if (error) {
    status(mapSupabaseError(error), true);
    return false;
  }
  const ids = (data || []).map((project) => project.id);
  let documents = [];
  let documentsFailed = false;
  if (can('projects.moderate') && ids.length) {
    const docs = await supabase.from('project_verification_files')
      .select('project_id,document_type,storage_path,original_name').in('project_id', ids);
    if (docs.error) {
      documentsFailed = true;
      status(mapSupabaseError(docs.error), true);
    }
    else documents = docs.data || [];
  }
  $('adminProjects').innerHTML = data?.length ? data.map((project) => renderProject(project, documents)).join('') : '<div class="empty">لا توجد مشاريع مسجلة.</div>';
  $('adminProjects').querySelectorAll('[data-moderate]').forEach((button) => button.addEventListener('click', () => moderateProject(button)));
  $('adminProjects').querySelectorAll('[data-open-document]').forEach((button) => button.addEventListener('click', () => openDocument(button)));
  return !documentsFailed;
}

async function moderateProject(button) {
  const projectId = button.dataset.projectId;
  const note = document.querySelector(`[data-review-note="${CSS.escape(projectId)}"]`)?.value.trim() || null;
  button.disabled = true;
  try {
    await callRpc('khifa_admin_moderate_project', { p_project_id: projectId, p_status: button.dataset.moderate, p_note: note });
    status('تم تسجيل قرار المراجعة في سجل التدقيق.');
    await Promise.all([loadProjects(), loadOverview()]);
  } catch (error) {
    button.disabled = false;
    status(mapSupabaseError(error), true);
  }
}

async function openDocument(button) {
  button.disabled = true;
  const { data, error } = await supabase.storage.from(PROJECT_VERIFICATION_BUCKET).createSignedUrl(button.dataset.openDocument, 60);
  button.disabled = false;
  if (error) return status('تعذر فتح المستند الخاص. تحقق من صلاحية مراجعة المشاريع.', true);
  window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
}

async function loadReports() {
  if (!can('reports.view')) return $('adminReports').innerHTML = '<div class="empty">لا تملك صلاحية عرض البلاغات.</div>';
  const { data, error } = await supabase.from('reports')
    .select('id,reporter_id,target_user_id,project_id,offer_id,reason,details,status,resolution_note,created_at')
    .order('created_at', { ascending: false }).limit(100);
  if (error) { status(mapSupabaseError(error), true); return false; }
  $('adminReports').innerHTML = data?.length ? data.map((report) => `<article class="item"><div class="item-head"><div><h3>${escapeHtml(report.reason)}</h3><p>البلاغ: ${escapeHtml(report.id)} · ${new Date(report.created_at).toLocaleString('ar-DZ')}</p><p>المبلّغ: ${escapeHtml(report.reporter_id || 'ضيف')} · المستخدم المستهدف: ${escapeHtml(report.target_user_id || 'غير محدد')}</p><p>المشروع: ${escapeHtml(report.project_id || '—')} · العرض: ${escapeHtml(report.offer_id || '—')}</p></div><span class="badge">${escapeHtml(reportStatuses[report.status] || report.status)}</span></div><p>${escapeHtml(report.details || 'لا توجد تفاصيل إضافية.')}</p>${report.resolution_note ? `<p><strong>قرار سابق:</strong> ${escapeHtml(report.resolution_note)}</p>` : ''}<div class="item-actions">${can('reports.manage') ? `<button class="btn light" data-report-status="under_review" data-report-id="${escapeHtml(report.id)}">قيد المراجعة</button><button class="btn good" data-report-status="resolved" data-report-id="${escapeHtml(report.id)}">حل البلاغ</button><button class="btn danger" data-report-status="dismissed" data-report-id="${escapeHtml(report.id)}">إغلاق</button>` : ''}</div></article>`).join('') : '<div class="empty">لا توجد بلاغات.</div>';
  $('adminReports').querySelectorAll('[data-report-status]').forEach((button) => button.addEventListener('click', () => updateReport(button)));
  return true;
}

async function updateReport(button) {
  const resolution = button.dataset.reportStatus === 'resolved' || button.dataset.reportStatus === 'dismissed'
    ? prompt('اكتب ملاحظة القرار (اختياري):')
    : null;
  if ((button.dataset.reportStatus === 'resolved' || button.dataset.reportStatus === 'dismissed') && resolution === null) return;
  button.disabled = true;
  const payload = { status: button.dataset.reportStatus, assigned_to: context.user.id };
  if (resolution) { payload.resolution_note = resolution; payload.resolved_at = new Date().toISOString(); }
  const { error } = await supabase.from('reports').update(payload).eq('id', button.dataset.reportId);
  if (error) { button.disabled = false; return status(mapSupabaseError(error), true); }
  status('تم تحديث البلاغ وتسجيل التغيير.');
  await Promise.all([loadReports(), loadOverview()]);
}

async function loadOffers() {
  if (!can('offers.view')) return $('adminOffers').innerHTML = '<div class="empty">لا تملك صلاحية عرض العروض.</div>';
  const { data, error } = await supabase.from('offers')
    .select('id,buyer_id,project_id,price_amount,currency,message,status,created_at,projects(title),profiles!offers_buyer_id_fkey(display_name)')
    .order('created_at', { ascending: false }).limit(100);
  if (error) { status(mapSupabaseError(error), true); return false; }
  $('adminOffers').innerHTML = data?.length ? data.map((offer) => `<article class="item"><div class="item-head"><div><h3>${escapeHtml(offer.projects?.title || 'مشروع')}</h3><p>المشتري: ${escapeHtml(offer.profiles?.display_name || offer.buyer_id)} · ${new Date(offer.created_at).toLocaleDateString('ar-DZ')}</p><p>${escapeHtml(offer.message || 'بدون رسالة')}</p></div><span class="badge">${escapeHtml(offer.status)}</span></div><strong>${formatMoney(offer.price_amount, offer.currency)}</strong>${can('offers.manage') && offer.status === 'pending' ? `<div class="item-actions"><button class="btn good" data-offer-status="accepted" data-offer-id="${escapeHtml(offer.id)}">قبول العرض</button><button class="btn danger" data-offer-status="rejected" data-offer-id="${escapeHtml(offer.id)}">رفض العرض</button></div>` : ''}</article>`).join('') : '<div class="empty">لا توجد عروض شراء.</div>';
  $('adminOffers').querySelectorAll('[data-offer-status]').forEach((button) => button.addEventListener('click', () => updateOffer(button)));
  return true;
}

async function updateOffer(button) {
  if (!confirm(button.dataset.offerStatus === 'accepted' ? 'قبول هذا العرض؟' : 'رفض هذا العرض؟')) return;
  button.disabled = true;
  const { error } = await supabase.from('offers').update({ status: button.dataset.offerStatus }).eq('id', button.dataset.offerId).eq('status', 'pending');
  if (error) { button.disabled = false; return status(mapSupabaseError(error), true); }
  await loadOffers();
}

async function loadUsers() {
  if (!can('users.view')) return $('adminUsers').innerHTML = '<tr><td colspan="5">لا تملك صلاحية عرض المستخدمين.</td></tr>';
  const { data, error } = await supabase.rpc('khifa_admin_list_users', { p_search: $('userSearch').value.trim() || null, p_limit: 100, p_offset: 0 });
  if (error) { status(mapSupabaseError(error), true); return false; }
  users = data || [];
  $('adminUsers').innerHTML = users.map((user) => {
    const self = user.id === context.user.id;
    return `<tr><td><strong>${escapeHtml(user.display_name || 'مستخدم خِفّة')}</strong><br>${escapeHtml(user.email || '')}<br><small>${escapeHtml(user.id)}</small></td><td>${user.account_type === 'seller' ? 'بائع' : 'مشتري'}</td><td>${escapeHtml(roleNames[user.admin_role] || 'لا يوجد')}</td><td>${user.is_suspended ? '<span class="badge" style="background:#fee2e2;color:#991b1b">موقوف</span>' : 'نشط'}${user.admin_active === false ? ' · دور إداري غير نشط' : ''}</td><td><div class="item-actions">${can('admins.manage') ? `<select aria-label="الدور الإداري" data-role-choice="${escapeHtml(user.id)}" ${self ? 'disabled' : ''}>${roles.map((role) => `<option value="${role}" ${user.admin_role === role ? 'selected' : ''}>${escapeHtml(roleNames[role])}</option>`).join('')}</select><button class="btn light" data-assign-role="${escapeHtml(user.id)}" ${self ? 'disabled' : ''}>منح أو تحديث الدور</button>${user.admin_role ? `<button class="btn danger" data-revoke-role="${escapeHtml(user.id)}" ${self ? 'disabled' : ''}>تعطيل الدور</button>` : ''}` : ''}${can('users.suspend') ? `<button class="btn ${user.is_suspended ? 'light' : 'danger'}" data-suspension="${escapeHtml(user.id)}" data-suspended="${user.is_suspended}" ${self ? 'disabled' : ''}>${user.is_suspended ? 'رفع الإيقاف' : 'إيقاف الحساب'}</button>` : ''}${can('users.manage') ? `<button class="btn light" data-user-note="${escapeHtml(user.id)}">ملاحظات الإدارة</button>` : ''}</div></td></tr>`;
  }).join('') || '<tr><td colspan="5">لا توجد نتائج.</td></tr>';
  bindUserActions();
  return true;
}

function bindUserActions() {
  $('adminUsers').querySelectorAll('[data-assign-role]').forEach((button) => button.addEventListener('click', () => assignRole(button.dataset.assignRole)));
  $('adminUsers').querySelectorAll('[data-revoke-role]').forEach((button) => button.addEventListener('click', () => revokeRole(button.dataset.revokeRole)));
  $('adminUsers').querySelectorAll('[data-suspension]').forEach((button) => button.addEventListener('click', () => toggleSuspension(button)));
  $('adminUsers').querySelectorAll('[data-user-note]').forEach((button) => button.addEventListener('click', () => userNotes(button.dataset.userNote)));
}

async function assignRole(userId) {
  const select = document.querySelector(`[data-role-choice="${CSS.escape(userId)}"]`);
  if (!select) return;
  try {
    await callRpc('khifa_admin_set_role', { p_user_id: userId, p_role: select.value, p_active: true, p_expires_at: null });
    status('تم تحديث الدور الإداري.');
    await Promise.all([loadUsers(), loadRoles(), loadAudit()]);
  } catch (error) { status(mapSupabaseError(error), true); }
}

async function revokeRole(userId) {
  if (!confirm('سيتم تعطيل الدور الإداري مع الاحتفاظ بسجله. متابعة؟')) return;
  const existing = users.find((user) => user.id === userId);
  try {
    await callRpc('khifa_admin_set_role', { p_user_id: userId, p_role: existing?.admin_role || null, p_active: false, p_expires_at: null });
    status('تم تعطيل الدور الإداري.');
    await Promise.all([loadUsers(), loadRoles(), loadAudit()]);
  } catch (error) { status(mapSupabaseError(error), true); }
}

async function toggleSuspension(button) {
  const active = button.dataset.suspended !== 'true';
  let reason = 'رفع الإيقاف بواسطة الإدارة';
  if (active) {
    reason = prompt('اكتب سبب إيقاف الحساب (5 أحرف على الأقل):');
    if (reason === null) return;
    if (reason.trim().length < 5) return status('سبب الإيقاف قصير جداً.', true);
  } else if (!confirm('رفع إيقاف هذا الحساب؟')) return;
  button.disabled = true;
  try {
    await callRpc('khifa_admin_set_suspension', { p_user_id: button.dataset.suspension, p_reason: reason, p_active: active, p_ends_at: null });
    status(active ? 'تم إيقاف الحساب وتسجيل السبب.' : 'تم رفع الإيقاف.');
    await Promise.all([loadUsers(), loadAudit()]);
  } catch (error) { button.disabled = false; status(mapSupabaseError(error), true); }
}

async function userNotes(userId) {
  const note = prompt('اكتب ملاحظة داخلية عن الحساب:');
  if (note === null || !note.trim()) return;
  const { error } = await supabase.from('admin_user_notes').insert({ user_id: userId, created_by: context.user.id, note: note.trim() });
  if (error) { status(mapSupabaseError(error), true); return false; }
  const { data, readError } = await supabase.from('admin_user_notes').select('note,created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(10);
  if (readError) return status('تم حفظ الملاحظة، لكن تعذر تحميل السجل.');
  const summary = (data || []).map((item) => `${new Date(item.created_at).toLocaleString('ar-DZ')}: ${item.note}`).join('\n\n');
  alert(`ملاحظات الإدارة لهذا الحساب:\n\n${summary}`);
  await loadAudit();
}

async function loadRoles() {
  if (!can('admins.view')) return $('adminRoles').innerHTML = '<tr><td colspan="5">لا تملك صلاحية عرض الأدوار.</td></tr>';
  const { data, error } = await supabase.rpc('khifa_admin_list_roles');
  if (error) { status(mapSupabaseError(error), true); return false; }
  $('adminRoles').innerHTML = (data || []).map((item) => `<tr><td>${escapeHtml(item.display_name || item.email)}<br><small>${escapeHtml(item.email || '')}</small></td><td>${escapeHtml(roleNames[item.role] || item.role)}</td><td>${item.is_active ? 'نشط' : 'غير نشط'}</td><td>${item.expires_at ? new Date(item.expires_at).toLocaleString('ar-DZ') : 'دون انتهاء'}</td><td>${can('admins.manage') && item.id !== context.user.id ? `<button class="btn danger" data-revoke-role="${escapeHtml(item.id)}">تعطيل الدور</button>` : '—'}</td></tr>`).join('') || '<tr><td colspan="5">لا توجد أدوار إدارية حتى الآن.</td></tr>';
  $('adminRoles').querySelectorAll('[data-revoke-role]').forEach((button) => button.addEventListener('click', () => revokeRole(button.dataset.revokeRole)));
  return true;
}

async function loadPermissions() {
  if (!can('admins.manage')) return $('adminPermissions').innerHTML = '<div class="empty">لا تملك صلاحية إدارة مصفوفة الصلاحيات.</div>';
  const { data, error } = await supabase.rpc('khifa_admin_list_permissions');
  if (error) { status(mapSupabaseError(error), true); return false; }
  permissions = data || [];
  const byRole = Object.groupBy ? Object.groupBy(permissions, (item) => item.role) : permissions.reduce((groups, item) => ((groups[item.role] ||= []).push(item), groups), {});
  $('adminPermissions').innerHTML = Object.entries(byRole).map(([role, items]) => `<div class="item"><h3>${escapeHtml(roleNames[role] || role)}</h3>${items.map((item) => {
    const fixed = role === 'super_admin' && ['admins.manage', 'audit.view', 'dashboard.view'].includes(item.permission_key);
    return `<label class="check"><input type="checkbox" data-permission-role="${escapeHtml(role)}" data-permission-key="${escapeHtml(item.permission_key)}" ${item.is_enabled ? 'checked' : ''} ${fixed ? 'disabled' : ''}><span>${escapeHtml(item.permission_key)}</span></label>`;
  }).join('')}</div>`).join('') || '<div class="empty">لا توجد صلاحيات معرفة.</div>';
  $('adminPermissions').querySelectorAll('[data-permission-role]').forEach((checkbox) => checkbox.addEventListener('change', () => setPermission(checkbox)));
  return true;
}

async function setPermission(checkbox) {
  checkbox.disabled = true;
  try {
    await callRpc('khifa_admin_set_permission', { p_role: checkbox.dataset.permissionRole, p_permission_key: checkbox.dataset.permissionKey, p_enabled: checkbox.checked });
    status('تم تحديث الصلاحية.');
    await Promise.all([loadPermissions(), loadAudit()]);
  } catch (error) {
    checkbox.checked = !checkbox.checked;
    checkbox.disabled = false;
    status(mapSupabaseError(error), true);
  }
}

async function loadCategories() {
  if (!can('categories.view')) return $('adminCategories').innerHTML = '<div class="empty">لا تملك صلاحية عرض التصنيفات.</div>';
  const { data, error } = await supabase.from('project_categories').select('id,name,slug,is_active,sort_order').order('sort_order');
  if (error) { status(mapSupabaseError(error), true); return false; }
  $('adminCategories').innerHTML = (data || []).map((category) => `<div class="item"><div class="item-head"><div><h3>${escapeHtml(category.name)}</h3><p>${escapeHtml(category.slug)} · ترتيب ${category.sort_order}</p></div><span class="badge">${category.is_active ? 'نشط' : 'غير نشط'}</span></div>${can('categories.manage') ? `<div class="item-actions"><button class="btn ${category.is_active ? 'danger' : 'good'}" data-category-toggle="${escapeHtml(category.id)}" data-active="${category.is_active}">${category.is_active ? 'تعطيل' : 'تفعيل'}</button></div>` : ''}</div>`).join('') || '<div class="empty">لا توجد تصنيفات.</div>';
  $('adminCategories').querySelectorAll('[data-category-toggle]').forEach((button) => button.addEventListener('click', () => toggleCategory(button)));
  return true;
}

async function toggleCategory(button) {
  const next = button.dataset.active !== 'true';
  const { error } = await supabase.from('project_categories').update({ is_active: next }).eq('id', button.dataset.categoryToggle);
  if (error) { status(mapSupabaseError(error), true); return false; }
  await Promise.all([loadCategories(), loadAudit()]);
}

async function createCategory(event) {
  event.preventDefault();
  if (!can('categories.manage')) return;
  const name = $('categoryName').value.trim();
  const slug = $('categorySlug').value.trim();
  const { error } = await supabase.from('project_categories').insert({ name, slug, sort_order: 100 });
  if (error) { status(mapSupabaseError(error), true); return false; }
  event.currentTarget.reset();
  status('تمت إضافة التصنيف وتسجيل التغيير.');
  await Promise.all([loadCategories(), loadAudit()]);
}

async function loadSettings() {
  if (!can('settings.view')) return $('adminSettings').innerHTML = '<div class="empty">لا تملك صلاحية عرض الإعدادات.</div>';
  const { data, error } = await supabase.from('platform_settings').select('setting_key,setting_value,description,is_public,updated_at').order('setting_key');
  if (error) { status(mapSupabaseError(error), true); return false; }
  $('adminSettings').innerHTML = (data || []).map((item) => {
    const protectedKey = /secret|password|service.?role|token|api.?key/i.test(item.setting_key);
    const display = protectedKey ? '[محجوب]' : JSON.stringify(item.setting_value);
    return `<div class="item"><div class="item-head"><div><h3>${escapeHtml(item.setting_key)}</h3><p>${escapeHtml(item.description || '')}</p><p>${escapeHtml(display || 'null')} · ${item.is_public ? 'عام' : 'خاص'} · ${new Date(item.updated_at).toLocaleString('ar-DZ')}</p></div></div>${can('settings.manage') && !protectedKey ? `<button class="btn light" data-edit-setting="${escapeHtml(item.setting_key)}" data-setting-value="${escapeHtml(JSON.stringify(item.setting_value))}" data-setting-description="${escapeHtml(item.description || '')}" data-public="${item.is_public}">تحرير</button>` : ''}</div>`;
  }).join('') || '<div class="empty">لا توجد إعدادات محفوظة.</div>';
  $('adminSettings').querySelectorAll('[data-edit-setting]').forEach((button) => button.addEventListener('click', () => editSetting(button)));
  return true;
}

function editSetting(button) {
  $('settingKey').value = button.dataset.editSetting;
  $('settingDescription').value = button.dataset.settingDescription;
  $('settingValue').value = JSON.stringify(JSON.parse(button.dataset.settingValue), null, 2);
  $('settingPublic').checked = button.dataset.public === 'true';
  $('settingForm').scrollIntoView({ behavior: 'smooth' });
}

async function saveSetting(event) {
  event.preventDefault();
  if (!can('settings.manage')) return;
  const key = $('settingKey').value.trim();
  if (/secret|password|service.?role|token|api.?key/i.test(key)) return status('لا تخزن مفاتيح سرية في إعدادات الواجهة.', true);
  let value;
  try { value = JSON.parse($('settingValue').value); } catch { return status('القيمة ليست JSON صالحاً.', true); }
  try {
    await callRpc('khifa_admin_set_setting', { p_setting_key: key, p_setting_value: value, p_description: $('settingDescription').value.trim() || null, p_is_public: $('settingPublic').checked });
    event.currentTarget.reset();
    $('settingValue').value = '{}';
    status('تم حفظ الإعداد وتسجيله في سجل التدقيق.');
    await Promise.all([loadSettings(), loadAudit()]);
  } catch (error) { status(mapSupabaseError(error), true); }
}

async function loadAudit() {
  if (!can('audit.view')) return $('adminAudit').innerHTML = '<tr><td colspan="5">لا تملك صلاحية قراءة السجل.</td></tr>';
  const { data, error } = await supabase.from('admin_audit_logs').select('actor_id,action,entity_type,entity_id,details,created_at').order('created_at', { ascending: false }).limit(100);
  if (error) { status(mapSupabaseError(error), true); return false; }
  $('adminAudit').innerHTML = (data || []).map((item) => `<tr><td>${new Date(item.created_at).toLocaleString('ar-DZ')}</td><td>${escapeHtml(item.actor_id || 'تنفيذ يدوي')}</td><td>${escapeHtml(item.action)}</td><td>${escapeHtml(item.entity_type)}<br>${escapeHtml(item.entity_id || '—')}</td><td class="audit-detail">${escapeHtml(JSON.stringify(item.details || {}))}</td></tr>`).join('') || '<tr><td colspan="5">لا توجد أحداث مسجلة.</td></tr>';
  return true;
}

async function refresh(section) {
  if (section === 'projects') return loadProjects();
  if (section === 'reports') return loadReports();
  if (section === 'offers') return loadOffers();
  if (section === 'users') return loadUsers();
  if (section === 'roles') return loadRoles();
  if (section === 'permissions') return loadPermissions();
  if (section === 'categories') return loadCategories();
  if (section === 'settings') return loadSettings();
  if (section === 'audit') return loadAudit();
  return loadOverview();
}

document.querySelectorAll('[data-refresh]').forEach((button) => {
  button.addEventListener('click', async (event) => {
    event.preventDefault();
    const section = button.dataset.refresh || 'overview';
    button.disabled = true;
    try {
      const loaded = await refresh(section);
      if (loaded !== false) status('تم تحديث البيانات.');
    } catch (error) {
      status(mapSupabaseError(error), true);
    } finally {
      button.disabled = false;
    }
  });
});

$('searchUsers').addEventListener('click', loadUsers);
$('userSearch').addEventListener('keydown', (event) => { if (event.key === 'Enter') loadUsers(); });
$('categoryForm').addEventListener('submit', createCategory);
$('settingForm').addEventListener('submit', saveSetting);

try {
  await loadCurrentPermissions();
  await loadOverview();
  await Promise.all([
    can('projects.view') ? loadProjects() : Promise.resolve(),
    can('reports.view') ? loadReports() : Promise.resolve(),
    can('offers.view') ? loadOffers() : Promise.resolve(),
    can('users.view') ? loadUsers() : Promise.resolve(),
    can('admins.view') ? loadRoles() : Promise.resolve(),
    can('admins.manage') ? loadPermissions() : Promise.resolve(),
    can('categories.view') ? loadCategories() : Promise.resolve(),
    can('settings.view') ? loadSettings() : Promise.resolve(),
    can('audit.view') ? loadAudit() : Promise.resolve(),
  ]);
} catch (error) {
  status(mapSupabaseError(error), true);
}
})();
