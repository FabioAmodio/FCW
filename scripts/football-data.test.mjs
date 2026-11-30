import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeSeason, mergeSeason } from './football-data.mjs';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

function payload() {
  const match = (id, matchday, status, home, away) => ({
    id,
    matchday,
    status,
    stage: 'REGULAR_SEASON',
    season: { startDate: '2026-08-01' },
    homeTeam: { id: 1, name: 'A' },
    awayTeam: { id: 2, name: 'B' },
    score: { fullTime: { home, away } },
  });
  return {
    competition: { code: 'SA' },
    matches: [
      match(1, 1, 'FINISHED', 0, 0),
      match(2, 1, 'POSTPONED', null, null),
      match(3, 2, 'SCHEDULED', null, null),
    ],
  };
}
test('normalizes started/postponed and unstarted rounds without inventing results', () => {
  const s = normalizeSeason(payload(), 2026);
  assert.equal(s.matchdays[0].Giocata, true);
  assert.equal(s.matchdays[0].matches[1].homeGoals, -1);
  assert.equal(s.matchdays[1].Giocata, false);
  assert.equal(s.matchdays[1].matches[0].homeGoals, 0);
});
test('rejects missing historical access, invalid finished scores and wrong seasons', () => {
  assert.throws(() => normalizeSeason({ competition: { code: 'SA' }, matches: [] }, 2026));
  const p = payload();
  p.matches[0].score.fullTime.home = null;
  assert.throws(() => normalizeSeason(p, 2026));
  p.matches[0].score.fullTime.home = -1;
  assert.throws(() => normalizeSeason(p, 2026));
  assert.throws(() => normalizeSeason(payload(), 2025));
});
test('disabled updater makes no API call and leaves the versioned archive byte-for-byte unchanged', () => {
  const file = new URL('../public/data/history.json', import.meta.url);
  const before = readFileSync(file, 'utf8');
  const result = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('./update-data.mjs', import.meta.url))],
    {
      env: {
        ...process.env,
        ENABLE_DATA_UPDATES: 'false',
        DATA_REDISTRIBUTION_APPROVED: 'false',
        FOOTBALL_DATA_TOKEN: '',
      },
      encoding: 'utf8',
    },
  );
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Aggiornamento disabilitato/);
  assert.equal(readFileSync(file, 'utf8'), before);
});
test('allows corrections but rejects incomplete or regressed official data', () => {
  const original = normalizeSeason(payload(), 2026);
  const correction = payload();
  correction.matches[0].score.fullTime.home = 2;
  assert.equal(
    mergeSeason(original, normalizeSeason(correction, 2026)).matchdays[0].matches[0].homeGoals,
    2,
  );
  const incomplete = payload();
  incomplete.matches.shift();
  assert.throws(() => mergeSeason(original, normalizeSeason(incomplete, 2026)), /assente/);
  const regressed = payload();
  regressed.matches[0].status = 'SCHEDULED';
  assert.throws(() => mergeSeason(original, normalizeSeason(regressed, 2026)), /regredito/);
});
test('preserves curated penalties and never overwrites FC history', () => {
  const original = normalizeSeason(payload(), 2026);
  original.teams[0].penalty = 4;
  assert.equal(mergeSeason(original, normalizeSeason(payload(), 2026)).teams[0].penalty, 4);
  original.source = 'fc';
  assert.throws(
    () => mergeSeason(original, normalizeSeason(payload(), 2026)),
    /non sovrascrivibile/,
  );
});
