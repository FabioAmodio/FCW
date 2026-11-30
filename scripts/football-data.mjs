import { parseDataset } from '../src/app/domain.ts';

function id(value) {
  if (!Number.isSafeInteger(value) || value < 1) throw new Error('Identificativo API non valido.');
  return String(value);
}
export function normalizeSeason(payload, year) {
  if (
    !payload ||
    payload.competition?.code !== 'SA' ||
    !Array.isArray(payload.matches) ||
    !payload.matches.length
  ) {
    throw new Error('Risposta Serie A vuota o non valida.');
  }
  const teams = new Map();
  const days = new Map();
  const statuses = new Set([
    'SCHEDULED',
    'TIMED',
    'IN_PLAY',
    'PAUSED',
    'FINISHED',
    'SUSPENDED',
    'POSTPONED',
    'CANCELLED',
  ]);
  for (const m of payload.matches) {
    if (
      m.season?.startDate?.slice(0, 4) !== String(year) ||
      !statuses.has(m.status) ||
      !Number.isInteger(m.matchday) ||
      m.matchday < 1 ||
      m.stage !== 'REGULAR_SEASON'
    ) {
      throw new Error('Stagione, giornata o stato API inatteso.');
    }
    for (const team of [m.homeTeam, m.awayTeam]) {
      const teamId = id(team?.id);
      if (typeof team.name !== 'string' || !team.name.trim())
        throw new Error('Squadra API incompleta.');
      teams.set(teamId, { id: teamId, name: team.name, penalty: 0 });
    }
    const day = days.get(m.matchday) ?? { number: m.matchday, Giocata: false, matches: [] };
    day.Giocata ||= ['IN_PLAY', 'PAUSED', 'FINISHED', 'SUSPENDED'].includes(m.status);
    if (
      m.status === 'FINISHED' &&
      [m.score?.fullTime?.home, m.score?.fullTime?.away].some(
        (score) => !Number.isInteger(score) || score < 0 || score > 99,
      )
    )
      throw new Error('Partita conclusa senza risultato valido.');
    day.matches.push({
      id: id(m.id),
      home: id(m.homeTeam.id),
      away: id(m.awayTeam.id),
      homeGoals: m.status === 'FINISHED' ? m.score?.fullTime?.home : -1,
      awayGoals: m.status === 'FINISHED' ? m.score?.fullTime?.away : -1,
    });
    days.set(m.matchday, day);
  }
  for (const day of days.values()) {
    if (!day.Giocata)
      for (const m of day.matches) {
        m.homeGoals = 0;
        m.awayGoals = 0;
      }
    day.matches.sort((a, b) => a.id.localeCompare(b.id));
  }
  return parseDataset({
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    seasons: [
      {
        id: `fd-SA-${year}`,
        label: `Serie A ${year}/${year + 1}`,
        startYear: year,
        source: 'football-data',
        teams: [...teams.values()].sort((a, b) => a.id.localeCompare(b.id)),
        matchdays: [...days.values()],
      },
    ],
  }).seasons[0];
}

export function mergeSeason(existing, next) {
  if (existing && existing.source !== 'football-data')
    throw new Error('Fonte locale non sovrascrivibile.');
  if (existing) {
    const incoming = new Map(
      next.matchdays.flatMap((d) => d.matches.map((m) => [m.id, { day: d, match: m }])),
    );
    for (const day of existing.matchdays)
      for (const match of day.matches) {
        const replacement = incoming.get(match.id);
        if (!replacement) throw new Error('Aggiornamento incompleto: partita esistente assente.');
        if (match.home !== replacement.match.home || match.away !== replacement.match.away) {
          throw new Error('Identità partita cambiata: verifica manuale richiesta.');
        }
        if (
          day.Giocata &&
          match.homeGoals >= 0 &&
          (!replacement.day.Giocata || replacement.match.homeGoals < 0)
        ) {
          throw new Error('Risultato ufficiale regredito: verifica manuale richiesta.');
        }
      }
    // Preserve explicitly curated penalties; match lists do not include sanctions.
    next = {
      ...next,
      teams: next.teams.map((team) => ({
        ...team,
        penalty: existing.teams.find((old) => old.id === team.id)?.penalty ?? 0,
      })),
    };
  }
  return next;
}
