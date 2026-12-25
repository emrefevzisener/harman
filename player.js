/* Harman · player.js — tek oynatıcı, dört çalma biçimi (player.mode):
   'media' tarayıcının ses öğesi: radyo, Audius, arşiv, dosya (ekran kapalıyken de çalar)
   'yt'    YouTube'un resmî oynatıcısı
   'sp'    bağlı Spotify Premium
   'embed' Spotify/SoundCloud gömülü oynatıcısı (bağlı hesap yokken) */
'use strict';
const audio = $('#audio'), screen = $('#screen');
const player = { queue: [], at: -1, run: 0, mode: '', yt: null, ytReady: null, media: null, tracks: [], track: 0, blob: null, sleep: 0, retry: 0 };
const now = () => player.queue[player.at];

function message(text, link, label) {
  const m = $('#msg');
  m.hidden = !text;
  m.replaceChildren(text || '', ...(link ? [' ', h('a', { href: link, target: '_blank', rel: 'noopener' }, label)] : []));
}

/* ---------- Biçim değiştirme ---------- */
function enter(mode) {
  if (player.mode !== mode) leave();
  player.mode = mode;
}
function leave() {
  if (player.yt) { try { player.yt.destroy(); } catch { /* çerçeve zaten gitmiş */ } }
  player.yt = player.ytReady = null;
  if (player.media) { const m = player.media; player.media = null; m.pause(); m.removeAttribute('src'); m.load(); }
  if (player.mode === 'sp') { clearInterval(spTimer); spotify.api('PUT', '/me/player/pause').catch(() => {}); }
  freeBlob(); dropHls();
  player.tracks = [];
  player.mode = '';
  screen.replaceChildren();
}
function freeBlob() { if (player.blob) { URL.revokeObjectURL(player.blob); player.blob = null; } }

async function play(queue, at, auto = false) {   // auto: sıra kendiliğinden ilerledi
  const it = queue[at];
  if (!it) return;
  const run = ++player.run;               // eski, geciken yüklemeleri geçersiz kılar
  player.queue = queue; player.at = at; player.retry = 0; player.auto = auto;
  player.tracks = [];
  message('');
  $('#stage').className = 'on' + (it.type === 'spotify' && !spotify.on && !['track', 'episode'].includes(it.kind) ? ' tall' : '');
  $('#bar').hidden = false;
  if (player.mode === 'media' && player.media) player.media.pause();
  setPlaying(true);
  const alive = () => run === player.run;
  try {
    await PLAYERS[it.type](it, alive);
    if (alive()) { log(now()); showNow(); refreshRows(); }
  } catch (e) {
    if (!alive()) return;
    showNow(); refreshRows(); setPlaying(false);
    message(e.friendly || 'Bu öğe açılamadı. İnternet bağlantını kontrol edip yeniden dene.', e.link || it.url, e.label || 'Kaynağında aç');
  }
}

const PLAYERS = {
  // Ses öğesi kullananlar: play() çağrısı beklemesiz olmalı ki kilitli ekranda sıradaki parça başlayabilsin.
  radio(it) {
    // Rehber, dinlenen istasyonları sayıyor; sıralama bu sayede güncel kalıyor.
    if (it.uuid) fetch(`${RADIO[radioServer]}/json/url/${encodeURIComponent(it.uuid)}`).catch(() => {});
    return playMedia(it.ref, { live: true, hls: it.hls });
  },
  audius: it => playMedia(audiusStream(it.ref)),
  audio: it => playMedia(it.ref, { video: it.video }),
  async file(it, alive) {
    showNow();
    const blob = await files.get(it.ref);
    if (!alive()) return;
    if (!blob) throw fail('Bu dosya bu cihazda yok. Dosyayı yeniden ekle.');
    freeBlob();
    const url = URL.createObjectURL(blob);
    const p = playMedia(url, { video: it.video });
    player.blob = url;
    return p;
  },
  async archive(it, alive) {
    showNow();
    const d = await getJSON('https://archive.org/metadata/' + encodeURIComponent(it.ref));
    if (!alive()) return;
    const mp3 = (d.files || []).filter(f => /\.mp3$/i.test(f.name) && !f.private);
    // Aynı bölüm birkaç kalitede bulunabilir; en yaygın tek biçimi seç.
    const best = ['VBR MP3', '128Kbps MP3', '64Kbps MP3'].find(x => mp3.some(f => f.format === x));
    const list = (best ? mp3.filter(f => f.format === best) : mp3).sort((a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true }));
    if (!list.length) throw fail('Bu kayıtta çalınabilir ses dosyası yok.');
    player.tracks = list.map(f => ({ title: f.title || f.name.replace(/\.mp3$/i, ''),
      url: `https://archive.org/download/${encodeURIComponent(it.ref)}/${f.name.split('/').map(encodeURIComponent).join('/')}` }));
    player.track = 0;
    return playMedia(player.tracks[0].url);
  },

  async soundcloud(it) { embed('https://w.soundcloud.com/player/?auto_play=true&url=' + encodeURIComponent(it.ref), 166, 'SoundCloud oynatıcısı'); },
  async spotify(it, alive) {
    if (spotify.on) return spPlay(it, alive);
    embed(`https://open.spotify.com/embed/${it.ref}`, ['track', 'episode'].includes(it.kind) ? 152 : 352, 'Spotify oynatıcısı');
    message('Oynatıcıdaki düğmeye bas. Tam şarkılar için Premium hesabını bağla:', '#ayarlar', 'Ayarlar');
    $('#msg a').removeAttribute('target');
  },
  youtube: (it, alive) => it.kind === 'playlist' ? ytPlay({ list: it.ref }, alive) : ytPlay({ id: it.ref }, alive),

  // Listelerdeki şarkı: bağlı Spotify → YouTube videosu → 30 saniyelik önizleme
  async song(it, alive) {
    if (spotify.on) { if (await spPlay(it, alive) !== false || !alive()) return; }
    let id = knownVideo(it);
    showNow();
    if (!id && ytReady()) id = await searchVideo(it).catch(() => null);
    if (!alive()) return;
    if (!id) id = await findInChart(it, alive);
    if (!alive()) return;
    if (id) return ytPlay({ id }, alive);
    // Çalma listesi kendi kendine ilerlerken önizlemeyle bölünmesin: tam sürümü olan sıradakine geç.
    if (player.auto && player.queue[player.at + 1]) return play(player.queue, player.at + 1, true);
    const q = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(it.title + ' ' + it.sub);
    if (!it.preview) throw Object.assign(fail('Bu şarkının videosu bulunamadı.'), { link: q, label: 'YouTube’da ara' });
    message('30 saniyelik önizleme çalıyor.', q, 'Tamamını YouTube’da aç');
    return playMedia(it.preview);
  }
};
function embed(src, height, title) {
  enter('embed');
  screen.replaceChildren(h('iframe', { src, height, title, allow: 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture',
    allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin' }));
}

/* ---------- YouTube ---------- */
let ytLoading;
function loadYouTube() {
  if (location.protocol === 'file:') return Promise.reject(fail('YouTube, dosyadan açılan sayfalarda çalışmaz. Uygulamayı web adresinden aç.'));
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  return ytLoading ||= new Promise((ok, no) => {
    const quit = () => { ytLoading = null; no(fail('YouTube oynatıcısı yüklenemedi. Bağlantını ya da reklam engelleyicini kontrol et.')); };
    const t = setTimeout(quit, 15000);
    window.onYouTubeIframeAPIReady = () => { clearTimeout(t); ok(window.YT); };
    document.head.append(h('script', { src: 'https://www.youtube.com/iframe_api', onerror: () => { clearTimeout(t); quit(); } }));
  });
}
// Oynatıcıyı kurar; açıksa aynısını kullanır (telefonda sıradaki videonun kendiliğinden başlaması buna bağlı).
async function ytOpen(vars, alive) {
  if (player.mode === 'yt' && player.ytReady) return { yt: await player.ytReady, fresh: false };
  const YT = await loadYouTube();
  if (!alive()) return {};
  enter('yt');
  const box = h('div');
  screen.replaceChildren(h('div', { class: 'video' }, box), h('div', { id: 'ytTracks' }));
  player.ytReady = new Promise(ok => {
    player.yt = new YT.Player(box, { width: '100%', height: '100%', ...(vars.id ? { videoId: vars.id } : {}),
      playerVars: { autoplay: vars.cue ? 0 : 1, playsinline: 1, rel: 0, hl: 'tr', origin: location.origin, ...(vars.list ? { listType: 'playlist', list: vars.list } : {}) },
      events: { onReady: e => ok(e.target), onStateChange: ytState, onError: ytError } });
  });
  return { yt: await player.ytReady, fresh: true };
}
async function ytPlay(vars, alive) {
  const it = now();
  if (isPhone && store.get('ytApp')) return ytHandOff(vars);
  const { yt, fresh } = await ytOpen(vars, alive);
  if (!yt || !alive()) return;
  player.ytWhat = vars;
  $('#ytTracks').replaceChildren();
  if (!fresh) vars.list ? yt.loadPlaylist({ list: vars.list, listType: 'playlist' }) : yt.loadVideoById(vars.id);
  else yt.playVideo();
  yt.setPlaybackRate(+$('#rate').value);
  if (vars.list) ytShowList(yt, it, alive);
}
// Premium üyesi telefonda: video YouTube Music uygulamasında açılır, orada ekran kapalıyken çalar.
function ytHandOff(vars) {
  enter('embed');
  const url = vars.list ? 'https://music.youtube.com/playlist?list=' + vars.list : 'https://music.youtube.com/watch?v=' + vars.id;
  screen.replaceChildren(h('div', { class: 'panel' }, h('p', {}, 'YouTube Music uygulamasında çalıyor.'), h('a', { class: 'go', href: url, target: '_blank', rel: 'noopener' }, 'YouTube Music’i aç')));
  setPlaying(false);
  window.open(url, '_blank');
}
async function ytIds(yt) {
  for (let i = 0; i < 40; i++) { const l = yt.getPlaylist && yt.getPlaylist(); if (l && l.length) return l; await wait(200); }
  return [];
}
// Çalma listesinin içindekileri seçilebilir satırlar olarak gösterir.
async function ytShowList(yt, it, alive) {
  const ids = await ytIds(yt), box = $('#ytTracks');
  if (!alive() || ids.length < 2 || !box) return;
  const names = new IntersectionObserver(seen => seen.forEach(async s => {
    if (!s.isIntersecting) return;
    names.unobserve(s.target);
    try { const [t, a] = await ytTitle(s.target.dataset.id); s.target.textContent = `${+s.target.dataset.n + 1}. ${t}` + (norm(t).includes(norm(a.replace(/ - Topic$/, ''))) ? '' : ` · ${a.replace(/ - Topic$/, '')}`); } catch { /* ad gelmedi, sıra numarası kalır */ }
  }), { root: null });
  box.replaceChildren(h('details', { ontoggle: ytMark }, h('summary', {}, `Listeden şarkı seç (${ids.length})`), h('ol', { class: 'tracks' }, ids.map((id, n) => {
    const b = h('button', { 'data-id': id, 'data-n': n, onclick: () => yt.playVideoAt(n) }, `${n + 1}. şarkı`);
    names.observe(b);
    return h('li', {}, b);
  }))));
  ytMark();
}
function ytMark() {
  if (!player.yt || !player.yt.getPlaylistIndex) return;
  const i = player.yt.getPlaylistIndex();
  document.querySelectorAll('#ytTracks button').forEach((b, n) => b.toggleAttribute('aria-current', n === i));
}
function ytState(e) {
  const cur = now();
  if (!cur || player.mode !== 'yt') return;
  if (e.data === 1) {
    setPlaying(true); message(''); ytMark(); stayAwake(true);
    const d = e.target.getVideoData && e.target.getVideoData();
    if (cur.untitled && cur.kind === 'video' && d && d.title && d.video_id === cur.ref) { cur.title = d.title; cur.sub = d.author; cur.untitled = false; save(); showNow(); refreshRows(); }
  }
  if (e.data === 2) { setPlaying(false); stayAwake(false); }
  if (e.data === 0) {
    // Çalma listesinde sıradaki videoya oynatıcının kendisi geçer.
    const l = e.target.getPlaylist && e.target.getPlaylist();
    if (!(player.ytWhat && player.ytWhat.list) || !l || e.target.getPlaylistIndex() >= l.length - 1) step(1, true);
  }
}
function ytError(e) {
  const cur = now();
  if (!cur || player.mode !== 'yt') return;
  // Listede oynatılamayan video: sıradakine geç.
  if (player.ytWhat && player.ytWhat.list && [100, 101, 150].includes(e.data) && player.retry++ < 5) return player.yt.nextVideo();
  setPlaying(false);
  const blocked = 'Videonun sahibi, YouTube dışında oynatılmasına izin vermiyor.';
  message({ 100: 'Video kaldırılmış ya da gizli.', 101: blocked, 150: blocked, 153: 'YouTube bu sayfanın adresini göremedi (Hata 153). Uygulamayı https adresinden aç.' }[e.data]
    || 'YouTube bu videoyu oynatamadı.', player.ytWhat && player.ytWhat.id ? 'https://www.youtube.com/watch?v=' + player.ytWhat.id : cur.url, 'YouTube’da aç');
}
// Şarkının videosunu ülkenin resmî YouTube listesinde arar. Liste görünür oynatıcıda açılır; günde bir kez taranır.
async function findInChart(it, alive) {
  for (const cc of new Set([it.cc, 'world'])) {
    if (!COUNTRIES[cc]) continue;
    const done = store.get('scan', {});
    if (done[cc] === today()) continue;
    const list = await ytList(cc);
    if (!list || !alive()) continue;
    message('Şarkının videosu aranıyor…');
    let ids;
    try {
      const { yt, fresh } = await ytOpen({ list, cue: true }, alive);
      if (!yt || !alive()) return null;
      if (!fresh) { yt.cuePlaylist({ list, listType: 'playlist' }); await wait(600); }
      ids = await ytIds(yt);
    } catch { return null; }
    if (!alive()) return null;
    await pool(ids, 10, id => ytTitle(id).catch(() => null));
    if (ids.length) store.set('scan', { ...done, [cc]: today() });
    const id = knownVideo(it);
    if (id) return id;
  }
  if (alive()) message('');
  return null;
}
// YouTube çalarken telefonun ekranı kendiliğinden kapanmasın.
let lock;
async function stayAwake(on) {
  try {
    if (on && !lock && navigator.wakeLock) { lock = await navigator.wakeLock.request('screen'); lock.onrelease = () => { lock = null; }; }
    if (!on && lock) { await lock.release(); lock = null; }
  } catch { lock = null; }
}

/* ---------- Bağlı Spotify Premium ---------- */
let spTimer, spUI, spList = [];
async function spPlay(it, alive) {
  showNow();
  if (!isPhone && spotify.sdk && spotify.sdk.activateElement) spotify.sdk.activateElement();
  const single = x => x.type === 'song' || (x.type === 'spotify' && ['track', 'episode'].includes(x.kind));
  let body;
  if (!single(it)) { body = { context_uri: await spotify.uri(it) }; spList = []; }
  else {
    // Sıradakileri de baştan gönder: ekran kapalıyken Spotify kendisi ilerlesin.
    const rest = [];
    for (let i = player.at; i < player.queue.length && rest.length < 100 && single(player.queue[i]); i++) rest.push(i);
    const uris = await pool(rest, 5, (i, k) => spotify.uri(player.queue[i]).catch(e => { if (!k) throw e; return null; }));
    if (!alive()) return;
    if (!uris[0]) return false;            // Spotify'da yok: YouTube'a bak
    spList = rest.map((i, k) => [uris[k], i]).filter(x => x[0]);
    body = { uris: spList.map(x => x[0]) };
  }
  const dev = await spotify.pickDevice();
  if (!alive()) return;
  if (!dev) {
    spWaiting = () => play(player.queue, player.at);
    throw Object.assign(fail('Spotify uygulamasını bir kez açıp buraya dön, müzik başlasın.'), { link: it.type === 'spotify' ? it.url : 'https://open.spotify.com/', label: 'Spotify’ı aç' });
  }
  await spotify.api('PUT', '/me/player/play?device_id=' + encodeURIComponent(dev.id), body);
  if (!alive()) return;
  enter('sp');
  const seek = h('input', { type: 'range', min: 0, max: 1000, value: 0, 'aria-label': 'Konum' }), a = h('span'), b = h('span'), art = h('span');
  seek.onchange = () => spUI.dur && spotify.api('PUT', '/me/player/seek?position_ms=' + Math.round(seek.value / 1000 * spUI.dur)).catch(() => {});
  spUI = { seek, a, b, art, dur: 0 };
  art.replaceChildren(thumb(it));
  screen.replaceChildren(h('div', { class: 'cover' }, art, h('div', {}, seek, h('div', { class: 'time' }, a, h('span', {}, dev.name), b))));
  clearInterval(spTimer);
  spTimer = setInterval(spWatch, 4000);
  setTimeout(spWatch, 900);
}
let spWaiting = null;                       // Spotify uygulaması açılıp dönülünce yeniden dene
async function spWatch() {
  if (player.mode !== 'sp' || document.hidden) return;
  let s;
  try { s = await spotify.api('GET', '/me/player'); } catch { return; }
  if (!s || !s.item || player.mode !== 'sp') return;
  setPlaying(s.is_playing);
  spUI.dur = s.item.duration_ms;
  spUI.a.textContent = clock(s.progress_ms / 1000); spUI.b.textContent = clock(s.item.duration_ms / 1000);
  if (document.activeElement !== spUI.seek) spUI.seek.value = s.progress_ms / s.item.duration_ms * 1000;
  const pos = spList.find(x => x[0] === s.item.uri);
  if (pos && pos[1] !== player.at) { player.at = pos[1]; showNow(); refreshRows(); spUI.art.replaceChildren(thumb(now())); }
  $('#nowTitle').textContent = s.item.name;
  $('#nowSub').textContent = s.item.artists ? s.item.artists[0].name : 'Spotify';
}
const spDo = (method, path) => spotify.api(method, path).then(() => setTimeout(spWatch, 500)).catch(e => message(e.friendly || 'Spotify yanıt vermedi. Spotify uygulamasını açıp yeniden dene.'));

/* ---------- Tarayıcının ses öğesi ---------- */
// Parçalı (HLS) radyo yayınları: iPhone ve yeni tarayıcılar kendisi çalar, ötekiler için hls.js yüklenir.
let hlsLoading;
const loadHls = () => window.Hls ? Promise.resolve() : hlsLoading ||= new Promise((ok, no) => document.head.append(h('script', { src: 'hls.min.js', onload: ok, onerror: () => { hlsLoading = null; no(new Error('hls')); } })));
function dropHls() { if (player.hls) { player.hls.destroy(); player.hls = null; } }
async function playHls(src, m) {
  const run = player.run;
  await loadHls();
  if (run !== player.run) return;
  if (!Hls.isSupported()) throw fail('Bu tarayıcı bu yayın türünü desteklemiyor. Başka bir istasyon dene.');
  const x = player.hls = new Hls();
  x.on(Hls.Events.ERROR, (_, e) => {
    if (!e.fatal || player.hls !== x) return;
    dropHls(); setPlaying(false);
    message('Bu istasyon tarayıcıda çalmaya izin vermiyor ya da yayında değil. Başka birini dene.');
  });
  x.loadSource(src); x.attachMedia(m);
  return m.play();
}

function playMedia(src, { live, video, hls } = {}) {
  const it = now(), m = video ? h('video', { controls: true, playsinline: true }) : audio;
  if (player.mode !== 'media' || player.media !== m) { const t = player.tracks; leave(); player.tracks = t; }
  else if (player.blob !== src) freeBlob();
  dropHls();
  player.mode = 'media'; player.media = m;
  m.onplay = () => { player.retry = 0; setPlaying(true); };
  m.onpause = () => setPlaying(false);
  m.onended = () => player.track < player.tracks.length - 1 ? playTrack(player.track + 1) : step(1, true);
  m.onerror = () => {
    if (player.media !== m || !m.getAttribute('src')) return;
    // Yayın koptuysa (ör. Wi-Fi'dan mobil veriye geçiş) kendiliğinden yeniden bağlan.
    if (live && player.retry < 4) { const run = player.run; setTimeout(() => { if (run === player.run) { m.src = src; m.play().catch(() => {}); } }, 1500 * ++player.retry); return; }
    setPlaying(false);
    message(live ? 'Bu istasyon şu an yayında değil. Başka birini dene.' : 'Ses açılamadı ya da biçimi desteklenmiyor.');
  };
  const viaJs = hls && !m.canPlayType('application/vnd.apple.mpegurl');
  if (viaJs) m.removeAttribute('src'); else m.src = src;
  m.playbackRate = m.defaultPlaybackRate = live ? 1 : +$('#rate').value;
  const started = (viaJs ? playHls(src, m) : m.play()).catch(e => {
    if (viaJs && e.name !== 'NotAllowedError' && e.name !== 'AbortError') { setPlaying(false); message(e.friendly || 'Bu istasyon açılamadı. Başka birini dene.'); }
    // Telefonlar dokunmadan başlatmayı engelleyebilir; bu bir hata değil.
    if (e.name === 'NotAllowedError') { setPlaying(false); message('Başlatmak için oynat düğmesine bas.'); }
  });
  if (video) screen.replaceChildren(m); else mediaView(it, m, live);
  showNow(); setSession();
  return Promise.race([started, wait(1500)]);
}
function mediaView(it, m, live) {
  const seek = h('input', { type: 'range', min: 0, max: 1000, value: 0, 'aria-label': 'Konum' }), a = h('span', {}, '0:00'), b = h('span');
  seek.oninput = () => { if (isFinite(m.duration)) m.currentTime = seek.value / 1000 * m.duration; };
  m.ontimeupdate = () => {
    a.textContent = clock(m.currentTime);
    if (isFinite(m.duration)) { b.textContent = clock(m.duration); seek.value = m.currentTime / m.duration * 1000 || 0; }
  };
  const list = player.tracks.length > 1 && h('ol', { class: 'tracks' }, player.tracks.map((t, i) => h('li', {}, h('button', { onclick: () => playTrack(i) }, t.title))));
  screen.replaceChildren(h('div', { class: 'cover' }, thumb(it), live ? h('span', { class: 'live' }, 'Canlı yayın') : h('div', {}, seek, h('div', { class: 'time' }, a, b))), ...(list ? [list] : []));
  markTrack();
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
    const box = b.closest('.tracks');
    if (i === player.track) box.scrollTop = b.offsetTop - box.offsetTop - 44;
  });
}

/* ---------- Düğmeler ---------- */
function step(dir, auto) {
  if (player.mode === 'sp') return spDo('POST', dir > 0 ? '/me/player/next' : '/me/player/previous');
  if (!auto && player.mode === 'yt' && player.ytWhat && player.ytWhat.list) return dir > 0 ? player.yt.nextVideo() : player.yt.previousVideo();
  if (!auto && player.tracks.length > 1 && player.tracks[player.track + dir]) return playTrack(player.track + dir);
  if (player.queue[player.at + dir]) return play(player.queue, player.at + dir, !!auto);
  setPlaying(false); stayAwake(false);
}
function toggle() {
  if (player.mode === 'sp') return spDo('PUT', $('#toggle').dataset.on ? '/me/player/pause' : '/me/player/play');
  if (player.mode === 'yt' && player.yt.getPlayerState) player.yt.getPlayerState() === 1 ? player.yt.pauseVideo() : player.yt.playVideo();
  else if (player.media) { if (player.media.paused) { message(''); player.media.play().catch(() => {}); } else player.media.pause(); }
  else if (now()) play(player.queue, player.at);
}
function stop() {
  player.run++;
  leave(); stayAwake(false);
  player.queue = []; player.at = -1; spWaiting = null;
  message('');
  $('#stage').className = ''; $('#bar').hidden = true;
  clearTimeout(player.sleep); $('#sleep').value = '0';
  document.title = 'Harman';
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
  refreshRows();
}
function setPlaying(on) {
  const b = $('#toggle');
  b.replaceChildren(icon(on ? 'pause' : 'play'));
  b.setAttribute('aria-label', on ? 'Duraklat' : 'Oynat');
  b.dataset.on = on ? '1' : '';
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = on ? 'playing' : 'paused';
}
function showNow() {
  const it = now();
  if (!it) return;
  const own = player.mode === 'embed';              // gömülü oynatıcı kendi düğmeleriyle yönetilir
  $('#nowTitle').textContent = it.title;
  $('#nowSub').textContent = player.mode === 'yt' && isPhone ? 'Ekran açık kalmalı' : it.sub && it.type !== 'radio' ? it.sub : NAMES[it.type];
  $('#toggle').hidden = own;
  $('#rate').hidden = own || player.mode === 'sp' || it.type === 'radio';
  $('#origin').hidden = !it.url;
  if (it.url) $('#origin').href = it.url;
  document.title = it.title + ' · Harman';
}
// Kilit ekranı ve kulaklık düğmeleri
function setSession() {
  if (!('mediaSession' in navigator)) return;
  const it = now(), t = player.tracks[player.track];
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: t ? t.title : it.title, artist: t ? it.title : it.sub || NAMES[it.type],
      artwork: [{ src: isHttps(it.img) ? it.img : new URL('icon-512.png', location.href).href }] });
    const on = { play: toggle, pause: toggle, nexttrack: () => step(1), previoustrack: () => step(-1), stop };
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
