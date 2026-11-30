import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Archive } from './archive';
import { TeamNames } from './team-names';
import {
  conflicts,
  effectiveScore,
  fingerprint,
  standings,
  type Match,
  type Matchday,
  type Override,
  type Season,
} from './domain';

@Component({
  selector: 'app-root',
  imports: [FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  readonly page = signal<'classifica' | 'risultati' | 'confronto'>(this.readPage());
  readonly slideDirection = signal<'left' | 'right'>('left');
  readonly archive = inject(Archive);
  readonly names = inject(TeamNames);
  readonly seasonId = signal('');
  readonly comparisonIds = signal<string[]>([]);
  readonly simulationId = signal('');
  readonly variant = signal(false);
  readonly dayNumber = signal(0);
  private readonly daySeasonId = signal('');
  readonly seasons = computed(() => {
    const priority = { 'football-data': 0, fc: 1, demo: 2 };
    return [...(this.archive.dataset()?.seasons ?? [])].sort(
      (a, b) => b.startYear - a.startYear || priority[a.source] - priority[b.source],
    );
  });
  readonly season = computed(
    () => this.seasons().find((s) => s.id === this.seasonId()) ?? this.seasons()[0],
  );
  readonly simulation = computed(() =>
    this.archive.simulations().simulations.find((s) => s.id === this.simulationId()),
  );
  readonly rows = computed(() => {
    const s = this.season();
    return s ? standings(s, this.simulation(), this.variant()) : [];
  });
  readonly day = computed<Matchday | undefined>(() => {
    const days = this.season()?.matchdays ?? [];
    return (
      (this.daySeasonId() === this.season()?.id
        ? days.find((d) => d.number === this.dayNumber())
        : undefined) ??
      days.filter((d) => d.Giocata).at(-1) ??
      days[0]
    );
  });
  readonly problems = computed(() => {
    const data = this.archive.dataset();
    const sim = this.simulation();
    return data && sim ? conflicts(data, sim) : [];
  });
  readonly selectedTeam = computed(
    () =>
      this.season()?.teams.find((t) => this.isFavorite(t.name))?.name ||
      this.season()?.teams[0]?.name ||
      '',
  );
  readonly favoriteInSeason = computed(() =>
    this.season()?.teams.find((t) => this.isFavorite(t.name)),
  );
  readonly chart = computed(() => {
    const ids = this.comparisonIds().length ? this.comparisonIds() : [this.season()?.id];
    const colors = ['#4ade80', '#38bdf8', '#fbbf24', '#c084fc', '#fb7185'];
    return this.seasons()
      .filter((s) => ids.includes(s.id))
      .map((s, index) => {
        const team = s.teams.find((t) => this.names.sameTeam(t.name, this.selectedTeam()));
        const points = team
          ? [
              -team.penalty,
              ...s.matchdays.map(
                (d) =>
                  standings(s, this.simulation(), this.variant(), d.number).find(
                    (r) => r.team.id === team.id,
                  )!.points,
              ),
            ]
          : [];
        const lastDay = s.matchdays.at(-1)?.number ?? 1;
        return {
          id: s.id,
          label: this.seasonLabel(s),
          color: colors[index % colors.length],
          available: !!team,
          points,
          days: [0, ...s.matchdays.map((d) => d.number)],
          lastDay,
        };
      });
  });
  readonly maxDay = computed(() => Math.max(1, ...this.chart().map((s) => s.lastDay)));
  readonly maxPoints = computed(() => Math.max(10, ...this.chart().flatMap((s) => s.points)));
  readonly minPoints = computed(() => Math.min(0, ...this.chart().flatMap((s) => s.points)));
  newName = 'La mia simulazione';
  readonly drafts = signal<
    Record<
      string,
      Omit<Override, 'homeGoals' | 'awayGoals'> & {
        homeGoals: number | null;
        awayGoals: number | null;
      }
    >
  >({});
  private swipeStart: { x: number; y: number; id: number } | null = null;

  constructor() {
    void this.archive.load();
    void this.names.load();
  }
  seasonLabel(season: Season): string {
    if (season.source === 'demo') return season.label;
    return `${season.startYear}/${season.startYear + 1} · ${season.source === 'fc' ? 'FC' : 'API'}`;
  }
  selectFavorite(name: string): void {
    this.persist(() => {
      const team = this.season()?.teams.find((t) => t.name === name);
      if (!team) throw new Error('Squadra non presente nella stagione.');
      this.archive.saveFavoriteTeam(this.names.localName(team.name));
    });
  }
  isFavorite(name: string): boolean {
    return this.names.sameTeam(name, this.archive.favoriteTeam());
  }
  displayTeamName(name: string): string {
    const lower = this.names.localName(name).toLocaleLowerCase('it');
    return this.isFavorite(name)
      ? lower.toLocaleUpperCase('it')
      : lower.charAt(0).toLocaleUpperCase('it') + lower.slice(1);
  }
  selectSeason(id: string): void {
    this.seasonId.set(id);
    this.dayNumber.set(0);
    this.daySeasonId.set('');
  }
  selectDay(number: number): void {
    this.daySeasonId.set(this.season()?.id ?? '');
    this.dayNumber.set(number);
  }
  @HostListener('window:hashchange')
  pageChanged(): void {
    this.page.set(this.readPage());
  }
  private readPage(): 'classifica' | 'risultati' | 'confronto' {
    const hash = window.location.hash;
    return hash === '#confronto' ? 'confronto' : hash === '#risultati' ? 'risultati' : 'classifica';
  }
  moveDay(step: number): void {
    const days = this.season()?.matchdays ?? [];
    const index = days.findIndex((d) => d.number === this.day()?.number);
    const next = days[index + step];
    if (next) {
      this.slideDirection.set(step > 0 ? 'left' : 'right');
      this.selectDay(next.number);
    }
  }
  canMoveDay(step: number): boolean {
    const days = this.season()?.matchdays ?? [];
    const index = days.findIndex((d) => d.number === this.day()?.number);
    return index >= 0 && !!days[index + step];
  }
  startSwipe(event: PointerEvent): void {
    if (
      event.pointerType === 'mouse' ||
      !event.isPrimary ||
      (event.target instanceof Element && event.target.closest('input, button, select, a'))
    )
      return;
    this.swipeStart = { x: event.clientX, y: event.clientY, id: event.pointerId };
  }
  endSwipe(event: PointerEvent): void {
    const start = this.swipeStart;
    this.swipeStart = null;
    if (!start || start.id !== event.pointerId) return;
    const x = event.clientX - start.x;
    const y = event.clientY - start.y;
    if (Math.abs(x) >= 50 && Math.abs(x) > Math.abs(y) * 1.3) this.moveDay(x < 0 ? 1 : -1);
  }
  cancelSwipe(): void {
    this.swipeStart = null;
  }
  dayKey(event: KeyboardEvent): void {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      this.moveDay(event.key === 'ArrowRight' ? 1 : -1);
    }
  }
  toggleComparison(id: string, checked: boolean): void {
    const next = this.comparisonIds().filter((value) => value !== id);
    if (checked) next.push(id);
    if (next.length > 5) {
      this.archive.error.set('Confronta al massimo cinque stagioni alla volta.');
      return;
    }
    this.comparisonIds.set(next);
  }
  comparisonChanged(id: string, event: Event): void {
    if (event.target instanceof HTMLInputElement) this.toggleComparison(id, event.target.checked);
  }
  createSimulation(): void {
    this.persist(() => {
      const sim = { id: crypto.randomUUID(), name: this.newName.trim(), overrides: [] };
      this.archive.saveSimulations({
        schemaVersion: 1,
        simulations: [...this.archive.simulations().simulations, sim],
      });
      this.simulationId.set(sim.id);
    });
  }
  private draftKey(match: Match): string {
    return JSON.stringify([this.season()?.id, this.simulationId(), match.id]);
  }
  goal(day: Matchday, match: Match, side: 'homeGoals' | 'awayGoals'): number | null {
    const draft = this.drafts()[this.draftKey(match)];
    if (draft) return draft[side];
    const override = this.simulation()?.overrides.find(
      (o) => o.seasonId === this.season()?.id && o.matchId === match.id,
    );
    if (override) return override[side];
    return day.Giocata && match[side] >= 0 ? match[side] : null;
  }
  editGoal(
    day: Matchday,
    match: Match,
    side: 'homeGoals' | 'awayGoals',
    value: number | null,
  ): void {
    this.persist(() => {
      const season = this.season();
      if (!season) throw new Error('Nessuna stagione disponibile.');
      if (!this.simulation()) {
        const sim = { id: crypto.randomUUID(), name: 'Simulazione locale', overrides: [] };
        this.archive.saveSimulations({
          schemaVersion: 1,
          simulations: [...this.archive.simulations().simulations, sim],
        });
        this.simulationId.set(sim.id);
      }
      const key = this.draftKey(match);
      const draft = this.drafts()[key] ?? {
        seasonId: season.id,
        matchId: match.id,
        base: fingerprint(day, match),
        homeGoals: this.goal(day, match, 'homeGoals'),
        awayGoals: this.goal(day, match, 'awayGoals'),
      };
      this.drafts.update((drafts) => ({ ...drafts, [key]: { ...draft, [side]: value } }));
    });
  }
  dirty(day: Matchday): boolean {
    return day.matches.some((match) => !!this.drafts()[this.draftKey(match)]);
  }
  discardDay(day: Matchday): void {
    const keys = new Set(day.matches.map((match) => this.draftKey(match)));
    this.drafts.update((drafts) =>
      Object.fromEntries(Object.entries(drafts).filter(([key]) => !keys.has(key))),
    );
  }
  edited(match: Match): boolean {
    return (
      !!this.drafts()[this.draftKey(match)] ||
      !!this.simulation()?.overrides.some(
        (o) => o.seasonId === this.season()?.id && o.matchId === match.id,
      )
    );
  }
  hasDrafts(): boolean {
    return Object.keys(this.drafts()).length > 0;
  }
  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasDrafts()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
  saveDay(day: Matchday): void {
    this.persist(() => {
      const sim = this.simulation();
      if (!sim) throw new Error('Nessuna simulazione selezionata.');
      const keys = day.matches
        .map((match) => this.draftKey(match))
        .filter((key) => this.drafts()[key]);
      const changes = keys.map((key): Override => {
        const draft = this.drafts()[key];
        if (draft.homeGoals === null || draft.awayGoals === null)
          throw new Error('Completa entrambi i gol delle righe modificate.');
        return { ...draft, homeGoals: draft.homeGoals, awayGoals: draft.awayGoals };
      });
      if (!changes.length) throw new Error('Nessun risultato modificato.');
      const overrides = [
        ...sim.overrides.filter(
          (o) =>
            !changes.some(
              (change) => change.seasonId === o.seasonId && change.matchId === o.matchId,
            ),
        ),
        ...changes,
      ];
      this.archive.saveSimulations({
        schemaVersion: 1,
        simulations: this.archive
          .simulations()
          .simulations.map((value) => (value.id === sim.id ? { ...sim, overrides } : value)),
      });
      this.drafts.update((drafts) =>
        Object.fromEntries(Object.entries(drafts).filter(([key]) => !keys.includes(key))),
      );
      this.archive.notice.set(`Giornata ${day.number} salvata.`);
    });
  }
  removeOverride(seasonId: string, matchId: string): void {
    this.persist(() => {
      const sim = this.simulation();
      if (!sim) throw new Error('Seleziona una simulazione.');
      this.archive.saveSimulations({
        schemaVersion: 1,
        simulations: this.archive.simulations().simulations.map((s) =>
          s.id === sim.id
            ? {
                ...s,
                overrides: s.overrides.filter(
                  (o) => o.seasonId !== seasonId || o.matchId !== matchId,
                ),
              }
            : s,
        ),
      });
    });
  }
  score(day: Matchday, match: Match): string {
    const override = this.simulation()?.overrides.find(
      (o) => o.seasonId === this.season()?.id && o.matchId === match.id,
    );
    return effectiveScore(day, match, override, this.variant())?.join(' - ') ?? 'Da disputare';
  }
  teamLabel(id: string, season: Season | undefined = this.season()): string {
    return this.displayTeamName(season?.teams.find((t) => t.id === id)?.name ?? id);
  }
  polyline(points: number[], days: number[]): string {
    return points
      .map(
        (p, i) =>
          `${40 + (days[i] / this.maxDay()) * 700},${210 - ((p - this.minPoints()) / (this.maxPoints() - this.minPoints())) * 180}`,
      )
      .join(' ');
  }
  async import(event: Event, kind: 'data' | 'simulations'): Promise<void> {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !input.files?.[0]) return;
    await this.archive.importFile(input.files[0], kind);
    input.value = '';
  }
  download(kind: 'data' | 'simulations'): void {
    this.persist(() => {
      const data = kind === 'data' ? this.archive.dataset() : this.archive.simulations();
      if (!data) throw new Error('Nessun archivio da esportare.');
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = `fcw-${kind}.json`;
      link.hidden = true;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }
  private persist(action: () => void): void {
    this.archive.error.set('');
    try {
      action();
    } catch (error) {
      this.archive.fail('Operazione non salvata.', error);
    }
  }
}
