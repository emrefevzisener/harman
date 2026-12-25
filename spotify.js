/* Harman · spotify.js — Spotify Premium bağlantısı (resmî Web API, PKCE girişi).
   Telefonda: müziği telefondaki Spotify uygulaması çalar, Harman uzaktan kumandadır; ekran kapansa da sürer.
   Bilgisayarda: Spotify'ın resmî oynatıcısı (Web Playback SDK) Harman'ın içinde çalar.
   Şifre hiçbir zaman Harman'a gelmez; giriş Spotify'ın kendi sayfasında yapılır. */
'use strict';
const spotify = {
  auth: store.get('sp'),          // { id, access, refresh, exp }
  device: null, sdk: null, uris: store.get('spUris', {}),

  get id() { return store.get('spId', '') || (window.HARMAN_AYAR || {}).spotifyClientId || ''; },
  get on() { return !!(this.auth && this.auth.refresh); },
  get redirect() { return location.origin + location.pathname.replace(/index\.html$/, ''); },

  async login(id) {
    const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const verifier = b64(crypto.getRandomValues(new Uint8Array(48))), state = b64(crypto.getRandomValues(new Uint8Array(12)));
    store.set('spId', id);
    store.set('spWait', { id, verifier, state });
    location.assign('https://accounts.spotify.com/authorize?' + new URLSearchParams({
      client_id: id, response_type: 'code', redirect_uri: this.redirect, state, code_challenge_method: 'S256',
      code_challenge: b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))),
      scope: 'streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state user-top-read playlist-read-private playlist-read-collaborative' }));
  },
  // Spotify'dan dönüş: ?code=…&state=…
  async finish(params) {
    const w = store.get('spWait');
    store.set('spWait', null);
    if (!w || params.get('state') !== w.state) throw fail('Spotify girişi tamamlanmadı. Yeniden bağlanmayı dene.');
    if (params.get('error')) throw fail('Spotify girişine izin verilmedi.');
    await this.grant({ grant_type: 'authorization_code', code: params.get('code'), redirect_uri: this.redirect, client_id: w.id, code_verifier: w.verifier });
  },
  async grant(body) {
    const r = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', body: new URLSearchParams(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (d.error === 'invalid_grant' && body.grant_type === 'refresh_token') this.logout();
      throw fail(d.error === 'invalid_grant' ? 'Spotify oturumun kapanmış. Ayarlar’dan yeniden bağlan.' : 'Spotify bağlantıyı kabul etmedi. Client ID’yi ve Redirect URI’yi kontrol et.');
    }
    this.auth = { id: body.client_id, access: d.access_token, refresh: d.refresh_token || (this.auth && this.auth.refresh), exp: Date.now() + (d.expires_in - 60) * 1000 };
    store.set('sp', this.auth);
  },
  logout() { this.auth = null; store.set('sp', null); if (this.sdk) { this.sdk.disconnect(); this.sdk = null; } this.device = null; },
  async token() {
    if (Date.now() > this.auth.exp) await (this.renewing ||= this.grant({ grant_type: 'refresh_token', refresh_token: this.auth.refresh, client_id: this.auth.id }).finally(() => { this.renewing = null; }));
    return this.auth.access;
  },
  async api(method, path, body, again) {
    const r = await fetch('https://api.spotify.com/v1' + path, { method, headers: { Authorization: 'Bearer ' + await this.token(), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    if (r.status === 401 && !again) { this.auth.exp = 0; return this.api(method, path, body, true); }
    if (r.status === 429 && !again) { await wait(Math.min(+r.headers.get('Retry-After') || 2, 8) * 1000); return this.api(method, path, body, true); }
    const text = await r.text();
    let d = null;
    try { d = text ? JSON.parse(text) : null; } catch { /* bazı komutlar JSON döndürmez */ }
    if (r.ok) return d;
    const e = d && d.error || {};
    if (e.reason === 'PREMIUM_REQUIRED') throw fail('Spotify bu özelliği yalnızca Premium üyelere açıyor.');
    if (r.status === 403) throw fail('Spotify izin vermedi. Geliştirici sayfasındaki uygulamana bu hesabın ekli olduğunu ve Premium üyeliğini kontrol et.');
    throw Object.assign(new Error(e.message || 'Spotify ' + r.status), { status: r.status, reason: e.reason });
  },

  track: t => ({ type: 'spotify', kind: 'track', ref: 'track/' + t.id, title: t.name, sub: t.artists.map(a => a.name).join(', '),
    img: t.album && t.album.images && t.album.images[0] && t.album.images[0].url, url: 'https://open.spotify.com/track/' + t.id }),
  async search(q) { return (await this.api('GET', '/search?' + new URLSearchParams({ type: 'track', limit: 10, q }))).tracks.items.filter(Boolean).map(this.track); },
  async top() { return (await this.api('GET', '/me/top/tracks?limit=20&time_range=short_term')).items.map(this.track); },
  async lists() {
    return (await this.api('GET', '/me/playlists?limit=30')).items.filter(Boolean).map(p => ({ type: 'spotify', kind: 'playlist', ref: 'playlist/' + p.id, title: p.name,
      sub: p.owner && p.owner.display_name, img: p.images && p.images[0] && p.images[0].url, url: 'https://open.spotify.com/playlist/' + p.id }));
  },
  // Öğenin Spotify kimliği; listedeki şarkılar ad ve sanatçıyla aranır.
  async uri(it) {
    if (it.type === 'spotify') return 'spotify:' + it.ref.replace('/', ':');
    const key = songKey(it);
    if (this.uris[key]) return this.uris[key];
    let got = await this.search(`${it.title} ${it.sub}`);
    let hit = got.find(t => sameSong(it, t.title, t.sub));
    if (!hit) { got = await this.search(`${norm(it.title)} ${firstArtist(it.sub)}`); hit = got.find(t => sameSong(it, t.title, t.sub)); }
    if (!hit) return null;
    this.uris[key] = 'spotify:track:' + hit.ref.split('/')[1];
    store.set('spUris', this.uris);
    return this.uris[key];
  },

  loadSDK() {
    return this.ready ||= new Promise((ok, no) => {
      const t = setTimeout(() => { this.ready = null; no(new Error('SDK')); }, 12000);
      window.onSpotifyWebPlaybackSDKReady = () => {
        const p = new Spotify.Player({ name: 'Harman', volume: 0.8, getOAuthToken: cb => this.token().then(cb) });
        p.addListener('ready', e => { clearTimeout(t); this.sdk = p; ok(e.device_id); });
        for (const ev of ['initialization_error', 'authentication_error', 'account_error']) p.addListener(ev, () => { clearTimeout(t); this.ready = null; no(new Error(ev)); });
        p.addListener('player_state_changed', () => player.mode === 'sp' && spWatch(true));
        if (p.activateElement) p.activateElement();
        p.connect();
      };
      document.head.append(h('script', { src: 'https://sdk.scdn.co/spotify-player.js', onerror: () => { clearTimeout(t); this.ready = null; no(new Error('SDK')); } }));
    });
  },
  async pickDevice() {
    if (!isPhone) { try { return { id: await this.loadSDK(), name: 'Bu bilgisayar' }; } catch { /* oynatıcı açılmazsa açık bir Spotify uygulaması aranır */ } }
    const all = (await this.api('GET', '/me/player/devices')).devices.filter(d => d.id && !d.is_restricted && d.name !== 'Harman');
    return all.find(d => isPhone && d.type === 'Smartphone') || all.find(d => d.is_active) || all[0] || null;
  }
};
