import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { Archive } from './archive';
import { TeamNames, parseTeamNames } from './team-names';
import { parseDataset, parseSimulations, type Dataset } from './domain';

const fixtureData = (): Dataset =>
  parseDataset({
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
            Giocata: false,
            matches: [{ id: 'm', home: 'a', away: 'b', homeGoals: 0, awayGoals: 0 }],
          },
        ],
      },
    ],
  });

describe('Local-first app', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.spyOn(TeamNames.prototype, 'load').mockResolvedValue();
    window.history.replaceState(null, '', '#classifica');
    TestBed.configureTestingModule({ imports: [App] });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('disables comparison without a favorite, including a direct comparison URL', async () => {
    const archive = TestBed.inject(Archive);
    archive.saveDataset(fixtureData());
    window.history.replaceState(null, '', '#confronto');
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();
    const link: HTMLAnchorElement = fixture.nativeElement.querySelector('nav a[role="link"]');
    expect(link.getAttribute('aria-disabled')).toBe('true');
    expect(link.hasAttribute('href')).toBe(false);
    expect(fixture.nativeElement.querySelector('.comparison')).toBeNull();
    expect(fixture.componentInstance.chart()).toHaveLength(0);
    fixture.componentInstance.selectFavorite('A');
    fixture.detectChanges();
    expect(link.getAttribute('href')).toBe('#confronto');
    expect(fixture.nativeElement.querySelector('.comparison')).not.toBeNull();
  });
  it.each(['fc', 'football-data'] as const)(
    'hides demos without deleting them when %s data exists',
    (source) => {
      const archive = TestBed.inject(Archive);
      const dataset = fixtureData();
      archive.saveDataset(dataset);
      const app = TestBed.createComponent(App).componentInstance;
      expect(app.seasons()).toHaveLength(1);
      const real = structuredClone(dataset.seasons[0]);
      real.id = 'real';
      real.source = source;
      real.startYear = 2025;
      archive.saveDataset({ ...dataset, seasons: [...dataset.seasons, real] });
      expect(app.seasons().map((s) => s.id)).toEqual(['real']);
      expect(app.season()?.id).toBe('real');
      expect(archive.dataset()?.seasons).toHaveLength(2);
      archive.saveDataset(dataset);
      expect(app.seasons()[0].source).toBe('demo');
    },
  );
  it('compares twenty seasons without a cap, retains colors and allows selecting none', () => {
    const archive = TestBed.inject(Archive);
    const dataset = fixtureData();
    dataset.seasons = Array.from({ length: 20 }, (_, i) => ({
      ...structuredClone(dataset.seasons[0]),
      id: `s${i}`,
      startYear: 2007 + i,
    }));
    archive.saveDataset(dataset);
    archive.saveFavoriteTeam('A');
    const app = TestBed.createComponent(App).componentInstance;
    app.selectAllComparisons();
    const colors = new Map(app.chart().map((s) => [s.id, s.color]));
    expect(app.chart()).toHaveLength(20);
    expect(new Set(colors.values()).size).toBe(20);
    app.toggleComparison('s1', false);
    expect(app.chart()).toHaveLength(19);
    expect(app.chart().every((s) => s.color === colors.get(s.id))).toBe(true);
    app.toggleComparison('s1', true);
    expect(app.chart()).toHaveLength(20);
    app.comparisonIds.set([]);
    expect(app.chart()).toHaveLength(0);
    expect(archive.error()).toBe('');
  });
  it('shows a color legend, numeric axes and exact point tooltips for pointer, touch click and keyboard', async () => {
    const archive = TestBed.inject(Archive);
    const dataset = fixtureData();
    dataset.seasons[0].teams[0].penalty = 2;
    dataset.seasons[0].matchdays[0].Giocata = true;
    dataset.seasons[0].matchdays[0].matches[0].homeGoals = 2;
    archive.saveDataset(dataset);
    archive.saveFavoriteTeam('A');
    window.history.replaceState(null, '', '#confronto');
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();
    const app = fixture.componentInstance;
    expect(fixture.nativeElement.querySelectorAll('.chart-seasons .swatch')).toHaveLength(1);
    expect(app.pointTicks()).toContain(-2);
    expect(app.dayTicks()).toEqual([0, 1]);
    const points = fixture.nativeElement.querySelectorAll('.data-point');
    points[1].dispatchEvent(new Event('pointerenter'));
    fixture.detectChanges();
    expect(app.tooltip()?.day).toBe(1);
    expect(app.tooltip()?.points).toBe(1);
    expect(fixture.nativeElement.querySelector('.point-status').textContent).toContain(
      'Giornata 1 · Punti 1',
    );
    app.activePoint.set(null);
    points[0].dispatchEvent(new MouseEvent('click'));
    fixture.detectChanges();
    expect(app.tooltip()?.points).toBe(-2);
    const svg: SVGElement = fixture.nativeElement.querySelector('.points-chart');
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    fixture.detectChanges();
    expect(app.tooltip()?.points).toBe(1);
    expect(app.polyline(app.chart()[0].points, app.chart()[0].days)).not.toContain('NaN');
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(app.tooltip()).toBeNull();
  });
  it('compares the favorite rather than the first team if it is absent from the opened season', () => {
    const archive = TestBed.inject(Archive);
    const dataset = fixtureData();
    const other = structuredClone(dataset.seasons[0]);
    other.id = 'other';
    other.teams[0].name = 'C';
    dataset.seasons.push(other);
    archive.saveDataset(dataset);
    archive.saveFavoriteTeam('A');
    const app = TestBed.createComponent(App).componentInstance;
    app.selectSeason('other');
    app.selectAllComparisons();
    expect(app.selectedTeam()).toBe('A');
    expect(app.chart().find((s) => s.id === 'other')?.available).toBe(false);
    expect(app.chart().find((s) => s.id === 's')?.available).toBe(true);
  });
  it('restores the archive and variants without API/network access', async () => {
    const archive = TestBed.inject(Archive);
    archive.saveDataset(fixtureData());
    archive.saveSimulations({
      schemaVersion: 1,
      simulations: [{ id: 'sim', name: 'Locale', overrides: [] }],
    });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('h1').textContent).toBe('Classifica');
    expect(archive.simulations().simulations[0].name).toBe('Locale');
  });
  it('retains local data when a refresh fails', async () => {
    const archive = TestBed.inject(Archive);
    archive.saveDataset(fixtureData());
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Offline')));
    await archive.refresh();
    expect(archive.dataset()?.seasons[0].id).toBe('s');
    expect(archive.error()).toContain('Offline');
  });
  it('restores the favorite on subsequent visits and formats names without changing history', async () => {
    const archive = TestBed.inject(Archive);
    const dataset = fixtureData();
    dataset.seasons[0].teams[0].name = 'nAPOLI';
    dataset.seasons[0].teams[1].name = 'GENOA';
    archive.saveDataset(dataset);
    const original = JSON.stringify(dataset);
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const app = fixture.componentInstance;
    app.selectFavorite('nAPOLI');
    expect(app.teamLabel('a')).toBe('NAPOLI');
    expect(app.teamLabel('b')).toBe('Genoa');
    expect(JSON.stringify(archive.dataset())).toBe(original);
    const restored = new Archive();
    await restored.load();
    expect(restored.favoriteTeam()).toBe('nAPOLI');
    archive.favoriteTeam.set('');
    await archive.load();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.ranking tbody tr.selected th').textContent).toBe(
      'NAPOLI',
    );
    expect(
      fixture.nativeElement.querySelector('select[aria-label="Squadra preferita"]').value,
    ).toBe('nAPOLI');
  });
  it('keeps an absent favorite and matches it case-insensitively in other seasons', () => {
    const archive = TestBed.inject(Archive);
    const dataset = fixtureData();
    dataset.seasons[0].teams[0].name = 'Genoa';
    const other = structuredClone(dataset.seasons[0]);
    other.id = 'other';
    other.teams[0].name = 'GENOA';
    const missing = structuredClone(dataset.seasons[0]);
    missing.id = 'missing';
    missing.teams[0].name = 'Napoli';
    dataset.seasons.push(other, missing);
    archive.saveDataset(dataset);
    const app = TestBed.createComponent(App).componentInstance;
    app.selectFavorite('Genoa');
    app.selectSeason('missing');
    expect(app.favoriteInSeason()).toBeUndefined();
    expect(app.displayTeamName('Napoli')).toBe('Napoli');
    expect(archive.favoriteTeam()).toBe('Genoa');
    app.selectSeason('other');
    expect(app.favoriteInSeason()?.name).toBe('GENOA');
    expect(app.teamLabel('a')).toBe('GENOA');
  });
  it('reports a failed favorite save and retains the previously saved preference', () => {
    const archive = TestBed.inject(Archive);
    archive.saveDataset(fixtureData());
    const app = TestBed.createComponent(App).componentInstance;
    app.selectFavorite('A');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceeded');
    });
    app.selectFavorite('B');
    expect(archive.favoriteTeam()).toBe('A');
    expect(archive.error()).toContain('QuotaExceeded');
  });
  it('uses local aliases in views and comparisons while retaining raw names and match identities', async () => {
    const archive = TestBed.inject(Archive);
    const dataset = fixtureData();
    const api = dataset.seasons[0];
    api.source = 'football-data';
    api.teams[0].name = 'SSC Napoli';
    api.teams[1].name = 'Genoa CFC';
    const fc = structuredClone(api);
    fc.id = 'fc';
    fc.source = 'fc';
    fc.teams[0].name = 'Napoli';
    fc.teams[1].name = 'GENOA';
    dataset.seasons.push(fc);
    archive.saveDataset(dataset);
    archive.saveFavoriteTeam('SSC Napoli');
    TestBed.inject(TeamNames).aliases.set(
      parseTeamNames({
        'SSC Napoli': 'Napoli',
        'Genoa CFC': 'Genoa',
      }),
    );
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();
    const app = fixture.componentInstance;
    const original = JSON.stringify(archive.dataset());
    expect(app.teamLabel('a')).toBe('NAPOLI');
    expect(app.teamLabel('b')).toBe('Genoa');
    expect(fixture.nativeElement.querySelector('.ranking tbody tr.selected th').textContent).toBe(
      'NAPOLI',
    );
    app.comparisonIds.set(['s', 'fc']);
    expect(app.chart().map((line) => line.available)).toEqual([true, true]);
    app.selectSeason('fc');
    expect(app.favoriteInSeason()?.name).toBe('Napoli');
    app.selectFavorite('Napoli');
    expect(archive.favoriteTeam()).toBe('Napoli');
    app.selectSeason('s');
    expect(app.favoriteInSeason()?.name).toBe('SSC Napoli');
    expect(JSON.stringify(archive.dataset())).toBe(original);
  });
  it('still opens valid history if the separate simulation storage is corrupt', async () => {
    const archive = TestBed.inject(Archive);
    archive.saveDataset(fixtureData());
    localStorage.setItem('fcw.simulations.v1', '{invalid');
    await archive.load();
    expect(archive.dataset()?.seasons[0].id).toBe('s');
    expect(archive.error()).toContain('Simulazioni');
    expect(localStorage.getItem('fcw.simulations.v1')).toBe('{invalid');
  });
  it('shows inline goal fields for the selected matchday', async () => {
    const archive = TestBed.inject(Archive);
    const dataset = fixtureData();
    dataset.seasons[0].matchdays.push({
      number: 2,
      Giocata: false,
      matches: [{ id: 'm2', home: 'b', away: 'a', homeGoals: 0, awayGoals: 0 }],
    });
    archive.saveDataset(dataset);
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();
    const select: HTMLSelectElement = fixture.nativeElement.querySelector(
      'select[aria-label="Giornata"]',
    );
    select.selectedIndex = 1;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.componentInstance.day()?.number).toBe(2);
    expect(
      fixture.nativeElement.querySelector('.matchday.current input[type="number"]'),
    ).not.toBeNull();
  });
  it('detects official corrections while preserving the local variant', async () => {
    const archive = TestBed.inject(Archive);
    archive.saveDataset(fixtureData());
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.createSimulation();
    const day = app.day()!;
    app.editGoal(day, day.matches[0], 'homeGoals', 2);
    app.editGoal(day, day.matches[0], 'awayGoals', 0);
    app.saveDay(day);
    const updated = fixtureData();
    updated.seasons[0].matchdays[0].Giocata = true;
    updated.seasons[0].matchdays[0].matches[0].awayGoals = 1;
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => updated }));
    await archive.refresh();
    expect(app.problems()).toHaveLength(1);
    expect(app.rows()[0].team.id).toBe('b');
    app.variant.set(true);
    expect(app.rows()[0].team.id).toBe('a');
    expect(archive.simulations().simulations[0].overrides).toHaveLength(1);
  });
  it('merges API updates with FC history and keeps simulations attached to their original source', async () => {
    const archive = TestBed.inject(Archive);
    const local = fixtureData();
    local.seasons[0].id = 'fc-2627';
    local.seasons[0].source = 'fc';
    archive.saveDataset(local);
    archive.saveFavoriteTeam('A');
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const day = app.day()!;
    app.editGoal(day, day.matches[0], 'homeGoals', 4);
    app.editGoal(day, day.matches[0], 'awayGoals', 0);
    app.saveDay(day);
    const savedSimulations = localStorage.getItem('fcw.simulations.v1');
    const api = fixtureData();
    api.seasons[0].id = 'fd-SA-2026';
    api.seasons[0].source = 'football-data';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => api }));
    await archive.refresh();
    expect(app.season()?.source).toBe('football-data');
    expect(app.rows()[0].played).toBe(0);
    expect(app.rows()[0].points).toBeCloseTo(0);
    expect(app.problems()).toHaveLength(0);
    expect(localStorage.getItem('fcw.simulations.v1')).toBe(savedSimulations);
    expect(archive.favoriteTeam()).toBe('A');
    app.selectSeason('fc-2627');
    expect(app.rows()[0].points).toBe(3);
    expect(app.seasonLabel(app.season()!)).toBe('2026/2027 · FC');
    app.comparisonIds.set(['fc-2627', 'fd-SA-2026']);
    expect(app.chart().map((line) => line.label)).toEqual(['2026/2027 · API', '2026/2027 · FC']);
    await archive.importFile(
      {
        size: 100,
        text: async () => JSON.stringify(local),
      } as File,
      'data',
    );
    expect(archive.dataset()?.seasons).toHaveLength(2);
    expect(archive.dataset()?.seasons.find((s) => s.id === 'fd-SA-2026')).toEqual(api.seasons[0]);
    const reopened = new Archive();
    await reopened.load();
    expect(reopened.dataset()?.seasons).toHaveLength(2);
    expect(reopened.simulations().simulations[0].overrides[0].seasonId).toBe('fc-2627');
  });
  it('keeps API data when FC is imported afterwards and defaults to API on a new visit', async () => {
    const archive = TestBed.inject(Archive);
    const api = fixtureData();
    api.seasons[0].id = 'fd-SA-2026';
    api.seasons[0].source = 'football-data';
    archive.saveDataset(api);
    const local = fixtureData();
    local.seasons[0].id = 'fc-2627';
    local.seasons[0].source = 'fc';
    const older = structuredClone(local.seasons[0]);
    older.id = 'fc-2526';
    older.startYear = 2025;
    local.seasons.push(older);
    await archive.importFile(
      { size: 100, text: async () => JSON.stringify(local) } as File,
      'data',
    );
    const app = TestBed.createComponent(App).componentInstance;
    expect(app.seasons().map((s) => s.id)).toEqual(['fd-SA-2026', 'fc-2627', 'fc-2526']);
    expect(app.season()?.source).toBe('football-data');
    app.selectSeason('fc-2526');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => api }));
    await archive.refresh();
    expect(app.season()?.id).toBe('fc-2526');
  });
  it('preserves the full archive on merge collisions or storage failures', async () => {
    const archive = TestBed.inject(Archive);
    const local = fixtureData();
    local.seasons[0].source = 'fc';
    archive.saveDataset(local);
    const before = localStorage.getItem('fcw.archive.v1');
    const colliding = fixtureData();
    colliding.seasons[0].source = 'football-data';
    await archive.importFile(
      { size: 100, text: async () => JSON.stringify(colliding) } as File,
      'data',
    );
    expect(archive.error()).toContain('incompatibile');
    expect(localStorage.getItem('fcw.archive.v1')).toBe(before);
    colliding.seasons[0].id = 'fd-SA-2026';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => colliding }));
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceeded');
    });
    await archive.refresh();
    expect(archive.error()).toContain('QuotaExceeded');
    expect(archive.dataset()).toEqual(local);
    expect(localStorage.getItem('fcw.archive.v1')).toBe(before);
  });
  it('rejects invalid imports without overwriting cached history', async () => {
    const archive = TestBed.inject(Archive);
    archive.saveDataset(fixtureData());
    const file = { size: 20, text: async () => '{"schemaVersion":999}' } as File;
    await archive.importFile(file, 'data');
    expect(archive.dataset()?.seasons[0].id).toBe('s');
    expect(archive.error()).toContain('rifiutata');
  });
  it('defaults to the latest available season even when the archive is unsorted', () => {
    const archive = TestBed.inject(Archive);
    const dataset = fixtureData();
    const older = structuredClone(dataset.seasons[0]);
    older.id = 'older';
    older.startYear = 2024;
    const latest = structuredClone(dataset.seasons[0]);
    latest.id = 'latest';
    latest.startYear = 2027;
    dataset.seasons = [older, latest, dataset.seasons[0]];
    archive.saveDataset(dataset);
    const app = TestBed.createComponent(App).componentInstance;
    expect(app.season()?.id).toBe('latest');
    app.selectSeason('older');
    expect(app.season()?.id).toBe('older');
  });
  it('saves only edited rows atomically and creates a local scenario on first edit', () => {
    const archive = TestBed.inject(Archive);
    const dataset = fixtureData();
    dataset.seasons[0].matchdays[0].matches.push({
      id: 'untouched',
      home: 'b',
      away: 'a',
      homeGoals: 0,
      awayGoals: 0,
    });
    archive.saveDataset(dataset);
    const app = TestBed.createComponent(App).componentInstance;
    const day = app.day()!;
    app.editGoal(day, day.matches[0], 'homeGoals', 2);
    expect(app.simulation()?.name).toBe('Simulazione locale');
    app.saveDay(day);
    expect(archive.error()).toContain('entrambi');
    expect(app.simulation()?.overrides).toHaveLength(0);
    expect(app.dirty(day)).toBe(true);
    app.editGoal(day, day.matches[0], 'awayGoals', 0);
    app.saveDay(day);
    expect(app.simulation()?.overrides.map((o) => o.matchId)).toEqual(['m']);
    expect(app.dirty(day)).toBe(false);
    expect(app.season()?.matchdays[0].Giocata).toBe(false);
  });
  it('retains unsaved fields when moving between matchdays and skips gaps', () => {
    const archive = TestBed.inject(Archive);
    const dataset = fixtureData();
    dataset.seasons[0].matchdays.push({
      number: 3,
      Giocata: false,
      matches: [{ id: 'm3', home: 'b', away: 'a', homeGoals: 0, awayGoals: 0 }],
    });
    archive.saveDataset(dataset);
    const app = TestBed.createComponent(App).componentInstance;
    const day = app.day()!;
    app.editGoal(day, day.matches[0], 'homeGoals', 4);
    app.moveDay(1);
    expect(app.day()?.number).toBe(3);
    expect(app.canMoveDay(1)).toBe(false);
    app.moveDay(-1);
    expect(app.goal(day, day.matches[0], 'homeGoals')).toBe(4);
    app.discardDay(day);
    expect(app.goal(day, day.matches[0], 'homeGoals')).toBeNull();
  });
  it('reselects the latest started round when an imported archive changes the current season', () => {
    const archive = TestBed.inject(Archive);
    archive.saveDataset(fixtureData());
    const app = TestBed.createComponent(App).componentInstance;
    app.selectDay(1);
    const imported = fixtureData();
    imported.seasons[0].id = 'imported';
    imported.seasons[0].matchdays.push({
      number: 5,
      Giocata: true,
      matches: [{ id: 'm5', home: 'b', away: 'a', homeGoals: 1, awayGoals: 0 }],
    });
    archive.saveDataset(imported);
    expect(app.day()?.number).toBe(5);
  });
  it('keeps the entire day unsaved when a row is invalid or browser storage fails', () => {
    const archive = TestBed.inject(Archive);
    const dataset = fixtureData();
    dataset.seasons[0].matchdays[0].matches.push({
      id: 'm2',
      home: 'b',
      away: 'a',
      homeGoals: 0,
      awayGoals: 0,
    });
    archive.saveDataset(dataset);
    const app = TestBed.createComponent(App).componentInstance;
    const day = app.day()!;
    for (const match of day.matches) {
      app.editGoal(day, match, 'homeGoals', 2);
      app.editGoal(day, match, 'awayGoals', 0);
    }
    app.editGoal(day, day.matches[1], 'awayGoals', -1);
    app.saveDay(day);
    expect(app.simulation()?.overrides).toHaveLength(0);
    expect(app.dirty(day)).toBe(true);
    app.editGoal(day, day.matches[1], 'awayGoals', 0);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceeded');
    });
    app.saveDay(day);
    expect(app.simulation()?.overrides).toHaveLength(0);
    expect(app.dirty(day)).toBe(true);
    expect(archive.error()).toContain('QuotaExceeded');
  });
  it('uses the latest started round and handles horizontal swipe without interpreting vertical scroll', () => {
    const archive = TestBed.inject(Archive);
    const dataset = fixtureData();
    dataset.seasons[0].matchdays[0].Giocata = true;
    dataset.seasons[0].matchdays.push(
      {
        number: 2,
        Giocata: true,
        matches: [{ id: 'm2', home: 'b', away: 'a', homeGoals: -1, awayGoals: -1 }],
      },
      {
        number: 3,
        Giocata: false,
        matches: [{ id: 'm3', home: 'b', away: 'a', homeGoals: 0, awayGoals: 0 }],
      },
    );
    archive.saveDataset(dataset);
    const app = TestBed.createComponent(App).componentInstance;
    const swipe = (x: number, y: number) => {
      app.startSwipe(
        new PointerEvent('pointerdown', {
          pointerType: 'touch',
          isPrimary: true,
          pointerId: 1,
          clientX: 200,
          clientY: 100,
        }),
      );
      app.endSwipe(new PointerEvent('pointerup', { pointerId: 1, clientX: x, clientY: y }));
    };
    expect(app.day()?.number).toBe(2);
    swipe(100, 300);
    expect(app.day()?.number).toBe(2);
    swipe(100, 110);
    expect(app.day()?.number).toBe(3);
    swipe(300, 110);
    expect(app.day()?.number).toBe(2);
  });
  it('opens comparison as a separate view and responds to browser navigation', async () => {
    const archive = TestBed.inject(Archive);
    archive.saveDataset(fixtureData());
    archive.saveFavoriteTeam('A');
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    window.history.replaceState(null, '', '#confronto');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.comparison')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.ranking')).toBeNull();
    expect(fixture.nativeElement.querySelector('.results')).toBeNull();
    window.history.replaceState(null, '', '#risultati');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.season-view.results-page')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.comparison')).toBeNull();
  });
  it('merges an imported scenario with a colliding ID without losing the original', async () => {
    const archive = TestBed.inject(Archive);
    archive.saveSimulations({
      schemaVersion: 1,
      simulations: [{ id: 'sim', name: 'Originale', overrides: [] }],
    });
    const file = {
      size: 200,
      text: async () =>
        JSON.stringify({
          schemaVersion: 1,
          simulations: [{ id: 'sim', name: 'Importata', overrides: [] }],
        }),
    } as File;
    await archive.importFile(file, 'simulations');
    const simulations = archive.simulations().simulations;
    expect(simulations.map((s) => s.name)).toEqual(['Originale', 'Importata']);
    expect(new Set(simulations.map((s) => s.id)).size).toBe(2);
  });
  it('reports storage failures without success-shaped in-memory updates', () => {
    const archive = TestBed.inject(Archive);
    archive.saveDataset(fixtureData());
    const fixture = TestBed.createComponent(App);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceeded');
    });
    fixture.componentInstance.createSimulation();
    expect(archive.simulations().simulations).toHaveLength(0);
    expect(archive.error()).toContain('QuotaExceeded');
  });
  it('exports importable history and simulations as JSON download blobs', async () => {
    const archive = TestBed.inject(Archive);
    archive.saveDataset(fixtureData());
    const app = TestBed.createComponent(App).componentInstance;
    app.createSimulation();
    const blobs: Blob[] = [];
    const names: string[] = [];
    const revoked: string[] = [];
    const BrowserUrl = URL;
    vi.stubGlobal(
      'URL',
      class extends BrowserUrl {
        static override createObjectURL(blob: Blob): string {
          blobs.push(blob);
          return 'blob:fcw-test';
        }
        static override revokeObjectURL(url: string): void {
          revoked.push(url);
        }
      },
    );
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      expect(document.body.contains(this)).toBe(true);
      names.push(this.download);
    });
    app.download('data');
    app.download('simulations');
    const values = await Promise.all(
      blobs.map(
        (blob) =>
          new Promise<unknown>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              try {
                if (typeof reader.result !== 'string') throw new Error('Blob non testuale.');
                resolve(JSON.parse(reader.result));
              } catch (error) {
                reject(error);
              }
            };
            reader.onerror = () => reject(reader.error);
            reader.readAsText(blob);
          }),
      ),
    );
    expect(names).toEqual(['fcw-data.json', 'fcw-simulations.json']);
    expect(parseDataset(values[0]).seasons[0].matchdays[0].matches).toHaveLength(1);
    expect(parseSimulations(values[1]).simulations).toHaveLength(1);
    await vi.waitFor(() => expect(revoked).toHaveLength(2), { timeout: 1500 });
  });
});
