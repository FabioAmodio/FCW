import { readFile, rename, writeFile, unlink } from 'node:fs/promises';
import { setTimeout } from 'node:timers/promises';
import { parseDataset } from '../src/app/domain.ts';
import { normalizeSeason, mergeSeason } from './football-data.mjs';

const root = new URL('../', import.meta.url);
if (
  process.env.ENABLE_DATA_UPDATES !== 'true' ||
  process.env.DATA_REDISTRIBUTION_APPROVED !== 'true'
) {
  throw new Error(
    'Aggiornamento disabilitato: servono abilitazione e autorizzazione alla redistribuzione.',
  );
}
const token = process.env.FOOTBALL_DATA_TOKEN;
if (!token) throw new Error('GitHub Actions secret FOOTBALL_DATA_TOKEN non configurato.');
const config = JSON.parse(await readFile(new URL('config/data-sources.json', root), 'utf8'));
if (
  config.competition !== 'SA' ||
  !Array.isArray(config.apiSeasons) ||
  !config.apiSeasons.length ||
  config.apiSeasons.length > 20 ||
  config.apiSeasons.some((y) => !Number.isInteger(y) || y < 1900 || y > 2200) ||
  new Set(config.apiSeasons).size !== config.apiSeasons.length
) {
  throw new Error('Configurare solo stagioni Serie A realmente accessibili (massimo 20).');
}
const path = new URL('public/data/history.json', root);
const data = parseDataset(JSON.parse(await readFile(path, 'utf8')));
if (data.seasons.some((s) => s.source === 'fc'))
  throw new Error('Archivio FC privato non pubblicabile.');
const before = JSON.stringify(data.seasons);
for (const [index, year] of config.apiSeasons.entries()) {
  if (index) await setTimeout(7000);
  let response;
  try {
    response = await fetch(
      `https://api.football-data.org/v4/competitions/SA/matches?season=${year}`,
      {
        headers: { 'X-Auth-Token': token },
        signal: AbortSignal.timeout(30000),
      },
    );
  } catch {
    throw new Error(`API non raggiungibile per ${year}; archivio invariato.`);
  }
  // Never log response bodies, request headers or provider errors.
  if (!response.ok)
    throw new Error(
      `API HTTP ${response.status} per ${year}; verificare piano/accesso. Archivio invariato.`,
    );
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error('JSON API non valido; archivio invariato.');
  }
  const season = normalizeSeason(payload, year);
  const indexExisting = data.seasons.findIndex((s) => s.id === season.id);
  const merged = mergeSeason(indexExisting < 0 ? undefined : data.seasons[indexExisting], season);
  if (indexExisting < 0) data.seasons.push(merged);
  else data.seasons[indexExisting] = merged;
}
if (before !== JSON.stringify(data.seasons)) {
  data.generatedAt = new Date().toISOString();
  parseDataset(data);
  const temporary = new URL('public/data/history.json.tmp', root);
  try {
    await writeFile(temporary, `${JSON.stringify(data, null, 2)}\n`);
    await rename(temporary, path);
  } finally {
    await unlink(temporary).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
  console.log('Archivio aggiornato e validato. Nessuna simulazione modificata.');
} else console.log('Nessuna variazione: archivio invariato.');
