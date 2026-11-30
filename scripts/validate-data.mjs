import { readFile } from 'node:fs/promises';
import { parseDataset } from '../src/app/domain.ts';

const data = parseDataset(
  JSON.parse(await readFile(new URL('../public/data/history.json', import.meta.url), 'utf8')),
);
if (data.seasons.some((s) => s.source === 'fc')) {
  throw new Error(
    'Dati FC privati non ammessi negli asset pubblicabili. Usare import nel browser.',
  );
}
if (
  data.seasons.some((s) => s.source === 'football-data') &&
  process.env.DATA_REDISTRIBUTION_APPROVED !== 'true'
) {
  throw new Error(
    'Pubblicazione dati API bloccata: verificare autorizzazione alla redistribuzione.',
  );
}
console.log(`Archivio validato: ${data.seasons.length} stagioni.`);
