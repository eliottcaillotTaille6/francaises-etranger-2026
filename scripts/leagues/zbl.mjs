// Tchéquie — Chance ŽBL. Calendrier : zbl.basketball/zapasy?k=<journée> (robots.txt : 100 requêtes / 15 min,
// d'où 10 s entre deux pages, voir lib/http.mjs). Chaque ligne donne la date, les équipes, le score, le lien FIBA
// LiveStats (CBFFE) et le lecteur tvcom.cz du match. Vidéo : l'API publique du lecteur tvcom (celle que la page du
// lecteur appelle) donne le flux du match, en accès libre une fois diffusé (« archive »).
import { fetchText, fetchJSON } from '../lib/http.mjs';
import * as ytapi from '../lib/ytapi.mjs';
import { sheetUrl, norm } from '../lib/genius.mjs';

export const code = 'CZE';
export const name = 'Chance ŽBL';
const ROUNDS = 18;
const SITE = 'https://zbl.basketball';

const decode = (s) => String(s ?? '').replace(/&amp;/g, '&').replace(/&#039;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

// heure de Prague → instant UTC
function pragueToUtc(y, m, d, hh, mm) {
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const [h2, m2] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(new Date(guess)).split(':').map(Number);
  const off = ((h2 * 60 + m2) - (hh * 60 + mm) + 1440) % 1440;
  return new Date(guess - (off > 720 ? off - 1440 : off) * 60000).toISOString();
}

function parseRound(html, round) {
  const out = [];
  for (const row of html.split('<tr>').slice(1)) {
    const id = /href="\/zapas\/(\d+)/.exec(row)?.[1];
    const dt = /data-sort="(\d{4})-(\d{2})-(\d{2})-(\d{2})-(\d{2})"/.exec(row);
    if (!id || !dt) continue;
    const teams = [...row.matchAll(/<div class="text-nowrap[^"]*">([^<]+)<\/div>/g)].map((m) => decode(m[1]));
    if (teams.length < 2) continue;
    const sc = /<a href="\/zapas\/\d+#tab-pane-one"[^>]*>\s*<div class="font-weight-bold">\s*(\d+)\s*<\/div>\s*(\d+)\s*<\/a>/.exec(row);
    const [y, mo, d, hh, mi] = dt.slice(1).map(Number);
    const genius = /fibalivestats\.com\/webcast\/CBFFE\/(\d+)/.exec(row)?.[1] ?? null;
    out.push({
      id: `CZE-${id}`,
      league: code,
      round,
      date: `${dt[1]}-${dt[2]}-${dt[3]}`,
      tipoff_utc: pragueToUtc(y, mo, d, hh, mi),
      home: { name: teams[0], score: sc ? Number(sc[1]) : null },
      away: { name: teams[1], score: sc ? Number(sc[2]) : null },
      played: !!sc,
      genius_id: genius ? Number(genius) : null,
      genius_code: 'CBFFE',
      tvcom: /embed\.tvcom\.cz\/([0-9a-f-]{36})/.exec(row)?.[1] ?? null,
      links: { game: `${SITE}/zapas/${id}`, ...(genius ? { livestats: sheetUrl('CBFFE', genius) } : {}) },
    });
  }
  return out;
}

export async function games() {
  const all = [];
  for (let k = 1; k <= ROUNDS; k++) {
    const html = await fetchText(`${SITE}/zapasy?d_od=&d_do=&k=${k}`, { ttl: 600 });
    all.push(...parseRound(html, k));
  }
  if (all.length < ROUNDS * 4) throw new Error(`ŽBL : seulement ${all.length} matchs lus (format de zbl.basketball changé ?)`);
  return all;
}

/** Match complet sur tvcom.cz : flux du lecteur, une fois le match en archive. */
export async function video(g) {
  if (!g.tvcom) return null;
  const d = await fetchJSON(`https://hybrid.tvcom.cz/Api3/embed/${g.tvcom}`, { ttl: 6 * 3600, headers: { Origin: 'http://embed.tvcom.cz' } });
  const stream = JSON.stringify(d.stream ?? '').match(/https:[^"]+?playlist\.m3u8/)?.[0]?.replace(/\\\//g, '/');
  if (d.state !== 'archive' || !d.playable || d.restricted || !stream) return null;
  return { url: stream, kind: 'full', title: d.title, page: `http://embed.tvcom.cz/${g.tvcom}/`, channel: 'tvcom.cz' };
}

// Résumé publié par le club de la Française quand tvcom.cz n'a pas diffusé le match (Žabiny Brno – USK Praha du
// 29/11/2026 : « notBroadcast »). Jamais celui du club adverse : il ne montre presque pas les paniers de la Française.
// Chaînes vérifiées le 29/11/2026 : SBŠ Ostrava publie « Review: SBŠ Ostrava vs. <adversaire> » après chaque match ;
// ZVVZ USK Praha (@zvvzuskpraha4497) ne publie pas de résumés de match.
const CLUB_CHANNELS = {
  'SBŠ Ostrava': { channel: '@sbsostrava1999', id: 'UCSTOgxVzCaMfXJoOOYs78Ow', title: /^Review:/i },
};
const UA = { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'en-US,en;q=0.8', Cookie: 'CONSENT=YES+1; SOCS=CAI' };
const GENERIC = new Set(['BASKETBALL', 'BASKET', 'ZVVZ', 'SBS', 'CHANCE', 'REVIEW', 'ZENY']);
const words = (s) => norm(s).split(' ').filter((w) => w.length >= 3 && !GENERIC.has(w));
const mentions = (title, team) => { const t = new Set(words(title)); const w = words(team); return w.length > 0 && w.some((x) => t.has(x)); };

// « 2 days ago », « 1h ago » → âge en jours (intervalle, YouTube arrondit)
function ageDays(text) {
  const m = /(\d+)\s*(mo|months?|y|yrs?|years?|w|wks?|weeks?|d|days?|h|hrs?|hours?|min|minutes?)\s+ago/i.exec(text ?? '');
  if (!m) return null;
  const u = m[2].toLowerCase();
  const per = /^mo/.test(u) ? 30 : /^y/.test(u) ? 365 : /^w/.test(u) ? 7 : /^d/.test(u) ? 1 : /^h/.test(u) ? 1 / 24 : 1 / 1440;
  return { min: Number(m[1]) * per, max: (Number(m[1]) + 1) * per };
}

export async function channelVideos(channel) {
  const html = await fetchText(`https://www.youtube.com/${channel}/videos`, { ttl: 300, headers: UA });
  const m = /var ytInitialData = (\{.*?\});<\/script>/s.exec(html);
  if (!m) return [];
  const out = [];
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    const l = o.lockupViewModel;
    if (l?.contentId) {
      const md = l.metadata?.lockupMetadataViewModel;
      const ago = JSON.stringify(md?.metadata ?? {}).match(/"content":"([^"]*ago)"/)?.[1];
      out.push({ id: l.contentId, title: md?.title?.content ?? '', age: ageDays(ago) });
    }
    const v = o.videoRenderer;
    if (v?.videoId) out.push({ id: v.videoId, title: (v.title?.runs ?? []).map((r) => r.text).join(''), age: ageDays(v.publishedTimeText?.simpleText) });
    Object.values(o).forEach(walk);
  };
  walk(JSON.parse(m[1]));
  return out;
}

/** Résumé du match sur la chaîne YouTube du club d'une Française (seulement si tvcom n'a pas le match). */
export async function highlights(g) {
  const clubs = [...new Set(Object.values(g.lines ?? {}).map((l) => l.team))].filter((t) => CLUB_CHANNELS[t]);
  const since = (Date.now() - Date.parse(`${g.date}T12:00:00Z`)) / 86400000;
  for (const club of clubs) {
    const { channel, id, title } = CLUB_CHANNELS[club];
    const opponent = club === g.home.name ? g.away.name : g.home.name;
    const vids = ytapi.hasApi() && id   // API YouTube : vidéos du club des 10 derniers jours
      ? (await ytapi.channelVideos(id, `${new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10)}T00:00:00Z`))
        .map((v) => ({ ...v, age: { min: v.age_days, max: v.age_days } }))
      : await channelVideos(channel);
    const hit = vids.find((v) => title.test(v.title) && mentions(v.title, opponent)
      && v.age && v.age.max >= since - 1 && v.age.min <= since + 3);
    if (hit) return { url: `https://www.youtube.com/watch?v=${hit.id}`, kind: 'highlights', title: hit.title, channel: `${club} (YouTube)` };
  }
  return null;
}
