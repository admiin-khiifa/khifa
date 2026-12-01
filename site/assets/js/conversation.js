import { mountSharedUI, openKhifaAuth } from './auth-ui.js';
import { escapeHtml, mapSupabaseError } from './core.js';
import { supabase } from './supabase.js';

const main = document.querySelector('main');
const messageList = document.getElementById('conversationMessages');
const statusBox = document.getElementById('conversationStatus');
const form = document.getElementById('conversationForm');
const input = document.getElementById('conversationBody');
const sendButton = document.getElementById('conversationSend');
const offerId = new URLSearchParams(location.search).get('offerId');
const context = await mountSharedUI();
let conversationId = null;
let loadingMessages = false;

function setStatus(message, isError = false) {
  statusBox.textContent = message || '';
  statusBox.dataset.error = isError ? 'true' : 'false';
}

function showPageError(message) {
  messageList.innerHTML = `<p class="empty">${escapeHtml(message)}</p>`;
  form.hidden = true;
}

function renderMessages(rows) {
  const stayAtBottom = messageList.scrollHeight - messageList.scrollTop - messageList.clientHeight < 100;
  const messages = [...(rows || [])].reverse();
  messageList.innerHTML = messages.length ? messages.map((message) => {
    const mine = message.sender_id === context.user.id;
    const date = new Date(message.created_at).toLocaleString('ar-DZ', { dateStyle: 'short', timeStyle: 'short' });
    return `<article class="message${mine ? ' mine' : ''}"><span>${escapeHtml(message.body)}</span><small>${mine ? 'أنت' : 'الطرف الآخر'} · ${escapeHtml(date)}</small></article>`;
  }).join('') : '<p class="empty">لم تبدأ المحادثة بعد. أرسل رسالة للتواصل مع الطرف الآخر.</p>';
  if (stayAtBottom) messageList.scrollTop = messageList.scrollHeight;
}

async function loadMessages({ silent = false } = {}) {
  if (!conversationId || loadingMessages) return false;
  loadingMessages = true;
  try {
    const { data, error } = await supabase.from('offer_messages')
      .select('id,sender_id,body,created_at')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw error;
    renderMessages(data || []);
    if (!silent) setStatus('');
    return true;
  } catch (error) {
    console.error('Conversation messages could not be loaded.', error);
    if (!silent) {
      messageList.innerHTML = `<p class="empty">${escapeHtml(mapSupabaseError(error))}</p>`;
      setStatus(mapSupabaseError(error), true);
    }
    return false;
  } finally {
    loadingMessages = false;
  }
}

async function sendMessage(event) {
  event.preventDefault();
  const body = input.value.trim();
  if (!body) return;
  sendButton.disabled = true;
  setStatus('جارٍ إرسال الرسالة…');
  try {
    const { error } = await supabase.from('offer_messages').insert({
      conversation_id: conversationId,
      sender_id: context.user.id,
      body,
    });
    if (error) throw error;
    input.value = '';
    const refreshed = await loadMessages({ silent: true });
    setStatus(refreshed ? 'تم إرسال الرسالة.' : 'تم إرسال الرسالة، لكن تعذر تحديث قائمة الرسائل.');
  } catch (error) {
    console.error('Conversation message could not be sent.', error);
    setStatus(mapSupabaseError(error), true);
  } finally {
    sendButton.disabled = false;
  }
}

if (!context) {
  main.hidden = true;
  openKhifaAuth('choose');
} else if (!['buyer', 'seller'].includes(context.profile?.account_type)) {
  showPageError('المحادثات متاحة للمشتري والبائع المرتبطين بعرض نشط.');
} else if (context.suspended) {
  showPageError('الحساب موقوف مؤقتاً ولا يمكنه استخدام المحادثات.');
} else if (!offerId) {
  showPageError('لم نعثر على رقم العرض المرتبط بهذه المحادثة. افتحها من لوحة الحساب.');
} else {
  const backPath = new URLSearchParams(location.search).get('back');
  document.getElementById('conversationBack').href = backPath && /^\/(seller-dashboard|buyer-dashboard)(\?|$)/.test(backPath)
    ? backPath
    : context.profile.account_type === 'seller' ? '/seller-dashboard?view=offers' : '/buyer-dashboard';
  try {
    const { data, error } = await supabase.rpc('khifa_open_offer_conversation', { p_offer_id: offerId });
    if (error) throw error;
    conversationId = data;
    form.addEventListener('submit', sendMessage);
    await loadMessages();
    window.setInterval(() => {
      if (document.visibilityState === 'visible') loadMessages({ silent: true });
    }, 5000);
  } catch (error) {
    console.error('Conversation could not be opened.', error);
    showPageError(error?.code === '42501'
      ? 'لا يمكن فتح المحادثة إلا للمشتري والبائع المرتبطين بعرض قيد التفاوض أو مقبول.'
      : mapSupabaseError(error));
  }
}
