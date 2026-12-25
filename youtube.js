/* Harman · youtube.js — YouTube Music hesabı.
   YouTube Music'in ayrı bir resmî API'si yok; listeleri YouTube hesabıyla ortaktır. Harman resmî YouTube Data API ile
   listelerini okur ve hazırladığın listeyi oraya yazar. Şifre Harman'a gelmez, giriş Google'ın penceresinde yapılır.
   Google bu tür uygulamalara 1 saatlik izin verir; süresi dolunca düğmeye bir kez basmak yeter. */
'use strict';
const google1 = {
  scope: 'https://www.googleapis.com/auth/youtube',
  auth: store.get('gAuth'),                   // { access, exp }
  get id() { return store.get('gId', '') || (window.HARMAN_AYAR || {}).googleClientId || ''; },
  get linked() { return !!store.get('gOn'); },
  get valid() { return !!(this.auth && this.auth.exp > Date.now()); },

  keep(access, seconds) { this.auth = { access, exp: Date.now() + (seconds - 60) * 1000 }; store.set('gAuth', this.auth); store.set('gOn', 1); },
  logout() {
    if (this.valid && window.google) google.accounts.oauth2.revoke(this.auth.access, () => {});
    this.auth = null;
    ['gAuth', 'gOn', 'c.ytLists'].forEach(k => store.set(k, null));
  },
  // Pencere, düğmeye basılır basılmaz açılabilsin diye Google'ın kodu önceden yüklenir.
  load() {
    if (window.google && google.accounts) return Promise.resolve();
    return this.loading ||= new Promise((ok, no) => document.head.append(h('script', { src: 'https://accounts.google.com/gsi/client', onload: ok,
      onerror: () => { this.loading = null; no(fail('Google giriş sayfası yüklenemedi. Reklam engelleyicini kontrol et.')); } })));
  },
  async login() {
    if (!this.id) throw fail('Önce Client ID’yi gir.');
    // iPhone'da ana ekrana kurulu uygulama pencere açamaz: giriş sayfasına gidip geri döner.
    if (navigator.standalone) return this.redirect();
    await this.load();
    const r = await new Promise((ok, no) => google.accounts.oauth2.initTokenClient({ client_id: this.id, scope: this.scope, callback: ok,
      error_callback: e => no(fail(e.type === 'popup_failed_to_open' ? 'Tarayıcı giriş penceresini engelledi. Bu site için açılır pencerelere izin ver.' : 'Google girişi tamamlanmadı.')) })
      .requestAccessToken({ prompt: '' }));
    this.accept(r);
  },
  accept(r) {
    if (r.error || !r.access_token) throw fail('Google girişine izin verilmedi.');
    if (r.scope && !r.scope.includes(this.scope)) throw fail('YouTube izni işaretlenmemiş. Yeniden bağlanıp YouTube kutusunu işaretle.');
    this.keep(r.access_token, +r.expires_in || 3600);
  },
  redirect() {
    const state = uid() + uid();
    store.set('gWait', state);
    location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: this.id, redirect_uri: spotify.redirect, response_type: 'token', scope: this.scope, state }));
    return new Promise(() => {});
  },
  // Google'dan dönüş: #access_token=…&state=…
  finish(p) {
    const state = store.get('gWait');
    store.set('gWait', null);
    if (!state || p.get('state') !== state) throw fail('Google girişi tamamlanmadı. Yeniden bağlanmayı dene.');
    this.accept(Object.fromEntries(p));
  },
  async need() { if (!this.valid) { await this.login(); renderSettings(); } }   // yalnızca düğme basışlarından çağrılır
};

// YouTube Data API: bağlı hesap varsa onunla, yoksa API anahtarıyla çalışır.
const ytKey = () => store.get('ytKey', '');
const ytReady = () => google1.valid || !!ytKey();
async function ytAPI(path, params, body) {
  const q = new URLSearchParams(params), headers = {};
  if (google1.valid) headers.Authorization = 'Bearer ' + google1.auth.access; else q.set('key', ytKey());
  if (body) headers['Content-Type'] = 'application/json';
  const r = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${q}`, { method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (r.ok) return d;
  const why = ((d.error && d.error.errors || [])[0] || {}).reason || '';
  if (r.status === 401) { google1.auth = null; store.set('gAuth', null); throw fail('YouTube Music bağlantısının süresi doldu. Bağlantıyı yenile.'); }
  if (/quota|rateLimit/i.test(why)) throw Object.assign(fail('YouTube’un günlük kullanım sınırı doldu. Yarın yeniden dene.'), { quota: true });
  if (why === 'accessNotConfigured') throw fail('Google Cloud projende “YouTube Data API v3” etkin değil. Etkinleştirip birkaç dakika sonra dene.');
  if (why === 'youtubeSignupRequired' || why === 'channelNotFound') throw fail('Bu Google hesabının YouTube kanalı yok. YouTube’da bir kez kanal oluşturman gerekiyor.');
  throw Object.assign(fail('YouTube isteği kabul etmedi. Bağlantı ayarlarını kontrol et.'), { status: r.status, why });
}

const topic = a => (a || '').replace(/ - Topic$/, '');     // YouTube Music sanatçı kanallarının eki
const ytMusic = list => 'https://music.youtube.com/playlist?list=' + list;
const myLists = async () => {
  const d = await ytAPI('playlists', { part: 'snippet,contentDetails', mine: true, maxResults: 50 });
  return [{ id: 'LL', title: 'Beğendiklerin', sub: 'YouTube beğenileri' }, ...d.items.map(p => {
    const t = p.snippet.thumbnails || {};
    return { id: p.id, title: p.snippet.title, sub: p.contentDetails.itemCount + ' video', img: (t.medium || t.default || {}).url };
  })];
};
async function listVideos(id) {
  const out = [];
  let page = '';
  for (let i = 0; i < 6; i++) {               // en çok 300 video
    const d = await ytAPI('playlistItems', { part: 'snippet', playlistId: id, maxResults: 50, ...(page && { pageToken: page }) });
    for (const x of d.items) {
      const s = x.snippet;
      if (s.videoOwnerChannelTitle) out.push(youtubeItem(s.resourceId.videoId, s.title, topic(s.videoOwnerChannelTitle)));   // silinmiş ve gizli videolarda kanal adı gelmez
    }
    if (!(page = d.nextPageToken)) break;
  }
  return out;
}
// Harman listesini YouTube Music'e yazar. Yarıda kalırsa kaldığı yerden sürer; aynı şarkıyı iki kez eklemez.
async function sendList(l, items, onStep) {
  await google1.need();
  if (!l.ytId) {
    l.ytId = (await ytAPI('playlists', { part: 'snippet,status' }, { snippet: { title: l.name, description: 'Harman ile hazırlandı' }, status: { privacyStatus: 'private' } })).id;
    l.ytSent = [];
    save();
  }
  let done = 0, added = 0;
  const missed = [];
  for (const it of items) {
    onStep(++done, items.length);
    let id = it.type === 'youtube' && it.kind === 'video' ? it.ref : it.type === 'song' ? knownVideo(it) : null;
    if (!id && it.type === 'song') id = await searchVideo(it);
    if (!id) { missed.push(it); continue; }
    if (l.ytSent.includes(id)) continue;
    try { await ytAPI('playlistItems', { part: 'snippet' }, { snippet: { playlistId: l.ytId, resourceId: { kind: 'youtube#video', videoId: id } } }); }
    catch (e) {
      if (e.why === 'playlistNotFound') { l.ytId = null; l.ytSent = []; save(); throw fail('Liste YouTube Music’te silinmiş. Yeniden göndermek için düğmeye tekrar bas.'); }
      if (e.why === 'videoNotFound') { missed.push(it); continue; }
      throw e;
    }
    l.ytSent.push(id); added++; save();
  }
  return { added, missed };
}
