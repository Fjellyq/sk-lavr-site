// Единый POST на том же домене. Секреты и доставка уведомлений — только на сервере.
const API_ENDPOINT = '/api/send-lead';
const MAX_FILE_SIZE = 15 * 1024 * 1024;
const RATE_KEY = 'lavr.lead.nextAllowed';
const INTERVAL_MS = 30000;

const one = (selector, parent = document) => parent.querySelector(selector);
const all = (selector, parent = document) => [...parent.querySelectorAll(selector)];

// Меню, быстрые контакты и галерея
const menu = one('.menu');
const quick = one('.quick > button');
const mobile = matchMedia('(max-width: 720px)');
const footer = one('footer');
function positionQuickContacts() {
  const visibleFooter = Math.max(0, window.innerHeight - footer.getBoundingClientRect().top);
  const space = Math.min(visibleFooter, Math.max(0, window.innerHeight - 290));
  quick.parentElement.style.setProperty('--footer-space', space + 'px');
}
window.addEventListener('scroll', positionQuickContacts, { passive:true });
window.addEventListener('resize', positionQuickContacts);
new ResizeObserver(positionQuickContacts).observe(document.body);
positionQuickContacts();
function toggle(button, open) {
  button.setAttribute('aria-expanded', String(open));
  if (button === menu) one('#nav').classList.toggle('open', open);
  else one('#channels').hidden = !open && !mobile.matches;
}
mobile.addEventListener('change', () => toggle(quick, false));
toggle(quick, false);
for (const button of [menu, quick]) {
  button.addEventListener('click', () => toggle(button, button.ariaExpanded !== 'true'));
  document.addEventListener('click', event => {
    if (!button.contains(event.target)) toggle(button, false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && button.ariaExpanded === 'true') {
      toggle(button, false);
      button.focus();
    }
  });
}
function highlightNav() {
  const onContacts = location.hash === '#contacts';
  const active = one('#nav [aria-current]');
  if (one('#contacts') && active) {
    active.removeAttribute('aria-current');
    one(onContacts ? '#nav a:last-child' : '#nav a[href="tenders.html"]').setAttribute('aria-current', 'page');
  }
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
    one('.count b').textContent = String(slide + 1).padStart(2, '0');
    one('.count span').style.setProperty('--progress', (slide + 1) / slides.length * 100 + '%');
  });
});

// Подписи в порядке фотографий. См. images/README.txt.
const projectStages = {
  garden: ['Подготовка участка', 'Планировка территории', 'Устройство покрытий', 'Готовая площадка'],
  lyceum: ['Крыльцо до ремонта', 'Демонтаж', 'Бетонные работы', 'Облицовка крыльца'],
  school: ['До капитального ремонта', 'Подготовка помещений', 'Выполнение работ', 'Завершение работ по субподряду']
};
const viewer = one('#photo-viewer');
let activePhotos = [];
let photoIndex = 0;
function showPhoto(index) {
  photoIndex = (index + activePhotos.length) % activePhotos.length;
  const photo = activePhotos[photoIndex];
  const large = one('img', viewer);
  large.src = photo.src;
  large.alt = photo.alt;
  one('figcaption', viewer).textContent = photo.alt;
  one('.row span', viewer).textContent = (photoIndex + 1) + ' из ' + activePhotos.length;
  one('.row', viewer).hidden = activePhotos.length === 1;
}
if (viewer) {
  const [previous, next] = all('.row button', viewer);
  previous.onclick = () => showPhoto(photoIndex - 1);
  next.onclick = () => showPhoto(photoIndex + 1);
  viewer.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') previous.click();
    if (event.key === 'ArrowRight') next.click();
  });
}

async function loadGallery(gallery) {
  const id = gallery.dataset.gallery;
  const title = one('img', gallery).alt;
  const photos = await Promise.all(projectStages[id].map(async (caption, index) => {
    const image = new Image();
    image.src = 'images/' + id + (index ? '-' + (index + 1) : '') + '.jpg';
    image.alt = caption;
    try {
      await image.decode();
      return image;
    } catch {
      return null;
    }
  }));
  const available = photos.filter(Boolean);
  if (!available.length) return;
  gallery.dataset.count = available.length;
  gallery.replaceChildren(...available.map((image, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', 'Увеличить фото — ' + image.alt);
    const label = document.createElement('span');
    label.textContent = image.alt;
    button.append(image, label);
    button.onclick = () => {
      activePhotos = available;
      one('h2', viewer).textContent = title;
      showPhoto(index);
      viewer.showModal();
    };
    return button;
  }));
}
all('[data-gallery]').forEach(loadGallery);
const filters = all('[data-filter]');
for (const button of filters) {
  button.addEventListener('click', () => {
    filters.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    for (const card of all('[data-category]')) {
      card.hidden = !['all', card.dataset.category].includes(button.dataset.filter);
    }
  });
}

// Карточка предприятия
function companyText() {
  const lines = all('#details dl div').map(row => one('dt', row).textContent + ': ' + one('dd', row).textContent);
  return [one('#details strong').textContent, ...lines].join('\r\n');
}
one('#copy')?.addEventListener('click', async () => {
  const value = companyText();
  const status = one('#feedback');
  try {
    await navigator.clipboard.writeText(value);
    status.textContent = 'Реквизиты скопированы';
  } catch {
    const area = document.createElement('textarea');
    area.value = value;
    document.body.append(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    if (!copied) window.prompt('Скопируйте реквизиты', value);
    status.textContent = copied ? 'Реквизиты скопированы' : '';
  }
});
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
const localTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone:'Europe/Kaliningrad', year:'numeric', month:'2-digit', day:'2-digit',
  hour:'2-digit', minute:'2-digit', hourCycle:'h23'
});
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
    if (visitFields) {
      visitFields.hidden = visitFields.disabled = !visit;
      if (visit) dialogForm.elements.visitDate.min = localTime.format().slice(0, 10);
    }
    file.required = estimate;
    file.disabled = !estimate;
    one('#attachment').hidden = !estimate;
    one('.methods', dialogForm).hidden = callback;
    const [title, info] = visit
      ? ['Вызвать инженера на объект', 'Выезд по Калининграду и области бесплатный. Укажите местное время. Мы свяжемся с вами и подтвердим визит.']
      : estimate ? ['Отправить смету', 'Приложите смету или ведомость. Подготовим предложение за 24 часа.']
      : callback ? ['Заказать звонок', 'Оставьте номер телефона, чтобы обсудить работы на вашем объекте.']
      : ['Заказать расчёт', topic];
    one('#request-title').textContent = title;
    one('#request-info').textContent = info;
    one('[type=submit]', dialogForm).firstChild.textContent = visit ? 'Согласовать выезд ' : 'Отправить заявку ';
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
function showStep(number) {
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
  quiz.elements.size.value = 'Пока не знаю';
  advance();
});

// Заявки и отправка файлов
function clearErrors(form) {
  for (const input of all('input', form)) input.setCustomValidity('');
  one('.error', form).textContent = '';
}
function normalizePhone(value) {
  if (!/^\+?[\d\s()-]+$/.test(value.trim())) return '';
  let digits = value.replace(/\D/g, '');
  if (digits.length === 10) digits = '7' + digits;
  if (!/^[78][3489]\d{9}$/.test(digits)) return '';
  return '+7' + digits.slice(1);
}
function validate(form) {
  const { phone, estimate } = form.elements;
  if (form.dataset.topic === 'Вызов инженера') {
    const { address, visitDate, visitTime } = form.elements;
    address.value = address.value.trim();
    if (address.value.length < 5) address.setCustomValidity('Укажите населённый пункт, улицу и дом.');
    if (visitDate.value + ' ' + visitTime.value <= localTime.format()) {
      visitTime.setCustomValidity('Выберите будущее время по Калининграду.');
    }
  }
  if (!normalizePhone(phone.value)) phone.setCustomValidity('Укажите российский номер, например +7 (905) 243-73-43.');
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

async function sendLead(form, data) {
  const error = one('.error', form);
  const wait = waitSeconds();
  if (wait > 0) {
    error.textContent = 'Заявка уже отправлена. Следующую можно отправить через ' + wait + ' сек.';
    return;
  }
  if (location.protocol === 'file:') {
    error.textContent = 'Для отправки откройте сайт через сервер или позвоните нам.';
    return;
  }
  const response = await fetch(API_ENDPOINT, {
    method:'POST', body:data, mode:'same-origin', redirect:'error',
    cache:'no-store', signal:AbortSignal.timeout(60000)
  });
  if (response.status === 429) {
    const seconds = Math.max(1, Number(response.headers.get('Retry-After')) || 30);
    rememberLimit(Date.now() + seconds * 1000);
    error.textContent = 'Слишком частые заявки. Повторите через ' + seconds + ' сек.';
    return;
  }
  if (response.status === 413 || response.status === 415) {
    error.textContent = response.status === 413 ? 'Уменьшите размер файла до 15 МБ.'
      : 'Содержимое файла не соответствует формату. Загрузите исходный документ XLSX, XLS, PDF, DOC или DOCX.';
    return;
  }
  if (response.status === 400) {
    error.textContent = 'Проверьте поля и согласие. Если страница давно открыта, обновите её.';
    return;
  }
  if (!response.ok || (await response.json()).ok !== true) throw new Error('Delivery failed');

  rememberLimit(Date.now() + INTERVAL_MS);
  const visit = form.dataset.topic === 'Вызов инженера';
  form.reset();
  if (form === quiz) showStep(0);
  else request.close();
  one('p', success).textContent = visit
    ? 'Мы свяжемся с вами и подтвердим время выезда инженера.'
    : 'Спасибо! Мы свяжемся с вами, чтобы обсудить детали.';
  success.showModal();
}

for (const form of all('form')) {
  const submit = one('[type=submit]', form);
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
    data.set('topic', form.dataset.topic);
    data.set('phone', normalizePhone(form.elements.phone.value));
    if (file && !file.disabled) data.set('document', file.files[0]);
    data.delete('estimate');

    const original = submit.innerHTML;
    sending = true;
    syncSubmit(form);
    submit.textContent = 'Отправляем…';
    if (back) back.disabled = true;
    try {
      // Одна активная отправка на все вкладки сайта, включая момент ожидания ответа.
      if (navigator.locks) {
        await navigator.locks.request(RATE_KEY, () => sendLead(form, data));
      } else {
        await sendLead(form, data);
      }
    } catch {
      one('.error', form).textContent = 'Не удалось отправить заявку. Попробуйте ещё раз или позвоните по номеру +7 (905) 243-73-43.';
    } finally {
      sending = false;
      submit.innerHTML = original;
      if (back) back.disabled = false;
      all('form').forEach(syncSubmit);
    }
  });
}
window.addEventListener('pageshow', () => all('form').forEach(syncSubmit));
