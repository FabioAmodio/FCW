import { Injectable, signal } from '@angular/core';
import {
  type Dataset,
  type SimulationFile,
  mergeDatasets,
  parseDataset,
  parseSimulations,
} from './domain';

const DATA_KEY = 'fcw.archive.v1';
const SIM_KEY = 'fcw.simulations.v1';
const FAVORITE_KEY = 'fcw.favorite-team.v1';
export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

@Injectable({ providedIn: 'root' })
export class Archive {
  readonly dataset = signal<Dataset | null>(null);
  readonly simulations = signal<SimulationFile>({ schemaVersion: 1, simulations: [] });
  readonly notice = signal('');
  readonly error = signal('');
  readonly favoriteTeam = signal('');

  async load(): Promise<void> {
    let preferenceError = '';
    try {
      const favorite = localStorage.getItem(FAVORITE_KEY);
      if (favorite !== null) {
        if (!favorite.trim() || favorite.length > 200)
          throw new Error('Squadra preferita non valida.');
        this.favoriteTeam.set(favorite);
      }
    } catch (error) {
      this.fail('Impossibile leggere la squadra preferita.', error);
      preferenceError = this.error();
    }
    try {
      const saved = localStorage.getItem(SIM_KEY);
      if (saved) this.simulations.set(parseSimulations(JSON.parse(saved)));
    } catch (error) {
      this.fail('Simulazioni del browser non leggibili. Copia locale non sovrascritta.', error);
    }
    try {
      const cached = localStorage.getItem(DATA_KEY);
      if (cached) {
        this.dataset.set(parseDataset(JSON.parse(cached)));
        this.notice.set(
          'Archivio del browser disponibile. Aggiorna esplicitamente per cercare nuovi dati.',
        );
        return;
      }
    } catch (error) {
      this.fail('Impossibile leggere i dati del browser. Nessun dato locale sovrascritto.', error);
      return;
    }
    const readError = this.error();
    await this.refresh();
    if (readError) this.error.set([readError, this.error()].filter(Boolean).join(' '));
    if (preferenceError && !this.error().includes(preferenceError))
      this.error.set([preferenceError, this.error()].filter(Boolean).join(' '));
  }

  saveFavoriteTeam(name: string): void {
    const favorite = name.trim();
    if (!favorite || favorite.length > 200) throw new Error('Squadra preferita non valida.');
    localStorage.setItem(FAVORITE_KEY, favorite);
    this.favoriteTeam.set(favorite);
  }

  async refresh(): Promise<void> {
    this.error.set('');
    try {
      const response = await fetch(new URL('data/history.json', document.baseURI), {
        cache: 'no-cache',
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const dataset = parseDataset(await response.json());
      this.saveDataset(mergeDatasets(this.dataset(), dataset));
      this.notice.set(
        'Archivio aggiornato e unito allo storico locale. Simulazioni preservate; controlla i conflitti.',
      );
    } catch (error) {
      this.fail(
        'Aggiornamento non riuscito. Archivio e simulazioni del browser restano disponibili.',
        error,
      );
    }
  }

  saveDataset(dataset: Dataset): void {
    localStorage.setItem(DATA_KEY, JSON.stringify(dataset));
    this.dataset.set(dataset);
  }

  saveSimulations(file: SimulationFile): void {
    const validated = parseSimulations(file);
    localStorage.setItem(SIM_KEY, JSON.stringify(validated));
    this.simulations.set(validated);
  }

  async importFile(file: File, kind: 'data' | 'simulations'): Promise<void> {
    this.error.set('');
    try {
      if (file.size > MAX_IMPORT_BYTES) throw new Error('File oltre 10 MB.');
      const value: unknown = JSON.parse(await file.text());
      if (kind === 'data') {
        this.saveDataset(mergeDatasets(this.dataset(), parseDataset(value)));
      } else {
        const incoming = parseSimulations(value);
        const existing = this.simulations().simulations;
        const ids = new Set(existing.map((s) => s.id));
        const merged = incoming.simulations.map((s) => ({
          ...s,
          id: ids.has(s.id) ? crypto.randomUUID() : s.id,
        }));
        this.saveSimulations({ schemaVersion: 1, simulations: [...existing, ...merged] });
      }
      this.notice.set('Importazione salvata nel browser. Nessun invio a servizi esterni.');
    } catch (error) {
      this.fail('Importazione rifiutata; dati precedenti preservati.', error);
    }
  }

  fail(message: string, error: unknown): void {
    this.error.set(`${message} ${error instanceof Error ? error.message : 'Errore sconosciuto.'}`);
  }
}
