import childProcess from 'node:child_process';
// node --test server.test.mjs — отдельная временная папка, без запросов к Telegram.
import test from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { once } from 'node:events';

test('Приём заявок', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'lavr-test-'));
  t.after(() => rm(dir, { recursive:true, force:true }));
  const emails = [];
  process.env.SENDMAIL_PATH = '/mock/sendmail';
  t.mock.method(childProcess, 'execFile', (path, args) => {
    assert.equal(path, '/mock/sendmail');
    assert.deepEqual(args, ['-i', 'ooo.lavr.39@gmail.com']);
    return { stdin: { on() {}, end(body) { emails.push(body); } } };
  });
  delete process.env.FRONTEND_ORIGIN;
  process.env.LEADS_DIR = dir;
  process.env.PORT = '0';
  process.env.TELEGRAM_BOT_TOKEN = 'test';
  process.env.TELEGRAM_CHAT_ID = '123456789';
  const request = globalThis.fetch;
  const notices = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    notices.push({ url, body:Object.fromEntries(options.body) });
    return Response.json({ok:true});
  });

  const {default:server} = await import('./server.mjs');
  if (!server.listening) await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  const basic = { topic:'Обратный звонок', phone:'+79000000000', method:'Звонок',
    consent:'1', consent_version:'2026-12-17', website_url:'' };
  function send(extra = {}, headers = {}) {
    const body = new FormData();
    for (const [key,value] of Object.entries({...basic,...extra})) {
      if (value !== undefined) body.set(key,value);
    }
    return request(base+'/send.php', { method:'POST', headers, body });
  }

  for (const file of ['index','remont-kvartir','projects','services','tenders','privacy','consent','404']) {
    const page = await request(base+'/'+file+'.html');
    assert.equal(page.status,200);
    const html = await page.text();
    assert.ok(html.includes('href="remont-kvartir.html"'));
    assert.ok(!html.includes('href="tenders.html#contacts"'));
    if (file === 'remont-kvartir') {
      assert.ok(html.includes('rel="canonical" href="https://fjellyq.github.io/sk-lavr-site/remont-kvartir.html"'));
      assert.ok(!html.includes('noindex'));
      assert.ok(html.includes('Получить расчёт ремонта'));
      assert.ok(html.includes('id="contacts"'));
    }
    assert.match(html,/<footer[\s\S]*href="privacy.html"[\s\S]*<\/footer>/);
    assert.match(html,/<footer[\s\S]*?href="mailto:ooo\.lavr\.39@gmail\.com"[\s\S]*?<\/footer>/);
    if (['projects','index'].includes(file)) {
      assert.match(html,/src="images\/35lic\/entrance-after-cover\.webp"/);
      assert.doesNotMatch(html,/lyceum(?:-\d+)?\.jpg/);
      assert.match(html,/<figure><figcaption>/);
    }
    if (['index','projects','tenders'].includes(file)) {
      assert.match(html,/Нам доверяют государственные и муниципальные заказчики/);
      assert.match(html,/Музей Мирового океана/);
    }
    for (const [,path] of html.matchAll(/(?:src|href)="(images\/[^"]+)"/g)) {
      assert.equal((await request(base+'/'+path)).status,200,path);
    }
    for (const [form] of html.matchAll(/<form\b[\s\S]*?<\/form>/g)) {
      assert.match(form,/name="consent" required/);
      const methods = [...form.matchAll(/name="method" value="([^"]+)"/g)];
      assert.deepEqual(methods.map(match=>match[1]),['Звонок','Telegram','WhatsApp']);
      assert.match(form,/name="website_url"[^>]*hidden/);
      assert.ok(form.includes('name="consent_version" value="'+basic.consent_version+'"'));
    }
  }
  for (const id of ['garden','lyceum','school','basement']) {
    const artwork = await request(base+'/images/'+id+'.svg');
    assert.equal(artwork.status,200);
    assert.equal(artwork.headers.get('content-type'),'image/svg+xml');
  }
  assert.equal((await request(base+'/server.mjs')).status,404);
  assert.equal((await send({}, {'sec-fetch-site':'cross-site'})).status,403);
  for (const extra of [{consent:undefined},{consent:'0'},{consent_version:'old'},{website_url:'bot'},
      {visitDate:'2099-02-31'},{visitTime:'24:00'},{address:'x'},
      {phone:'7'},{topic:'Смета'},{topic:'Обсуждение проекта'},{topic:'Вызов инженера'}]) {
    assert.equal((await send(extra)).status,400);
  }
  async function upload(name, bytes, phone=basic.phone) {
    return send({ topic:'Смета', phone, document:new File([bytes],name) });
  }
  const max = 15 * 1024 * 1024;
  assert.equal((await upload('test.pdf.exe','%PDF-')).status,415);
  assert.equal((await upload('test.pdf','invalid')).status,415);
  assert.equal((await upload('test.xls','')).status,400);
  assert.equal((await upload('test.pdf',Buffer.alloc(max+1))).status,413);
  assert.deepEqual(await readdir(dir),[]);
  assert.equal(notices.length,0);
  const results = await Promise.all([send(),send()]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,429]);
  assert.ok(Number(results.find(r=>r.status===429).headers.get('retry-after'))>0);
  const [id] = await readdir(dir);
  const lead = JSON.parse(await readFile(join(dir,id,'lead.json'),'utf8'));
  assert.equal(lead.consent,'1');
  assert.equal(lead.consent_version,basic.consent_version);
  assert.ok(Date.parse(lead.received_at));
  assert.equal((await request(base+'/'+id+'/lead.json')).status,404);

  const pdf = Buffer.alloc(max);
  pdf.write('%PDF-1.4');
  const ole = Buffer.from('d0cf11e0a1b11ae1','hex');
  const zip = 'PK\x03\x04[Content_Types].xml';
  const fixtures = [ ['PDF',pdf], ['doc',ole], ['xls',ole],
    ['xlsx',zip+'xl/workbook.xml'], ['docx',zip+'word/document.xml'] ];
  for (const [i,[ext,bytes]] of fixtures.entries()) {
    const result = await upload('secret.'+ext,bytes,'+7900000000'+(i+1));
    assert.equal(result.status,200,ext);
    assert.deepEqual(await result.json(),{ok:true});
  }
  assert.equal((await send({topic:'Вызов инженера', phone:'+79000000006', address:'Тестовая, 1',
    visitDate:'2099-01-01',visitTime:'12:10'})).status,200);
  assert.equal((await send({topic:'Обсуждение проекта',phone:'+79000000007',
    object:'Дом',town:'Калининград',start:'Весной',plan:'Пока нет',size:'120 м²'})).status,200);
  assert.equal((await send({topic:'Расчёт — Коробка дома, 120 м²',phone:'+79000000008',
    visitTime:'11:15'})).status,200);
  const ids = await readdir(dir);
  assert.equal(ids.length,9);
  assert.equal(notices.length,ids.length);
  assert.equal(emails.length,ids.length);
  for (const email of emails) {
    const body = email.split('\r\n\r\n')[1];
    assert.equal(Buffer.from(body, 'base64').toString(), 'Новая заявка на сайте СК Лавр. Проверьте закрытую папку заявок.');
  }
  for (const entry of notices) {
    assert.match(entry.url,/\/sendMessage$/);
    assert.deepEqual(entry.body,{chat_id:'123456789',text:'На сайте СК Лавр новая заявка. Проверьте закрытую папку заявок.'});
  }
  for (const uuid of ids) {
    const folder = join(dir,uuid);
    const item = JSON.parse(await readFile(join(folder,'lead.json'),'utf8'));
    if (item.phone === '+79000000008') {
      assert.equal(item.visitTime,'11:15');
      assert.ok(!item.visitDate && !item.address);
    }
    if (item.document) {
      assert.match(item.document,/^document\.(pdf|docx?|xlsx?)$/);
      assert.ok((await readFile(join(folder,item.document))).length);
    }
  }
});

test('Портфолио — три карточки и отдельный кейс на главной, четыре в каталоге, относительные пути и точный регистр файлов', async () => {
  const counts = { lyceum:4, school:3, garden:3, facade:2 };
  const root = new URL('./', import.meta.url);
  for (const file of ['index.html','projects.html']) {
    const html = await readFile(new URL(file,root),'utf8');
    const cards = [...html.matchAll(/<article class="project" id="([^"]+)"[\s\S]*?<\/article>/g)];
    const ids = Object.keys(counts).filter(id => file === 'projects.html' || id !== 'school');
    assert.equal(cards.length, ids.length);
    if (file === 'index.html') {
      assert.equal((html.match(/id="school"/g)||[]).length, 1);
      const school = html.split('id="school"')[1].split('</div>')[0];
      assert.equal((school.match(/data-caption=/g)||[]).length, counts.school);
      assert.match(html,/id="budget-request" data-request=/);
    }
    assert.deepEqual(new Set(cards.map(m=>m[1])),new Set(ids));
    for (const [card,id] of cards) {
      const frames = [...card.matchAll(/href="(images\/[^"]+\.webp)" data-caption="([^"]+)"/g)];
      assert.equal(new Set(frames.map(m=>m[1])).size, counts[id], id);
      assert.match(card,/class="photo-count"/);
      assert.ok(card.includes(counts[id]+' фото</span>'));
      assert.doesNotMatch(card,/vkvideo|photo-thumbs/);
    }
    assert.ok(html.indexOf('class="flagship dark"') > cards.at(-1).index);
    assert.match(html,/https:\/\/vkvideo.ru\/video-14534763_456265647/);
    const refs = html.matchAll(/(?:src|href|property="og:image" content)="([^"]+)"/g);
    for (const [,ref] of refs) {
      if (!/\.(?:jpg|webp|svg)(?:\?|$)/i.test(ref)) continue;
      const path = ref.split('?')[0];
      assert.match(path,/^images\/[a-z0-9/-]+\.(?:webp|jpg|svg)$/);
      let dir = root;
      for (const name of path.split('/')) {
        assert.ok((await readdir(dir)).includes(name), file+' — '+ref);
        dir = new URL(name+'/',dir);
      }
    }
    if (file === 'projects.html') {
      assert.deepEqual([...html.matchAll(/data-filter="([^"]+)"/g)].map(m=>m[1]),['all','municipal','facade','land']);
      assert.doesNotMatch(html,/Советском проспекте|data-category="premises"/);
    }
  }
});

test('GitHub Pages — доступ только с указанного origin, запись и отказ хранилища', async t => {
  const dir = await mkdtemp(join(tmpdir(),'lavr-cors-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const origin = 'https://fjellyq.github.io';
  for (const key of ['TELEGRAM_BOT_TOKEN','TELEGRAM_CHAT_ID','SENDMAIL_PATH']) delete process.env[key];
  Object.assign(process.env,{LEADS_DIR:dir,PORT:'0',FRONTEND_ORIGIN:origin});
  const {default:server} = await import('./server.mjs?pages');
  if (!server.listening) await once(server,'listening');
  t.after(()=>server.close());
  const url = 'http://127.0.0.1:'+server.address().port+'/api/send-lead';
  const headers = {Origin:origin,'sec-fetch-site':'cross-site'};
  const options = await fetch(url,{method:'OPTIONS',headers});
  assert.equal(options.status,204);
  assert.equal(options.headers.get('access-control-allow-origin'),origin);
  function post(phone,from) {
    const body = new FormData();
    for (const [key,value] of Object.entries({topic:'ТЕСТ — ремонт квартиры',phone,method:'Звонок',
      consent:'1',consent_version:'2026-12-17',website_url:''})) body.set(key,value);
    return fetch(url,{method:'POST',headers:from ? {...headers,Origin:from} : {},body});
  }
  for (const from of [null,'https://fjellyq.github.io.example.com','null']) {
    const denied=await post('+79990000001',from);
    assert.equal(denied.status,403);
    assert.equal(denied.headers.get('access-control-allow-origin'),null);
  }
  assert.deepEqual(await readdir(dir),[]);
  const ok=await post('+79990000001',origin);
  assert.equal(ok.headers.get('access-control-allow-origin'),origin);
  assert.deepEqual(await ok.json(),{ok:true});
  const [id]=await readdir(dir);
  assert.equal(JSON.parse(await readFile(join(dir,id,'lead.json'))).topic,'ТЕСТ — ремонт квартиры');
  await rm(dir,{recursive:true});
  const failure=await post('+79990000002',origin);
  assert.equal(failure.status,503);
  assert.equal(failure.headers.get('access-control-allow-origin'),origin);
  assert.deepEqual(await failure.json(),{ok:false});
});
