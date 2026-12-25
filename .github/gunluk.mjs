// Günde iki kez GitHub'da çalışır: ülkelerin Apple Music listelerini indirir, DENETLER ve charts.json yazar.
// Denetimin sonucu durum.json'a yazılır. Bozuk ya da eski liste yayımlanmaz, sağlam olan son liste kalır.
// Kullanım: node gunluk.mjs charts.json durum.json [eski-charts.json adresi]
import { writeFile } from 'node:fs/promises';

const CODES = ['tr', 'de', 'us', 'gb', 'fr', 'it', 'es', 'nl', 'gr', 'se', 'br', 'mx', 'jp', 'kr', 'in', 'za', 'at', 'ch', 'be', 'pl', 'pt', 'dk', 'no', 'az', 'ca', 'au', 'ar', 'co', 'eg', 'sa', 'ng', 'id'];
// Adı tutmayan kimlik yayımlanmaz.
const SPOTIFY = { tr: ['37i9dQZEVXbIVYVBNw9D5K', 'Turkey'], world: ['37i9dQZEVXbMDoHDwVN2tF', 'Global'], de: ['37i9dQZEVXbJiZcmkrIHGU', 'Germany'], us: ['37i9dQZEVXbLRQDuF5jeBp', 'USA'],
  gb: ['37i9dQZEVXbLnolsZ8PSNw', 'United Kingdom'], fr: ['37i9dQZEVXbIPWwFssbupI', 'France'], it: ['37i9dQZEVXbIQnj7RRhdSX', 'Italy'], es: ['37i9dQZEVXbNFJfN1Vw8d9', 'Spain'],
  nl: ['37i9dQZEVXbKCF6dqVpDkS', 'Netherlands'], gr: ['37i9dQZEVXbJqdarpmTJDL', 'Greece'], br: ['37i9dQZEVXbMXbN3EUUhlg', 'Brazil'], mx: ['37i9dQZEVXbO3qyFxbkOE1', 'Mexico'], jp: ['37i9dQZEVXbKXQ4mDTEBXq', 'Japan'] };
const YOUTUBE = { world: ['PL4fGSI1pDJn6puJdseH2Rt9sMvt9E2M4i', 'Global'], tr: ['PL4fGSI1pDJn5tdVDtIAZArERm_vv4uFCR', 'Turkey'], de: ['PL4fGSI1pDJn6KpOXlp0MH8qA9tngXaUJ-', 'Germany'],
  us: ['PL4fGSI1pDJn6O1LS0XSdF3RyO0Rq_LDeI', 'United States'], gb: ['PL4fGSI1pDJn6_f5P3MnzXg9l3GDfnSlXa', 'United Kingdom'], fr: ['PL4fGSI1pDJn7bK3y1Hx-qpHBqfr6cesNs', 'France'],
  it: ['PL4fGSI1pDJn5BPviUFX4a3IMnAgyknC68', 'Italy'], es: ['PL4fGSI1pDJn6sMPCoD7PdSlEgyUylgxuT', 'Spain'], br: ['PL4fGSI1pDJn7rGBE8kEC0CqTa1nMh9AKB', 'Brazil'],
  mx: ['PL4fGSI1pDJn6fko1AmNa_pdGPZr5ROFvd', 'Mexico'], jp: ['PL4fGSI1pDJn4-UIb6RKHdxam-oAUULIGB', 'Japan'], kr: ['PL4fGSI1pDJn6jXS_Tv_N9B8Z0HTRVJE0m', 'South Korea'], in: ['PL4fGSI1pDJn4pTWyM3t61lOyZ6_4jcNOw', 'India'] };

const DAY = 864e5, wait = ms => new Promise(ok => setTimeout(ok, ms));
async function json(url, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'Harman/1.0' } });
      if (!r.ok) throw new Error(r.status + ' ' + new URL(url).host);
      return await r.json();
    } catch (e) { if (i >= tries) throw e; await wait(3000 * i); }
  }
}

const [out = 'charts.json', report = 'durum.json', previous] = process.argv.slice(2);
const old = previous ? await json(previous, 1).catch(() => null) : null;
const now = new Date(), today = now.toISOString().slice(0, 10), lists = {}, durum = { zaman: now.toISOString(), ulkeler: {}, spotify: {}, youtube: {}, radyo: {} };
let fresh = 0;

// Liste gerçekten bugünün düzgün listesi mi?
function check(feed) {
  const r = feed.results || [];
  if (r.length < 30) throw new Error(`yalnızca ${r.length} şarkı geldi`);
  if (new Set(r.map(s => s.id)).size !== r.length) throw new Error('aynı şarkı iki kez var');
  if (r.some(s => !s.id || !s.name || !s.artistName || !s.artworkUrl100)) throw new Error('eksik bilgi var');
  const age = now - Date.parse(feed.updated);
  if (!(age < 3 * DAY)) throw new Error('kaynak eski: ' + feed.updated);
}
// Dünkü sıralar: aynı gün ikinci çalışmada karşılaştırma tabanı değişmesin.
const baseOf = cc => { const l = old?.lists?.[cc]; return !l ? null : old.gun === today ? l.dun || null : l.songs.map(s => s.id); };
function withMoves(cc, songs) {
  const base = baseOf(cc);
  if (base) songs.forEach((s, i) => { const b = base.indexOf(s.id); s.m = b < 0 ? 'yeni' : b - i; });
  return { songs, dun: base || undefined, at: now.toISOString() };
}

for (const cc of CODES) {
  try {
    const { feed } = await json(`https://rss.marketingtools.apple.com/api/v2/${cc}/music/most-played/50/songs.json`);
    check(feed);
    const previews = {};
    try {
      const d = await json(`https://itunes.apple.com/lookup?country=${cc}&id=` + feed.results.map(s => s.id).join(','));
      for (const t of d.results) if (t.previewUrl) previews[t.trackId] = t.previewUrl;
    } catch { /* önizleme olmadan da liste kullanılır */ }
    lists[cc] = withMoves(cc, feed.results.map(s => ({ id: s.id, n: s.name, a: s.artistName, i: s.artworkUrl100.replace('100x100', '300x300'), u: s.url, p: previews[s.id] })));
    fresh++;
    durum.ulkeler[cc] = { tamam: true, sarki: feed.results.length, onizleme: Object.keys(previews).length, kaynak: feed.updated, birinci: `${feed.results[0].name} – ${feed.results[0].artistName}` };
  } catch (e) {
    const l = old?.lists?.[cc];
    if (l) lists[cc] = { ...l, at: l.at || old.updated };
    durum.ulkeler[cc] = { tamam: false, neden: e.message, eski: l ? lists[cc].at : null };
  }
  await wait(1500);                 // Apple'ın sınırına takılmamak için
}
if (!fresh) throw new Error('Hiçbir liste alınamadı; eski veri korunuyor.');

// Dünya listesi: her ülkenin 1.'si 50, 50.'si 1 puan verir. En az 3 ülkede listede olmalı.
const plain = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[([].*?[)\]]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), score = new Map();
const used = Object.keys(lists).filter(cc => now - Date.parse(lists[cc].at) < 3 * DAY);
for (const cc of used) lists[cc].songs.forEach((s, i) => {
  const key = plain(s.n) + '|' + plain(s.a.split(/,|&/)[0]), e = score.get(key) || { s, points: 0, n: 0 };
  e.points += 50 - i; e.n++;
  if (!e.s.p && s.p) e.s = s;
  score.set(key, e);
});
const top = [...score.values()].filter(e => e.n >= Math.min(3, used.length)).sort((a, b) => b.points - a.points).slice(0, 50).map(e => ({ ...e.s, m: undefined }));
lists.world = withMoves('world', top);

const yt = {};
for (const [cc, [id, name]] of Object.entries(YOUTUBE)) {
  try {
    const title = (await json('https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/playlist?list=' + id, 2)).title;
    yt[cc] = title === 'Top 100 Songs ' + name ? id : null;
    durum.youtube[cc] = yt[cc] ? 'tamam' : 'ad tutmadı: ' + title;
  } catch (e) { if (old?.yt && cc in old.yt) yt[cc] = old.yt[cc]; durum.youtube[cc] = 'sorulamadı: ' + e.message; }
}
for (const [cc, [id, name]] of Object.entries(SPOTIFY)) {
  try {
    const title = (await json('https://open.spotify.com/oembed?url=https://open.spotify.com/playlist/' + id, 2)).title;
    const ok = title === 'Top 50 - ' + name;
    if (ok && lists[cc]) lists[cc].sp = id;
    durum.spotify[cc] = ok ? 'tamam' : 'ad tutmadı: ' + title;
  } catch (e) { if (lists[cc] && old?.lists?.[cc]?.sp === id) lists[cc].sp = id; durum.spotify[cc] = 'sorulamadı: ' + e.message; }
}
// Radyo rehberi ayakta mı, uygulamanın kullandığı sorgularla kaç kanal geliyor?
for (const s of ['de1', 'nl1', 'at1', 'all']) {
  try {
    const q = cc => json(`https://${s}.api.radio-browser.info/json/stations/search?hidebroken=true&is_https=true&limit=100000&countrycode=${cc}`, 1);
    const [tr, de] = [await q('TR'), await q('DE')];
    durum.radyo[s] = { turkiye: tr.length, almanya: de.length, turkiyeHls: tr.filter(x => x.hls).length };
  } catch (e) { durum.radyo[s] = 'ulaşılamadı: ' + e.message; }
}

await writeFile(out, JSON.stringify({ updated: now.toISOString(), gun: today, countries: used.length, yt, lists }));
await writeFile(report, JSON.stringify(durum, null, 1));
console.log(`${fresh}/${CODES.length} ülke güncellendi, dünya listesinde ${top.length} şarkı.`);
console.log(JSON.stringify(durum, null, 1));
