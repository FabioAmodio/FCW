# FCW

App Angular standalone, distinta dal desktop FC. Interfaccia italiana responsive,
classifica e grafico cumulativo per squadra e stagioni, risultati simulati,
salvataggio nel browser e import/export JSON. Nessuna API key nel frontend.

## Avvio e verifica

Node 22.18+ (necessario anche per gli script TypeScript nativi), npm:

```powershell
npm ci
npm start
npm run check
```

Aprire l'indirizzo mostrato da Angular. `npm run build` genera `dist/fcw/browser`.
I dati iniziali sono **sintetici**, con squadre inventate: non costituiscono
uno storico reale della Serie A.

## Interfaccia

- Barra compatta con stagione e scenario. Si apre la stagione con l'anno iniziale
  più recente, indipendentemente dall'ordine del JSON. A parità di anno API ha
  priorità su FC; la fonte compare nel selettore e nei confronti.
- La **Squadra preferita** si sceglie nella barra e viene ricordata nel browser.
  Solo il suo nome appare in MAIUSCOLO; tutti gli altri hanno la sola iniziale
  maiuscola, anche se lo storico contiene nomi tutti maiuscoli. I dati originali
  non cambiano. La preferenza resta memorizzata anche nelle stagioni in cui la
  squadra è assente.
- Su PC/tablet classifica e giornate sono nella stessa vista; **Confronto** è
  una pagina separata. Su mobile (fino a 600 px) **Classifica**, **Risultati** e
  **Confronto** sono pagine distinte, navigabili anche con Indietro/Avanti.
- **Confronto** richiede una preferita selezionata, anche aprendo direttamente
  il relativo indirizzo. Confronta la preferita anche se assente dalla stagione
  attualmente aperta; le stagioni in cui non compare sono segnalate.
- Nessun limite aggiuntivo al numero di stagioni confrontate: **Tutte** e
  **Nessuna** facilitano la selezione. Checkbox e legenda colori sono in una
  colonna a destra su desktop (oltre 1000 px), sopra il grafico su tablet/mobile.
  I colori non cambiano selezionando o deselezionando altre stagioni.
- Il grafico mostra griglia e tacche numeriche per giornate e punti, con tooltip
  sui punti tramite mouse o tocco. Con il grafico a fuoco le frecce destra/sinistra
  cambiano giornata, su/giù cambiano stagione; Esc chiude il tooltip. La tabella
  testuale resta disponibile. Sugli schermi stretti scorre solo il grafico.
- Quando esiste almeno una stagione API o FC, le demo non compaiono nei selettori
  o nel confronto; i relativi dati e le eventuali simulazioni non sono cancellati.
- Nei risultati mobile appare una sola giornata: swipe sinistra/destra,
  frecce o selettore per cambiarla. Di default viene mostrata l'ultima giornata
  iniziata, oppure la prima se nessuna è iniziata.
- Inserire i gol direttamente sulle righe; **Salva giornata** registra solo
  quelle modificate, tutte insieme. Servono entrambi i gol; una casella vuota
  non equivale a 0. Alla prima modifica, se non è selezionato uno scenario,
  viene creata una **Simulazione locale**. Lo storico non viene modificato.
- Le bozze non salvate restano durante la navigazione tra giornate, pagine e
  scenari, ma non sopravvivono alla chiusura: viene mostrato un avviso.
  **Annulla modifiche** scarta solo le bozze della giornata. Aggiornamento e
  import dello storico sono disabilitati finché ci sono bozze.
- **Dati e simulazioni** raccoglie import/export, creazione scenari, dettagli
  e conflitti. Le caselle mostrano la variante locale quando presente;
  **Variante locale** decide se applicarla anche ai risultati già ufficiali.

## Storico FC, senza modificare il desktop

`config/data-sources.json` elenca gli anni iniziali delle 20 stagioni realmente
presenti in FCCommon, verificati con una SELECT locale: 1990/91 e 2007/08–2026/27,
**esclusa 2022/23**, che non risulta presente. Questo elenco NON implica accesso API.

```powershell
npm run export:fc
# Istanza alternativa, sempre autenticazione Windows:
powershell -NoProfile -File scripts\export-fc.ps1 -Server 'localhost\SQL2022DE'
```

Lo script esegue solo SELECT sulle tabelle storiche di FCCommon; non usa le
tabelle Current, non chiama SetCurrentSeason, non ripristina né altera backup.
L'esportazione normalizza spazi esterni e maiuscole negli identificativi delle
squadre (nel database esistono nomi con spazi finali); i nomi visualizzati
conservano la grafia originale senza spazi esterni. Il database non viene corretto.
FC salva le penalizzazioni come rettifiche negative: l'export ne inverte il segno
per il campo `penalty` di FCW, che rappresenta punti da sottrarre.
Scrive esclusivamente `local-data/fc-history.json` in FCW, escluso da Git.
Caricarlo con **Dati e simulazioni → Importa storico**: rimane nel browser e non viene inviato
a terzi. Un archivio importato si unisce alla base nel browser senza eliminare
le stagioni assenti dal file importato e senza modificare le simulazioni.
Esportare comunque un backup prima degli aggiornamenti. Non copiare esportazioni FC
in `public`: la verifica blocca dati marcati `fc` negli asset pubblicabili.
Verificare separatamente provenienza e diritti prima di qualsiasi pubblicazione.

## Nomi locali delle squadre

Il file opzionale `public/data/team-names.json` traduce i nomi estesi in nomi
locali, ad esempio:

```json
{
  "SSC Napoli": "Napoli",
  "FC Internazionale Milano": "Inter",
  "Genoa CFC": "Genoa"
}
```

Sono già incluse le corrispondenze delle 20 squadre della stagione configurata.
La ricerca ignora maiuscole/minuscole e spazi esterni. I nomi non presenti e,
se il file non esiste (HTTP 404), tutti i nomi restano quelli originali, con
la formattazione abituale: preferita in MAIUSCOLO, altre con sola iniziale
maiuscola. ID, risultati, nomi nel JSON storico ed export non vengono cambiati.

La stessa traduzione è usata per riconoscere la preferita (anche salvata in
precedenza con nome esteso) e confrontare squadre API/FC. Le nuove preferenze
sono salvate con il nome locale. Non vengono trasferite simulazioni tra fonti.

Il file viene cercato all'avvio dal sito statico, non dalle API. La copia
validata è salvata nel browser per l'uso offline; errori di caricamento o
contenuto sono visibili e non cancellano la copia valida precedente. Un 404
esplicito rimuove invece la vecchia trascodifica. Per aggiornare le corrispondenze,
modificare il file, pubblicarlo e ricaricare l'app.

## Fusione storico FC e dati API

- Import dello storico e **Aggiorna archivio** usano la stessa fusione locale.
  Funziona in entrambi gli ordini: prima FC e poi API, oppure viceversa.
- Le stagioni con ID differenti restano distinte, anche se hanno lo stesso anno.
  Per la stessa stagione sono selezionabili **2026/2027 · API** e
  **2026/2027 · FC**; la base predefinita è API. Una selezione esplicita di FC
  resta rispettata durante gli aggiornamenti della visita corrente.
- Una stagione già presente viene aggiornata soltanto dal medesimo ID con
  stessa fonte e anno. Collisioni tra fonti/anni sono rifiutate; non vengono
  uniti automaticamente risultati, squadre o penalizzazioni di FC e API.
  Le stagioni mancanti nell'aggiornamento restano disponibili offline.
- Le simulazioni rimangono legate agli ID originali di stagione e partita:
  una variante FC non si applica automaticamente alle gare API e viceversa.
  Le correzioni della stessa base continuano a produrre conflitti.
- L'export storico include tutte le fonti unite nel browser. Un JSON misto
  contenente FC è privato: non copiarlo negli asset pubblicabili. Nessuno
  storico locale viene caricato su GitHub o inviato al provider.
- `fcHistoricalCandidates` resta un elenco informativo; per aggiungere i dati
  FC occorre importarli nel browser. `apiSeasons` può contenere solo `[2026]`
  per aggiornare 2026/2027, se il piano consente l'accesso, conservando lo
  storico FC importato senza chiamate API alle stagioni precedenti.

## Classifiche, simulazioni e conflitti

- `Giocata=true`: giornata iniziata; `-1/-1` identifica partite non disputate,
  escluse dalla classifica. `Giocata=false`: risultati placeholder `0-0`,
  anch'essi esclusi. Un vero 0-0 di giornata iniziata conta come pareggio.
- 3 punti vittoria, 1 pareggio, penalizzazioni per squadra; parità per differenza
  reti, gol fatti, nome. Non replica gli scontri diretti federali, gli spareggi
  o eventuali regole storiche (anche 1990/91 usa 3 punti nella prima versione).
- Archivio e simulazioni sono separati. Nella vista predefinita i risultati
  ufficiali prevalgono; una simulazione completa solo le gare non disputate.
  **Variante locale** applica tutte le modifiche dello scenario.
- Ogni variante registra la propria base ufficiale. Cambi di risultati, stato,
  squadre o rimozione partita producono un conflitto visibile. La variante non
  viene cancellata, anche se la stagione non è più nel dataset.
- Import simulazioni: fusione senza sovrascrivere scenari esistenti; gli ID
  coincidenti vengono rigenerati. Import validato e limitato a 10 MB.
- Il frontend cerca aggiornamenti solo all'avvio senza cache o su richiesta.
  Con una base già salvata non scarica automaticamente nuovi dati. Un
  aggiornamento esplicito fonde i JSON pubblicati con lo storico importato;
  preferita e simulazioni restano nei rispettivi archivi separati.
- `localStorage` è legato a browser/origine e può essere cancellato o saturarsi.
  Errori di lettura/salvataggio sono visibili. Esportare periodicamente **sia
  storico sia simulazioni**; usare import per trasferirli a un altro browser.

## Indipendenza dall'API e offline

L'app legge solo JSON statici: accesso API scaduto, rate limit o downtime non
bloccano archivio e simulazioni già salvati. In produzione, un service worker
mantiene la shell per riaperture offline dopo il primo caricamento e la sua
installazione; non funziona sul primo accesso senza rete, né con `ng serve`.
Il grafico non carica librerie, font o loghi da CDN.

Questa indipendenza tecnica **non concede diritti di conservazione**: i dati FC
possono essere utilizzati secondo la loro licenza/provenienza; per quelli
football-data.org valgono i vincoli del fornitore sotto riportati.

## football-data.org: verifica preliminare (30 novembre 2026)

Fonti ufficiali:
[pricing](https://www.football-data.org/pricing),
[coverage](https://www.football-data.org/coverage),
[termini nel modulo di registrazione](https://www.football-data.org/client/register),
[API policies](https://docs.football-data.org/general/v4/policies.html).

- Free: 12 competizioni, inclusa Serie A, risultati/calendari ritardati,
  10 chiamate/minuto. La pagina non garantisce tutte le stagioni passate;
  10 stagioni storiche sono esplicitate nel piano ML Pack Light.
- Termini pubblicati con data 1 giugno 2018: chiave per una sola applicazione
  (§2.3), credenziali riservate (§6), attribuzione visibile obbligatoria (§7).
  **Dopo cancellazione della sottoscrizione non è consentito continuare a
  mostrare sul proprio sito i dati ottenuti dall'API (§9.1)**.
- Il testo non chiarisce esplicitamente una licenza per redistribuire archivi
  JSON versionati/scaricabili pubblicamente. Prima di abilitarli occorre
  conferma del fornitore per questo specifico uso e per la conservazione.
  Nessuna autorizzazione alla redistribuzione è stata verificata per FCW.
- Nessun logo o fotografia di squadre viene copiato (§9.2).
- Nessuna API autenticata è stata chiamata durante lo sviluppo. Non vengono
  promesse stagioni non disponibili. 401/403/429, risposte vuote/incomplete e
  regressioni dei risultati fermano l'aggiornamento senza toccare il JSON.

## Automazioni predisposte, DISABILITATE

Nessun push/deploy eseguito. Per una futura attivazione autorizzata:

1. In GitHub, repository **Settings → Secrets and variables → Actions →
   New repository secret**, creare `FOOTBALL_DATA_TOKEN` con la chiave. Non
   inviarla in chat, non inserirla in sorgenti, file `.env`, comandi o log.
2. Dopo verifica di piano e diritti, inserire in `apiSeasons` solo gli anni
   iniziali realmente accessibili. La lista è vuota intenzionalmente; non
   copiare automaticamente tutte le stagioni FC.
3. Impostare le repository variables `DATA_REDISTRIBUTION_APPROVED=true` e
   `ENABLE_DATA_UPDATES=true` solo dopo le verifiche. Il workflow giornaliero
   (05:17 UTC), limitato a main, effettua una richiesta per stagione,
   distanziata di 7 secondi, senza retry. Per ridurre chiamate, mantenere
   solo stagioni da aggiornare (tipicamente quella corrente); quelle
   storiche già versionate restano nel JSON senza nuove richieste.
4. La trasformazione aggiorna solo stagioni `football-data`, con ID stabili
   del provider, senza eliminare altri archivi o simulazioni; correzioni
   ufficiali diventano conflitti nel browser. Il match endpoint non fornisce
   penalizzazioni: quelle curate nel JSON sono preservate, le nuove sono 0;
   verificare le sanzioni prima di considerare la classifica attendibile.
5. Per Pages, **Settings → Pages → Source: GitHub Actions** e
   `ENABLE_PAGES=true`. Il workflow verifica e compila da main con base
   `/FCW/`, poi pubblica. Il completamento del workflow dati attiva Pages
   anche quando il commit usa GITHUB_TOKEN. Protezioni di main che impediscono
   push al bot richiedono un processo PR autorizzato: nessun bypass configurato.
6. Per revoca/accesso cessato: disabilitare aggiornamenti e, se richiesto dai
   termini, rimuovere dalla pubblicazione i dati API. Un'origine statica non
   può revocare copie browser già esportate: gli utenti devono rimuoverle.

Gli unici dati pubblicabili della prima versione sono la demo sintetica.
