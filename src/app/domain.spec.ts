import {
  conflicts,
  fingerprint,
  mergeDatasets,
  parseDataset,
  parseSimulations,
  standings,
  type Simulation,
} from './domain';

function data() {
  return parseDataset({
    schemaVersion: 1,
    generatedAt: '2026-11-30T00:00:00Z',
    seasons: [
      {
        id: 's',
        label: 'Test',
        startYear: 2026,
        source: 'demo',
        teams: [
          { id: 'a', name: 'A', penalty: 0 },
          { id: 'b', name: 'B', penalty: 0 },
        ],
        matchdays: [
          {
            number: 1,
            Giocata: true,
            matches: [{ id: 'played', home: 'a', away: 'b', homeGoals: 0, awayGoals: 0 }],
          },
          {
            number: 2,
            Giocata: true,
            matches: [{ id: 'pending', home: 'b', away: 'a', homeGoals: -1, awayGoals: -1 }],
          },
          {
            number: 3,
            Giocata: false,
            matches: [{ id: 'future', home: 'a', away: 'b', homeGoals: 0, awayGoals: 0 }],
          },
        ],
      },
    ],
  });
}
describe('Standings and versioned data', () => {
  it('merges sources and missing historical seasons without mutating either archive', () => {
    const local = data();
    local.seasons[0].id = 'fc-2627';
    local.seasons[0].source = 'fc';
    const older = structuredClone(local.seasons[0]);
    older.id = 'fc-2526';
    older.startYear = 2025;
    local.seasons.push(older);
    const api = data();
    api.seasons[0].id = 'fd-SA-2026';
    api.seasons[0].source = 'football-data';
    const before = JSON.stringify([local, api]);
    const combined = mergeDatasets(local, api);
    expect(combined.seasons.map((s) => s.id)).toEqual(['fc-2627', 'fc-2526', 'fd-SA-2026']);
    expect(mergeDatasets(api, local).seasons).toHaveLength(3);
    expect(JSON.stringify([local, api])).toBe(before);
    const updated = structuredClone(api);
    updated.seasons[0].matchdays[0].matches[0].homeGoals = 3;
    const refreshed = mergeDatasets(combined, updated);
    expect(refreshed.seasons).toHaveLength(3);
    expect(
      refreshed.seasons.find((s) => s.id === 'fd-SA-2026')?.matchdays[0].matches[0].homeGoals,
    ).toBe(3);
    expect(refreshed.seasons.find((s) => s.id === 'fc-2627')).toEqual(local.seasons[0]);
    expect(parseDataset(JSON.parse(JSON.stringify(refreshed)))).toEqual(refreshed);
  });
  it('rejects source or year collisions for the same identity instead of overwriting history', () => {
    const local = data();
    const incoming = data();
    incoming.seasons[0].source = 'football-data';
    expect(() => mergeDatasets(local, incoming)).toThrow('incompatibile');
    incoming.seasons[0].source = 'demo';
    incoming.seasons[0].startYear = 2025;
    expect(() => mergeDatasets(local, incoming)).toThrow('incompatibile');
    expect(local.seasons[0].startYear).toBe(2026);
  });
  it('counts a genuine 0-0 but neither -1/-1 nor future 0-0 placeholders', () => {
    const rows = standings(data().seasons[0]);
    expect(rows.map((r) => [r.played, r.points, r.drawn])).toEqual([
      [1, 1, 1],
      [1, 1, 1],
    ]);
  });
  it('simulates an unstarted match without mutating the official dataset', () => {
    const dataset = data();
    const season = dataset.seasons[0];
    const original = JSON.stringify(dataset);
    const sim: Simulation = {
      id: 'sim',
      name: 'Test',
      overrides: [
        {
          seasonId: 's',
          matchId: 'future',
          base: fingerprint(season.matchdays[2], season.matchdays[2].matches[0]),
          homeGoals: 2,
          awayGoals: 0,
        },
      ],
    };
    expect(standings(season, sim)[0].points).toBe(4);
    expect(JSON.stringify(dataset)).toBe(original);
  });
  it('flags a removed match as conflict and keeps it in simulation export', () => {
    const dataset = data();
    const sim: Simulation = {
      id: 'sim',
      name: 'Test',
      overrides: [{ seasonId: 's', matchId: 'deleted', base: 'old', homeGoals: 1, awayGoals: 0 }],
    };
    expect(conflicts(dataset, sim)).toHaveLength(1);
    expect(
      parseSimulations({ schemaVersion: 1, simulations: [sim] }).simulations[0].overrides,
    ).toHaveLength(1);
  });
  it('rejects asymmetric sentinel scores and duplicate identities', () => {
    const dataset = data();
    dataset.seasons[0].matchdays[1].matches[0].homeGoals = 0;
    expect(() => parseDataset(dataset)).toThrow('incompatibili');
    const duplicate = data();
    duplicate.seasons.push(duplicate.seasons[0]);
    expect(() => parseDataset(duplicate)).toThrow('duplicati');
  });
  it('orders equal-point teams by goal difference and applies penalties', () => {
    const season = data().seasons[0];
    season.matchdays[0].matches[0].homeGoals = 2;
    season.teams[0].penalty = 3;
    const rows = standings(season);
    expect(rows[0].team.id).toBe('a');
    expect(rows[0].points).toBe(0);
    expect(rows[0].gf - rows[0].ga).toBe(2);
  });
});
