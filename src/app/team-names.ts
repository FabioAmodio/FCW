import { Injectable, signal } from '@angular/core';

const CACHE_KEY = 'fcw.team-names.v1';

function normalize(name: string): string {
  return name.trim().toLocaleLowerCase('it');
}

export function parseTeamNames(value: unknown): ReadonlyMap<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('La trascodifica deve essere un oggetto nome API -> nome locale.');
  }
  const entries = Object.entries(value);
  if (entries.length > 500) throw new Error('Trascodifica oltre 500 nomi.');
  const names = new Map<string, string>();
  for (const [apiName, localName] of entries) {
    if (
      !apiName.trim() ||
      apiName.length > 200 ||
      typeof localName !== 'string' ||
      !localName.trim() ||
      localName.length > 200
    ) {
      throw new Error('Nome API o locale non valido nella trascodifica.');
    }
    const key = normalize(apiName);
    if (names.has(key)) throw new Error(`Nome API duplicato nella trascodifica: ${apiName}.`);
    names.set(key, localName.trim());
  }
  return names;
}

@Injectable({ providedIn: 'root' })
export class TeamNames {
  readonly aliases = signal<ReadonlyMap<string, string>>(new Map());
  readonly error = signal('');

  localName(name: string): string {
    return this.aliases().get(normalize(name)) ?? name.trim();
  }

  sameTeam(first: string, second: string): boolean {
    return normalize(this.localName(first)) === normalize(this.localName(second));
  }

  async load(): Promise<void> {
    this.error.set('');
    try {
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached !== null) this.aliases.set(parseTeamNames(JSON.parse(cached)));
    } catch (error) {
      this.fail('Trascodifica salvata nel browser non leggibile.', error);
    }
    try {
      const response = await fetch(new URL('data/team-names.json', document.baseURI), {
        cache: 'no-cache',
        signal: AbortSignal.timeout(10000),
      });
      if (response.status === 404) {
        localStorage.removeItem(CACHE_KEY);
        this.aliases.set(new Map());
      } else {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const value: unknown = await response.json();
        const names = parseTeamNames(value);
        localStorage.setItem(CACHE_KEY, JSON.stringify(value));
        this.aliases.set(names);
      }
      this.error.set('');
    } catch (error) {
      this.fail('Trascodifica non aggiornata; uso quella disponibile o i nomi originali.', error);
    }
  }

  private fail(message: string, error: unknown): void {
    this.error.set(`${message} ${error instanceof Error ? error.message : 'Errore sconosciuto.'}`);
  }
}
