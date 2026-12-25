/* Harman · sources.js — müziğin geldiği yerler: günlük listeler, radyo, Audius, arşiv, YouTube.
   Hepsi aynı biçimde öğe döndürür: { type, ref, title, sub, img, url, … } */
'use strict';
const NAMES = { youtube: 'YouTube', spotify: 'Spotify', soundcloud: 'SoundCloud', radio: 'Radyo', archive: 'Arşiv', audius: 'Audius', song: 'Şarkı', audio: 'Ses bağlantısı', file: 'Dosyam' };
const KINDS = { playlist: 'Çalma listesi', album: 'Albüm', track: 'Parça', artist: 'Sanatçı', show: 'Podcast', episode: 'Bölüm' };

/* ---------- Günlük listeler ---------- */
// yt: YouTube Charts "Top 100 Songs …" listesi. Kullanılmadan önce adı denetlenir (ytList).
// sp: Spotify "Top 50 - …" listesi. Diğer ülkelerinkini günlük görev doğrulayıp charts.json'a yazar.
const COUNTRIES = {
  world: { name: 'Dünya', yt: 'PL4fGSI1pDJn6puJdseH2Rt9sMvt9E2M4i', en: 'Global', sp: '37i9dQZEVXbMDoHDwVN2tF' },
  tr: { name: 'Türkiye', yt: 'PL4fGSI1pDJn5tdVDtIAZArERm_vv4uFCR', en: 'Turkey', sp: '37i9dQZEVXbIVYVBNw9D5K' },
  de: { name: 'Almanya', yt: 'PL4fGSI1pDJn6KpOXlp0MH8qA9tngXaUJ-', en: 'Germany' },
  us: { name: 'ABD', yt: 'PL4fGSI1pDJn6O1LS0XSdF3RyO0Rq_LDeI', en: 'United States' },
  gb: { name: 'İngiltere', yt: 'PL4fGSI1pDJn6_f5P3MnzXg9l3GDfnSlXa', en: 'United Kingdom' },
  fr: { name: 'Fransa', yt: 'PL4fGSI1pDJn7bK3y1Hx-qpHBqfr6cesNs', en: 'France' },
  it: { name: 'İtalya', yt: 'PL4fGSI1pDJn5BPviUFX4a3IMnAgyknC68', en: 'Italy' },
  es: { name: 'İspanya', yt: 'PL4fGSI1pDJn6sMPCoD7PdSlEgyUylgxuT', en: 'Spain' },
  nl: { name: 'Hollanda' }, gr: { name: 'Yunanistan' }, se: { name: 'İsveç' },
  br: { name: 'Brezilya', yt: 'PL4fGSI1pDJn7rGBE8kEC0CqTa1nMh9AKB', en: 'Brazil' },
  mx: { name: 'Meksika', yt: 'PL4fGSI1pDJn6fko1AmNa_pdGPZr5ROFvd', en: 'Mexico' },
  jp: { name: 'Japonya', yt: 'PL4fGSI1pDJn4-UIb6RKHdxam-oAUULIGB', en: 'Japan' },
  kr: { name: 'Güney Kore', yt: 'PL4fGSI1pDJn6jXS_Tv_N9B8Z0HTRVJE0m', en: 'South Korea' },
  in: { name: 'Hindistan', yt: 'PL4fGSI1pDJn4pTWyM3t61lOyZ6_4jcNOw', en: 'India' }, za: { name: 'Güney Afrika' },
  at: { name: 'Avusturya' }, ch: { name: 'İsviçre' }, be: { name: 'Belçika' }, pl: { name: 'Polonya' }, pt: { name: 'Portekiz' }, dk: { name: 'Danimarka' }, no: { name: 'Norveç' },
  az: { name: 'Azerbaycan' }, ca: { name: 'Kanada' }, au: { name: 'Avustralya' }, ar: { name: 'Arjantin' }, co: { name: 'Kolombiya' },
  eg: { name: 'Mısır' }, sa: { name: 'Suudi Arabistan' }, ng: { name: 'Nijerya' }, id: { name: 'Endonezya' }
};
const songItem = (s, cc) => ({ type: 'song', ref: String(s.id), title: s.n, sub: s.a, img: s.i, url: s.u, preview: s.p, cc, move: s.m });

// GitHub Pages adresinden depoyu bulur: kullanici.github.io/harman → raw…/kullanici/harman/veri/charts.json
function dataURL() {
  const m = location.hostname.match(/^([\w-]+)\.github\.io$/i);
  if (!m) return 'charts.json';
  return `https://raw.githubusercontent.com/${m[1]}/${location.pathname.split('/')[1] || location.hostname}/veri/charts.json`;
}
let chartData;            // { at, promise } — saatte bir yeniden bakılır, "Yenile" hemen sorar
function charts(force) {
  if (force || !chartData || Date.now() - chartData.at > 36e5) chartData = { at: Date.now(), promise: getJSON(dataURL() + (force ? '?t=' + Date.now() : ''), 10000, { cache: 'no-cache' })
    .then(d => { if (!d || !d.lists) throw 0; store.set('charts', d); return d; }).catch(() => { chartData = null; return store.get('charts'); }) };
  return chartData.promise;
}
// Bir ülkenin listesi: { songs, updated, from, sp, late }
async function chart(cc, force) {
  const d = await charts(force), l = d && d.lists && d.lists[cc], at = l && (l.at || d.updated), age = l ? Date.now() - Date.parse(at) : Infinity;
  if (l && l.songs.length && age < 4 * 864e5) return { songs: l.songs.map(s => songItem(s, cc)), updated: at, sp: l.sp || COUNTRIES[cc].sp, late: age > 36 * 36e5,
    from: cc === 'world' ? `${d.countries} ülkenin listesinden hesaplandı` : 'Apple Music’te en çok dinlenenler' };
  const sp = l && l.sp || COUNTRIES[cc].sp;
  if (cc === 'world') return { songs: [], sp };
  // Yedek: iTunes'un herkese açık satış listesi (doğrudan tarayıcıdan okunabiliyor)
  try {
    const r = await daily('it.' + cc, async () => {
      const f = (await getJSON(`https://itunes.apple.com/${cc}/rss/topsongs/limit=50/json`)).feed;
      return { updated: f.updated.label, songs: [].concat(f.entry || []).map(e => {
        const links = [].concat(e.link).map(x => x.attributes), img = e['im:image'];
        return { id: e.id.attributes['im:id'], n: e['im:name'].label, a: e['im:artist'].label, i: img[img.length - 1].label,
          u: (links.find(x => x.rel === 'alternate') || {}).href, p: (links.find(x => x.rel === 'enclosure') || {}).href };
      }) };
    });
    return { songs: r.songs.map(s => songItem(s, cc)), updated: r.updated, sp, from: 'iTunes’da en çok satanlar' };
  } catch { return { songs: [], sp }; }
}

/* ---------- YouTube ---------- */
const youtubeItem = (id, title, sub) => ({ type: 'youtube', kind: 'video', ref: id, title: title || 'YouTube videosu', sub, untitled: !title,
  url: 'https://www.youtube.com/watch?v=' + id, img: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` });
const plain = s => new DOMParser().parseFromString(s, 'text/html').documentElement.textContent;   // &amp; gibi kodları çözer
async function youtube(q, max = 25) {
  const d = await ytAPI('search', { part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: max, q });
  return d.items.map(x => youtubeItem(x.id.videoId, plain(x.snippet.title), plain(x.snippet.channelTitle)));
}
const oembed = url => getJSON('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(url), 8000);
// Video adları: aynı video için ikinci kez sormaz.
const titles = store.get('titles', {});
let titleTimer;
async function ytTitle(id) {
  if (!titles[id]) {
    const d = await oembed('https://www.youtube.com/watch?v=' + id);
    titles[id] = [d.title, d.author_name];
    clearTimeout(titleTimer);
    titleTimer = setTimeout(() => {
      const ids = Object.keys(titles);
      if (ids.length > 1500) ids.slice(0, 700).forEach(k => delete titles[k]);
      store.set('titles', titles);
    }, 800);
  }
  return titles[id];
}
// Ülkenin YouTube listesi gerçekten o liste mi? Dünya ve Türkiye elle doğrulandı, gerisi burada sorulur.
async function ytList(cc) {
  const c = COUNTRIES[cc];
  if (!c.yt) return null;
  if (cc === 'world' || cc === 'tr') return c.yt;
  const d = await charts();                    // günlük görev adını denetlediyse yeniden sorma
  if (d && d.yt && cc in d.yt) return d.yt[cc];
  const known = store.get('ytok', {});
  if (known[cc] === c.yt) return c.yt;
  try {
    if ((await oembed('https://www.youtube.com/playlist?list=' + c.yt)).title !== 'Top 100 Songs ' + c.en) return null;
    store.set('ytok', { ...known, [cc]: c.yt });
    return c.yt;
  } catch { return null; }
}
const ytChartItem = (cc, list) => ({ type: 'youtube', kind: 'playlist', ref: list, title: COUNTRIES[cc].name + ' · YouTube ilk 100', url: 'https://www.youtube.com/playlist?list=' + list });
const spChartItem = (cc, id) => ({ type: 'spotify', kind: 'playlist', ref: 'playlist/' + id, title: COUNTRIES[cc].name + ' · Spotify ilk 50', url: 'https://open.spotify.com/playlist/' + id });

const sameSong = (song, title, author) => {
  const t = norm(title), n = norm(song.title), a = firstArtist(song.sub);
  return !!n && (' ' + t + ' ').includes(' ' + n + ' ') && (!a || t.includes(a) || norm(author).includes(a));
};
const foundYT = store.get('found', {});         // şarkı → video, 30 gün geçerli
const songKeys = new WeakMap();
const songKey = s => { let k = songKeys.get(s); if (!k) songKeys.set(s, k = norm(s.title) + '|' + firstArtist(s.sub)); return k; };
// Aynı şarkının kimliği ülkeden ülkeye değişebilir; ad ve sanatçı tutuyorsa aynı say.
const same = (a, b) => a.type === b.type && (a.ref === b.ref || (a.type === 'song' && songKey(a) === songKey(b)));
function remember(song, id) { foundYT[songKey(song)] = [id, Date.now()]; store.set('found', foundYT); return id; }
function knownVideo(song) {
  const f = foundYT[songKey(song)];
  if (f && Date.now() - f[1] < 30 * 864e5) return f[0];
  const id = Object.keys(titles).find(k => sameSong(song, ...titles[k]));
  return id && remember(song, id);
}
async function searchVideo(song) {              // YouTube hesabı ya da anahtarı varsa
  const got = await youtube(song.title + ' ' + song.sub, 5);
  const hit = got.find(v => sameSong(song, v.title, v.sub)) || got[0];
  return hit && remember(song, hit.ref);
}

/* ---------- Radyo (radio-browser.info: herkese açık dünya radyo rehberi) ---------- */
const RADIO = ['de1', 'nl1', 'at1', 'all'].map(x => `https://${x}.api.radio-browser.info`);
let radioServer = 0;                          // çalışan sunucuda kal
async function radioAPI(path) {
  let err;
  for (let i = 0; i < RADIO.length; i++) {
    const n = (radioServer + i) % RADIO.length;
    try { const d = await getJSON(RADIO[n] + '/json/' + path, 9000); radioServer = n; return d; } catch (e) { err = e; }
  }
  throw err;
}
const station = s => ({ type: 'radio', ref: s.url_resolved, title: s.name.trim() || 'Adsız istasyon', sub: [s.country, s.bitrate > 0 && s.bitrate < 1000 && s.bitrate + ' kb/sn'].filter(Boolean).join(' · '),
  img: isHttps(s.favicon) ? s.favicon : '', url: isHttps(s.homepage) ? s.homepage : '', hls: s.hls ? 1 : undefined, uuid: s.stationuuid, rate: s.bitrate, clicks: s.clickcount });
const radioRaw = params => radioAPI('stations/search?' + new URLSearchParams({ limit: 60, hidebroken: true, is_https: true, order: 'clickcount', reverse: true, ...params }));
// Aynı istasyon birkaç kez kayıtlı olabilir: aynı adresi ve aynı ülkedeki aynı adı bir kez göster.
function uniqueStations(list, seen = new Set()) {
  return list.filter(s => {
    const name = norm(s.title) + '|' + (s.sub || '').split(' · ')[0];
    if (!isHttps(s.ref) || seen.has(s.ref) || seen.has(name)) return false;
    seen.add(s.ref); seen.add(name);
    return true;
  });
}
// Kısa öneriler için: kaliteli yayınlar (en az 128 kb/sn; bildirmeyenler kalır).
async function radio(params) {
  const all = uniqueStations((await radioRaw(params)).map(station)), good = all.filter(s => !s.rate || s.rate >= 128);
  return good.length >= 5 ? good : all;
}
// Radyo bölümü için sayfa sayfa bütün kanallar. Türün birkaç adı olabilir (haber, news, nachrichten).
async function radioPage(base, tags, page, size = 80) {
  const got = await Promise.all((tags || ['']).map(tag => radioRaw({ ...base, ...(tag && { tag }), limit: size, offset: page * size })));
  return { list: got.flat().map(station).sort((a, b) => b.clicks - a.clicks), more: got.some(g => g.length === size) };
}
const regionName = (() => { try { const d = new Intl.DisplayNames(['tr'], { type: 'region' }); return c => { try { return d.of(c); } catch { return c; } }; } catch { return c => c; } })();
const radioCountries = () => daily('rc', async () => (await radioAPI('countrycodes')).filter(c => /^[A-Z]{2}$/.test(c.name) && c.stationcount > 2)
  .map(c => [c.name, regionName(c.name)]).sort((a, b) => a[1].localeCompare(b[1], 'tr')));
const RADIO_TAGS = { 'Hepsi': null, 'Pop': ['pop'], 'Haber': ['news', 'haber'], 'Türkü': ['türkü', 'halk', 'folk'], 'Arabesk': ['arabesk', 'fantezi'], 'Rock': ['rock'], 'Reggae': ['reggae'], 'Caz': ['jazz'],
  'Klasik': ['classical'], 'Dans': ['dance', 'electronic'], 'Hip-hop': ['hip'], '80’ler ve 90’lar': ['80s', '90s'], 'Sakin': ['chillout', 'lounge', 'slow'], 'Spor': ['sport', 'spor'], 'Sohbet': ['talk', 'sohbet'], 'Dini': ['religio', 'dini', 'islam'], 'Çocuk': ['children', 'kids', 'çocuk'] };

/* ---------- Audius: sanatçıların ücretsiz yayınladığı tam şarkılar ---------- */
const audiusStream = id => `https://api.audius.co/v1/tracks/${encodeURIComponent(id)}/stream?app_name=HARMAN`;
async function audius(path, params) {
  const d = await getJSON(`https://api.audius.co/v1/tracks/${path}?` + new URLSearchParams({ ...params, app_name: 'HARMAN' }));
  return (d.data || []).filter(t => t.is_streamable !== false && !t.is_stream_gated && !(t.access && t.access.stream === false))
    .map(t => ({ type: 'audius', ref: t.id, title: t.title, sub: t.user && t.user.name, img: t.artwork && t.artwork['480x480'],
      url: t.permalink ? 'https://audius.co' + t.permalink : '' }));
}

/* ---------- İnternet Arşivi ---------- */
// Yalnızca paylaşımına izin verilen koleksiyonlar: kamu malı kitaplar, özgür lisanslı plaklar, izinli konser kayıtları.
async function archive(extra, rows = 40) {
  const q = `collection:(librivoxaudio OR netlabels OR etree) AND mediatype:(audio OR etree) AND ${extra}`;
  const d = await getJSON('https://archive.org/advancedsearch.php?' + new URLSearchParams([['q', q], ['fl[]', 'identifier'], ['fl[]', 'title'], ['fl[]', 'creator'],
    ['sort[]', 'downloads desc'], ['rows', rows], ['output', 'json']]), 20000);
  return d.response.docs.map(x => ({ type: 'archive', ref: x.identifier, title: String(x.title || x.identifier), sub: [].concat(x.creator || []).join(', '),
    img: 'https://archive.org/services/img/' + encodeURIComponent(x.identifier), url: 'https://archive.org/details/' + x.identifier }));
}
const phrase = q => '(' + q.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).join(' AND ') + ')';

/* ---------- Zevkler: ana sayfadaki öneriler bunlardan oluşur ---------- */
const TASTES = {
  turkce: { name: 'Türkçe pop', radio: { countrycode: 'TR', tag: 'pop' } },
  almanca: { name: 'Almanca', radio: { countrycode: 'DE', tag: 'pop' } },
  reggae: { name: 'Reggae', radio: { tag: 'reggae' }, audius: 'Reggae' },
  pop: { name: 'Pop', radio: { tag: 'pop' }, audius: 'Pop' },
  rock: { name: 'Rock', radio: { tag: 'rock' }, audius: 'Rock' },
  hiphop: { name: 'Hip-hop', radio: { tag: 'hiphop' }, audius: 'Hip-Hop/Rap' },
  elektronik: { name: 'Elektronik', radio: { tag: 'electronic' }, audius: 'Electronic' },
  caz: { name: 'Caz', radio: { tag: 'jazz' }, audius: 'Jazz' },
  klasik: { name: 'Klasik', radio: { tag: 'classical' }, audius: 'Classical' },
  lofi: { name: 'Sakin', radio: { tag: 'chillout' }, audius: 'Lo-Fi' },
  halk: { name: 'Türkü', radio: { countrycode: 'TR', tag: 'folk' } }
};
// Bir türün bugünkü seçkisi: önce tam şarkılar, sonra canlı radyolar.
function suggest(id) {
  const t = TASTES[id];
  return daily('t.' + id, async () => {
    const [songs, live] = await Promise.all([
      t.audius ? audius('trending', { genre: t.audius, time: 'month' }).catch(() => []) : [],
      radio({ ...t.radio, limit: 40 }).catch(() => [])]);
    const out = [...shuffleDaily(songs.slice(0, 40), id).slice(0, 12), ...shuffleDaily(live.slice(0, 20), id).slice(0, songs.length ? 6 : 14)];
    if (!out.length) throw new Error('boş');
    return out.map(i => ({ ...i, taste: id }));
  });
}

/* ---------- Bağlantı çözümleme (arama kutusuna yapıştırılan ya da Android'den paylaşılan) ---------- */
const spotifyItem = (kind, id) => ({ type: 'spotify', kind, ref: kind + '/' + id, title: 'Spotify ' + KINDS[kind].toLocaleLowerCase('tr'), untitled: true, url: `https://open.spotify.com/${kind}/${id}` });
function parseLink(text) {
  text = (text || '').trim();
  const uri = text.match(/spotify:(track|album|playlist|episode|show|artist):([A-Za-z0-9]+)/);
  if (uri) return spotifyItem(uri[1], uri[2]);
  const found = text.match(/https?:\/\/[^\s<>"']+/i) || text.match(/(?:[\w-]+\.)+[a-z]{2,}\/[^\s<>"']+/i);
  if (!found) return null;                       // bağlantı değil, normal arama
  let u;
  try { u = new URL(/^https?:/i.test(found[0]) ? found[0] : 'https://' + found[0]); }
  catch { return { error: 'Bağlantı eksik görünüyor. Tamamını kopyalayıp yeniden dene.' }; }
  const host = u.hostname.replace(/^(www|m|music)\./, ''), path = u.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const id = host === 'youtu.be' ? path[0] : ['shorts', 'live', 'embed'].includes(path[0]) ? path[1] : u.searchParams.get('v');
    if (/^[\w-]{11}$/.test(id || '')) return youtubeItem(id);
    const list = u.searchParams.get('list');
    if (/^[\w-]{12,}$/.test(list || '')) return { type: 'youtube', kind: 'playlist', ref: list, title: 'YouTube çalma listesi', url: 'https://www.youtube.com/playlist?list=' + list, untitled: true };
    return { error: 'Bu YouTube bağlantısı bir video ya da herkese açık bir liste değil.' };
  }
  if (host === 'open.spotify.com') {
    const p = path.filter(x => !/^intl-/.test(x) && x !== 'embed');
    if (Object.hasOwn(KINDS, p[0]) && /^[A-Za-z0-9]+$/.test(p[1] || '')) return spotifyItem(p[0], p[1]);
    return { error: 'Bu Spotify bağlantısı bir parça, albüm, liste, sanatçı ya da podcast değil.' };
  }
  if (host === 'spotify.link' || host === 'spotify.app.link')
    return { error: 'Bu kısa bir Spotify bağlantısı. Tarayıcıda aç, adres çubuğundaki open.spotify.com adresini yapıştır.' };
  if (host === 'soundcloud.com' || host === 'on.soundcloud.com') {
    if (!path.length) return { error: 'Bir SoundCloud parçasının ya da listesinin bağlantısını yapıştır.' };
    const url = u.origin + u.pathname;
    return { type: 'soundcloud', kind: 'track', ref: url, url, title: path[path.length - 1].replace(/-/g, ' '), untitled: true };
  }
  if (host === 'archive.org' && path[0] === 'details' && path[1])
    return { type: 'archive', ref: path[1], title: path[1], url: 'https://archive.org/details/' + path[1], untitled: true };
  if (/\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|mp4|webm)$/i.test(u.pathname)) {
    if (u.protocol !== 'https:') return { error: 'Tarayıcılar güvenli olmayan (http://) ses adreslerini engeller. https:// ile başlayan bir adres gerekli.' };
    let name = path[path.length - 1];
    try { name = decodeURIComponent(name); } catch { /* bozuk kodlama: olduğu gibi göster */ }
    return { type: 'audio', ref: u.href, url: u.href, title: name, video: /\.(mp4|webm)$/i.test(u.pathname) };
  }
  return { error: 'Bu site desteklenmiyor. YouTube, Spotify, SoundCloud, archive.org ya da doğrudan ses dosyası bağlantısı kullan.' };
}
// Yapıştırılan bağlantının gerçek adını ister; gelmezse öğe yine çalışır.
async function realTitle(it) {
  const d = it.type === 'youtube' ? await oembed(it.url)
    : it.type === 'soundcloud' ? await getJSON('https://soundcloud.com/oembed?format=json&url=' + encodeURIComponent(it.url), 8000) : null;
  if (!d || !d.title || !it.untitled) return false;
  it.title = d.title; it.untitled = false;
  if (d.author_name) it.sub = d.author_name;
  if (isHttps(d.thumbnail_url) && !it.img) it.img = d.thumbnail_url;
  return true;
}
