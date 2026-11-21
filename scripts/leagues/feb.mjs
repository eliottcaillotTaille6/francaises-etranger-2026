// Espagne — Liga Femenina Endesa. Source : baloncestoenvivo.feb.es (fédération espagnole), lisible par les programmes
// (robots.txt : seuls des robots nommés sont exclus) ; 2 s entre deux pages.
// - Calendrier : calendario.aspx?g=4&t=2026 (30 journées, lien vers la page de chaque match).
// - Box score : page Partido.aspx?p=<id> (tableaux par équipe, une cellule par stat).
// Vidéo : en 2026-27, toute la Liga Femenina Endesa est diffusée par Movistar Plus+ (payant) ; la chaîne YouTube de
// la fédération ne diffuse plus les matchs : ni vidéo ni Clipper pour l'Espagne. Le play-by-play n'est publié que par
// une interface interne de la FEB, qui n'est pas utilisée.
import { fetchText } from '../lib/http.mjs';
import { norm } from '../lib/genius.mjs';

export const code = 'ESP';
export const name = 'Liga Femenina Endesa';
const BASE = 'https://baloncestoenvivo.feb.es';
const CAL = `${BASE}/calendario.aspx?g=4&t=2026&nm=lfendesa`;

const decode = (s) => String(s ?? '').replace(/&amp;/g, '&').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

// heure de Madrid → instant UTC
function madridToUtc(y, m, d, hh, mm) {
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const [h2, m2] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(new Date(guess)).split(':').map(Number);
  const off = ((h2 * 60 + m2) - (hh * 60 + mm) + 1440) % 1440;
  return new Date(guess - (off > 720 ? off - 1440 : off) * 60000).toISOString();
}

export async function games() {
  const html = await fetchText(CAL, { ttl: 3 * 3600 });
  const out = [];
  for (const block of html.split('<h1 class="titulo-modulo">').slice(1)) {
    const hd = /Jornada\s+(\d+)\s+(\d{2})\/(\d{2})\/(\d{4})/.exec(block);
    if (!hd) continue;
    const round = Number(hd[1]);
    for (const row of block.split('<td class="equipo local">').slice(1)) {
      const home = /Equipo\.aspx\?i=\d+">([^<]+)</.exec(row)?.[1];
      const res = /Partido\.aspx\?p=(\d+)'?"?>\s*([^<]*)</.exec(row);
      const away = /equipo visitante[\s\S]*?Equipo\.aspx\?i=\d+">([^<]+)</.exec(row)?.[1];
      if (!home || !away || !res) continue;
      const sc = /^(\d+)\s*-\s*(\d+)$/.exec(res[2].trim());
      out.push({
        id: `ESP-${res[1]}`,
        league: code,
        round,
        date: `${hd[4]}-${hd[3]}-${hd[2]}`,           // date de la journée (le jour exact vient de la page du match)
        tipoff_utc: madridToUtc(Number(hd[4]), Number(hd[3]), Number(hd[2]), 12, 0),
        time_unknown: true,
        home: { name: decode(home), score: sc ? Number(sc[1]) : null },
        away: { name: decode(away), score: sc ? Number(sc[2]) : null },
        played: !!sc,
        feb_id: res[1],
        links: { game: `${BASE}/Partido.aspx?p=${res[1]}` },
      });
    }
  }
  if (out.length < 200) throw new Error(`LF Endesa : seulement ${out.length} matchs lus (format du calendrier FEB changé ?)`);
  return out;
}

const cell = (row, cls) => decode((new RegExp(`<td class="${cls}">([\\s\\S]*?)</td>`).exec(row) ?? [])[1] ?? '').replace(/<[^>]+>/g, '').trim();
const made = (v) => { const m = /(\d+)\s*\/\s*(\d+)/.exec(v); return m ? [Number(m[1]), Number(m[2])] : [0, 0]; };
const minutes = (v) => { const m = /^(\d+):(\d{2})$/.exec(v); return m ? Math.round((Number(m[1]) + Number(m[2]) / 60) * 10) / 10 : 0; };

/**
 * Box score d'un match (page FEB). Renvoie { date, tipoff_utc, teams: [{ points, players: [{ name, number, starter, stats }] }] }
 * ou null si la page n'a pas encore de box score.
 */
export async function boxscore(g) {
  const html = await fetchText(g.links.game, { ttl: g.played ? 30 * 86400 : 0 });
  const dt = /(\d{2})\/(\d{2})\/(\d{4})\s*-\s*(\d{1,2}):(\d{2})/.exec(html.replace(/<[^>]+>/g, ' '));
  const tables = html.split('<table').filter((t) => t.includes('class="nombre jugador"'));
  if (tables.length < 2) return null;
  const teams = tables.slice(0, 2).map((t) => {
    const players = t.split('<tr>').slice(1).filter((r) => r.includes('<td class="nombre jugador"')).map((r) => {
      const [tpm, tpa] = made(cell(r, 'tiros tres'));
      const [fgm, fga] = made(cell(r, 'tiros campo'));
      const [ftm, fta] = made(cell(r, 'tiros libres'));
      const s = {
        min: minutes(cell(r, 'minutos')), pts: Number(cell(r, 'puntos')) || 0, fgm, fga, tpm, tpa, ftm, fta,
        oreb: Number(cell(r, 'rebotes ofensivos')) || 0, dreb: Number(cell(r, 'rebotes defensivos')) || 0,
        reb: Number(cell(r, 'rebotes total')) || 0, ast: Number(cell(r, 'asistencias')) || 0,
        stl: Number(cell(r, 'recuperaciones')) || 0, blk: Number(cell(r, 'tapones favor')) || 0,
        to: Number(cell(r, 'perdidas')) || 0, pf: Number(cell(r, 'faltas cometidas')) || 0,
      };
      return { name: cell(r, 'nombre jugador'), number: cell(r, 'dorsal'), starter: cell(r, 'inicial') === '*', stats: s };
    });
    return { points: players.reduce((a, p) => a + p.stats.pts, 0), players };
  });
  return {
    tipoff_utc: dt ? madridToUtc(Number(dt[3]), Number(dt[2]), Number(dt[1]), Number(dt[4]), Number(dt[5])) : null,
    date: dt ? `${dt[3]}-${dt[2]}-${dt[1]}` : null,
    teams,
  };
}

/** « BANKOLE, ORNELLA » (NOM, PRÉNOMS) ↔ joueuse suivie (même nom de famille, prénom qui commence par le sien). */
export function findPlayer(febName, roster) {
  const [fam, first = ''] = febName.split(',').map((x) => norm(x));
  return roster.find((p) => [p.name, ...(p.aliases ?? [])].some((n) => {
    const w = norm(n).split(' ');
    return fam === w.slice(1).join(' ') && first.split(' ')[0] === w[0];
  })) ?? null;
}
