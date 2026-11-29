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

function showForm(message = 'تم التحقق من رابط الاستعادة. أدخل كلمة المرور الجديدة.') {
  recoverySessionReady = true;
  waiting.hidden = true;
  form.hidden = false;
  if (message) showMessage(message);
  document.getElementById('newPassword')?.focus();
}

function showInvalidLink(
  message = 'رابط الاستعادة غير صالح أو انتهت صلاحيته. اطلب رابطاً جديداً من صفحة تسجيل الدخول.'
) {
  recoverySessionReady = false;
  waiting.hidden = false;
  waiting.textContent = message;
  form.hidden = true;
  showMessage(message, 'error');
}

// Register listener early to support legacy recovery links / events.
const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'PASSWORD_RECOVERY' && session) {
    recoveryEventSeen = true;
    showForm();
  }
});

async function initRecovery() {
  const query = new URLSearchParams(location.search);
  const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
  const urlError =
    query.get('error_description') ||
    hash.get('error_description') ||
    query.get('error') ||
    hash.get('error');

  if (urlError) {
    showInvalidLink('تعذر التحقق من رابط الاستعادة أو انتهت صلاحيته. اطلب رابطاً جديداً.');
    return;
  }

  waiting.hidden = false;
  waiting.textContent = 'جارٍ التحقق من رابط الاستعادة…';
  form.hidden = true;

  const code = query.get('code');
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data?.session) {
      showInvalidLink('انتهت صلاحية رابط الاستعادة أو تم استخدامه مسبقاً. يرجى طلب رابط جديد.');
      return;
    }
    showForm();
    return;
  }

  // Fallback for legacy/hash recovery flows
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) {
    showInvalidLink();
    return;
  }

  if (recoveryEventSeen || (session && hash.get('type') === 'recovery')) {
    showForm();
    return;
  }

  // Give PASSWORD_RECOVERY a brief window for legacy flows before declaring invalid.
  setTimeout(() => {
    if (!recoverySessionReady && !recoveryEventSeen) {
      showInvalidLink();
    }
  }, 600);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!recoverySessionReady) {
    showInvalidLink();
    return;
  }

  const password = document.getElementById('newPassword').value;
  const confirmation = document.getElementById('confirmPassword').value;

  if (password.length < 8) {
    showMessage('يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.', 'error');
    return;
  }
  if (password !== confirmation) {
    showMessage('كلمتا المرور غير متطابقتين.', 'error');
    return;
  }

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
  setTimeout(() => {
    location.href = 'index.html';
  }, 1200);
});

window.addEventListener('pagehide', () => authListener?.subscription?.unsubscribe());

void initRecovery();
