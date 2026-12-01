import { mountSharedUI } from './auth-ui.js';
import { $, arabicProjectTypes, escapeHtml, formatMoney, mapSupabaseError } from './core.js';
import { PROJECT_IMAGES_BUCKET, PROJECT_VERIFICATION_BUCKET, supabase } from './supabase.js';

void (async () => {
const context = await mountSharedUI({ requiredRole: 'seller' });
if (!context) return;

const form = $('listingForm');
const statusBox = $('status');
const imageInput = $('images');
const imageNames = $('imageNames');
const mainImageChoices = $('mainImageChoices');
const query = new URLSearchParams(location.search);
let projectId = query.get('id');
let categories = [];
const attachmentResults = new Map();
const imagePreviewUrls = new Map();
let existingImages = [];
let selectedMainImage = '';

function getNormalizedImageMime(file) {
  const mime = String(file?.type || '').toLowerCase();
  if (mime === 'image/png') return 'image/png';
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'image/jpeg';
  const ext = String(file?.name || '').split('.').pop()?.toLowerCase() || '';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  return '';
}

function validateImageFile(file) {
  const normalizedMime = getNormalizedImageMime(file);
  if (!normalizedMime) return `الصورة "${file.name}" يجب أن تكون بصيغة JPG أو PNG.`;
  if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
    return `حجم الصورة "${file.name}" يجب أن يكون أكبر من 0 وألا يتجاوز 5MB.`;
  }
  return null;
}

function imagePreviewUrl(file) {
  const key = fileFingerprint('image', file);
  if (!imagePreviewUrls.has(key)) imagePreviewUrls.set(key, URL.createObjectURL(file));
  return imagePreviewUrls.get(key);
}

function renderMainImageChoices() {
  if (!mainImageChoices) return;
  const selectedInDom = mainImageChoices.querySelector('input[name="projectMainImage"]:checked')?.value;
  const files = [...(imageInput?.files || [])];
  const available = [
    ...existingImages.map((image) => `existing:${image.id}`),
    ...files.map((file) => `file:${fileFingerprint('image', file)}`),
  ];
  selectedMainImage = selectedInDom || selectedMainImage;
  if (!available.includes(selectedMainImage)) selectedMainImage = available[0] || '';
  const existingMarkup = existingImages.map((image) => {
    const { data } = supabase.storage.from(PROJECT_IMAGES_BUCKET).getPublicUrl(image.storage_path);
    const value = `existing:${image.id}`;
    const label = image.alt_text || `صورة ${image.id}`;
    return `<label class="image-choice"><input type="radio" name="projectMainImage" value="${escapeHtml(value)}" ${selectedMainImage === value ? 'checked' : ''}><img src="${escapeHtml(data.publicUrl)}" alt=""><span>${escapeHtml(label)}${image.sort_order === 0 ? ' · الحالية' : ''}</span></label>`;
  }).join('');
  const filesMarkup = files.map((file) => {
    const value = `file:${fileFingerprint('image', file)}`;
    return `<label class="image-choice"><input type="radio" name="projectMainImage" value="${escapeHtml(value)}" ${selectedMainImage === value ? 'checked' : ''}><img src="${escapeHtml(imagePreviewUrl(file))}" alt=""><span>${escapeHtml(file.name)}</span></label>`;
  }).join('');
  mainImageChoices.innerHTML = existingMarkup + filesMarkup || '<p class="hint">اختر الصور أولاً لتحديد الصورة الرئيسية.</p>';
}

mainImageChoices?.addEventListener('change', (event) => {
  if (event.target.matches('input[name="projectMainImage"]')) {
    selectedMainImage = event.target.value;
  }
});

async function setMainImage() {
  const { data: images, error: readError } = await supabase.from('project_images')
    .select('id,storage_path,sort_order').eq('project_id', projectId).order('sort_order');
  if (readError) throw readError;
  if (!images?.length) return;
  let primaryId = selectedMainImage.startsWith('existing:') ? selectedMainImage.slice('existing:'.length) : null;
  if (selectedMainImage.startsWith('file:')) {
    const key = selectedMainImage.slice('file:'.length);
    const uploaded = attachmentResults.get(key);
    primaryId = images.find((image) => image.storage_path === uploaded?.path)?.id || null;
  }
  primaryId ||= existingImages[0]?.id || images[0].id;
  const ordered = [images.find((image) => image.id === primaryId), ...images.filter((image) => image.id !== primaryId)].filter(Boolean);
  for (const [sortOrder, image] of ordered.entries()) {
    const { error } = await supabase.from('project_images').update({ sort_order: sortOrder }).eq('id', image.id).eq('project_id', projectId);
    if (error) throw error;
  }
  existingImages = ordered.map((image, sort_order) => ({ ...image, sort_order }));
  renderMainImageChoices();
}

function collectData() {
  return {
    type: $('type').value,
    category_id: $('category')?.value || null,
    name: $('name').value.trim(),
    url: $('url').value.trim(),
    description: $('description').value.trim(),
    price: $('price').value,
    profit: $('profit').value,
    visits: $('visits').value,
    age: $('age').value,
    income: $('income').value,
    reason: $('reason').value.trim(),
    ownershipConfirmed: $('ownershipConfirm').checked,
  };
}

function getPayload(data) {
  const projectType = arabicProjectTypes[data.type] || 'other';
  return {
    category_id: data.category_id || null,
    title: data.name,
    description: data.description,
    project_type: projectType,
    price_amount: Number(data.price),
    currency: 'DZD',
    project_url: data.url || null,
    monthly_profit: data.profit === '' ? null : Number(data.profit),
    monthly_visits: data.visits === '' ? null : Number(data.visits),
    project_age: data.age || null,
    income_source: data.income || null,
    sale_reason: data.reason || null,
  };
}

function validate(data, forReview) {
  if (!data.name || data.name.length < 5 || data.name.length > 120) return 'اسم المشروع يجب أن يتراوح بين 5 و120 حرفاً.';
  if (!data.description || data.description.length < 20 || data.description.length > 10000) return 'وصف المشروع يجب أن يتراوح بين 20 و10000 حرف.';
  if (!Number.isFinite(Number(data.price)) || Number(data.price) <= 0) return 'أدخل سعراً صحيحاً أكبر من صفر.';
  if (data.url && !/^https:\/\//i.test(data.url)) return 'يجب أن يبدأ رابط المشروع بـ https://.';
  if (forReview && !data.ownershipConfirmed) return 'أكد ملكيتك للمشروع قبل إرساله للمراجعة.';
  return null;
}

function showPreview() {
  const data = collectData();
  const error = validate(data, false);
  if (error || !form.reportValidity()) return setStatus(error || 'أكمل الحقول المطلوبة.', true);
  const preview = $('previewContent');
  preview.replaceChildren();
  const fields = [
    ['نوع المشروع', data.type], ['اسم المشروع', data.name], ['السعر', formatMoney(data.price)],
    ['الربح الشهري', data.profit ? formatMoney(data.profit) : 'غير محدد'],
    ['الزيارات الشهرية', data.visits ? Number(data.visits).toLocaleString('ar-DZ') : 'غير محددة'],
    ['عمر المشروع', data.age || 'غير محدد'], ['مصدر الدخل', data.income || 'غير محدد'],
    ['رابط المشروع', data.url || 'غير محدد'],
  ];
  fields.forEach(([label, value]) => {
    const row = document.createElement('div');
    row.className = 'preview-row';
    const title = document.createElement('span');
    const content = document.createElement('strong');
    title.textContent = label;
    content.textContent = value;
    row.append(title, content);
    preview.append(row);
  });
  const description = document.createElement('p');
  description.style.marginTop = '15px';
  description.textContent = data.description;
  preview.append(description);
  $('preview').style.display = 'block';
  $('preview').scrollIntoView({ behavior: 'smooth' });
}

function hidePreview() { $('preview').style.display = 'none'; }

function setStatus(message, isError = false) {
  statusBox.textContent = message;
  statusBox.style.color = isError ? '#b91c1c' : '#047857';
}

async function saveProject(forReview) {
  const data = collectData();
  const errorMessage = validate(data, forReview);
  if (errorMessage) return setStatus(errorMessage, true);
  if (!form.reportValidity()) return;

  const images = [...(imageInput?.files || [])];
  if (images.length > 5) return setStatus('الحد الأقصى هو 5 صور في كل عملية رفع.', true);
  for (const file of images) {
    const imgError = validateImageFile(file);
    if (imgError) return setStatus(imgError, true);
  }
  for (const inputId of ['ownership', 'proof']) {
    const file = $(inputId)?.files?.[0];
    if (file && (!['application/pdf', 'image/png', 'image/jpeg', 'image/jpg'].includes(String(file.type || '').toLowerCase()) || file.size > 10 * 1024 * 1024)) {
      return setStatus('المستندات يجب أن تكون PDF أو JPG أو PNG وألا تتجاوز 10MB.', true);
    }
  }

  const button = document.activeElement;
  if (button && button.tagName === 'BUTTON') button.disabled = true;
  setStatus(forReview ? 'جارٍ حفظ المشروع وإرساله للمراجعة…' : 'جارٍ حفظ المشروع…');

  try {
    const payload = getPayload(data);
    const saveResult = projectId
      ? await supabase.from('projects').update(payload)
          .eq('id', projectId).eq('seller_id', context.user.id).select('id').single()
      : await supabase.from('projects').insert({ seller_id: context.user.id, ...payload }).select('id').single();

    if (saveResult.error) throw saveResult.error;
    projectId = saveResult.data.id;
    if (!query.has('id')) history.replaceState(null, '', `/add-project?id=${encodeURIComponent(projectId)}`);

    const uploadErrors = await uploadAttachments(data, images);
    if (uploadErrors.length) {
      setStatus(`حُفظ المشروع كمسودة، لكن تعذر حفظ بعض المرفقات: ${uploadErrors.join('، ')}. أصلح الخطأ ثم أعد الإرسال.`, true);
      return;
    }
    await setMainImage();
    if (forReview) {
      const { error: reviewError } = await supabase.rpc('khifa_submit_project_for_review', { p_project_id: projectId });
      if (reviewError) throw reviewError;
      location.href = '/seller-dashboard';
      return;
    }

    setStatus('حُفظ المشروع كمسودة في قاعدة بيانات خِفّة.');
  } catch (error) {
    console.error(forReview ? 'Project review submission failed' : 'Project save failed', error);
    setStatus(mapSupabaseError(error), true);
  } finally {
    if (button && button.tagName === 'BUTTON') button.disabled = false;
  }
}

async function uploadAttachments(data, imageFiles) {
  const errors = [];
  const folder = `${context.user.id}/${projectId}`;

  const { data: existingImages, error: imageReadError } = await supabase
    .from('project_images')
    .select('id,storage_path,alt_text,sort_order')
    .eq('project_id', projectId)
    .order('sort_order', { ascending: false });
  if (imageReadError) errors.push(`تعذر التحقق من الصور المحفوظة (${mapSupabaseError(imageReadError)})`);

  const existingImageLabels = new Set((existingImages || []).map((row) => row.alt_text));
  let sortOrder = (existingImages?.[0]?.sort_order ?? -1) + 1;

  for (const file of imageFiles) {
    const contentType = getNormalizedImageMime(file) || 'image/jpeg';
    const labelText = `صورة ${data.name} - ${file.name}`.slice(0, 255);
    const key = fileFingerprint('image', file);
    const previous = attachmentResults.get(key);
    if (previous?.state === 'linked') continue;
    if (existingImageLabels.has(labelText)) {
      const existing = (existingImages || []).find((row) => row.alt_text === labelText);
      if (existing) attachmentResults.set(key, { path: existing.storage_path, state: 'linked' });
      continue;
    }

    let path = previous?.path;
    if (!path) {
      path = `${folder}/${crypto.randomUUID()}-${safeFileName(file.name)}`;
      const { error: uploadError } = await supabase.storage
        .from(PROJECT_IMAGES_BUCKET)
        .upload(path, file, { upsert: false, contentType });
      if (uploadError) {
        console.error('Image upload failed', file.name, uploadError);
        errors.push(`${file.name} (${mapSupabaseError(uploadError)})`);
        continue;
      }
      attachmentResults.set(key, { path, state: 'uploaded' });
    }
    const { error: rowError } = await supabase.from('project_images').insert({
      project_id: projectId,
      storage_path: path,
      alt_text: labelText,
      sort_order: sortOrder,
    });
    if (rowError) {
      console.error('Image row insert failed', file.name, rowError);
      errors.push(`${file.name} (${mapSupabaseError(rowError)})`);
      continue;
    }
    attachmentResults.set(key, { path, state: 'linked' });
    existingImageLabels.add(labelText);
    sortOrder += 1;
  }
  if (imageFiles.length && errors.length === 0 && imageInput && imageNames) {
    imageInput.value = '';
    imageNames.textContent = 'تم رفع الصور إلى مساحة المشروع.';
  }

  const { data: existingDocs, error: docsReadError } = await supabase
    .from('project_verification_files')
    .select('document_type,original_name')
    .eq('project_id', projectId);
  if (docsReadError) errors.push(`تعذر التحقق من المستندات المحفوظة (${mapSupabaseError(docsReadError)})`);

  const existingDocKeys = new Set((existingDocs || []).map((row) => `${row.document_type}:${row.original_name}`));

  for (const [inputId, type] of [['ownership', 'ownership'], ['proof', 'financial']]) {
    const file = $(inputId)?.files?.[0];
    if (!file) continue;
    const trimmedName = file.name.slice(0, 255);
    const docKey = `${type}:${trimmedName}`;
    const key = fileFingerprint(type, file);
    const previous = attachmentResults.get(key);

    if (previous?.state === 'linked' || existingDocKeys.has(docKey)) {
      $(inputId).value = '';
      continue;
    }

    let path = previous?.path;
    if (!path) {
      path = `${folder}/${type}-${crypto.randomUUID()}-${safeFileName(file.name)}`;
      const { error: uploadError } = await supabase.storage
        .from(PROJECT_VERIFICATION_BUCKET)
        .upload(path, file, { upsert: false, contentType: file.type || undefined });
      if (uploadError) {
        console.error('Verification file upload failed', file.name, uploadError);
        errors.push(`${file.name} (${mapSupabaseError(uploadError)})`);
        continue;
      }
      attachmentResults.set(key, { path, state: 'uploaded' });
    }
    const { error: rowError } = await supabase.from('project_verification_files').insert({
      project_id: projectId,
      uploaded_by: context.user.id,
      document_type: type,
      storage_path: path,
      original_name: trimmedName,
    });
    if (rowError) {
      console.error('Verification file row insert failed', file.name, rowError);
      errors.push(`${file.name} (${mapSupabaseError(rowError)})`);
    } else {
      attachmentResults.set(key, { path, state: 'linked' });
      existingDocKeys.add(docKey);
      $(inputId).value = '';
    }
  }
  return errors;
}

function fileFingerprint(type, file) {
  return `${type}:${file.name}:${file.size}:${file.lastModified}`;
}

function safeFileName(name) {
  return name.normalize('NFKC').replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(-90) || 'file';
}

async function loadCategories() {
  const { data, error } = await supabase.from('project_categories').select('id,name').eq('is_active', true).order('sort_order');
  if (error) return setStatus('تعذر تحميل التصنيفات. يمكنك متابعة الحفظ دون اختيار تصنيف.', true);
  categories = data || [];
  const select = document.createElement('select');
  select.id = 'category';
  select.innerHTML = `<option value="">اختر تصنيفاً (اختياري)</option>${categories.map((category) => `<option value="${escapeHtml(category.id)}">${escapeHtml(category.name)}</option>`).join('')}`;
  const typeField = $('type')?.closest('.field');
  if (!typeField) return;
  const wrapper = document.createElement('div');
  wrapper.className = 'field';
  wrapper.innerHTML = '<label for="category">تصنيف المشروع</label>';
  wrapper.append(select);
  typeField.after(wrapper);
}

async function loadExistingProject() {
  if (!projectId) return;
  const { data, error } = await supabase.from('projects')
    .select('id,category_id,title,description,project_type,price_amount,project_url,monthly_profit,monthly_visits,project_age,income_source,sale_reason')
    .eq('id', projectId).eq('seller_id', context.user.id).maybeSingle();
  if (error || !data) {
    setStatus('لم يتم العثور على مشروعك أو لا تملك صلاحية تعديله.', true);
    form.querySelectorAll('input,select,textarea,button').forEach((element) => { if (element.type !== 'button') element.disabled = true; });
    return;
  }
  const typeValue = Object.entries(arabicProjectTypes).find(([, code]) => code === data.project_type)?.[0];
  $('type').value = typeValue || 'أصل رقمي آخر';
  if ($('category')) $('category').value = data.category_id || '';
  $('name').value = data.title;
  $('url').value = data.project_url || '';
  $('description').value = data.description;
  $('price').value = data.price_amount;
  $('profit').value = data.monthly_profit ?? '';
  $('visits').value = data.monthly_visits ?? '';
  $('age').value = data.project_age || '';
  $('income').value = data.income_source || '';
  $('reason').value = data.sale_reason || '';
  await loadExistingImages();
  const heading = document.querySelector('.heading h1');
  if (heading) heading.textContent = 'تعديل بيانات المشروع';
}

async function loadExistingImages() {
  if (!projectId) return;
  const { data, error } = await supabase.from('project_images')
    .select('id,storage_path,alt_text,sort_order').eq('project_id', projectId).order('sort_order');
  if (error) {
    setStatus(`تعذر تحميل صور المشروع المحفوظة: ${mapSupabaseError(error)}`, true);
    return;
  }
  existingImages = data || [];
  if (!selectedMainImage && existingImages[0]) selectedMainImage = `existing:${existingImages[0].id}`;
  renderMainImageChoices();
}

imageInput?.addEventListener('change', () => {
  const files = [...(imageInput.files || [])];
  if (files.length > 5) {
    imageInput.value = '';
    if (imageNames) imageNames.textContent = 'الحد الأقصى هو 5 صور في كل عملية رفع.';
    return;
  }
  for (const file of files) {
    const imgError = validateImageFile(file);
    if (imgError) {
      imageInput.value = '';
      if (imageNames) imageNames.textContent = imgError;
      return;
    }
  }
  if (imageNames) imageNames.textContent = files.map((file) => file.name).join('، ');
  renderMainImageChoices();
});

$('ownershipConfirm')?.removeAttribute('required');
document.querySelectorAll('input,select,textarea').forEach((field) => {
  if (!field.id) return;
  const label = field.closest('.field')?.querySelector('label');
  if (label) label.htmlFor = field.id;
});

window.showPreview = showPreview;
window.hidePreview = hidePreview;
window.saveDraft = () => saveProject(false);
window.submitProjectForReview = () => saveProject(true);

document.getElementById('submitForReview')?.addEventListener('click', () => saveProject(true));
await loadCategories();
await loadExistingProject();
if (!projectId) renderMainImageChoices();
})();
