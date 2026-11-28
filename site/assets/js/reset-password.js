import { supabase } from './supabase.js';

const form = document.getElementById('resetForm');
const waiting = document.getElementById('waiting');
const statusBox = document.getElementById('status');
const submitButton = document.getElementById('submitButton');
let recoverySessionReady = false;
let recoveryEventSeen = false;

function showMessage(message, kind = '') {
  statusBox.textContent = message;
  statusBox.className = `status ${kind}`.trim();
}
function showForm() {
  recoverySessionReady = true;
  waiting.hidden = true;
  form.hidden = false;
  document.getElementById('newPassword').focus();
}
function showInvalidLink(message = 'رابط الاستعادة غير صالح أو انتهت صلاحيته. اطلب رابطاً جديداً من صفحة تسجيل الدخول.') {
  recoverySessionReady = false;
  waiting.hidden = false;
  waiting.textContent = message;
  form.hidden = true;
  showMessage(message, 'error');
}

// Subscribe immediately during module evaluation, before waiting for page/UI mounting.
const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'PASSWORD_RECOVERY' && session) {
    recoveryEventSeen = true;
    showForm();
    showMessage('تم التحقق من رابط الاستعادة. اختر كلمة مرور جديدة.');
  }
});

const query = new URLSearchParams(location.search);
const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
const urlError = query.get('error_description') || hash.get('error_description') || query.get('error') || hash.get('error');
if (urlError) {
  showInvalidLink('تعذر التحقق من رابط الاستعادة أو انتهت صلاحيته. اطلب رابطاً جديداً.');
} else {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) {
    showInvalidLink();
  } else if (recoveryEventSeen) {
    showForm();
  } else {
    waiting.textContent = 'بانتظار التحقق من رابط الاستعادة…';
    // A normal signed-in session alone must never authorize password recovery.
    // getSession() waits for Supabase URL processing, so no session here means the link failed.
    if (!session) showInvalidLink();
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!recoverySessionReady) return showInvalidLink();
  const password = document.getElementById('newPassword').value;
  const confirmation = document.getElementById('confirmPassword').value;
  if (password.length < 8) return showMessage('يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.', 'error');
  if (password !== confirmation) return showMessage('كلمتا المرور غير متطابقتين.', 'error');

  submitButton.disabled = true;
  showMessage('جارٍ تحديث كلمة المرور…');
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    submitButton.disabled = false;
    showMessage('تعذر تحديث كلمة المرور. أعد فتح رابط الاستعادة أو اطلب رابطاً جديداً.', 'error');
    return;
  }

  recoverySessionReady = false;
  form.reset();
  showMessage('تم تغيير كلمة المرور بنجاح. سيتم تسجيل خروجك الآن…', 'success');
  await supabase.auth.signOut();
  history.replaceState({}, document.title, location.pathname);
  setTimeout(() => { location.href = 'index.html'; }, 1200);
});

window.addEventListener('pagehide', () => authListener?.subscription?.unsubscribe());
