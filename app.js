/* Harman · app.js — ekranlar: 1 Veri · 2 Ortak parçalar · 3 Ana sayfa · 4 Listeler · 5 Ara · 6 Kitaplık · 7 Ayarlar · 8 Açılış */
'use strict';

/* ---------- 1. Veri ---------- */
let db = { items: [], lists: [] };
{ const saved = store.get('v1'); if (saved && Array.isArray(saved.items) && Array.isArray(saved.lists)) db = saved; }
const save = () => store.set('v1', db);
const inLibrary = it => db.items.find(x => same(x, it));

let history30 = store.get('hist', []);
function log(it) {                          // son çalınanlar ve hangi türün çok dinlendiği
  history30 = [{ ...it, lists: undefined, id: undefined }, ...history30.filter(x => !same(x, it))].slice(0, 30);
  store.set('hist', history30);
  if (it.taste) { const n = store.get('plays', {}); n[it.taste] = (n[it.taste] || 0) + 1; store.set('plays', n); }
}

/* ---------- 2. Ortak parçalar ---------- */
function thumb(it) {
  const box = h('span', { class: 'thumb t-' + it.type, 'aria-hidden': 'true' }, NAMES[it.type][0]);
  if (isHttps(it.img)) box.replaceChildren(h('img', { src: it.img, alt: '', loading: 'lazy', onerror: () => box.replaceChildren(NAMES[it.type][0]) }));
  return box;
}
const about = it => it.type === 'song' ? it.sub : [NAMES[it.type], KINDS[it.kind], it.sub].filter(Boolean).join(' · ');
function row(it, onOpen, side, rank) {
  const li = h('li', { class: 'row' + (it.type === 'youtube' ? '' : ' sq') }, rank && h('span', { class: 'rank' }, rank),
    h('button', { class: 'open', onclick: onOpen }, thumb(it), h('span', {}, h('b', {}, it.title), h('span', { class: 'sub' }, about(it)))),
    side || h('button', { class: 'ib plus', onclick: () => picked && it.type === 'song' ? pick(it) : addTo([it]) }));
  li.item = it;
  return li;
}
function tile(it, onOpen) {
  const b = h('button', { class: 'tile', onclick: onOpen }, thumb(it), h('b', {}, it.title), h('small', {}, it.type === 'radio' ? 'Radyo · ' + (it.sub || 'canlı') : it.sub || NAMES[it.type]));
  const li = h('li', {}, b);
  b.item = it;
  return li;
}
// Çalan öğeyi ve artı/onay düğmelerini her ekranda günceller.
function refreshRows() {
  renderLibrary();
  document.querySelectorAll('.row,.tile').forEach(el => {
    if (!el.item) return;
    el.classList.toggle('playing', !!now() && same(now(), el.item));
    const b = el.querySelector('.plus');
    if (!b) return;
    if (picked && el.item.type === 'song') {
      const on = picked.some(x => same(x, el.item));
      b.replaceChildren(h('span', { class: 'box' + (on ? ' on' : '') }, on && icon('check')));
      b.setAttribute('aria-label', el.item.title + (on ? ': seçimi kaldır' : ': seç'));
      return;
    }
    const has = !!inLibrary(el.item);
    b.replaceChildren(icon(has ? 'check' : 'plus'));
    b.setAttribute('aria-label', el.item.title + (has ? ': kitaplıkta, başka listeye de ekle' : ': çalma listesine ekle'));
  });
}

/* ---------- Çalma listesine ekleme ---------- */
let picked = null;                          // seçim açıkken: seçilen şarkılar
let toastTimer;
function toast(text, listId) {
  const t = $('#toast');
  t.replaceChildren(h('span', {}, text), ...(listId ? [h('button', { onclick: () => { t.hidden = true; openList(listId); } }, 'Listeyi aç')] : []));
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 6000);
}
function pick(it) {
  picked = picked.some(x => same(x, it)) ? picked.filter(x => !same(x, it)) : [...picked, it];
  renderPick();
}
function renderPick() {
  $('#pickbar').hidden = !picked || location.hash !== '#listeler';
  document.body.classList.toggle('picking', !$('#pickbar').hidden);
  $('#pickCount').textContent = !picked || !picked.length ? 'Şarkılara dokunup seç' : picked.length + ' şarkı seçildi';
  $('#pickAdd').disabled = !picked || !picked.length;
  refreshRows();
}
// Listedeki öğeler, kullanıcının verdiği sırayla
function listItems(l) {
  const pos = new Map((l.order || []).map((id, i) => [id, i]));
  return db.items.filter(i => (i.lists || []).includes(l.id)).sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9));
}
function newList(name) { const l = { id: uid(), name, order: [] }; db.lists.push(l); return l; }
async function addTo(songs) {
  const n = songs.length;
  $('#piWhat').textContent = n === 1 ? songs[0].title + (songs[0].sub ? ' · ' + songs[0].sub : '') : n + ' şarkı';
  $('#piName').value = db.lists.length ? '' : 'Çalma listem';
  $('#piLists').replaceChildren(...db.lists.map(l => {
    const all = songs.every(s => { const x = inLibrary(s); return x && (x.lists || []).includes(l.id); });
    return h('button', { class: 'btn pickrow', value: 'list:' + l.id, disabled: all }, h('span', {}, l.name), h('small', {}, all ? 'Ekli' : listItems(l).length + ' öğe'));
  }));
  const r = await ask($('#picker')), name = $('#piName').value.trim();
  if (r === 'cancel') return false;
  const l = r === 'new' ? newList(name || 'Çalma listem') : db.lists.find(x => 'list:' + x.id === r);
  let added = 0;
  // Kitaplıkta en yeni üstte durur; topluca eklenenler liste sırasını korusun diye sondan başlanır.
  const items = [...songs].reverse().map(s => { const old = inLibrary(s); if (!old) added++; return old || add({ ...s }, true); }).reverse();
  if (l) {
    added = 0;
    l.order = listItems(l).map(i => i.id);
    for (const i of items) if (!(i.lists ||= []).includes(l.id)) { i.lists.push(l.id); l.order.push(i.id); added++; }
  }
  const ok = save();
  refreshRows();
  toast(!ok ? 'Tarayıcı kaydetmeye izin vermedi.' : !added ? 'Zaten ekliydi.' : l ? (n === 1 ? `“${songs[0].title}”` : added + (songs.every(x => x.type === 'song') ? ' şarkı' : ' öğe')) + ` “${l.name}” listesine eklendi.` : 'Kitaplığa eklendi.', l && l.id);
  if (spotify.on) pool(items.filter(i => i.type === 'song'), 3, i => spotify.uri(i).catch(() => null));   // önceden bul: liste beklemeden başlasın
  return true;
}
function openList(id) { filter = 'list:' + id; $('#filter').value = ''; sorting = false; location.hash === '#kitaplik' ? refreshRows() : location.hash = 'kitaplik'; }
$('#pickAdd').onclick = async () => { if (picked.length && await addTo(picked)) { picked = null; renderPick(); renderChart(); } };
$('#pickEnd').onclick = () => { picked = null; renderPick(); renderChart(); };

/* ---------- 3. Ana sayfa ---------- */
let tastes = store.get('tastes', ['turkce', 'almanca', 'reggae']).filter(t => TASTES[t]);
let ready = {};                             // tür → yüklenmiş öneriler ("Karışık çal" beklemeden başlasın)
let homeDay;

function renderTastes() {
  $('#tastes').replaceChildren(...Object.entries(TASTES).map(([id, t]) => h('button', { class: 'chip', 'aria-pressed': String(tastes.includes(id)), onclick: () => {
    tastes = tastes.includes(id) ? tastes.filter(x => x !== id) : [...tastes, id];
    store.set('tastes', tastes);
    renderTastes(); renderHome();
  } }, t.name)));
}
function shelf(title, note, list, make) {
  return h('section', { class: 'shelf' }, h('h2', {}, title), note && h('p', { class: 'note' }, note), h('ul', { class: 'strip' }, list.map(make)));
}
const playable = list => (it, i) => tile(it, () => play(list, i));

function renderHome() {
  homeDay = today();
  const box = $('#shelves'), slot = () => h('div');
  const recent = slot(), own = slot(), world = slot(), local = slot(), sp = slot(), mine = slot();
  box.replaceChildren(recent, own, world, local, sp, mine);

  if (history30.length) { const list = history30.slice(0, 12); recent.replaceChildren(shelf('Kaldığın yerden', '', list, playable(list))); }

  if (db.lists.length) own.replaceChildren(shelf('Çalma listelerin', '', db.lists, l => {
    const list = listItems(l), art = list.filter(i => isHttps(i.img)).slice(0, 4);
    return h('li', {}, h('button', { class: 'tile', onclick: () => openList(l.id) },
      h('span', { class: 'thumb t-song' + (art.length === 4 ? ' four' : '') }, art.length ? art.slice(0, art.length === 4 ? 4 : 1).map(i => h('img', { src: i.img, alt: '', loading: 'lazy' })) : l.name[0]),
      h('b', {}, l.name), h('small', {}, list.length + ' öğe')));
  }));

  world.replaceChildren(shelf('Bugünün listeleri', 'Ülkeyi seç, ilk 50’yi gör', Object.entries(COUNTRIES), ([cc, c], i) =>
    h('li', {}, h('button', { class: 'tile', onclick: () => openCountry(cc) }, h('span', { class: 'flag c' + i % 5 }, h('i', {}, '50'), c.name)))));

  chart('tr').then(c => {
    if (!c.songs.length) return;
    const list = c.songs.slice(0, 15);
    local.replaceChildren(shelf('Türkiye bugün bunları dinliyor', c.from, list, playable(c.songs)));
    refreshRows();
  });

  if (spotify.on) {
    daily('spTop', () => spotify.top()).then(list => { if (list.length) sp.append(shelf('Spotify’da son dönem çok dinlediklerin', 'Ekran kapalıyken de çalar', list, playable(list))); refreshRows(); }).catch(() => {});
    daily('spLists', () => spotify.lists()).then(list => { if (list.length) sp.append(shelf('Spotify listelerin', '', list, it => tile(it, () => play([it], 0)))); }).catch(() => {});
  } else sp.replaceChildren(h('div', { class: 'offer' }, h('p', {}, h('b', {}, 'Spotify Premium’un var mı?'), ' Bağla; listelerdeki şarkılar tam çalsın, ekran kapansa da sürsün.'), h('a', { class: 'btn strong', href: '#ayarlar' }, 'Bağla')));

  // Çok dinlediğin türler üste çıkar.
  const plays = store.get('plays', {}), order = [...tastes].sort((a, b) => (plays[b] || 0) - (plays[a] || 0));
  ready = {};
  $('#mix').disabled = true;
  const slots = order.map(() => slot());
  mine.replaceChildren(...slots);
  if (!order.length) mine.replaceChildren(h('p', { class: 'note' }, 'Öneriler için yukarıdan en az bir tür seç.'));
  let left = order.length;
  order.forEach((id, i) => suggest(id).then(list => {
    ready[id] = list;
    $('#mix').disabled = false;
    slots[i].replaceChildren(shelf(TASTES[id].name + ' seçkisi', 'Her gün yenilenir · Ekran kapalıyken de çalar', list, playable(list)));
    refreshRows();
  }).catch(() => {}).finally(() => {
    if (!--left && !Object.keys(ready).length && order.length === tastes.length) mine.replaceChildren(h('p', { class: 'note' }, 'Öneriler şu an yüklenemedi. Bağlantını kontrol edip sayfayı yenile.'));
  }));
}
$('#mix').onclick = () => {
  const all = Object.values(ready).flat(), songs = all.filter(i => i.type !== 'radio');
  const list = (songs.length ? songs : all).map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  play(list, 0);
};

/* ---------- 4. Listeler ---------- */
let country = 'world', chartRun = 0;
function openCountry(cc) { country = cc; location.hash === '#listeler' ? renderChart() : location.hash = 'listeler'; }
async function renderChart() {
  const run = ++chartRun, c = COUNTRIES[country], head = $('#chartHead');
  $('#countries').replaceChildren(...Object.entries(COUNTRIES).map(([cc, x]) => h('button', { class: 'chip', 'aria-pressed': String(cc === country), onclick: () => openCountry(cc) }, x.name)));
  const on = $('#countries [aria-pressed=true]');
  $('#countries').scrollLeft = on.offsetLeft - $('#countries').offsetLeft - 40;
  $('#chart').replaceChildren();
  head.replaceChildren(h('p', {}, 'Liste yükleniyor…'));
  const [data, yt] = await Promise.all([chart(country), ytList(country)]);
  if (run !== chartRun) return;
  const date = data.updated && new Date(data.updated);
  head.replaceChildren(h('h2', {}, c.name), h('p', {}, data.songs.length
    ? `${data.from}. Güncelleme: ${date.toLocaleDateString('tr', { day: 'numeric', month: 'long' })}.`
    : 'Şarkı sıralaması şu an alınamadı.' + (yt || data.sp ? ' Aşağıdaki resmî listeleri açabilirsin.' : ' Biraz sonra yeniden dene.')),
    h('div', { class: 'tools' }, yt && h('button', { class: 'btn strong', onclick: () => play([ytChartItem(country, yt)], 0) }, 'YouTube ilk 100’ü çal'),
      data.sp && h('button', { class: 'btn', onclick: () => play([spChartItem(country, data.sp)], 0) }, 'Spotify ilk 50’yi çal'),
      data.songs.length && !picked && h('button', { class: 'btn', onclick: () => { picked = []; renderPick(); renderChart(); } }, 'Çalma listesi hazırla'),
      data.songs.length && picked && h('button', { class: 'btn', onclick: () => {
        const every = data.songs.every(s => picked.some(x => same(x, s)));
        picked = every ? picked.filter(x => !data.songs.some(s => same(x, s))) : [...picked, ...data.songs.filter(s => !picked.some(x => same(x, s)))];
        renderPick();
      } }, 'Hepsini seç ya da bırak')));
  $('#chart').replaceChildren(...data.songs.map((s, i) => row(s, () => picked ? pick(s) : play(data.songs, i), null, i + 1)));
  renderPick();
}

/* ---------- 5. Ara ---------- */
let finding = 0;
const IDEAS = {
  'Türkiye radyoları': () => radio({ countrycode: 'TR' }), 'Almanya haber radyoları': () => radio({ countrycode: 'DE', tag: 'news' }),
  'Almanca sesli kitap': () => archive('collection:librivoxaudio AND language:(German OR ger OR deu)'),
  'İngilizce sesli kitap': () => archive('collection:librivoxaudio AND language:(English OR eng)'),
  'Konser kayıtları': () => archive('collection:etree'), 'Özgür albümler': () => archive('collection:netlabels')
};
$('#ideas').replaceChildren(h('h2', {}, 'Göz at'), h('div', { class: 'chips wrap' }, Object.keys(IDEAS).map(k => h('button', { class: 'chip', onclick: () => { $('#q').value = ''; find([[k, IDEAS[k]]]); } }, k))));

async function find(groups, tail) {
  const run = ++finding, msg = $('#findMsg'), box = $('#results');
  msg.textContent = 'Aranıyor…';
  const slots = groups.map(() => h('div'));
  box.replaceChildren(...slots);
  let hits = 0, errors = 0;
  await Promise.all(groups.map(async ([name, job], g) => {
    try {
      const list = await job();
      if (run !== finding || !list.length) return;
      hits++;
      slots[g].replaceChildren(h('section', { class: 'group' }, h('h2', {}, name), h('ul', { class: 'rows' }, list.map((it, i) => row(it, () => play(list, i))))));
      msg.textContent = '';
      refreshRows();
    } catch { errors++; }
  }));
  if (run !== finding) return;
  if (!hits) msg.textContent = errors === groups.length ? 'Arama servislerine ulaşılamadı. Bağlantını kontrol edip yeniden dene.' : 'Sonuç çıkmadı. Daha kısa bir kelime dene.';
  if (tail) box.append(tail);
}
function search(q) {
  const link = parseLink(q);
  if (link) {
    if (link.error) { finding++; $('#results').replaceChildren(); $('#findMsg').textContent = link.error; return; }
    $('#q').value = ''; $('#findMsg').textContent = 'Bağlantı kitaplığına eklendi.';
    const it = add(link);
    play([it], 0);
    return;
  }
  const out = (name, base) => h('a', { class: 'btn', href: base + encodeURIComponent(q), target: '_blank', rel: 'noopener' }, `${name}’da ara`);
  const groups = [];
  if (spotify.on) groups.push(['Spotify', () => spotify.search(q)]);
  if (ytKey()) groups.push(['YouTube', () => youtube(q, 15)]);
  groups.push(['Tam şarkılar (Audius)', async () => (await audius('search', { query: q })).slice(0, 10)], ['Radyolar', async () => (await radio({ name: q, limit: 12 })).slice(0, 8)], ['Kitap ve albüm', () => archive(phrase(q), 8)]);
  find(groups, h('div', { class: 'tools' }, !ytKey() && out('YouTube', 'https://www.youtube.com/results?search_query='), !spotify.on && out('Spotify', 'https://open.spotify.com/search/')));
}
$('#findForm').onsubmit = e => { e.preventDefault(); const q = $('#q').value.trim(); if (q) { $('#q').blur(); search(q); } };

/* ---------- 6. Kitaplık ---------- */
let filter = 'all';                         // 'all', kaynak adı ya da 'list:<id>'
let sorting = false;                        // çalma listesinde sıralama düğmeleri açık mı
function visible() {
  const q = lower($('#filter').value.trim()), l = db.lists.find(x => 'list:' + x.id === filter);
  return (l ? listItems(l) : db.items).filter(i => (filter === 'all' || i.type === filter || (filter.startsWith('list:') && (i.lists || []).includes(filter.slice(5))))
    && (!q || lower(i.title + ' ' + (i.sub || '')).includes(q)));
}
function renderLibrary() {
  const none = !db.items.length, types = [...new Set(db.items.map(i => i.type))];
  if (filter !== 'all' && !types.includes(filter) && !db.lists.some(l => 'list:' + l.id === filter)) filter = 'all';
  const chip = (id, label) => h('button', { class: 'chip', 'aria-pressed': String(filter === id), onclick: () => { filter = id; sorting = false; refreshRows(); } }, label);
  $('#chips').replaceChildren(chip('all', 'Tümü'), ...db.lists.map(l => chip('list:' + l.id, l.name)), ...(types.length > 1 ? types.map(t => chip(t, NAMES[t])) : []));
  $('#chips').hidden = none && !db.lists.length;
  $('#filter').hidden = none;
  $('#empty').hidden = !none;
  const list = visible();
  const l = db.lists.find(x => 'list:' + x.id === filter), songs = l && list.some(i => i.type === 'song');
  $('#listHead').replaceChildren(...(l ? [h('h2', {}, l.name), h('p', {}, listItems(l).length + ' öğe'),
    h('div', { class: 'tools' }, list.length > 0 && h('button', { class: 'btn strong', onclick: () => play(visible(), 0) }, 'Çal'),
      list.length > 1 && h('button', { class: 'btn', onclick: () => play(visible().map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]), 0) }, 'Karışık çal'),
      list.length > 1 && !$('#filter').value && h('button', { class: 'btn', 'aria-pressed': String(sorting), onclick: () => { sorting = !sorting; refreshRows(); } }, sorting ? 'Bitti' : 'Sırala'),
      h('a', { class: 'btn', href: '#listeler' }, 'Şarkı ekle'), h('button', { class: 'btn', onclick: () => editList(l.id) }, 'Adını değiştir')),
    songs && !spotify.on && !ytKey() && h('p', {}, 'Bütün şarkıların tam ve kaliteli çalması için ', h('a', { href: '#ayarlar' }, 'Spotify Premium’unu bağla'), '. Bağlamazsan videosu bulunanlar YouTube’dan çalar, ötekiler atlanır.')].filter(Boolean) : []));
  const move = (it, d) => {
    const o = listItems(l).map(i => i.id), a = o.indexOf(it.id), b = a + d;
    if (o[b] == null) return;
    [o[a], o[b]] = [o[b], o[a]];
    l.order = o; save(); refreshRows();
    const again = $('#library').children[b].querySelectorAll('.sort button')[d < 0 ? 0 : 1];   // odak öğeyle birlikte taşınsın
    if (again) again.focus();
  };
  const side = it => l && sorting ? h('span', { class: 'sort' }, h('button', { class: 'ib', 'aria-label': it.title + ': yukarı', onclick: () => move(it, -1) }, '↑'), h('button', { class: 'ib', 'aria-label': it.title + ': aşağı', onclick: () => move(it, 1) }, '↓'),
    h('button', { class: 'ib', 'aria-label': it.title + ': listeden çıkar', onclick: () => { it.lists = it.lists.filter(x => x !== l.id); l.order = listItems(l).map(i => i.id); save(); refreshRows(); } }, icon('close')))
    : h('button', { class: 'ib', 'aria-label': it.title + ': seçenekler', onclick: () => editItem(it) }, icon('more'));
  $('#library').classList.toggle('sorting', !!l && sorting);
  $('#library').replaceChildren(...list.map((it, i) => row(it, () => play(list, i), side(it))));
  if (!none && !list.length) $('#library').append(h('li', { class: 'empty' }, filter.startsWith('list:') && !$('#filter').value ? 'Bu liste boş. “Şarkı ekle” ile Dünya ve Türkiye listelerinden seç.' : 'Eşleşen bir şey yok.'));
}
function add(it, quiet) {
  const old = inLibrary(it);
  if (old) return old;
  Object.assign(it, { id: uid(), lists: [] });
  db.items.unshift(it);
  if (quiet) return it;                     // toplu eklemede kayıt ve çizim en sonda bir kez yapılır
  if (!save()) $('#addMsg').textContent = 'Tarayıcı kaydetmeye izin vermiyor; öğe sayfa kapanınca kaybolur.';
  renderLibrary();
  if (it.untitled) realTitle(it).then(ok => { if (ok) { save(); refreshRows(); if (it === now()) showNow(); } }).catch(() => {});
  return it;
}
$('#filter').oninput = refreshRows;
$('#files').onchange = async e => {
  for (const f of [...e.target.files]) {
    const ref = uid();
    try {
      await files.put(ref, f);
      const it = add({ type: 'file', ref, title: f.name.replace(/\.\w+$/, ''), video: f.type.startsWith('video/') });
      if (filter.startsWith('list:')) { it.lists = [filter.slice(5)]; save(); }
      $('#addMsg').textContent = 'Dosya eklendi.';
    } catch { $('#addMsg').textContent = `“${f.name}” kaydedilemedi. Cihazda yeterli yer olmayabilir.`; }
  }
  e.target.value = '';
  refreshRows();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
};
// Pencere kapanınca hangi düğmeye basıldığını döndürür.
const ask = dlg => new Promise(ok => {
  dlg.returnValue = 'cancel';
  dlg.addEventListener('close', () => ok(dlg.returnValue), { once: true });
  dlg.showModal();
});
async function editItem(it) {
  $('#edTitle').value = it.title;
  $('#edLists').hidden = !db.lists.length;
  $('#edLists').replaceChildren(h('legend', {}, 'Çalma listeleri'), ...db.lists.map(l => h('label', {}, h('input', { type: 'checkbox', value: l.id, checked: (it.lists || []).includes(l.id) }), l.name)));
  const r = await ask($('#editor'));
  if (r === 'save') {
    const t = $('#edTitle').value.trim();
    if (t && t !== it.title) { it.title = t; it.untitled = false; }
    it.lists = [...$('#edLists').querySelectorAll('input:checked')].map(x => x.value);
  }
  if (r === 'delete') {
    if (now() === it) stop();
    // Sıradaki listeden de çıkar ki "sonraki" silinen öğeye gitmesin.
    const at = player.queue.indexOf(it);
    if (at > -1) { player.queue = player.queue.filter(x => x !== it); if (at < player.at) player.at--; }
    db.items = db.items.filter(x => x !== it);
    if (it.type === 'file') { files.del(it.ref).catch(() => {}); history30 = history30.filter(x => !same(x, it)); store.set('hist', history30); }
  }
  save(); refreshRows(); showNow();
}
async function editList(id) {
  const l = db.lists.find(x => x.id === id);
  $('#liHead').textContent = l ? 'Çalma listesini düzenle' : 'Yeni çalma listesi';
  $('#liName').value = l ? l.name : '';
  $('#liDelete').hidden = !l;
  const r = await ask($('#lister')), name = $('#liName').value.trim();
  if (r === 'save' && name) {
    if (l) l.name = name;
    else filter = 'list:' + newList(name).id;
  }
  if (r === 'delete' && l) {
    db.lists = db.lists.filter(x => x !== l);
    db.items.forEach(i => { i.lists = (i.lists || []).filter(x => x !== l.id); });
  }
  save(); refreshRows();
}
$('#newList').onclick = () => editList();

/* ---------- 7. Ayarlar ---------- */
let installer;
function renderSettings() {
  $('#spOn').hidden = !spotify.on; $('#spOff').hidden = spotify.on;
  $('#redirect').textContent = spotify.redirect;
  if (!$('#spId').value) $('#spId').value = store.get('spId', '');
  $('#ytApp').checked = !!store.get('ytApp');
  $('#ytKey').value = ytKey();
  const ua = navigator.userAgent, ios = isPhone && !/Android/.test(ua), safari = /^((?!chrome|chromium|android|crios|fxios|edg).)*safari/i.test(ua);
  $('#install').hidden = !installer;
  $('#installText').textContent = matchMedia('(display-mode: standalone)').matches || navigator.standalone ? 'Kurulu ve uygulama olarak çalışıyor.'
    : installer ? 'Düğmeye bas; uygulama kendi simgesiyle eklenir.'
    : ios ? 'Safari’de aç, Paylaş düğmesine bas ve “Ana Ekrana Ekle”yi seç.'
    : /Android/.test(ua) ? 'Chrome menüsünden (üç nokta) “Uygulamayı yükle” ya da “Ana ekrana ekle”yi seç.'
    : /Mac/.test(ua) && safari ? 'Safari’de Dosya menüsünden “Dock’a Ekle”yi seç.' : 'Chrome ya da Edge’de adres çubuğunun sağındaki “Yükle” simgesine bas.';
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; renderSettings(); });
addEventListener('appinstalled', () => { installer = null; renderSettings(); });
$('#install').onclick = async () => { const i = installer; installer = null; await i.prompt(); renderSettings(); };

$('#spIn').onclick = () => {
  const id = $('#spId').value.trim();
  if (!/^[0-9a-f]{32}$/i.test(id)) { $('#spMsg').textContent = 'Client ID 32 karakterdir. Geliştirici sayfasındaki uygulamanın ayarlarından kopyala.'; return; }
  $('#spMsg').textContent = 'Spotify açılıyor…';
  spotify.login(id).catch(() => { $('#spMsg').textContent = 'Giriş başlatılamadı. Uygulamayı https adresinden aç.'; });
};
$('#spOut').onclick = () => {
  if (player.mode === 'sp') stop();
  spotify.logout(); store.set('c.spTop', null); store.set('c.spLists', null);
  $('#spMsg').textContent = 'Spotify bağlantısı kesildi.';
  renderSettings(); renderHome();
};
$('#copyUri').onclick = () => navigator.clipboard.writeText(spotify.redirect).then(() => { $('#copyUri').textContent = 'Kopyalandı'; }).catch(() => { $('#copyUri').textContent = 'Elle seç'; });
$('#ytApp').onchange = e => store.set('ytApp', e.target.checked || null);
$('#saveKey').onclick = () => {
  const k = $('#ytKey').value.trim();
  $('#keyMsg').textContent = !store.set('ytKey', k || null) ? 'Tarayıcı kaydetmeye izin vermiyor.' : k ? 'Kaydedildi. Ara bölümünde YouTube sonuçları da çıkacak.' : 'Anahtar silindi.';
};

$('#export').onclick = async () => {
  const data = { app: 'harman', lists: db.lists, items: db.items.filter(i => i.type !== 'file'), tastes, spId: store.get('spId', '') };
  const f = new File([JSON.stringify(data, null, 2)], 'harman-yedek.json', { type: 'application/json' });
  if (isPhone && navigator.canShare && navigator.canShare({ files: [f] })) {
    try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = h('a', { href: URL.createObjectURL(f), download: f.name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};
$('#import').onchange = async e => {
  const f = e.target.files[0], msg = $('#backupMsg');
  e.target.value = '';
  if (!f) return;
  try {
    const d = JSON.parse(await f.text()), text = x => x == null ? undefined : String(x), link = x => isHttps(x) ? x : undefined;
    if (d.app !== 'harman' || !Array.isArray(d.items) || !Array.isArray(d.lists)) throw 0;
    let n = 0;
    const added = d.lists.filter(l => l && l.id && l.name && !db.lists.some(x => x.id === String(l.id))), ids = new Map();   // ids: yedekteki kimlik → buradaki kimlik
    for (const l of added) db.lists.push({ id: String(l.id), name: String(l.name), order: [] });
    for (const i of d.items) {
      if (!i || !Object.hasOwn(PLAYERS, i.type) || i.type === 'file' || typeof i.ref !== 'string') continue;
      // Adres alanlarını doğrula: yedek dosyası elle değiştirilmiş olabilir.
      if (['radio', 'audio', 'soundcloud'].includes(i.type) && !isHttps(i.ref)) continue;
      const it = { type: i.type, kind: Object.hasOwn(KINDS, i.kind) || i.kind === 'video' ? i.kind : undefined, ref: i.ref, title: String(i.title || NAMES[i.type]), sub: text(i.sub),
        img: link(i.img), url: link(i.url), preview: link(i.preview), cc: Object.hasOwn(COUNTRIES, i.cc) ? i.cc : undefined, video: !!i.video, untitled: !!i.untitled, id: uid(), lists: [].concat(i.lists || []).map(String) };
      const old = inLibrary(it);
      if (old) old.lists = [...new Set([...(old.lists || []), ...it.lists])];
      else { db.items.push(it); n++; }
      ids.set(String(i.id), (old || it).id);
    }
    for (const l of added) db.lists.find(x => x.id === String(l.id)).order = [].concat(l.order || []).map(x => ids.get(String(x))).filter(Boolean);
    if (Array.isArray(d.tastes)) { tastes = d.tastes.filter(t => Object.hasOwn(TASTES, t)); store.set('tastes', tastes); renderTastes(); renderHome(); }
    if (/^[0-9a-f]{32}$/i.test(d.spId || '')) { store.set('spId', d.spId); renderSettings(); }
    save(); refreshRows();
    msg.textContent = `${n} yeni öğe eklendi.`;
  } catch { msg.textContent = 'Bu bir Harman yedeği değil.'; }
};

/* ---------- 8. Açılış ---------- */
const VIEWS = ['ana', 'listeler', 'ara', 'kitaplik', 'ayarlar'];
function route() {
  const id = VIEWS.find(x => '#' + x === location.hash) || 'ana';
  document.querySelectorAll('.view').forEach(v => { v.hidden = v.id !== id; });
  document.querySelectorAll('nav a').forEach(a => a.hash === '#' + id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  scrollTo(0, 0);
  renderPick();
  if (id === 'ayarlar') renderSettings();
  if (id === 'listeler') renderChart();
  if (id === 'ana' && homeDay) renderHome();
}
addEventListener('hashchange', route);
// Uygulama açık kaldıysa ertesi gün listeleri ve önerileri yenile; Spotify'dan dönüldüyse yeniden dene.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (homeDay !== today()) { renderHome(); if (location.hash === '#listeler') renderChart(); }
  if (spWaiting) { const f = spWaiting; spWaiting = null; setTimeout(f, 800); }
  if (player.mode === 'sp') spWatch();
});

(async () => {
  const p = new URLSearchParams(location.search);
  const back = (p.has('code') || p.has('error')) && p.has('state');
  const shared = ['url', 'text', 'title'].map(k => p.get(k)).filter(Boolean).join(' ');   // Android "Paylaş → Harman"
  if (location.search) history.replaceState(null, '', location.pathname + (back ? '#ayarlar' : shared ? '#ara' : location.hash));
  if (back) {
    try { await spotify.finish(p); $('#spMsg').textContent = 'Spotify bağlandı.'; }
    catch (e) { $('#spMsg').textContent = e.friendly || 'Spotify’a ulaşılamadı. Yeniden dene.'; }
  }
  renderTastes(); renderLibrary(); renderHome(); route();
  if (shared) { $('#q').value = shared; search(shared); }
})();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
