import { TeamNames, parseTeamNames } from './team-names';

describe('Optional team-name translation', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads a mapping relative to the application base and caches it for offline visits', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ 'SSC Napoli': 'Napoli' }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const names = new TeamNames();
    await names.load();
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      new URL('data/team-names.json', document.baseURI).href,
    );
    expect(names.localName(' ssc NAPOLI ')).toBe('Napoli');
    expect(names.sameTeam('SSC Napoli', 'NAPOLI')).toBe(true);
    expect(names.localName('Squadra sconosciuta')).toBe('Squadra sconosciuta');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Offline')));
    const reopened = new TeamNames();
    await reopened.load();
    expect(reopened.localName('SSC Napoli')).toBe('Napoli');
    expect(reopened.error()).toContain('Offline');
  });
  it('treats a missing optional file as normal and removes an obsolete cached mapping', async () => {
    localStorage.setItem('fcw.team-names.v1', JSON.stringify({ 'SSC Napoli': 'Napoli' }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    const names = new TeamNames();
    await names.load();
    expect(names.localName('SSC Napoli')).toBe('SSC Napoli');
    expect(names.error()).toBe('');
    expect(localStorage.getItem('fcw.team-names.v1')).toBeNull();
  });
  it('rejects invalid mappings and retains a valid cached mapping', async () => {
    localStorage.setItem('fcw.team-names.v1', JSON.stringify({ 'SSC Napoli': 'Napoli' }));
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ 'SSC Napoli': 123 }),
      }),
    );
    const names = new TeamNames();
    await names.load();
    expect(names.error()).toContain('non valido');
    expect(names.localName('SSC Napoli')).toBe('Napoli');
    expect(() => parseTeamNames({ 'SSC Napoli': 'Napoli', ' ssc napoli ': 'Altro' })).toThrow(
      'duplicato',
    );
    expect(() => parseTeamNames([])).toThrow('oggetto');
  });
  it('reports cache write failures without replacing the existing mapping', async () => {
    const names = new TeamNames();
    names.aliases.set(parseTeamNames({ 'SSC Napoli': 'Napoli' }));
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ 'SSC Napoli': 'Altro' }),
      }),
    );
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceeded');
    });
    await names.load();
    expect(names.localName('SSC Napoli')).toBe('Napoli');
    expect(names.error()).toContain('QuotaExceeded');
  });
});
