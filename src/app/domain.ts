export interface Team {
  id: string;
  name: string;
  penalty: number;
}
export interface Match {
  id: string;
  home: string;
  away: string;
  homeGoals: number;
  awayGoals: number;
}
export interface Matchday {
  number: number;
  Giocata: boolean;
  matches: Match[];
}
export interface Season {
  id: string;
  label: string;
  startYear: number;
  source: 'demo' | 'fc' | 'football-data';
  teams: Team[];
  matchdays: Matchday[];
}
export interface Dataset {
  schemaVersion: 1;
  generatedAt: string;
  seasons: Season[];
}
export interface Override {
  seasonId: string;
  matchId: string;
  base: string;
  homeGoals: number;
  awayGoals: number;
}
export interface Simulation {
  id: string;
  name: string;
  overrides: Override[];
}
export interface SimulationFile {
  schemaVersion: 1;
  simulations: Simulation[];
}
export interface Standing {
  team: Team;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  points: number;
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Oggetto JSON non valido.');
  }
  return value as Record<string, unknown>;
}
function text(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 200) {
    throw new Error('Testo mancante o troppo lungo.');
  }
  return value;
}
function integer(value: unknown, min = 0, max = 10000): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error('Numero intero fuori intervallo.');
  }
  return value;
}
function list(value: unknown, max = 20000): unknown[] {
  if (!Array.isArray(value) || value.length > max) throw new Error('Lista JSON non valida.');
  return value;
}
function unique(ids: (string | number)[]): void {
  if (new Set(ids).size !== ids.length) throw new Error('Identificativi duplicati.');
}

export function parseDataset(value: unknown): Dataset {
  const root = object(value);
  if (root['schemaVersion'] !== 1) throw new Error('Versione archivio non supportata.');
  const generatedAt = text(root['generatedAt']);
  if (!Number.isFinite(Date.parse(generatedAt))) throw new Error('Data archivio non valida.');
  const seasons = list(root['seasons'], 200).map((entry): Season => {
    const s = object(entry);
    const source = s['source'];
    if (source !== 'demo' && source !== 'fc' && source !== 'football-data') {
      throw new Error('Fonte archivio sconosciuta.');
    }
    const teams = list(s['teams'], 100).map((entry): Team => {
      const t = object(entry);
      return {
        id: text(t['id']),
        name: text(t['name']),
        penalty: integer(t['penalty'], -100, 100),
      };
    });
    if (teams.length < 2) throw new Error('Servono almeno due squadre.');
    unique(teams.map((t) => t.id));
    const teamIds = new Set(teams.map((t) => t.id));
    const matchdays = list(s['matchdays'], 100).map((entry): Matchday => {
      const day = object(entry);
      if (typeof day['Giocata'] !== 'boolean') throw new Error('Giocata deve essere booleano.');
      const played = day['Giocata'];
      const matches = list(day['matches'], 100).map((entry): Match => {
        const m = object(entry);
        const home = text(m['home']);
        const away = text(m['away']);
        if (!teamIds.has(home) || !teamIds.has(away) || home === away) {
          throw new Error('Squadre della partita non valide.');
        }
        const homeGoals = integer(m['homeGoals'], -1, 99);
        const awayGoals = integer(m['awayGoals'], -1, 99);
        if (
          (homeGoals === -1) !== (awayGoals === -1) ||
          (!played && (homeGoals !== 0 || awayGoals !== 0))
        ) {
          throw new Error('Risultati incompatibili con Giocata: usare -1/-1 oppure 0-0.');
        }
        return { id: text(m['id']), home, away, homeGoals, awayGoals };
      });
      return { number: integer(day['number'], 1, 100), Giocata: played, matches };
    });
    unique(matchdays.map((d) => d.number));
    unique(matchdays.flatMap((d) => d.matches.map((m) => m.id)));
    return {
      id: text(s['id']),
      label: text(s['label']),
      startYear: integer(s['startYear'], 1900, 2200),
      source,
      teams,
      matchdays: matchdays.sort((a, b) => a.number - b.number),
    };
  });
  if (!seasons.length) throw new Error('Archivio senza stagioni.');
  unique(seasons.map((s) => s.id));
  return { schemaVersion: 1, generatedAt, seasons };
}

export function mergeDatasets(existing: Dataset | null, incoming: Dataset): Dataset {
  const validated = parseDataset(incoming);
  if (!existing) return validated;
  const current = parseDataset(existing);
  const seasons = new Map(current.seasons.map((season) => [season.id, season]));
  for (const season of validated.seasons) {
    const previous = seasons.get(season.id);
    if (
      previous &&
      (previous.source !== season.source || previous.startYear !== season.startYear)
    ) {
      throw new Error(`Identificativo stagione incompatibile: ${season.id}. Archivio invariato.`);
    }
    seasons.set(season.id, season);
  }
  return parseDataset({
    schemaVersion: 1,
    generatedAt:
      Date.parse(current.generatedAt) > Date.parse(validated.generatedAt)
        ? current.generatedAt
        : validated.generatedAt,
    seasons: [...seasons.values()],
  });
}

export function parseSimulations(value: unknown): SimulationFile {
  const root = object(value);
  if (root['schemaVersion'] !== 1) throw new Error('Versione simulazioni non supportata.');
  const simulations = list(root['simulations'], 100).map((entry): Simulation => {
    const s = object(entry);
    const overrides = list(s['overrides']).map((entry): Override => {
      const o = object(entry);
      return {
        seasonId: text(o['seasonId']),
        matchId: text(o['matchId']),
        base: text(o['base']),
        homeGoals: integer(o['homeGoals'], 0, 99),
        awayGoals: integer(o['awayGoals'], 0, 99),
      };
    });
    unique(overrides.map((o) => JSON.stringify([o.seasonId, o.matchId])));
    return { id: text(s['id']), name: text(s['name']), overrides };
  });
  unique(simulations.map((s) => s.id));
  return { schemaVersion: 1, simulations };
}

export function fingerprint(day: Matchday, match: Match): string {
  return JSON.stringify([day.Giocata, match.home, match.away, match.homeGoals, match.awayGoals]);
}
export function isOfficial(day: Matchday, match: Match): boolean {
  return day.Giocata && match.homeGoals >= 0 && match.awayGoals >= 0;
}
export function effectiveScore(
  day: Matchday,
  match: Match,
  override?: Override,
  variant = false,
): number[] | null {
  if (override && (variant || !isOfficial(day, match)))
    return [override.homeGoals, override.awayGoals];
  return isOfficial(day, match) ? [match.homeGoals, match.awayGoals] : null;
}
export function conflicts(dataset: Dataset, simulation: Simulation): Override[] {
  return simulation.overrides.filter((o) => {
    const season = dataset.seasons.find((s) => s.id === o.seasonId);
    const day = season?.matchdays.find((d) => d.matches.some((m) => m.id === o.matchId));
    const match = day?.matches.find((m) => m.id === o.matchId);
    return !day || !match || fingerprint(day, match) !== o.base;
  });
}
export function standings(
  season: Season,
  simulation?: Simulation,
  variant = false,
  through = 100,
): Standing[] {
  const rows = new Map(
    season.teams.map((team): [string, Standing] => [
      team.id,
      { team, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, points: -team.penalty },
    ]),
  );
  for (const day of season.matchdays.filter((d) => d.number <= through)) {
    for (const match of day.matches) {
      const override = simulation?.overrides.find(
        (o) => o.seasonId === season.id && o.matchId === match.id,
      );
      const score = effectiveScore(day, match, override, variant);
      if (!score) continue;
      const home = rows.get(match.home)!;
      const away = rows.get(match.away)!;
      home.played++;
      away.played++;
      home.gf += score[0];
      home.ga += score[1];
      away.gf += score[1];
      away.ga += score[0];
      if (score[0] === score[1]) {
        home.drawn++;
        away.drawn++;
        home.points++;
        away.points++;
      } else {
        const winner = score[0] > score[1] ? home : away;
        const loser = score[0] > score[1] ? away : home;
        winner.won++;
        winner.points += 3;
        loser.lost++;
      }
    }
  }
  return [...rows.values()].sort(
    (a, b) =>
      b.points - a.points ||
      b.gf - b.ga - (a.gf - a.ga) ||
      b.gf - a.gf ||
      a.team.name.localeCompare(b.team.name, 'it'),
  );
}
