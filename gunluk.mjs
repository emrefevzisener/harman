// Her gün GitHub'da çalışır: ülkelerin Apple Music listelerini indirir, tek bir charts.json yazar.
// Kullanım: node gunluk.mjs charts.json [eski-charts.json adresi]
import { writeFile } from 'node:fs/promises';

const CODES = ['tr', 'de', 'us', 'gb', 'fr', 'it', 'es', 'nl', 'gr', 'se', 'br', 'mx', 'jp', 'kr', 'in', 'za'];
// Spotify "Top 50 - Ülke" listeleri: adı tutmayan kimlik yayımlanmaz.
const SPOTIFY = { tr: ['37i9dQZEVXbIVYVBNw9D5K', 'Turkey'], world: ['37i9dQZEVXbMDoHDwVN2tF', 'Global'], de: ['37i9dQZEVXbJiZcmkrIHGU', 'Germany'], us: ['37i9dQZEVXbLRQDuF5jeBp', 'USA'],
  gb: ['37i9dQZEVXbLnolsZ8PSNw', 'United Kingdom'], fr: ['37i9dQZEVXbIPWwFssbupI', 'France'], it: ['37i9dQZEVXbIQnj7RRhdSX', 'Italy'], es: ['37i9dQZEVXbNFJfN1Vw8d9', 'Spain'],
  nl: ['37i9dQZEVXbKCF6dqVpDkS', 'Netherlands'], gr: ['37i9dQZEVXbJqdarpmTJDL', 'Greece'], br: ['37i9dQZEVXbMXbN3EUUhlg', 'Brazil'], mx: ['37i9dQZEVXbO3qyFxbkOE1', 'Mexico'], jp: ['37i9dQZEVXbKXQ4mDTEBXq', 'Japan'] };

const wait = ms => new Promise(ok => setTimeout(ok, ms));
async function json(url, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(r.status + ' ' + url);
      return await r.json();
    } catch (e) { if (i >= tries) throw e; await wait(3000 * i); }
  }
}

const [out = 'charts.json', previous] = process.argv.slice(2);
const old = previous ? await json(previous, 1).catch(() => null) : null;
const lists = {}, fresh = [];

for (const cc of CODES) {
  try {
    const { feed } = await json(`https://rss.marketingtools.apple.com/api/v2/${cc}/music/most-played/50/songs.json`);
    if (!feed.results.length) throw new Error('boş liste');
    const previews = {};
    try {
      const d = await json(`https://itunes.apple.com/lookup?country=${cc}&id=` + feed.results.map(s => s.id).join(','));
      for (const t of d.results) if (t.previewUrl) previews[t.trackId] = t.previewUrl;
    } catch (e) { console.warn(cc, 'önizleme yok:', e.message); }
    lists[cc] = { songs: feed.results.map(s => ({ id: s.id, n: s.name, a: s.artistName, i: s.artworkUrl100.replace('100x100', '300x300'), u: s.url, p: previews[s.id] })) };
    fresh.push(cc);
  } catch (e) {
    console.warn(cc, 'alınamadı, dünkü liste kalıyor:', e.message);
    if (old?.lists?.[cc]) lists[cc] = { songs: old.lists[cc].songs };
  }
  await wait(1500);                 // Apple'ın sınırına takılmamak için
}
if (!fresh.length) throw new Error('Hiçbir liste alınamadı; eski veri korunuyor.');

// Dünya listesi: her ülkenin 1.'si 50, 50.'si 1 puan verir.
const score = new Map();
for (const cc of Object.keys(lists)) lists[cc].songs.forEach((s, i) => {
  const key = (s.n + '|' + s.a).toLowerCase(), e = score.get(key) || { s, points: 0, n: 0 };
  e.points += 50 - i; e.n++; e.s = e.s.p ? e.s : s;
  score.set(key, e);
});
lists.world = { songs: [...score.values()].filter(e => e.n >= Math.min(3, Object.keys(lists).length)).sort((a, b) => b.points - a.points).slice(0, 50).map(e => e.s) };

for (const [cc, [id, name]] of Object.entries(SPOTIFY)) {
  try {
    const d = await json('https://open.spotify.com/oembed?url=https://open.spotify.com/playlist/' + id, 2);
    if (lists[cc] && d.title === 'Top 50 - ' + name) lists[cc].sp = id;
    else console.warn(cc, 'Spotify adı tutmadı:', d.title);
  } catch { if (lists[cc] && old?.lists?.[cc]?.sp === id) lists[cc].sp = id; }
}

await writeFile(out, JSON.stringify({ updated: new Date().toISOString(), countries: Object.keys(lists).length - 1, lists }));
console.log(`${fresh.length}/${CODES.length} ülke güncellendi, dünya listesinde ${lists.world.songs.length} şarkı.`);
