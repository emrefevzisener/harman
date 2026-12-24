/* Harman · util.js — her dosyanın kullandığı küçük araçlar. */
'use strict';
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
const wait = ms => new Promise(ok => setTimeout(ok, ms));
const isHttps = u => /^https:\/\//i.test(u || '');
const lower = s => (s || '').toLocaleLowerCase('tr');
const isPhone = /Android|iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const today = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
const fail = text => Object.assign(new Error(text), { friendly: text });   // kullanıcıya gösterilecek hata

// Şarkı adlarını karşılaştırmak için sadeleştirir: "Umrumdışı (Official Video)" → "umrumdisi"
const norm = s => lower(s).replace(/ı/g, 'i').normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/[([].*?[)\]]/g, ' ').replace(/\b(feat|ft)\b.*$/, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const firstArtist = a => norm((a || '').split(/,|&| x | feat| ft/i)[0]);

async function getJSON(url, ms = 12000, options = {}) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), ms);
  try {
    const r = await fetch(url, { ...options, signal: stop.signal });
    if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
    return await r.json();
  } finally { clearTimeout(t); }
}
// İşleri en fazla n tanesi aynı anda olacak şekilde yürütür.
async function pool(list, n, job) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; out[k] = await job(list[k], k); } }));
  return out;
}

// localStorage: gizli pencerede ya da dolu bellekte hata verebilir, uygulama yine de çalışmalı.
const store = {
  get(k, def) { try { const v = JSON.parse(localStorage.getItem('harman.' + k)); return v == null ? def : v; } catch { return def; } },
  set(k, v) { try { v == null ? localStorage.removeItem('harman.' + k) : localStorage.setItem('harman.' + k, JSON.stringify(v)); return true; } catch { return false; } }
};
// Sonucu gün boyunca saklar; ertesi gün yeniler. Ağ yoksa eskisini verir.
async function daily(key, job) {
  const old = store.get('c.' + key);
  if (old && old.day === today()) return old.data;
  try {
    const data = await job();
    if (!(Array.isArray(data) && !data.length)) store.set('c.' + key, { day: today(), data });
    return data;
  } catch (e) { if (old) return old.data; throw e; }
}
// Tarihe bağlı karıştırma: öneriler gün içinde sabit, her gün farklı.
function shuffleDaily(list, salt) {
  let s = 7;
  for (const c of today() + salt) s = (s * 31 + c.charCodeAt(0)) >>> 0;
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { s = (s * 1664525 + 1013904223) >>> 0; const j = s % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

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
