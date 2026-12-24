/* Harman — YouTube, Spotify, SoundCloud, radyo ve yerel dosyalar için ortak kitaplık.
   Çerçeve (framework) yok; dosya yukarıdan aşağıya okunacak şekilde bölümlere ayrıldı:
   1 Yardımcılar · 2 Veri · 3 Bağlantı çözümleme · 4 Oynatıcı · 5 Kitaplık · 6 Keşfet · 7 Ayarlar · 8 Açılış */
'use strict';

/* ---------- 1. Yardımcılar ---------- */
const $ = s => document.querySelector(s);

// Güvenli öğe üretici: metinler hiçbir zaman HTML olarak yorumlanmaz.
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter(k => k != null && k !== false));
  return el;
}
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'), use = document.createElementNS(ns, 'use');
  use.setAttribute('href', '#i-' + name);
  svg.append(use);
  return svg;
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clock = s => {
  if (!isFinite(s)) return '';
  s = Math.floor(s);
  const m = Math.floor(s / 60) % 60, hr = Math.floor(s / 3600), sec = String(s % 60).padStart(2, '0');
  return hr ? `${hr}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};
const isHttps = u => /^https:\/\//i.test(u || '');
const lower = s => (s || '').toLocaleLowerCase('tr');

async function getJSON(url, ms = 12000) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), ms);
  try {
    const r = await fetch(url, { signal: stop.signal });
    if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
    return await r.json();
  } finally { clearTimeout(t); }
}

/* ---------- 2. Veri ---------- */
const NAMES = { youtube: 'YouTube', spotify: 'Spotify', soundcloud: 'SoundCloud', radio: 'Radyo', archive: 'Arşiv', audio: 'Ses bağlantısı', file: 'Dosyam' };
const KINDS = { playlist: 'Çalma listesi', album: 'Albüm', track: 'Parça', artist: 'Sanatçı', show: 'Podcast', episode: 'Bölüm' };
const KEY = 'harman.v1';

let db = { items: [], lists: [] };
try {
  const saved = JSON.parse(localStorage.getItem(KEY));
  if (saved && Array.isArray(saved.items) && Array.isArray(saved.lists)) db = saved;
} catch { /* bozuk ya da erişilemeyen kayıt: boş kitaplıkla başla */ }

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); return true; }
  catch { return false; }
}
const same = (a, b) => a.type === b.type && a.ref === b.ref;
const inLibrary = it => db.items.find(x => same(x, it));

// Kullanıcının kendi dosyaları IndexedDB'de tutulur (localStorage buna küçük gelir).
const files = {
  open: () => new Promise((ok, no) => {
    const r = indexedDB.open('harman-files', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('f');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  }),
  async run(mode, fn) {
    const d = await this.open();
    return new Promise((ok, no) => {
      const tx = d.transaction('f', mode), req = fn(tx.objectStore('f'));
      tx.oncomplete = () => { d.close(); ok(req.result); };
      tx.onerror = tx.onabort = () => { d.close(); no(tx.error); };
    });
  },
  put(id, blob) { return this.run('readwrite', s => s.put(blob, id)); },
  get(id) { return this.run('readonly', s => s.get(id)); },
  del(id) { return this.run('readwrite', s => s.delete(id)); }
};

/* ---------- 3. Bağlantı çözümleme ---------- */
// Metindeki bağlantıyı tanır. Dönüş: öğe ya da { error }.
function parseLink(text) {
  text = (text || '').trim();
  const uri = text.match(/spotify:(track|album|playlist|episode|show|artist):([A-Za-z0-9]+)/);
  if (uri) return spotifyItem(uri[1], uri[2]);

  const found = text.match(/https?:\/\/[^\s<>"']+/i) || text.match(/(?:[\w-]+\.)+[a-z]{2,}\/[^\s<>"']+/i);
  if (!found) return { error: 'Burada bir bağlantı bulamadım. Uygulamadaki “Paylaş → Bağlantıyı kopyala” ile alıp yapıştır.' };
  let u;
  try { u = new URL(/^https?:/i.test(found[0]) ? found[0] : 'https://' + found[0]); }
  catch { return { error: 'Bağlantı eksik görünüyor. Tamamını kopyalayıp yeniden dene.' }; }
  const host = u.hostname.replace(/^(www|m|music)\./, ''), path = u.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const id = host === 'youtu.be' ? path[0]
      : ['shorts', 'live', 'embed'].includes(path[0]) ? path[1] : u.searchParams.get('v');
    if (/^[\w-]{11}$/.test(id || '')) return youtubeItem(id);
    const list = u.searchParams.get('list');
    if (/^[\w-]{12,}$/.test(list || '')) return {
      type: 'youtube', kind: 'playlist', ref: list, title: 'YouTube çalma listesi',
      url: 'https://www.youtube.com/playlist?list=' + list, untitled: true };
    return { error: 'Bu YouTube bağlantısı bir video ya da herkese açık bir liste değil.' };
  }
  if (host === 'open.spotify.com') {
    const p = path.filter(x => !/^intl-/.test(x) && x !== 'embed');
    if (KINDS[p[0]] && /^[A-Za-z0-9]+$/.test(p[1] || '')) return spotifyItem(p[0], p[1]);
    return { error: 'Bu Spotify bağlantısı bir parça, albüm, liste, sanatçı ya da podcast değil.' };
  }
  if (host === 'spotify.link' || host === 'spotify.app.link')
    return { error: 'Bu kısa bir Spotify bağlantısı. Tarayıcıda aç, adres çubuğundaki open.spotify.com adresini yapıştır.' };
  if (host === 'soundcloud.com' || host === 'on.soundcloud.com') {
    if (!path.length) return { error: 'Bir SoundCloud parçasının ya da listesinin bağlantısını yapıştır.' };
    const url = u.origin + u.pathname;
    return { type: 'soundcloud', kind: 'track', ref: url, url, title: decodeURIComponent(path[path.length - 1]).replace(/-/g, ' '), untitled: true };
  }
  if (host === 'archive.org' && path[0] === 'details' && path[1])
    return { type: 'archive', ref: path[1], title: path[1], url: 'https://archive.org/details/' + path[1], untitled: true };
  if (/\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|mp4|webm)$/i.test(u.pathname)) {
    if (u.protocol !== 'https:') return { error: 'Tarayıcılar güvenli olmayan (http://) ses adreslerini engeller. https:// ile başlayan bir adres gerekli.' };
    return { type: 'audio', ref: u.href, url: u.href, title: decodeURIComponent(path[path.length - 1]), video: /\.(mp4|webm)$/i.test(u.pathname) };
  }
  return { error: 'Bu site desteklenmiyor. YouTube, Spotify, SoundCloud, archive.org ya da doğrudan ses dosyası bağlantısı kullan.' };
}
const youtubeItem = (id, title) => ({
  type: 'youtube', kind: 'video', ref: id, title: title || 'YouTube videosu', untitled: !title,
  url: 'https://www.youtube.com/watch?v=' + id, img: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` });
const spotifyItem = (kind, id) => ({
  type: 'spotify', kind, ref: kind + '/' + id, title: 'Spotify ' + KINDS[kind].toLocaleLowerCase('tr'), untitled: true,
  url: `https://open.spotify.com/${kind}/${id}` });

// Gerçek adı ve kapağı herkese açık oEmbed servislerinden ister; gelmezse öğe yine çalışır.
async function fillTitle(it) {
  const q = encodeURIComponent(it.url);
  const from = {
    youtube: 'https://www.youtube.com/oembed?format=json&url=' + q,
    spotify: 'https://open.spotify.com/oembed?url=' + q,
    soundcloud: 'https://soundcloud.com/oembed?format=json&url=' + q
  }[it.type];
  if (!from || !it.untitled) return;
  try {
    const d = await getJSON(from, 8000);
    if (d.title && it.untitled) { it.title = d.title; it.untitled = false; }
    if (d.author_name) it.sub = d.author_name;
    if (isHttps(d.thumbnail_url) && !it.img) it.img = d.thumbnail_url;
    retitle(it);
  } catch { /* ad gelmedi: kullanıcı elle değiştirebilir */ }
}
function retitle(it) { save(); renderLibrary(); if (it === now()) showNow(); }

/* ---------- 4. Oynatıcı ---------- */
const audio = $('#audio'), screen = $('#screen');
const player = { queue: [], at: -1, run: 0, yt: null, media: null, tracks: [], track: 0, blob: null, sleep: 0 };
const now = () => player.queue[player.at];

function message(text, link, label) {
  const m = $('#msg');
  m.hidden = !text;
  m.replaceChildren(text || '', ...(link ? [' ', h('a', { href: link, target: '_blank', rel: 'noopener' }, label)] : []));
}

function clearScreen() {
  if (player.yt) { try { player.yt.destroy(); } catch { /* çerçeve zaten gitmiş */ } player.yt = null; }
  if (player.media) { player.media.pause(); player.media.removeAttribute('src'); player.media.load(); player.media = null; }
  if (player.blob) { URL.revokeObjectURL(player.blob); player.blob = null; }
  player.tracks = [];
  screen.replaceChildren();
}

async function play(queue, at) {
  const it = queue[at];
  if (!it) return;
  const run = ++player.run;               // eski, geciken yüklemeleri geçersiz kılar
  player.queue = queue; player.at = at;
  message(''); $('#addMsg').textContent = '';
  $('#stage').className = 'on' + (it.type === 'spotify' && !['track', 'episode'].includes(it.kind) ? ' tall' : '');
  $('#bar').hidden = false;
  if (!(it.type === 'youtube' && player.yt)) clearScreen();
  showNow(); renderLibrary(); markResults();
  setPlaying(true);
  try { await PLAYERS[it.type](it, () => run === player.run); }
  catch (e) {
    if (run !== player.run) return;
    setPlaying(false);
    message(e.friendly || 'Bu öğe açılamadı. İnternet bağlantını kontrol edip yeniden dene.', it.url, 'Kaynağında aç');
  }
}
const fail = text => Object.assign(new Error(text), { friendly: text });

const frame = (src, height, title) => h('iframe', {
  src, height, title, allow: 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture',
  allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin' });

const PLAYERS = {
  async youtube(it, alive) {
    if (location.protocol === 'file:') throw fail('YouTube, dosyadan açılan sayfalarda çalışmaz. Uygulamayı bir web adresinden aç (BENI-OKU dosyasına bak).');
    const YT = await loadYouTube();
    if (!alive()) return;
    if (player.yt && player.yt.loadVideoById) {
      if (it.kind === 'playlist') player.yt.loadPlaylist({ list: it.ref, listType: 'playlist' });
      else player.yt.loadVideoById(it.ref);
      return;
    }
    const box = h('div');
    screen.replaceChildren(h('div', { class: 'video' }, box));
    player.yt = new YT.Player(box, {
      width: '100%', height: '100%',
      ...(it.kind === 'video' ? { videoId: it.ref } : {}),
      playerVars: { autoplay: 1, playsinline: 1, rel: 0, hl: 'tr', origin: location.origin,
        ...(it.kind === 'playlist' ? { listType: 'playlist', list: it.ref } : {}) },
      events: {
        onReady: e => { e.target.setPlaybackRate(+$('#rate').value); e.target.playVideo(); },
        onStateChange: e => {
          const cur = now();
          if (!cur || cur.type !== 'youtube') return;
          if (e.data === 1) {
            setPlaying(true); message('');
            const d = e.target.getVideoData && e.target.getVideoData();
            if (cur.untitled && cur.kind === 'video' && d && d.title && d.video_id === cur.ref) {
              cur.title = d.title; cur.sub = d.author; cur.untitled = false; retitle(cur);
            }
          }
          if (e.data === 2) setPlaying(false);
          if (e.data === 0) {
            // Çalma listesinde sıradaki videoya oynatıcının kendisi geçer.
            const l = e.target.getPlaylist && e.target.getPlaylist();
            if (cur.kind !== 'playlist' || !l || e.target.getPlaylistIndex() >= l.length - 1) step(1, true);
          }
        },
        onError: e => {
          const cur = now();
          setPlaying(false);
          const why = { 100: 'Video kaldırılmış ya da gizli.', 101: 'Videonun sahibi, YouTube dışında oynatılmasına izin vermiyor.',
            150: 'Videonun sahibi, YouTube dışında oynatılmasına izin vermiyor.', 153: 'YouTube bu sayfanın adresini göremedi (Hata 153). Uygulamayı https adresinden aç.' };
          message(why[e.data] || 'YouTube bu videoyu oynatamadı.', cur && cur.url, 'YouTube’da aç');
        }
      }
    });
  },

  async spotify(it) {
    const small = ['track', 'episode'].includes(it.kind);
    screen.replaceChildren(frame(`https://open.spotify.com/embed/${it.ref}`, small ? 152 : 352, 'Spotify oynatıcısı'));
    message('Başlatmak için oynatıcıdaki düğmeye bas. Yalnızca önizleme çalıyorsa Spotify’a giriş yap.', 'https://accounts.spotify.com/login', 'Giriş yap');
  },

  async soundcloud(it) {
    screen.replaceChildren(frame('https://w.soundcloud.com/player/?auto_play=true&url=' + encodeURIComponent(it.ref), 166, 'SoundCloud oynatıcısı'));
  },

  async radio(it) { await playMedia(it.ref, { live: true }); },
  async audio(it) { await playMedia(it.ref, { video: it.video }); },

  async file(it, alive) {
    const blob = await files.get(it.ref);
    if (!alive()) return;
    if (!blob) throw fail('Bu dosya bu cihazda yok. Dosyayı yeniden ekle.');
    player.blob = URL.createObjectURL(blob);
    await playMedia(player.blob, { video: it.video });
  },

  async archive(it, alive) {
    const d = await getJSON('https://archive.org/metadata/' + encodeURIComponent(it.ref));
    if (!alive()) return;
    const mp3 = (d.files || []).filter(f => /\.mp3$/i.test(f.name) && !f.private);
    // Aynı bölüm birkaç kalitede bulunabilir; en yaygın tek biçimi seç.
    const best = ['VBR MP3', '128Kbps MP3', '64Kbps MP3'].find(x => mp3.some(f => f.format === x));
    const list = (best ? mp3.filter(f => f.format === best) : mp3)
      .sort((a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true }));
    if (!list.length) throw fail('Bu kayıtta çalınabilir ses dosyası yok.');
    if (it.untitled && d.metadata && d.metadata.title) { it.title = String(d.metadata.title); it.untitled = false; retitle(it); }
    player.tracks = list.map(f => ({ title: f.title || f.name.replace(/\.mp3$/i, ''),
      url: `https://archive.org/download/${encodeURIComponent(it.ref)}/${f.name.split('/').map(encodeURIComponent).join('/')}` }));
    player.track = 0;
    await playMedia(player.tracks[0].url, {});
  }
};

let ytLoading;
function loadYouTube() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  return ytLoading ||= new Promise((ok, no) => {
    const quit = () => { ytLoading = null; no(fail('YouTube oynatıcısı yüklenemedi. Bağlantını ya da reklam engelleyicini kontrol et.')); };
    const t = setTimeout(quit, 15000);
    window.onYouTubeIframeAPIReady = () => { clearTimeout(t); ok(window.YT); };
    document.head.append(h('script', { src: 'https://www.youtube.com/iframe_api', onerror: () => { clearTimeout(t); quit(); } }));
  });
}

// Radyo, arşiv, ses bağlantısı ve yerel dosyalar tarayıcının kendi oynatıcısını kullanır.
function playMedia(src, { live, video }) {
  const it = now();
  const m = video ? h('video', { controls: true, playsinline: true }) : audio;
  player.media = m;
  if (video) screen.replaceChildren(m);
  else {
    const seek = h('input', { type: 'range', min: 0, max: 1000, value: 0, 'aria-label': 'Konum' });
    const a = h('span', {}, '0:00'), b = h('span');
    seek.addEventListener('input', () => { if (isFinite(m.duration)) m.currentTime = seek.value / 1000 * m.duration; });
    m.ontimeupdate = () => {
      a.textContent = clock(m.currentTime);
      if (isFinite(m.duration)) { b.textContent = clock(m.duration); seek.value = m.currentTime / m.duration * 1000 || 0; }
    };
    const list = player.tracks.length > 1 && h('ol', { class: 'tracks' }, player.tracks.map((t, i) =>
      h('li', {}, h('button', { onclick: () => playTrack(i) }, t.title))));
    screen.replaceChildren(h('div', { class: 'cover' }, thumb(it),
      live ? h('span', { class: 'live' }, 'Canlı yayın') : h('div', {}, seek, h('div', { class: 'time' }, a, b))), ...(list ? [list] : []));
    markTrack();
  }
  m.onplay = () => setPlaying(true);
  m.onpause = () => setPlaying(false);
  m.onended = () => player.track < player.tracks.length - 1 ? playTrack(player.track + 1) : step(1, true);
  m.onerror = () => { if (player.media === m && m.getAttribute('src')) {
    setPlaying(false); message(live ? 'Bu istasyon şu an yayında değil. Başka birini dene.' : 'Ses açılamadı ya da biçimi desteklenmiyor.'); } };
  m.src = src;
  m.playbackRate = m.defaultPlaybackRate = live ? 1 : +$('#rate').value;
  setSession();
  return m.play().catch(e => {
    // Telefonlar dokunmadan başlatmayı engelleyebilir; bu bir hata değil.
    if (e.name === 'NotAllowedError') { setPlaying(false); message('Başlatmak için oynat düğmesine bas.'); }
  });
}
function playTrack(i) {
  player.track = i;
  message('');
  player.media.src = player.tracks[i].url;
  player.media.play().catch(() => {});
  markTrack(); setSession();
}
function markTrack() {
  document.querySelectorAll('.tracks button').forEach((b, i) => {
    b.toggleAttribute('aria-current', i === player.track);
    if (i === player.track) b.parentElement.parentElement.scrollTop = b.offsetTop - b.parentElement.parentElement.offsetTop - 44;
  });
}

function step(dir, auto) {
  if (!auto && player.tracks.length > 1 && player.tracks[player.track + dir]) return playTrack(player.track + dir);
  if (player.queue[player.at + dir]) return play(player.queue, player.at + dir);
  setPlaying(false);
}
function toggle() {
  const it = now();
  if (!it) return;
  if (it.type === 'youtube' && player.yt && player.yt.getPlayerState) player.yt.getPlayerState() === 1 ? player.yt.pauseVideo() : player.yt.playVideo();
  else if (player.media) { if (player.media.paused) { message(''); player.media.play().catch(() => {}); } else player.media.pause(); }
}
function stop() {
  player.run++;
  clearScreen();
  player.queue = []; player.at = -1;
  message('');
  $('#stage').className = ''; $('#bar').hidden = true;
  clearTimeout(player.sleep); $('#sleep').value = '0';
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
  renderLibrary(); markResults();
}
function setPlaying(on) {
  const b = $('#toggle');
  b.replaceChildren(icon(on ? 'pause' : 'play'));
  b.setAttribute('aria-label', on ? 'Duraklat' : 'Oynat');
}
function showNow() {
  const it = now();
  if (!it) return;
  const own = it.type === 'spotify' || it.type === 'soundcloud';   // bu ikisi kendi düğmeleriyle yönetilir
  $('#nowTitle').textContent = it.title;
  $('#nowSub').textContent = NAMES[it.type];
  $('#toggle').hidden = own;
  $('#rate').hidden = own || it.type === 'radio';
  const origin = $('#origin');
  origin.hidden = !it.url;
  if (it.url) origin.href = it.url;
  $('#prev').disabled = $('#next').disabled = false;
  document.title = it.title + ' · Harman';
}
// Kilit ekranı ve kulaklık düğmeleri
function setSession() {
  if (!('mediaSession' in navigator)) return;
  const it = now(), t = player.tracks[player.track];
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: t ? t.title : it.title, artist: t ? it.title : it.sub || NAMES[it.type],
      artwork: [{ src: isHttps(it.img) ? it.img : 'icon-512.png' }] });
    const on = { play: toggle, pause: toggle, nexttrack: () => step(1), previoustrack: () => step(-1) };
    for (const k in on) navigator.mediaSession.setActionHandler(k, on[k]);
  } catch { /* eski tarayıcı */ }
}

$('#toggle').onclick = toggle;
$('#next').onclick = () => step(1);
$('#prev').onclick = () => step(-1);
$('#stop').onclick = stop;
$('#rate').onchange = e => {
  const r = +e.target.value;
  if (player.media) player.media.playbackRate = player.media.defaultPlaybackRate = r;
  if (player.yt && player.yt.setPlaybackRate) player.yt.setPlaybackRate(r);
};
$('#sleep').onchange = e => {
  clearTimeout(player.sleep);
  const min = +e.target.value;
  if (min) player.sleep = setTimeout(stop, min * 60000);
};

/* ---------- 5. Kitaplık ---------- */
let filter = 'all';   // 'all', kaynak adı ya da 'list:<id>'

function thumb(it) {
  const box = h('span', { class: 'thumb t-' + it.type, 'aria-hidden': 'true' }, NAMES[it.type][0]);
  if (isHttps(it.img)) box.replaceChildren(h('img', { src: it.img, alt: '', loading: 'lazy', onerror: () => box.replaceChildren(NAMES[it.type][0]) }));
  return box;
}
function row(it, onOpen, side) {
  const li = h('li', { class: 'row' + (it.type === 'youtube' ? '' : ' sq') + (now() && same(now(), it) ? ' playing' : '') },
    h('button', { class: 'open', onclick: onOpen }, thumb(it), h('span', {}, h('b', {}, it.title),
      h('span', { class: 'sub' }, [NAMES[it.type], KINDS[it.kind], it.sub].filter(Boolean).join(' · ')))), side);
  li.item = it;
  return li;
}
function visible() {
  const q = lower($('#filter').value.trim());
  return db.items.filter(i => (filter === 'all' || i.type === filter || (filter.startsWith('list:') && (i.lists || []).includes(filter.slice(5))))
    && (!q || lower(i.title + ' ' + (i.sub || '')).includes(q)));
}
function renderLibrary() {
  const none = !db.items.length;
  const types = [...new Set(db.items.map(i => i.type))];
  if (filter !== 'all' && !types.includes(filter) && !db.lists.some(l => 'list:' + l.id === filter)) filter = 'all';
  const chip = (id, label) => h('button', { class: 'chip', 'aria-pressed': String(filter === id), onclick: () => { filter = id; renderLibrary(); } }, label);
  $('#chips').replaceChildren(chip('all', 'Tümü'), ...db.lists.map(l => chip('list:' + l.id, l.name)), ...(types.length > 1 ? types.map(t => chip(t, NAMES[t])) : []),
    ...(filter.startsWith('list:') ? [h('button', { class: 'chip', onclick: () => editList(filter.slice(5)) }, 'Listeyi düzenle')] : []));
  $('#chips').hidden = none && !db.lists.length;
  $('#filter').hidden = none;
  $('#empty').hidden = !none;
  const list = visible();
  $('#library').replaceChildren(...list.map((it, i) => row(it, () => play(list, i),
    h('button', { class: 'ib', 'aria-label': it.title + ' için seçenekler', onclick: () => editItem(it) }, icon('more')))));
  if (!none && !list.length) $('#library').append(h('li', { class: 'empty' }, filter.startsWith('list:') && !$('#filter').value
    ? 'Bu liste boş. Bir öğenin üç nokta menüsünden listeye ekle.' : 'Eşleşen bir şey yok.'));
}
function add(it) {
  const old = inLibrary(it);
  if (old) return old;
  Object.assign(it, { id: uid(), lists: filter.startsWith('list:') ? [filter.slice(5)] : [] });
  db.items.unshift(it);
  if (!save()) $('#addMsg').textContent = 'Tarayıcı kaydetmeye izin vermiyor; öğe sayfa kapanınca kaybolur.';
  renderLibrary();
  fillTitle(it);
  return it;
}
function addText(text, start) {
  const it = parseLink(text);
  if (it.error) { $('#addMsg').textContent = it.error; return false; }
  const known = inLibrary(it), item = add(it);
  if (start) { filter = 'all'; $('#filter').value = ''; const list = visible(); play(list, list.indexOf(item)); }
  $('#addMsg').textContent = known ? 'Bu zaten kitaplığında.' : NAMES[it.type] + ' öğesi eklendi.';
  return true;
}
$('#addForm').onsubmit = e => { e.preventDefault(); if (addText($('#link').value, true)) $('#link').value = ''; };
$('#filter').oninput = renderLibrary;
$('#files').onchange = async e => {
  for (const f of e.target.files) {
    const ref = uid();
    try {
      await files.put(ref, f);
      add({ type: 'file', ref, title: f.name.replace(/\.\w+$/, ''), video: f.type.startsWith('video/') });
      $('#addMsg').textContent = 'Dosya eklendi.';
    } catch { $('#addMsg').textContent = `“${f.name}” kaydedilemedi. Cihazda yeterli yer olmayabilir.`; }
  }
  e.target.value = '';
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
  $('#edLists').replaceChildren(h('legend', {}, 'Listeler'), ...db.lists.map(l =>
    h('label', {}, h('input', { type: 'checkbox', value: l.id, checked: (it.lists || []).includes(l.id) }), l.name)));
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
    if (it.type === 'file') files.del(it.ref).catch(() => {});
  }
  save(); renderLibrary(); showNow(); markResults();
}
async function editList(id) {
  const l = db.lists.find(x => x.id === id);
  $('#liHead').textContent = l ? 'Listeyi düzenle' : 'Yeni liste';
  $('#liName').value = l ? l.name : '';
  $('#liDelete').hidden = !l;
  const r = await ask($('#lister')), name = $('#liName').value.trim();
  if (r === 'save' && name) {
    if (l) l.name = name;
    else { const n = { id: uid(), name }; db.lists.push(n); filter = 'list:' + n.id; }
  }
  if (r === 'delete' && l) {
    db.lists = db.lists.filter(x => x !== l);
    db.items.forEach(i => { i.lists = (i.lists || []).filter(x => x !== l.id); });
  }
  save(); renderLibrary();
}
$('#newList').onclick = () => editList();

/* ---------- 6. Keşfet ---------- */
const RADIO = ['https://de1.api.radio-browser.info', 'https://fi1.api.radio-browser.info', 'https://all.api.radio-browser.info'];
async function radio(params) {
  const q = new URLSearchParams({ limit: 60, hidebroken: true, is_https: true, order: 'clickcount', reverse: true, ...params });
  let err;
  for (const server of RADIO) {
    try {
      const seen = new Set();
      return (await getJSON(`${server}/json/stations/search?${q}`, 8000))
        .filter(s => isHttps(s.url_resolved) && !s.hls && !seen.has(s.url_resolved) && seen.add(s.url_resolved))
        .map(s => ({ type: 'radio', ref: s.url_resolved, title: s.name.trim() || 'Adsız istasyon', sub: s.country,
          img: isHttps(s.favicon) ? s.favicon : '', url: isHttps(s.homepage) ? s.homepage : '' }));
    } catch (e) { err = e; }
  }
  throw err;
}
// Yalnızca paylaşımına izin verilen koleksiyonlar: kamu malı kitaplar, özgür lisanslı plaklar, izinli konser kayıtları.
async function archive(extra) {
  const q = `collection:(librivoxaudio OR netlabels OR etree) AND mediatype:(audio OR etree) AND ${extra}`;
  const d = await getJSON('https://archive.org/advancedsearch.php?' + new URLSearchParams([['q', q], ['fl[]', 'identifier'], ['fl[]', 'title'], ['fl[]', 'creator'],
    ['sort[]', 'downloads desc'], ['rows', '40'], ['output', 'json']]), 20000);
  return d.response.docs.map(x => ({ type: 'archive', ref: x.identifier, title: String(x.title || x.identifier), sub: [].concat(x.creator || []).join(', '),
    img: 'https://archive.org/services/img/' + encodeURIComponent(x.identifier), url: 'https://archive.org/details/' + x.identifier }));
}
const ytKey = () => { try { return localStorage.getItem('harman.ytKey') || ''; } catch { return ''; } };
async function youtube(q) {
  const d = await getJSON('https://www.googleapis.com/youtube/v3/search?' + new URLSearchParams({ part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: 25, q, key: ytKey() }));
  const text = s => new DOMParser().parseFromString(s, 'text/html').documentElement.textContent;   // &amp; gibi kodları çözer
  return d.items.map(x => ({ ...youtubeItem(x.id.videoId, text(x.snippet.title)), sub: text(x.snippet.channelTitle) }));
}
const phrase = q => '(' + q.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).join(' AND ') + ')';

const SOURCES = {
  radio: { label: 'Radyo', ask: 'İstasyon adı', search: q => radio({ name: q }), hints: {
    'Türkiye': () => radio({ countrycode: 'TR' }), 'Reggae': () => radio({ tag: 'reggae' }), 'Almanca': () => radio({ language: 'german' }),
    'Almanya haber': () => radio({ countrycode: 'DE', tag: 'news' }), 'Klasik': () => radio({ tag: 'classical' }), 'Caz': () => radio({ tag: 'jazz' }) } },
  archive: { label: 'Kitap ve albüm', ask: 'Kitap, albüm ya da sanatçı', search: q => archive(phrase(q)), hints: {
    'Almanca sesli kitap': () => archive('collection:librivoxaudio AND language:(German OR ger OR deu)'),
    'İngilizce sesli kitap': () => archive('collection:librivoxaudio AND language:(English OR eng)'),
    'Özgür müzik': () => archive('collection:netlabels'), 'Reggae ve dub': () => archive('collection:netlabels AND (subject:reggae OR subject:dub)'),
    'Konser kayıtları': () => archive('collection:etree') } },
  youtube: { label: 'YouTube', ask: 'Video ya da kanal', search: q => ytKey() ? youtube(q) : out('YouTube', 'https://www.youtube.com/results?search_query=', q), hints: {} },
  spotify: { label: 'Spotify', ask: 'Parça, sanatçı ya da podcast', search: q => out('Spotify', 'https://open.spotify.com/search/', q), hints: {} }
};
// Uygulama içinde aranamayan kaynaklar için kaynağın kendi aramasına götürür.
const out = (name, base, q) => ({ name, href: base + encodeURIComponent(q) });

let source = 'radio', finding = 0, hint = '';
function renderSources() {
  $('#sources').replaceChildren(...Object.entries(SOURCES).map(([id, s]) =>
    h('button', { class: 'chip', type: 'button', 'aria-pressed': String(id === source), onclick: () => openSource(id) }, s.label)));
  $('#q').placeholder = SOURCES[source].ask;
  $('#hints').replaceChildren(...Object.keys(SOURCES[source].hints).map(k =>
    h('button', { class: 'chip', 'aria-pressed': String(k === hint), onclick: () => runHint(k) }, k)));
  $('#hints').hidden = !Object.keys(SOURCES[source].hints).length;
}
function openSource(id) {
  source = id; hint = ''; finding++;
  $('#results').replaceChildren();
  $('#findMsg').textContent = id === 'spotify' || (id === 'youtube' && !ytKey())
    ? `Arama ${SOURCES[id].label}’da açılır. Beğendiğinin bağlantısını kopyalayıp Kitaplık’a yapıştır.` + (id === 'youtube' ? ' Uygulama içinde aramak için Ayarlar’a anahtar ekle.' : '') : '';
  renderSources();
  if ($('#q').value.trim()) find(() => SOURCES[id].search($('#q').value.trim()));
}
function runHint(k) { hint = k; $('#q').value = ''; renderSources(); find(SOURCES[source].hints[k]); }

async function find(job) {
  const run = ++finding, msg = $('#findMsg');
  $('#results').replaceChildren();
  msg.textContent = 'Aranıyor…';
  try {
    const got = await job();
    if (run !== finding) return;
    if (got.href) {
      msg.replaceChildren(`${got.name}’da ara, bağlantıyı kopyala, Kitaplık’a yapıştır.`, h('br'),
        h('a', { class: 'btn strong', href: got.href, target: '_blank', rel: 'noopener' }, `${got.name}’da aramayı aç`));
      return;
    }
    msg.textContent = got.length ? '' : 'Sonuç çıkmadı. Daha kısa bir kelime dene.';
    $('#results').replaceChildren(...got.map((it, i) => {
      const b = h('button', { class: 'ib', onclick: () => { add(it); markResults(); } });
      return row(it, () => play(got, i), b);
    }));
    markResults();
  } catch (e) {
    if (run !== finding) return;
    msg.textContent = source === 'youtube' && e.status ? 'YouTube aramayı reddetti. Anahtarı, site kısıtlamasını ya da günlük kotayı kontrol et.'
      : 'Arama servisine ulaşılamadı. Bağlantını kontrol edip yeniden dene.';
  }
}
function markResults() {
  document.querySelectorAll('#results .row').forEach(li => {
    const has = !!inLibrary(li.item), b = li.querySelector('.ib');
    li.classList.toggle('playing', !!now() && same(now(), li.item));
    b.replaceChildren(icon(has ? 'check' : 'plus'));
    b.disabled = has;
    b.setAttribute('aria-label', has ? 'Kitaplıkta' : li.item.title + ' kitaplığa ekle');
  });
}
$('#findForm').onsubmit = e => {
  e.preventDefault();
  const q = $('#q').value.trim();
  if (!q) return;
  hint = ''; renderSources();
  find(() => SOURCES[source].search(q));
};
$('#quick').replaceChildren(...['Türkiye', 'Reggae', 'Almanca', 'Klasik'].map(k => h('button', { class: 'chip', onclick: () => {
  location.hash = 'kesfet'; source = 'radio'; runHint(k); } }, k)));

/* ---------- 7. Ayarlar ---------- */
let installer;
function installText() {
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1);
  const safari = /^((?!chrome|chromium|android|crios|fxios|edg).)*safari/i.test(ua);
  $('#install').hidden = !installer;
  $('#installText').textContent = matchMedia('(display-mode: standalone)').matches || navigator.standalone ? 'Kurulu ve uygulama olarak çalışıyor.'
    : installer ? 'Düğmeye bas; uygulama kendi simgesiyle eklenir.'
    : ios ? 'Safari’de aç, Paylaş düğmesine bas ve “Ana Ekrana Ekle”yi seç.'
    : /Android/.test(ua) ? 'Chrome menüsünden (üç nokta) “Uygulamayı yükle” ya da “Ana ekrana ekle”yi seç.'
    : /Mac/.test(ua) && safari ? 'Safari’de Dosya menüsünden “Dock’a Ekle”yi seç.'
    : 'Chrome ya da Edge’de adres çubuğunun sağındaki “Yükle” simgesine bas.';
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; installText(); });
addEventListener('appinstalled', () => { installer = null; installText(); });
$('#install').onclick = async () => { const i = installer; installer = null; await i.prompt(); installText(); };

$('#ytKey').value = ytKey();
$('#saveKey').onclick = () => {
  const k = $('#ytKey').value.trim();
  try { k ? localStorage.setItem('harman.ytKey', k) : localStorage.removeItem('harman.ytKey'); $('#keyMsg').textContent = k ? 'Kaydedildi. Keşfet’te YouTube’u seçip ara.' : 'Anahtar silindi.'; }
  catch { $('#keyMsg').textContent = 'Tarayıcı kaydetmeye izin vermiyor.'; }
};

$('#export').onclick = async () => {
  const data = { app: 'harman', lists: db.lists, items: db.items.filter(i => i.type !== 'file') };
  const f = new File([JSON.stringify(data, null, 2)], 'harman-yedek.json', { type: 'application/json' });
  if (/iPhone|iPad|Android/.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: [f] })) {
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
    const d = JSON.parse(await f.text());
    if (d.app !== 'harman' || !Array.isArray(d.items) || !Array.isArray(d.lists)) throw 0;
    let n = 0;
    for (const l of d.lists) if (l && l.id && l.name && !db.lists.some(x => x.id === l.id)) db.lists.push({ id: String(l.id), name: String(l.name) });
    for (const i of d.items) {
      if (!i || !PLAYERS[i.type] || i.type === 'file' || typeof i.ref !== 'string') continue;
      // Adres alanlarını doğrula: yedek dosyası elle değiştirilmiş olabilir.
      if (['radio', 'audio', 'soundcloud'].includes(i.type) && !isHttps(i.ref)) continue;
      const it = { type: i.type, kind: KINDS[i.kind] || i.kind === 'video' ? i.kind : undefined, ref: i.ref, title: String(i.title || NAMES[i.type]), sub: i.sub ? String(i.sub) : undefined,
        img: isHttps(i.img) ? i.img : undefined, url: isHttps(i.url) ? i.url : undefined, video: !!i.video, untitled: !!i.untitled, id: uid(), lists: [].concat(i.lists || []).map(String) };
      const old = inLibrary(it);
      if (old) old.lists = [...new Set([...(old.lists || []), ...it.lists])];
      else { db.items.push(it); n++; }
    }
    save(); renderLibrary();
    msg.textContent = `${n} yeni öğe eklendi.`;
  } catch { msg.textContent = 'Bu bir Harman yedeği değil.'; }
};

/* ---------- 8. Açılış ---------- */
function route() {
  const id = ['kitaplik', 'kesfet', 'ayarlar'].find(x => '#' + x === location.hash) || 'kitaplik';
  document.querySelectorAll('.view').forEach(v => { v.hidden = v.id !== id; });
  document.querySelectorAll('nav a').forEach(a => a.hash === '#' + id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  scrollTo(0, 0);
  if (id === 'ayarlar') installText();
}
addEventListener('hashchange', route);
renderLibrary(); renderSources(); route();

// Android'de YouTube/Spotify'daki "Paylaş" menüsünden gelen bağlantı
const shared = new URLSearchParams(location.search), incoming = ['url', 'text', 'title'].map(k => shared.get(k)).filter(Boolean).join(' ');
if (incoming) {
  history.replaceState(null, '', location.pathname + '#kitaplik');
  route(); addText(incoming, true);
}
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
