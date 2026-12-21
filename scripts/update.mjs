// Mise à jour : les Françaises de coupe d'Europe qui jouent à l'étranger, dans leur championnat national.
// Pour chaque championnat (scripts/leagues/*.mjs) : calendrier → matchs des clubs des joueuses → feuille FIBA
// LiveStats (box score, contrôlé avec le score officiel) → vidéo du match complet.
//
//   node scripts/update.mjs                 tous les championnats
//   node scripts/update.mjs --league CZE    un seul
import fs from 'node:fs';
import * as zbl from './leagues/zbl.mjs';
import * as kbsl from './leagues/kbsl.mjs';
import * as feb from './leagues/feb.mjs';
import * as lmkl from './leagues/lmkl.mjs';
import * as lbf from './leagues/lbf.mjs';
import { sheet, teamPoints, playerLines, norm } from './lib/genius.mjs';
import { execFileSync } from 'node:child_process';

const LEAGUES = [zbl, kbsl, feb, lmkl, lbf];
const OUT = 'data/games.json';
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const only = arg('--league');

// Turquie : d'abord relier les nouvelles feuilles FIBA LiveStats voisines des numéros connus (scripts/tbf-ids.mjs)
if (!only || only === 'TUR') {
  try {
    console.log(execFileSync(process.execPath, ['scripts/tbf-ids.mjs'], { encoding: 'utf8' }).trim().split('\n').slice(0, 2).join(' · '));
  } catch (e) {
    console.log(`Turquie : recherche des numéros de feuilles impossible (${e.message})`);
  }
}

const site = JSON.parse(fs.readFileSync('config/site.json', 'utf8'));
const players = JSON.parse(fs.readFileSync('data/players.json', 'utf8')).filter((p) => p.active !== false);
const store = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { games: [] };
const known = new Map(store.games.map((g) => [g.id, g]));
const errors = [];
const missing = [];

// club d'une joueuse ↔ équipe du calendrier (noms sans accents ; « SBS Ostrava » = « SBŠ Ostrava »)
const sameClub = (a, b) => {
  const wa = norm(a).split(' '), wb = new Set(norm(b).split(' '));
  return norm(a) === norm(b) || wa.filter((w) => w.length >= 3 && wb.has(w)).length >= Math.min(2, wa.length);
};

const out = only ? store.games.filter((g) => g.league !== only) : [];
for (const L of LEAGUES) {
  if (only && L.code !== only) continue;
  const roster = players.filter((p) => p.club_country === L.code);
  const clubs = [...new Set(roster.map((p) => p.club))];
  let list;
  try {
    list = await L.games();
  } catch (e) {
    errors.push(`${L.name} : calendrier illisible (${e.message}) — données précédentes gardées`);
    out.push(...store.games.filter((g) => g.league === L.code));
    continue;
  }
  let sheets = 0, videos = 0;
  for (const c of list) {
    const ours = clubs.filter((cl) => sameClub(cl, c.home.name) || sameClub(cl, c.away.name));
    if (!ours.length) continue;
    const prev = known.get(c.id);
    const g = { ...c, competition: L.code, lines: prev?.lines ?? {}, validated: prev?.validated ?? false, youtube: prev?.youtube ?? null, highlights: prev?.highlights ?? null };
    // feuille de match : seulement les matchs joués, une fois validés on n'y revient plus, sauf pour une joueuse
    // ajoutée en cours de saison (Julie Allemand, Fenerbahçe, 20/12/2026) : absente des lignes d'un match validé
    const newcomer = roster.some((p) => (sameClub(p.club, c.home.name) || sameClub(p.club, c.away.name)) && !prev?.lines?.[p.id]);
    const started = Date.parse(c.tipoff_utc) < Date.now() - 2 * 3600e3;
    if (c.genius_id && started && !(prev?.validated && !newcomer && prev.home.score === c.home.score && prev.away.score === c.away.score && c.home.score != null)) {
      const d = await sheet(c.genius_id, { final: c.played });
      sheets++;
      if (d?.tm?.['1']?.pl) {
        const p1 = teamPoints(d, '1'), p2 = teamPoints(d, '2');
        // score officiel : celui du calendrier ; à défaut (Turquie, calendrier exporté avant le match), celui de la
        // feuille une fois le match terminé (4e quart-temps ou prolongation, chrono à zéro)
        const over = Number(d.period) >= 4 && /^0?0:00/.test(String(d.clock ?? ''));
        if (c.home.score == null && over) {
          g.home = { ...g.home, score: Number(d.tm['1'].score) };
          g.away = { ...g.away, score: Number(d.tm['2'].score) };
          g.played = true;
        }
        const ok = g.home.score != null && p1 === g.home.score && p2 === g.away.score
          && Number(d.tm['1'].score) === g.home.score && Number(d.tm['2'].score) === g.away.score;
        if (ok) {
          g.lines = playerLines(d, roster);
          // joueuses du club absentes de la feuille (en Turquie, nombre d'étrangères limité par match)
          for (const p of roster) {
            if (g.lines[p.id]) continue;
            const side = sameClub(p.club, c.home.name) ? 'home' : sameClub(p.club, c.away.name) ? 'away' : null;
            if (side) g.lines[p.id] = { player_id: p.id, team: c[side].name, side, status: 'absent', stats: null };
          }
          g.validated = true;
        } else if (g.played) {
          missing.push(`- ${L.name} J${c.round} ${c.date} ${c.home.name} – ${c.away.name} (${g.home.score}-${g.away.score}) : feuille ${p1}-${p2}`);
        }
      }
    } else if (L.boxscore && g.played && !(prev?.validated && !newcomer && prev.home.score === c.home.score && prev.away.score === c.away.score)) {
      // championnat sans FIBA LiveStats (Espagne) : box score de la page du match, contrôlé avec le score officiel
      const bs = await L.boxscore(c);
      sheets++;
      if (bs && bs.teams[0].points === c.home.score && bs.teams[1].points === c.away.score) {
        if (bs.date) Object.assign(g, { date: bs.date, tipoff_utc: bs.tipoff_utc, time_unknown: false });
        g.lines = {};
        bs.teams.forEach((t, i) => {
          const side = i === 0 ? 'home' : 'away';
          for (const p of t.players) {
            const who = L.findPlayer(p.name, roster);
            if (!who) continue;
            const played = p.stats.min > 0 || p.stats.pts > 0 || p.stats.reb > 0 || p.stats.fga > 0 || p.stats.fta > 0;
            g.lines[who.id] = { player_id: who.id, team: c[side].name, side, jersey: p.number, starter: p.starter,
              status: played ? 'played' : 'dnp', stats: played ? p.stats : null };
          }
        });
        for (const p of roster) {
          if (g.lines[p.id]) continue;
          const side = sameClub(p.club, c.home.name) ? 'home' : sameClub(p.club, c.away.name) ? 'away' : null;
          if (side) g.lines[p.id] = { player_id: p.id, team: c[side].name, side, status: 'absent', stats: null };
        }
        g.validated = true;
      } else if (bs) {
        missing.push(`- ${L.name} J${c.round} ${c.home.name} – ${c.away.name} (${c.home.score}-${c.away.score}) : box score ${bs.teams[0].points}-${bs.teams[1].points}`);
      }
    } else if (g.played && !c.genius_id && !L.boxscore) {
      missing.push(`- ${L.name} J${c.round} ${c.date} ${c.home.name} – ${c.away.name} : pas encore de numéro de feuille FIBA LiveStats`);
    }
    // vidéo du match complet
    // matchs sans vidéo connus (config/site.json → no_video) : plus de recherche
    if (g.played && !g.youtube && L.video && !site.no_video?.[c.id]) {
      try {
        g.youtube = await L.video(g);
        if (g.youtube) videos++;
      } catch (e) {
        errors.push(`${L.name} vidéo ${c.home.name} – ${c.away.name} : ${e.message}`);
      }
    }
    // pas de match complet : résumé du club de la Française (Tchéquie, voir leagues/zbl.mjs)
    if (g.played && !g.youtube && !g.highlights && L.highlights) {
      try {
        g.highlights = await L.highlights(g);
      } catch (e) {
        errors.push(`${L.name} résumé ${c.home.name} – ${c.away.name} : ${e.message}`);
      }
    }
    out.push(g);
  }
  console.log(`${L.name} : ${out.filter((g) => g.league === L.code).length} matchs des clubs suivis · feuilles relues : ${sheets} · vidéos trouvées : ${videos}`);
}

out.sort((a, b) => a.tipoff_utc.localeCompare(b.tipoff_utc) || a.id.localeCompare(b.id));
fs.writeFileSync(OUT, JSON.stringify({ updated: new Date().toISOString(), season: '2026-27', games: out }, null, 1) + '\n');
fs.writeFileSync('data/missing-games.md', `# Matchs joués non publiés\n\nMis à jour le ${new Date().toISOString().slice(0, 10)}.\n\n`
  + (missing.length ? missing.join('\n') : 'Aucun.') + '\n');
const lines = out.flatMap((g) => Object.values(g.lines ?? {})).filter((l) => l.status === 'played').length;
console.log(`Total : ${out.length} matchs · ${out.filter((g) => g.validated).length} validés · ${lines} lignes de stats · non publiés : ${missing.length} · erreurs : ${errors.length}`);
for (const e of errors) console.log(`  ! ${e}`);
