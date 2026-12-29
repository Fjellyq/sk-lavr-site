// Для GitHub Pages задать полный HTTPS URL только после проверки закрытого приёмника.
const PAGES_ENDPOINT = '';
const API_ENDPOINT = location.hostname.endsWith('.github.io') ? PAGES_ENDPOINT : 'send.php';
const manual = !API_ENDPOINT || location.protocol === 'file:';
const compose = 'Подготовить сообщение';
const MAX_FILE_SIZE = 15 * 1024 * 1024;
const RATE_KEY = 'lavr.lead.nextAllowed';
const INTERVAL_MS = 30000;

const one = (selector, parent = document) => parent.querySelector(selector);
const all = (selector, parent = document) => [...parent.querySelectorAll(selector)];

// Меню, быстрые контакты и галерея
const menu = one('.menu');
const quick = one('.quick > button');
const mobile = matchMedia('(max-width: 767px)');
const footer = one('footer');
for (const year of all('[data-year]')) year.textContent = new Date().getFullYear();
const nav = one('#nav');
const call = one('.call');
const contactActions = all('.chat-links, button', call);
function arrangeHeader() {
  (mobile.matches ? nav : call).append(...contactActions);
  // Sticky-панель останавливается над футером, когда он входит в область просмотра.
  if (mobile.matches) footer.before(quick.parentElement);
  else footer.after(quick.parentElement);
  toggle(menu, false);
}
arrangeHeader();
mobile.addEventListener('change', arrangeHeader);
matchMedia('(max-width: 1000px)').addEventListener('change', () => toggle(menu, false));
function positionQuickContacts() {
  if (mobile.matches) {
    // Пока номер виден в шапке, нижняя панель не закрывает ссылки первого экрана.
    quick.parentElement.classList.toggle('at-start', window.scrollY < 76);
    return;
  }
  quick.parentElement.classList.remove('at-start');
  const visibleFooter = Math.max(0, window.innerHeight - footer.getBoundingClientRect().top);
  const space = Math.min(visibleFooter, Math.max(0, window.innerHeight - 290));
  quick.parentElement.style.setProperty('--footer-space', space + 'px');
}
window.addEventListener('scroll', positionQuickContacts, { passive:true });
window.addEventListener('resize', positionQuickContacts);
new ResizeObserver(positionQuickContacts).observe(document.body);
positionQuickContacts();
function toggle(button, open) {
  if (button !== quick || !mobile.matches) button.setAttribute('aria-expanded', String(open));
  if (button === menu) one('#nav').classList.toggle('open', open);
  else one('#channels').hidden = !open && !mobile.matches;
}
function syncLauncher() {
  toggle(quick, false);
  if (mobile.matches) {
    quick.removeAttribute('aria-controls');
    quick.removeAttribute('aria-expanded');
    quick.setAttribute('aria-label', 'Чат или обратный звонок');
  } else {
    quick.setAttribute('aria-controls', 'channels');
    quick.setAttribute('aria-label', 'Связаться с нами');
  }
}
mobile.addEventListener('change', syncLauncher);
syncLauncher();
for (const button of [menu, quick]) {
  button.addEventListener('click', () => {
    if (button === quick) {
      if (typeof window.LavrChat?.open === 'function') return window.LavrChat.open();
      if (mobile.matches) return one('header [data-request]').click();
    }
    toggle(button, button.getAttribute('aria-expanded') !== 'true');
    if (button === menu && nav.classList.contains('open')) one('a', nav).focus({ preventScroll:true });
  });
  document.addEventListener('click', event => {
    if (!button.contains(event.target)) toggle(button, false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && button.getAttribute('aria-expanded') === 'true') {
      toggle(button, false);
      button.focus();
    }
  });
}
const pageLink = one('#nav [aria-current]');
function highlightNav() {
  const contacts = one('#nav a[href="#contacts"]');
  if (!contacts) return;
  one('#nav [aria-current]')?.removeAttribute('aria-current');
  (location.hash === '#contacts' ? contacts : pageLink)?.setAttribute('aria-current','page');
}
highlightNav();
window.addEventListener('hashchange', highlightNav);

const slides = all('.slides img');
let slide = 0;
all('.slider button').forEach((button, index) => {
  button.addEventListener('click', () => {
    slides[slide].hidden = true;
    slide = (slide + (index ? 1 : -1) + slides.length) % slides.length;
    slides[slide].hidden = false;
    one('.photo-index a span').textContent = slides[slide].dataset.stage;
    one('.count b').textContent = String(slide + 1).padStart(2, '0');
    one('.count span').style.setProperty('--progress', (slide + 1) / slides.length * 100 + '%');
  });
});

// Обложки загружаются вместе со страницей, полные кадры — при открытии.
const viewer = one('#photo-viewer');
if (viewer) {
  for (const button of all('.compare')) {
    button.onclick = () => one('.cover', button.closest('.project')).click();
  }
  const figure = one('figure', viewer);
  const caption = one('figcaption', viewer);
  const [previous, next] = all('.row button', viewer);
  let frames = [];
  let current = 0;
  let touch;

  function showPhoto(index) {
    if (!frames.length) return;
    current = (index + frames.length) % frames.length;
    const frame = frames[current];
    const large = new Image();
    large.alt = one('h2', viewer).textContent + ' — ' + frame.dataset.caption;
    large.decoding = 'async';
    large.onerror = () => {
      if (!large.isConnected) return;
      large.hidden = true;
      caption.textContent = 'Фото недоступно. Перейдите к следующему кадру.';
    };
    large.src = frame.href;
    caption.textContent = frame.dataset.caption;
    figure.replaceChildren(large, caption);
    one('.row span', viewer).textContent = (current + 1) + ' / ' + frames.length;
  }

  for (const gallery of all('[data-gallery], [data-viewer-group]')) {
    gallery.addEventListener('click', event => {
      const link = event.target.closest('a[data-caption]');
      if (!link) return;
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      frames = all('[data-caption]', gallery);
      one('h2', viewer).textContent = gallery.dataset.title;
      showPhoto(frames.indexOf(link));
      viewer.showModal();
    });
  }
  figure.addEventListener('click', event => {
    if (event.target === figure) viewer.close();
  });
  previous.onclick = () => showPhoto(current - 1);
  next.onclick = () => showPhoto(current + 1);
  viewer.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') previous.click();
    if (event.key === 'ArrowRight') next.click();
  });
  figure.addEventListener('touchstart', e => {
    touch = e.touches.length === 1 ? e.touches[0] : null;
  }, { passive:true });
  figure.addEventListener('touchcancel', () => { touch = null; });
  figure.addEventListener('touchend', e => {
    if (!touch) return;
    const dx = e.changedTouches[0].clientX - touch.clientX;
    const dy = e.changedTouches[0].clientY - touch.clientY;
    touch = null;
    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy)*1.4) showPhoto(current + (dx < 0 ? 1 : -1));
  }, { passive:true });
  viewer.addEventListener('close', () => {
    figure.replaceChildren(caption);
    frames = [];
    touch = null;
  });
}
// Карточки остаются в DOM, чтобы сохранять доступ по якорям и не перезагружать обложки.
const filters = all('[data-filter]');
if (filters.length) {
  const grid = one('#projects');
  const cards = all('[data-category]', grid);
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let resize;

  function filterProjects(category) {
    const height = grid.getBoundingClientRect().height;
    resize?.cancel();
    for (const button of filters) {
      button.setAttribute('aria-pressed', String(button.dataset.filter === category));
    }
    const visible = cards.filter(card => category === 'all' || card.dataset.category === category);
    cards.forEach(card => { card.hidden = !visible.includes(card); });
    grid.classList.toggle('single', visible.length === 1);
    one('.project-total').textContent = visible.length + (visible.length === 1 ? ' объект' : visible.length > 4 ? ' объектов' : ' объекта');

    if (reduceMotion.matches || !grid.animate) return;
    const target = grid.getBoundingClientRect().height;
    const timing = { duration:240, easing:'ease-out' };
    if (height !== target) {
      resize = grid.animate({ height:[height + 'px', target + 'px'], overflow:['clip','clip'] }, timing);
    }
    visible.forEach(card => card.animate({ opacity:[0.4,1], transform:['translateY(5px)','none'] }, timing));
  }

  for (const button of filters) {
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-pressed') !== 'true') filterProjects(button.dataset.filter);
    });
  }
  window.addEventListener('hashchange', () => {
    const card = cards.find(item => '#' + item.id === location.hash);
    if (card?.hidden) {
      filterProjects('all');
      resize?.finish();
      card.scrollIntoView({ block:'start' });
    }
  });
}

// Карточка предприятия
function companyText() {
  const lines = all('#details dl div').map(row => one('dt', row).textContent + ': ' + one('dd', row).textContent);
  return [one('#details strong').textContent, ...lines].join('\r\n');
}
async function copyText(value) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = value;
    area.style.position = 'fixed';
    const focus = document.activeElement;
    document.body.append(area);
    area.select();
    let copied = false;
    try { copied = document.execCommand('copy'); } catch { /* Ручное копирование ниже. */ }
    area.remove();
    focus?.focus({ preventScroll:true });
    if (!copied) window.prompt('Скопируйте текст', value);
    return copied;
  }
}
one('#copy')?.addEventListener('click', async () => {
  const copied = await copyText(companyText());
  one('#feedback').textContent = copied ? 'Реквизиты скопированы' : '';
});
let copyTimer;
for (const button of all('.copy-email')) {
  button.addEventListener('click', async () => {
    if (!await copyText(button.textContent.trim())) return;
    const notice = one('.copy-notice');
    notice.textContent = 'Электронная почта скопирована';
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => { notice.textContent = ''; }, 2200);
  });
}
one('#download')?.addEventListener('click', () => {
  const link = document.createElement('a');
  link.download = 'СК-Лавр.txt';
  link.href = URL.createObjectURL(new Blob(['\uFEFF', companyText()], { type: 'text/plain;charset=utf-8' }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 3000);
});

// Модальные формы
const request = one('#request');
const success = one('#success');
const dialogForm = one('form', request);
const visitFields = one('#visit-fields');
const visitToggle = one('#visit-toggle');
function setVisitFields(open) {
  visitFields.hidden = visitFields.disabled = !open;
  visitToggle.setAttribute('aria-expanded', String(open));
}
visitToggle.addEventListener('click', () => setVisitFields(visitFields.hidden));
const localTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone:'Europe/Kaliningrad', year:'numeric', month:'2-digit', day:'2-digit',
  hour:'2-digit', minute:'2-digit', hourCycle:'h23'
});
if (manual) {
  for (const button of all('[data-compose]')) button.textContent = compose;
  for (const button of all('[data-request="Смета"]')) {
    button.textContent = 'Обсудить смету';
  }
}
for (const button of all('[data-request]')) {
  button.addEventListener('click', () => {
    if (sending) return;
    const topic = button.dataset.request;
    const estimate = topic === 'Смета';
    const callback = topic === 'Обратный звонок';
    const visit = topic === 'Вызов инженера';
    const file = dialogForm.elements.estimate;
    dialogForm.reset();
    clearErrors(dialogForm);
    dialogForm.dataset.topic = topic;
    one('#estimate-options', dialogForm).hidden = !estimate || !manual;
    dialogForm.elements.comment.disabled = !estimate || !manual;
    visitToggle.hidden = visit || estimate;
    for (const input of all('input', visitFields)) input.required = visit;
    dialogForm.elements.visitDate.min = localTime.format().slice(0, 10);
    setVisitFields(visit);
    file.required = estimate && !manual;
    file.disabled = !file.required;
    one('#attachment').hidden = file.disabled;
    const [title, info] = visit
      ? ['Вызвать инженера на объект', 'Бесплатный выезд инженера по Калининграду и в радиусе 30 км (Гурьевск, Зеленоградск, Светлогорск, Балтийск). По области — по договорённости. Укажите время по Калининграду.']
      : estimate ? ['Отправить смету', '']
      : callback ? ['Заказать звонок', '']
      : button.id === 'budget-request' ? ['Обсудить расчёт', topic.replace('Расчёт — ', '')]
      : ['Обсудить работы', topic];
    one('#request-title').textContent = manual && estimate ? 'Обсудить смету' : manual && callback ? compose :
      topic === 'Ремонт квартиры под ключ' ? 'Получить расчёт ремонта' : title;
    const direct = one('.direct', request);
    direct.hidden = !manual && !document.body.classList.contains('apartment');
    for (const link of all('a[href^="https:"]',direct)) {
      const target = new URL(link.href);
      const subject = callback ? 'Хочу обсудить работы.' : 'Меня интересует: ' + topic + '.';
      target.searchParams.set('text','Здравствуйте! Пишу с сайта СК Лавр. ' + subject);
      link.href = target.href;
    }
    one('#request-info').textContent = info;
    one('#request-info').hidden = !info;
    if (manual && estimate) {
      one('#request-info').hidden = false;
      one('#request-info').textContent = 'Отправьте файл в Telegram или по почте. Если сметы под рукой нет, подготовьте сообщение с комментарием ниже.';
    }
    one('[type=submit]', dialogForm).firstChild.textContent = manual ? compose + ' ' : visit ? 'Согласовать выезд ' : 'Отправить заявку ';
    request.showModal();
    request.scrollTop = 0;
  });
}
for (const button of all('[data-close]')) {
  button.addEventListener('click', () => button.closest('dialog').close());
}
for (const modal of all('dialog')) {
  modal.addEventListener('click', event => {
    const box = modal.getBoundingClientRect();
    if (modal === viewer && event.target === modal) return modal.close();
    if (event.target === modal && (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom)) modal.close();
  });
}

// Четыре шага расчёта
const quiz = one('.quiz');
one('.hero a[href="#quiz"]')?.addEventListener('click', event => {
  if (mobile.matches) {
    event.preventDefault();
    quiz.scrollIntoView({ block: 'start' });
  }
});
const steps = all('.quiz > fieldset, .quiz > .last');
let step = 0;
const volumeHints = [
  'Например, дом 120 м², два этажа, газобетон',
  'Например, квартира 60 м², нужен демонтаж',
  'Например, 40 м² тротуарной плитки',
  'Например, ремонт школы, есть ведомость работ'
];
function showStep(number) {
  if (number === 2) {
    const choice = all('[name=object]', quiz).findIndex(el => el.checked);
    quiz.elements.size.placeholder = (document.body.classList.contains('apartment') ? volumeHints[1] : volumeHints[choice]) || 'Площадь или описание работ';
  }
  step = number;
  steps.forEach((item, index) => { item.hidden = index !== step; });
  one('.meter span').textContent = step + 1;
  one('progress').value = step + 1;
  one('.back').hidden = step === 0;
  one('#next').hidden = step === 3;
  one('.finish').hidden = step !== 3;
  if (quiz.getBoundingClientRect().top < 0) quiz.scrollIntoView({ block: 'start' });
}
function advance() {
  const field = one('input', steps[step]);
  if (field.type === 'text') field.value = field.value.trim();
  if (field.reportValidity()) showStep(step + 1);
}
one('#next')?.addEventListener('click', advance);
one('.back')?.addEventListener('click', () => showStep(step - 1));
one('#unknown')?.addEventListener('click', () => {
  quiz.elements.size.value = 'Уточним при разговоре';
  quiz.elements.town.focus();
});

// Заявки и отправка файлов
function clearErrors(form) {
  for (const input of all('input', form)) input.setCustomValidity('');
  one('.error', form).textContent = '';
}
function normalizePhone(value) {
  if (!/^\+?[\d\s()-]+$/.test(value.trim())) return '';
  let digits = value.replace(/\D/g, '');
  if (value.trim().startsWith('+') && (digits.length !== 11 || digits[0] !== '7')) return '';
  if (digits.length === 10) digits = '7' + digits;
  if (!/^[78][3489]\d{9}$/.test(digits)) return '';
  return '+7' + digits.slice(1);
}
function validate(form) {
  const { phone, estimate } = form.elements;
  if (form === dialogForm && !visitFields.disabled) {
    const { address, visitDate, visitTime } = form.elements;
    address.value = address.value.trim();
    if (address.value && address.value.length < 5) address.setCustomValidity('Укажите населённый пункт, улицу и дом.');
    if (visitDate.value && visitTime.value && visitDate.value + ' ' + visitTime.value <= localTime.format()) {
      visitTime.setCustomValidity('Выберите будущее время по Калининграду.');
    }
  }
  if (!normalizePhone(phone.value)) phone.setCustomValidity('Укажите российский номер, например +7 (968) 281-23-55.');
  return checkAttachment(estimate) && form.reportValidity();
}

// В браузере проверяем имя и размер. Содержимое дополнительно проверяет сервер.
function checkAttachment(input) {
  if (!input || input.disabled) return true;
  const file = input.files[0];
  let message = '';
  if (file) {
    if (!/^.+\.(?:xlsx?|pdf|docx?)$/i.test(file.name) || /[\\/\x00-\x1f]/.test(file.name)) {
      message = 'Этот формат не подходит. Выберите XLSX, XLS, PDF, DOC или DOCX.';
    } else if (!file.size) {
      message = 'Файл пуст. Выберите документ с данными.';
    } else if (file.size > MAX_FILE_SIZE) {
      message = 'Файл больше 15 МБ. Уменьшите его размер или выберите другой документ.';
    }
  }
  input.setCustomValidity(message);
  one('#file-error').textContent = message;
  return !message;
}

let nextAllowed = 0;
let sending = false;

function rememberLimit(until) {
  nextAllowed = until;
  try {
    localStorage.setItem(RATE_KEY, String(until));
  } catch { /* При отключённом хранилище действует таймер страницы. */ }
}
function waitSeconds() {
  let until = nextAllowed;
  try {
    const shared = Number(localStorage.getItem(RATE_KEY));
    if (Number.isFinite(shared)) until = Math.max(until, shared);
  } catch { /* Доступ к хранилищу может быть ограничен браузером. */ }
  return Math.ceil((until - Date.now()) / 1000);
}
function syncSubmit(form) {
  const consent = form.elements.consent;
  one('[type=submit]', form).disabled = sending || !consent.checked;
}

// Даём открыть ранее созданный черновик до его истечения. Новые сообщения остаются в памяти окна.
const DRAFT_KEY = 'lavr.lead.draft';
const DRAFT_TTL = 24 * 60 * 60 * 1000;
const draftButton = one('.open-draft');
const delivery = one('.delivery', success);
const info = one('#success-info');
const labels = {
  comment:'Комментарий', topic:'Заявка', phone:'Телефон', method:'Как связаться', object:'Объект', town:'Населённый пункт', start:'Начало работ',
  plan:'Документация', size:'Объём работ', address:'Адрес объекта',
  visitDate:'Дата выезда', visitTime:'Время по Калининграду'
};

let expiryTimer;
function refreshDraft() {
  clearTimeout(expiryTimer);
  draftButton.hidden = true;
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY));
    if (!saved) return;
    const left = saved.expiresAt - Date.now();
    if (!(left > 0 && left <= DRAFT_TTL) || typeof saved.text !== 'string') {
      localStorage.removeItem(DRAFT_KEY);
      return;
    }
    expiryTimer = setTimeout(refreshDraft, left + 1);
    draftButton.hidden = false;
    return saved;
  } catch { /* Хранилище может быть заблокировано. */ }
}
function prepareMessage(data) {
  const text = Object.entries(labels).filter(([key]) => data.has(key))
    .map(([key, label]) => label + ': ' + data.get(key)).join('\n');
  return { text, temporary:true };
}
function showReceipt(draft, visit = false) {
  delivery.hidden = !draft;
  one('.done', success).hidden = !!draft;
  one('#success-title').textContent = draft ? 'Сообщение не отправлено' : 'Заявка принята!';
  if (draft) {
    info.textContent = 'Выберите почту или мессенджер и нажмите «Отправить» в приложении. Если текст не появился, скопируйте его ниже.';
    one('pre', delivery).textContent = draft.text;
    one('details', delivery).open = false;
    one('.delete-draft', delivery).hidden = !!draft.temporary;
  } else {
    info.textContent = visit ? 'Перезвоним или напишем в мессенджер в течение 15 минут в рабочее время. Согласуем время выезда.'
      : 'Перезвоним или напишем в мессенджер в течение 15 минут в рабочее время.';
  }
  success.showModal();
  success.scrollTop = 0;
}

draftButton.addEventListener('click', () => {
  const draft = refreshDraft();
  if (draft) showReceipt(draft);
});
one('.delete-draft', delivery).addEventListener('click', () => {
  try {
    localStorage.removeItem(DRAFT_KEY);
    refreshDraft();
    success.close();
  } catch {
    info.textContent = 'Очистите данные сайта в настройках браузера, чтобы удалить заявку.';
  }
});
window.addEventListener('pageshow', refreshDraft);
window.addEventListener('storage', event => {
  if (event.key === DRAFT_KEY || !event.key) refreshDraft();
});

// Подставляем данные только после выбора канала. Отправку подтверждает сам посетитель.
for (const link of all('[data-send]', delivery)) {
  const base = link.href;
  link.addEventListener('click', () => {
    const text = encodeURIComponent(one('pre', delivery).textContent);
    const prefix = link.dataset.send === 'email'
      ? '?subject=' + encodeURIComponent('Заявка с сайта СК Лавр') + '&body=' : '?text=';
    link.href = base + prefix + text;
    setTimeout(() => { link.href = base; }, 0);
  });
}
success.addEventListener('close', () => { one('pre', delivery).textContent = ''; });

async function submitToServer(data) {

  try {
    const response = await fetch(API_ENDPOINT, {
      method:'POST', body:data, mode:'cors', credentials:'omit', referrerPolicy:'no-referrer', redirect:'error', cache:'no-store',
      signal:AbortSignal.timeout(data.has('document') ? 90000 : 25000)
    });
    if (response.status >= 500 || [404,405,408,410].includes(response.status)) return null;
    if (response.ok && (response.status !== 200 || (await response.json()).ok !== true)) return null;
    return response;
  } catch {
    return null;
  }
}

function failed(form, reason) {
  const error = one('.error', form);
  error.textContent = 'Заявка не отправлена. ' + reason + ' Повторите отправку, ';
  const call = document.createElement('a');
  call.href = 'tel:+79682812355';
  call.textContent = 'позвоните';
  const chat = one('.direct a[href^="https://t.me/"]').cloneNode(true);
  chat.textContent = 'напишите в Telegram';
  error.append(call, ' или ', chat, '.');
}

async function sendLead(form, data) {
  if (manual) {
    // Не закрываем исходное окно и не очищаем поля, пока посетитель готовит текст.
    showReceipt(prepareMessage(data));
    return;
  }
  const wait = waitSeconds();
  if (wait > 0) {
    failed(form,'Подождите ' + wait + ' сек.');
    return;
  }
  const response = await submitToServer(data);
  if (!response) return failed(form,'Сервер не подтвердил приём.');
  if (!response.ok) {
    if (response.status === 429) {
      const seconds = Math.max(1, Number(response.headers.get('Retry-After')) || 30);
      rememberLimit(Date.now() + seconds * 1000);
      failed(form,'Подождите ' + seconds + ' сек.');
    } else if (response.status === 413 || response.status === 415) {
      failed(form, response.status === 413 ? 'Уменьшите размер файла до 15 МБ.'
        : 'Содержимое файла не соответствует формату. Загрузите исходный документ XLSX, XLS, PDF, DOC или DOCX.');
    } else {
      failed(form, 'Проверьте поля и согласие.');
    }
    return;
  }

  rememberLimit(Date.now() + INTERVAL_MS);
  form.reset();
  if (form === quiz) showStep(0);
  else request.close();
  showReceipt(null, data.get('topic') === 'Вызов инженера');
}

for (const form of all('form')) {
  const submit = one('[type=submit]', form);
  if (manual) {
    submit.firstChild.textContent = compose + ' ';
    const hint = document.createElement('small');
    hint.className = 'draft-note manual-hint';
    hint.textContent = 'Сайт подготовит текст. Чтобы заявка дошла до нас, отправьте его сами в Telegram или по почте.';
    one('.draft-note', form).replaceWith(hint);
  }
  const back = one('.back', form);
  const file = form.elements.estimate;
  file?.addEventListener('change', () => checkAttachment(file));
  form.addEventListener('input', event => {
    event.target.setCustomValidity('');
    // Время могло быть недоступно сегодня, но допустимо в другой день.
    if (event.target.name === 'visitDate') form.elements.visitTime.setCustomValidity('');
    one('.error', form).textContent = '';
    syncSubmit(form);
  });
  form.addEventListener('change', () => syncSubmit(form));
  form.addEventListener('reset', () => {
    submit.disabled = true;
    if (file) one('#file-error').textContent = '';
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending || form.elements.website_url.value !== '') return;
    if (form === quiz && step < 3) return advance();
    if (!form.elements.consent.checked || !validate(form)) return;
    const data = new FormData(form);
    for (const key of ['town','start','address','visitDate','visitTime','comment']) {
      if (!data.get(key)?.trim()) data.delete(key);
    }
    data.set('topic', form.dataset.topic);
    data.set('consent', '1');
    data.set('phone', normalizePhone(form.elements.phone.value));
    if (file && !file.disabled) data.set('document', file.files[0]);
    data.delete('estimate');

    const original = [...submit.childNodes].map(node => node.cloneNode(true));
    sending = true;
    syncSubmit(form);
    submit.textContent = manual ? 'Готовим текст…' : 'Отправляем…';
    if (back) back.disabled = true;
    try {
      // Одна активная отправка на все вкладки сайта, включая момент ожидания ответа.
      if (navigator.locks && location.protocol !== 'file:') {
        await navigator.locks.request(RATE_KEY, () => sendLead(form, data));
      } else {
        await sendLead(form, data);
      }
    } catch {
      failed(form,'Сервер не подтвердил приём.');
    } finally {
      sending = false;
      submit.replaceChildren(...original);
      if (back) back.disabled = false;
      all('form').forEach(syncSubmit);
    }
  });
}
window.addEventListener('pageshow', () => all('form').forEach(syncSubmit));

// Ориентиры для Калининграда. rate — рубли за м², direction — индекс ответа в квизе с нуля.
const PRICE_GROUPS = {
  houses: { direction:0, basis:'с материалами', items:[
    { name:'Коробка дома', rate:45500, detail:'Фундамент, стены из газобетона и кровля' },
    { name:'Тёплый контур', rate:64500, detail:'Коробка, утепление, окна и входная дверь' },
    { name:'Дом под отделку', rate:81500, detail:'Тёплый контур, инженерные сети и стяжка' }
  ] },
  repairs: { direction:1, basis:'за работу', items:[
    { name:'Косметический ремонт', rate:6000, detail:'Обновление стен, потолков и покрытий пола' },
    { name:'Капитальный ремонт', rate:10500, detail:'Демонтаж, выравнивание и замена коммуникаций' },
    { name:'Отделка новостройки', rate:12000, detail:'От черновых работ до монтажа чистовых покрытий' }
  ] },
  exterior: { direction:2, basis:'за работу', items:[
    { name:'Монтаж металлочерепицы', rate:1200, detail:'Укладка и крепление листов на обрешётку' },
    { name:'Рулонная кровля', rate:1200, detail:'Утепление и наплавление двух слоёв покрытия' },
    { name:'Клинкерный фасад', rate:2500, detail:'Облицовка плиткой без утепления стен' }
  ] },
  grounds: { direction:2, basis:'за работу', items:[
    { name:'Тротуарная плитка', rate:550, detail:'Укладка плитки на готовое основание' },
    { name:'Мощение с основанием', rate:1200, detail:'Подготовка песчано-щебёночного слоя и мощение' },
    { name:'Планировка песка', rate:300, detail:'Выравнивание песчаного слоя по отметкам' }
  ] }
};

function initPrices() {
  const tabs = all('.price-tabs button');
  const cards = one('.price-cards');
  const area = one('#area');
  const type = one('#work-type');
  const objects = all('[name=object]', quiz);
  const format = value => value.toLocaleString('ru-RU', { useGrouping:'always' });
  let group;
  let suggested = '';
  function calculate() {
    const item = group.items[type.selectedIndex];
    one('#budget-request').dataset.request = 'Расчёт — ' + (tabs.length ? '' : 'Квартира, ') + item.name + ', ' + area.value + ' м²';
    one('#meters').textContent = area.value + ' м²';
    area.setAttribute('aria-valuetext', area.value + ' м²');
    const total = 'от ' + format(item.rate * Number(area.value)) + ' ₽';
    one('#budget-total').textContent = total;
    one('.price-preview').textContent = item.name + ' · ' + area.value + ' м² — ' + total;
  }
  function selectWork(index) {
    type.selectedIndex = index;
    one('#chosen-work').textContent = group.items[index].name;
    all('.price-card', cards).forEach((card, i) => card.setAttribute('aria-pressed', String(i === index)));
    calculate();
  }
  function startDetailedQuiz() {
    if (sending) return;
    const index = type.selectedIndex;
    objects[tabs.length ? group.direction : index].checked = true;
    suggested = group.items[index].name + ', ' + area.value + ' м²';
    quiz.elements.size.value = suggested;
    showStep(0);
    objects[tabs.length ? group.direction : index].focus({ preventScroll:true });
    (mobile.matches ? quiz : one('#quiz')).scrollIntoView({ block:'start' });
  }
  quiz.addEventListener('change', event => {
    if (event.target.name === 'object' && quiz.elements.size.value === suggested) quiz.elements.size.value = '';
  });
  function activate(tab) {
    tabs.forEach(button => {
      button.setAttribute('aria-selected', String(button === tab));
      button.tabIndex = button === tab ? 0 : -1;
    });
    if (tab) one('#price-panel').setAttribute('aria-labelledby', tab.id);
    group = PRICE_GROUPS[tab?.id ?? 'repairs'];
    type.replaceChildren(...group.items.map(item => new Option(item.name)));
    cards.replaceChildren(...group.items.map((item, index) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'price-card';
      const description = document.createElement('span');
      const title = document.createElement('strong');
      title.textContent = item.name;
      const detail = document.createElement('small');
      detail.textContent = item.detail;
      description.append(title, detail);
      const rate = document.createElement('span');
      rate.className = 'rate';
      const basis = document.createElement('small');
      basis.textContent = group.basis;
      rate.append('от ' + format(item.rate) + ' ₽/м²', basis);
      card.append(description, rate);
      card.onclick = () => selectWork(index);
      return card;
    }));
    selectWork(tab ? 0 : 1);
  }
  tabs.forEach((tab, i) => {
    tab.onclick = () => { if (tab.getAttribute('aria-selected') !== 'true') activate(tab); };
    tab.onkeydown = event => {
      const index = { ArrowRight:i+1, ArrowLeft:i-1, Home:0, End:tabs.length-1 }[event.key];
      if (index === undefined) return;
      event.preventDefault();
      const next = tabs[(index + tabs.length) % tabs.length];
      next.focus();
      activate(next);
    };
  });
  one('#budget-quiz').onclick = startDetailedQuiz;
  type.addEventListener('change', () => selectWork(type.selectedIndex));
  area.addEventListener('input', calculate);
  area.addEventListener('change', calculate);
  activate(tabs[0]);
  window.addEventListener('pageshow', () => selectWork(Math.max(0,type.selectedIndex)));
  one('#prices').hidden = false;
}
if (one('#prices') && quiz) initPrices();

// Не подключаем стороннюю карту до явного выбора пользователя.
one('#load-map')?.addEventListener('click', event => {
  const button = event.currentTarget;
  const frame = document.createElement('iframe');
  frame.title = 'Офис СК Лавр на Яндекс Картах';
  frame.referrerPolicy = 'no-referrer';
  frame.src = button.dataset.map;
  frame.allowFullscreen = true;
  button.replaceWith(frame);
});
const cookieNotice = one('.cookie-notice');
if (cookieNotice) {
  const key = 'lavr.notice.v1';
  try { cookieNotice.hidden = localStorage.getItem(key) === 'seen'; }
  catch { cookieNotice.hidden = false; }
  one('button', cookieNotice).onclick = () => {
    cookieNotice.hidden = true;
    try { localStorage.setItem(key, 'seen'); } catch { /* Закрыто до перезагрузки. */ }
  };
}

// Не обрезаем длинные номера и не превращаем ошибочный ввод в корректный телефон.
for (const phone of all('input[type=tel]')) {
  phone.addEventListener('input', event => {
    const value = phone.value.trim();
    if (event.isComposing || /[^+0-9 ()-]/.test(value) || value.slice(1).includes('+')) return;
    let digits = value.replace(/\D/g, '');
    if (!digits) { phone.value = ''; return; }
    if (digits.length > 11 || (value.startsWith('+') && digits[0] !== '7')) return;
    const local = !/^[78]/.test(digits) || (digits.length === 10 && !value.startsWith('+') && digits[0] !== '8' && event.inputType !== 'insertText');
    if (local && digits.length > 10) return;
    const at = phone.selectionStart ?? value.length;
    const before = value.slice(0,at).replace(/\D/g,'').length + Number(local);
    if (!local) digits = digits.slice(1);
    const formatted = '+7' + (digits ? ' (' + digits.slice(0,3) : '') +
      (digits.length > 3 ? ') ' + digits.slice(3,6) : '') +
      (digits.length > 6 ? '-' + digits.slice(6,8) : '') +
      (digits.length > 8 ? '-' + digits.slice(8) : '');
    phone.value = formatted;
    if (at < value.length) {
      const pos = [...formatted.matchAll(/\d/g)][before - 1]?.index ?? 0;
      phone.setSelectionRange(pos + 1, pos + 1);
    }
  });
}
