# quiz-worker: live quiz en klasspellen

Eén Cloudflare Worker (`live-quiz`) voor alle interactieve werkvormen in de slides: de live quiz en de klasspellen. Studenten spelen op hun gsm, de docent bedient alles vanuit het Quarto-deck. Een nieuw spel maken: gebruik de skill `klasspel`.

Live: https://live-quiz.stephanevanrossem2.workers.dev

## Wat er is

| Spel | Gsm-pagina | Server (Durable Object) | Spelregels apart | Overlay in het deck | Vak |
|---|---|---|---|---|---|
| Live quiz | `/` `player.html` | `QuizRoom` in `index.js` | | `slides/_shared/livequiz.html` | alle |
| Robot-arena | `/arena` `arena.html` | `ArenaRoom` `arena.js` | `arena-sim.js` | `slides/_shared/robotarena.html` | Basis Programmeren H7 |
| Aanval & verdediging | `/duel` `duel.html` | `DuelRoom` `duel.js` | | in de Security-cursus | Testing & Security |
| Mock server | `/mock` `mock.html`, `/mock/host` | `MockRoom` `mock.js` | `mock-sim.js` | eigen hostpagina | Testing & Security |
| Zeeslag | `/zeeslag` `zeeslag.html` | `BattleRoom` `zeeslag.js` | `zeeslag-sim.js` | `slides/_shared/zeeslag.html` | Basis Programmeren H9 |

Zeeslag is het meest recente en het beste voorbeeld om van te vertrekken.

## Hoe een spel in elkaar zit

- **`<spel>-sim.js`**: de spelregels als pure functies, zonder verbinding. Constanten (rondes, punten, grootte van het veld) staan bovenaan. Dit bestand gebruiken ook de kalibratiescripts in `tools/`.
- **`<spel>.js`**: de Durable Object-kamer. Bewaart de toestand in `ctx.storage`, praat via WebSockets met de host (`role=host&key=...`) en de spelers (`role=player`). Berichten zijn JSON met een `type`.
- **`<spel>.html`** (gsm): één pagina, geen build, geen frameworks. Wordt als tekst geïmporteerd in `index.js` (regel `[[rules]]` in `wrangler.toml`).
- **`slides/_shared/<spel>.html`** (overlay): `<style>` + `<script>` die via `include-after-body` in het deck komt. Een slide met class `.<spel>-start` toont de startknop; sneltoetsen Q (volgende stap), L (scorebord), Esc (verbergen).
- **`common.js`**: kamercodes, `createRoom` (controleert het wachtwoord en de rate limit), `cleanName`, `uniqueName`.

Een nieuw spel aankoppelen vraagt vijf dingen:
1. `export { XRoom } from "./x.js"` en de import van de gsm-pagina in `index.js`;
2. een route `GET /x` voor de pagina en `POST /api/x` voor `createRoom`;
3. `x` in de regex en de `namespace`-tabel van `/api/(room|arena|...)/<code>`;
4. een binding `[[durable_objects.bindings]]` in `wrangler.toml`;
5. een **nieuwe** migratie `[[migrations]]` met de volgende tag (nu is `v5` de laatste). Bestaande migraties nooit aanpassen of verwijderen.

## Regels

- **Privacy:** enkel een bijnaam, geen namen, e-mails of IP-adressen bewaren. Kamers ruimen zichzelf op na 8 uur (`ROOM_HOURS`).
- **Wachtwoord:** een kamer maken kan enkel met `HOST_SECRET`. De overlay vraagt het één keer en bewaart het in `sessionStorage` (`livequiz-wachtwoord`). Nooit in een bestand of in git. Lokaal staat een testwaarde in `.dev.vars` (in `.gitignore`) of in een `--env-file` buiten de repo.
- **Geen emoji in de spellen.** Iconen en markeringen met CSS.
- **Teksten op de gsm en de slide met de spelregels:** beide persona's lezen mee (zie `werk/CLAUDE.md`). Gsm en slide moeten hetzelfde zeggen over punten en winnen.
- **Deployen enkel na akkoord van Stephane.** Een nieuwe Worker en een nieuwe overlay horen samen: na een deploy moet ook het deck opnieuw gebouwd en online gezet worden (commit en push van de cursus-repo, ook enkel op vraag).

## Lokaal testen

1. Worker: `npx wrangler dev --port 8792` in deze map, met `HOST_SECRET=test` in `.dev.vars` (of `--env-file <pad buiten de repo>`).
2. Deck: bouw het met `python bouw.py <labo>/<bestand>.qmd` in `slides/` en open het met `?quiz=http://localhost:8792` achter de URL. Het deck heeft een webserver nodig (de relatieve paden naar `_libs` en `_shared`): serveer `static/slides/` en open `bp/<labo>/index.html`.
3. Spelers: open `http://localhost:8792/<spel>?c=<code>` in een tab met mobiele weergave (375x812), of start bots: `node tools/zeeslag-bots.mjs <code> 10`.
4. Animaties lopen enkel als het browservenster zichtbaar is. Voor een screenshot midden in een animatie: `document.getAnimations().forEach(a => a.pause())`.
5. Overflow van de slides: op 1280x800 elke slide overlopen en `scrollHeight > 702` melden.
6. Ruim op: testservers stoppen en tijdelijke configuraties uit `C:\Main\.claude\launch.json` halen.

## Kalibreren

Spelregels met kans (grootte van het veld, aantal rondes, punten) eerst met simulaties instellen, niet op gevoel: `node tools/zeeslag-kalibratie.mjs 12 10,12,14`. Doel bij Zeeslag: meestal 0 of 1 winnaar, het spel eindigt binnen de rondes. Zet de uitkomst als commentaar bij de constante in `<spel>-sim.js`.

Deployen: `npx wrangler deploy` in deze map. Controleer daarna de live pagina.
