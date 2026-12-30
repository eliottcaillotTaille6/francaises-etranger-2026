// Turquie (KBSL) : retrouve le numéro FIBA LiveStats de chaque match.
//
// Le site de la fédération (tbf.org.tr) est protégé contre les robots : on ne le lit pas. L'éditeur y relève, sur la
// page d'un match, son numéro FIBA LiveStats (config/tbf-seeds.json). La fédération crée les feuilles d'une ou deux
// journées d'un coup, avec des numéros qui se suivent : on lit les feuilles voisines (FIBA LiveStats est public) et on
// ne garde un match que si l'équipe à domicile et l'équipe à l'extérieur sont celles d'un match du calendrier officiel
// (data/kbsl-schedule.json, export Excel de la fédération) — et le score aussi quand les deux sont connus.
// En aller-retour, chaque « domicile – extérieur » n'a lieu qu'une fois par saison : pas d'ambiguïté possible.
//
//   node scripts/tbf-ids.mjs        → data/tbf-ids.json { code du match : numéro FIBA LiveStats }
import fs from 'node:fs';
import { fetchJSON } from './lib/http.mjs';

const WINDOW = 60;
const LIVESTATS = 'https://fibalivestats.dcd.shared.geniussports.com/data';
const schedule = JSON.parse(fs.readFileSync('data/kbsl-schedule.json', 'utf8')).games;
const seedsFile = JSON.parse(fs.readFileSync('config/tbf-seeds.json', 'utf8'));
const seeds = seedsFile.seeds;
const aliases = Object.fromEntries(Object.entries(seedsFile.team_aliases ?? {}).filter(([k]) => !k.startsWith('_')));
const OUT = 'data/tbf-ids.json';
const { _ecartees = [], ...known } = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
// Feuilles d'une autre compétition entre les mêmes clubs (équipes réserves ou jeunes) : écartées pour toujours. On les
// reconnaît à ce qu'elles sont déjà jouées alors que le match du calendrier est encore à venir.
const discarded = new Set(_ecartees);
const seedIds = new Set(Object.values(seeds));
const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

export const norm = (s) => String(s ?? '').replace(/İ/g, 'I').replace(/ı/g, 'i').normalize('NFD')
  .replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const byTeams = new Map(schedule.map((g) => [`${norm(g.home)}|${norm(g.away)}`, g]));
const official = (name) => norm(aliases[name.trim()] ?? name);   // nom FIBA LiveStats → nom du calendrier

async function sheet(id) {
  try {
    return await fetchJSON(`${LIVESTATS}/${id}/data.json`, { ttl: 6 * 3600, retries: 1 });
  } catch {
    return null;   // feuille pas encore publiée (match à venir) ou numéro d'une autre compétition
  }
}

const found = { ...known };
const report = [];
// journée déjà complète (tous ses matchs reliés, ainsi que ceux de la journée suivante, souvent créés en même temps) :
// pas besoin de relire les feuilles voisines
const complete = (round) => [round, round + 1].every((r) => schedule.filter((g) => g.round === r).every((g) => found[g.code] || known[g.code]));
for (const [code, seed] of Object.entries(seeds)) {
  const g0 = schedule.find((g) => g.code === code);
  if (g0 && complete(g0.round) && known[code]) continue;
  for (let id = seed - WINDOW; id <= seed + WINDOW; id++) {
    if (Object.values(found).includes(id) || discarded.has(id)) continue;
    const d = await sheet(id);
    const t1 = d?.tm?.['1'], t2 = d?.tm?.['2'];
    if (!t1?.name || !t2?.name) continue;
    const g = byTeams.get(`${official(t1.name)}|${official(t2.name)}`);
    if (!g) continue;
    const s1 = Number(t1.score), s2 = Number(t2.score);
    if (g.date > tomorrow && s1 + s2 > 0 && !seedIds.has(id)) {
      report.push(`! ${g.code} J${g.round} ${g.home} – ${g.away} : feuille ${id} déjà jouée (${s1}-${s2}) avant le ${g.date}, autre compétition (écartée)`);
      discarded.add(id);
      continue;
    }
    if (g.home_score != null && (s1 !== g.home_score || s2 !== g.away_score)) {
      report.push(`! ${g.code} J${g.round} ${g.home} – ${g.away} : feuille ${id} ${s1}-${s2}, calendrier ${g.home_score}-${g.away_score} (écarté)`);
      continue;
    }
    if (found[g.code] && found[g.code] !== id) {
      report.push(`! ${g.code} : deux feuilles (${found[g.code]}, ${id}), la première est gardée`);
      continue;
    }
    found[g.code] = id;
  }
  if (g0 && found[code] !== seed) report.push(`! graine ${code} (${seed}) non confirmée par sa feuille`);
}

const sorted = Object.fromEntries(Object.entries(found).sort(([a], [b]) => a.localeCompare(b)));
fs.writeFileSync(OUT, JSON.stringify(discarded.size ? { ...sorted, _ecartees: [...discarded].sort() } : sorted, null, 1) + '\n');
const rounds = {};
for (const g of schedule) {
  rounds[g.round] ??= { total: 0, ids: 0 };
  rounds[g.round].total++;
  if (sorted[g.code]) rounds[g.round].ids++;
}
console.log(`${Object.keys(sorted).length} matchs reliés à leur feuille FIBA LiveStats`);
console.log(Object.entries(rounds).filter(([, r]) => r.ids).map(([n, r]) => `J${n} ${r.ids}/${r.total}`).join(' · '));
for (const r of report) console.log(r);
