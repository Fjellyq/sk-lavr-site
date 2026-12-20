// Node.js 22+. Секреты и путь к закрытой папке поступают только из окружения.
import childProcess from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, realpath, mkdir, writeFile, rm } from 'node:fs/promises';
import { extname, isAbsolute, join, relative } from 'node:path';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';

const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT_ID: chat, PORT = 8080, LEADS_DIR } = process.env;
// Для отдельного API задаётся только точный origin фронтенда, без пути и слеша.
const frontend = process.env.FRONTEND_ORIGIN;
if (frontend && (new URL(frontend).origin !== frontend || !frontend.startsWith('https://'))) {
  throw Error('FRONTEND_ORIGIN должен быть HTTPS origin без пути');
}
const types = {
  '.html':'text/html; charset=utf-8', '.css':'text/css', '.js':'text/javascript',
  '.txt':'text/plain; charset=utf-8', '.xml':'application/xml', '.svg':'image/svg+xml', '.jpg':'image/jpeg', '.webp':'image/webp', '.woff2':'font/woff2'
};
const consentVersion = '2026-12-17';
const maxFile = 15 * 1024 * 1024;
const maxBody = maxFile + 32768;
const cooldown = new Map();
const salt = randomBytes(32);
const commonFields = ['topic','phone','method','consent','consent_version','website_url'];
const quizFields = ['object','plan','size'];
const visitFields = ['address','visitDate','visitTime'];

let inbox;
if (LEADS_DIR) {
  if (!isAbsolute(LEADS_DIR)) throw Error('LEADS_DIR должен быть абсолютным путём');
  inbox = await realpath(LEADS_DIR);
  const subpath = relative(await realpath(import.meta.dirname), inbox);
  if (!isAbsolute(subpath) && !/^\.\.(?:[\\/]|$)/.test(subpath)) {
    throw Error('Разместите LEADS_DIR за пределами каталога сайта');
  }
}

function validFields(data) {
  const topic = data.get('topic');
  const extra = topic === 'Обсуждение проекта' ? quizFields
    : topic === 'Вызов инженера' ? visitFields : topic === 'Смета' ? ['document'] : [];
  const allowed = new Set([...commonFields, ...extra]);
  if (!extra.length) visitFields.forEach(key => allowed.add(key));
  if (extra === quizFields) {
    allowed.add('town');
    allowed.add('start');
  }
  for (const [key, value] of data) {
    if (!allowed.delete(key)) return false; // Постороннее или повторное поле.
    if (key !== 'document' && (typeof value !== 'string' || value.length > 120 ||
        /[\x00-\x1f\x7f]/.test(value) || (key !== 'website_url' && !value.trim()))) return false;
  }
  if (!topic || data.get('website_url') || data.get('consent') !== '1' ||
      data.get('consent_version') !== consentVersion || !/^\+7[3489]\d{9}$/.test(data.get('phone')) ||
      !['Звонок','Telegram','WhatsApp'].includes(data.get('method')) ||
      extra.some(key => !data.has(key))) return false;
  // При обычном обращении можно указать только известные детали выезда.
  const day = data.get('visitDate');
  const time = data.get('visitTime');
  if (data.has('address') && [...data.get('address').trim()].length < 5) return false;
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return false;
  if (day) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
    const date = new Date(day + 'T00:00:00Z');
    if (isNaN(date.getTime()) || date.toISOString().slice(0,10) !== day ||
        Date.parse(day + 'T' + (time || '23:59') + ':00+02:00') <= Date.now()) return false;
  }
  return true;
}

// Отсекаем простую подмену расширения. Это не антивирус и не проверка всего архива.
function matchesFormat(bytes, ext) {
  if (ext === '.pdf') return bytes.subarray(0,5).equals(Buffer.from('%PDF-'));
  if (ext === '.doc' || ext === '.xls') {
    return bytes.subarray(0,8).equals(Buffer.from('d0cf11e0a1b11ae1','hex'));
  }
  return bytes.subarray(0,4).equals(Buffer.from('504b0304','hex')) &&
    bytes.includes('[Content_Types].xml') &&
    bytes.includes(ext === '.docx' ? 'word/document.xml' : 'xl/workbook.xml');
}

async function storeLead(data, attachment) {
  const folder = join(inbox, randomUUID());
  await mkdir(folder, { mode:0o700 });
  try {
    const lead = Object.fromEntries(data);
    delete lead.website_url;
    lead.received_at = new Date().toISOString();
    const options = { flag:'wx', mode:0o600 };
    if (attachment) {
      lead.document = 'document' + attachment.ext;
      await writeFile(join(folder, lead.document), attachment.bytes, options);
    }
    await writeFile(join(folder,'lead.json'), JSON.stringify(lead,null,2), options);
  } catch (error) {
    // Откат только что созданной неполной записи.
    await rm(folder, { recursive:true, force:true });
    throw error;
  }
}

// Локальный почтовый агент хостинга. Содержимое заявки остаётся в LEADS_DIR.
function notifyEmail() {
  if (!process.env.SENDMAIL_PATH) return;
  const recipient = 'ooo.lavr.39@gmail.com';
  const message = [
    'To: ' + recipient,
    'Subject: SK Lavr - new website request',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64', '',
    Buffer.from('Новая заявка на сайте СК Лавр. Проверьте закрытую папку заявок.').toString('base64').match(/.{1,76}/g).join('\r\n'), ''
  ].join('\r\n');
  const mail = childProcess.execFile(process.env.SENDMAIL_PATH, ['-i', recipient], { timeout:10000 }, error => {
    if (error) console.error('Не удалось передать уведомление почтовому агенту.');
  });
  mail.stdin.on('error', () => console.error('Почтовый агент не принял письмо.'));
  mail.stdin.end(message);
}

async function notify() {
  notifyEmail();
  if (!token || !chat) return;
  if (!/^[1-9]\d*$/.test(chat)) {
    console.error('Для Telegram укажите числовой ID личного чата.');
    return;
  }
  try {
    const result = await fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(10000),
      body:new URLSearchParams({ chat_id:chat, text:'На сайте СК Лавр новая заявка. Проверьте закрытую папку заявок.' })
    });
    if (!result.ok || !(await result.json()).ok) throw Error();
  } catch {
    console.error('Заявка сохранена, но уведомление Telegram не доставлено.');
  }
}

async function receive(request, response) {
  const reply = status => {
    response.writeHead(status, { 'Content-Type':'application/json', 'Cache-Control':'no-store' });
    response.end(JSON.stringify({ ok: status === 200 }));
  };
  const type = request.headers['content-type'] || '';
  if (!/^multipart\/form-data;/i.test(type)) return reply(415);
  if (Number(request.headers['content-length']) > maxBody) return reply(413);
  if (!inbox) return reply(503);

  let data;
  try {
    let length = 0;
    const chunks = [];
    for await (const chunk of request.iterator({ destroyOnReturn:false })) {
      length += chunk.length;
      if (length > maxBody) return reply(413);
      chunks.push(chunk);
    }
    data = await new Response(Buffer.concat(chunks), { headers:{ 'Content-Type':type } }).formData();
  } catch {
    return reply(400);
  }
  if (!validFields(data)) return reply(400);
  const file = data.get('document');
  let attachment;
  if (data.has('document')) {
    if (!(file instanceof File) || !file.size) return reply(400);
    if (file.size > maxFile) return reply(413);
    if (!/^.+\.(?:xlsx?|pdf|docx?)$/i.test(file.name) || /[\\/\x00-\x1f]/.test(file.name)) return reply(415);
    const ext = extname(file.name).toLowerCase();
    const bytes = Buffer.from(await file.arrayBuffer());
    if (!matchesFormat(bytes, ext)) return reply(415);
    attachment = { bytes, ext };
  }

  const key = createHmac('sha256', salt).update(data.get('phone')).digest('hex');
  if (cooldown.has(key)) {
    response.setHeader('Retry-After', Math.max(1, Math.ceil((cooldown.get(key) - Date.now()) / 1000)));
    return reply(429);
  }
  cooldown.set(key, Date.now() + 30000);
  try {
    await storeLead(data, attachment);
  } catch {
    cooldown.delete(key);
    console.error('Не удалось записать заявку в закрытую папку.');
    return reply(503);
  }
  cooldown.set(key, Date.now() + 30000);
  setTimeout(() => cooldown.delete(key), 30000).unref();
  reply(200);
  void notify();
}

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; frame-src https://yandex.ru");
  const path = req.url.split('?')[0];
  if (['/send.php','/api/send-lead'].includes(path) && ['POST','OPTIONS'].includes(req.method)) {
    const origin = req.headers.origin;
    res.setHeader('Vary','Origin');
    res.setHeader('Cache-Control','no-store');
    // Проверяем и простой multipart POST, который браузер может отправить без OPTIONS.
    const site = req.headers['sec-fetch-site'];
    if (frontend ? origin !== frontend : (site && site !== 'same-origin') ||
        (origin && !['https://' + req.headers.host, 'http://' + req.headers.host].includes(origin))) {
      return res.writeHead(403, {'Content-Type':'application/json'}).end('{"ok":false}');
    }
    if (frontend) {
      res.setHeader('Access-Control-Allow-Origin', frontend);
      res.setHeader('Access-Control-Expose-Headers','Retry-After');
    }
    if (req.method === 'OPTIONS') {
      return res.writeHead(204, {'Access-Control-Allow-Methods':'POST',
        'Access-Control-Allow-Headers':'Content-Type'}).end();
    }
    return receive(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  }
  const resource = path === '/' ? '/index.html' : path;
  const allowed = /^\/(?:(?:index|remont-kvartir|projects|services|tenders|privacy|consent|404)\.html|robots\.txt|sitemap\.xml|css\/[a-z]+\.css|js\/main\.js|fonts\/[a-z-]+\.woff2|images\/[a-z]+\.(?:svg|webp)|images\/preview\.jpg|images\/(?:35lic|blagoustroystvo|fasad|gvardeysk)\/[a-z-]+\.webp|images\/(?:garden|lyceum|school)(?:-[234])?\.jpg)$/;
  if (req.method !== 'GET' || !allowed.test(resource)) {
    res.writeHead(404, { 'Content-Type': types['.html'] });
    const missing = await readFile(new URL('./404.html',import.meta.url),'utf8');
    return res.end(missing.replace('<head>', '<head><base href="/">'));
  }
  try {
    const ext = extname(resource);
    const data = await readFile(new URL('.' + resource, import.meta.url));
    res.writeHead(200, { 'Content-Type':types[ext] });
    res.end(data);
  } catch (error) {
    // Пустые позиции в галерее пропускаются. SVG остаётся в HTML.
    if (error.code === 'ENOENT' && resource.endsWith('.jpg')) {
      return res.writeHead(204, { 'Cache-Control':'no-store' }).end();
    }
    res.writeHead(404).end();
  }
});

server.listen(Number(PORT), '127.0.0.1', () => {
  console.log('СК Лавр — http://127.0.0.1:' + server.address().port);
  if (!inbox) console.log('Режим просмотра. Для приёма заявок задайте LEADS_DIR.');
});
export default server;
