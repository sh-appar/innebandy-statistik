/* Innebandystatistik – kärna: datamodell, lagring och beräkningar.
 * Allt som visas (plus/minus, skott, säsong) räknas fram ur matchernas händelselistor.
 * Inget sparas dubbelt, så ångra och rättningar slår igenom överallt.
 * Fungerar både i webbläsaren (globalen Core) och i Node (för testerna).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Core = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* 2: spelformerna 6 mot 5 och 5 mot 6. 3: vem som stod i mål. En app med äldre version ber då om uppdatering när filen läses in. */
  const SCHEMA_VERSION = 3;
  const STORAGE_KEY = 'innebandy-statistik';

  /* Perioder: 1–3 är ordinarie, 4 är förlängning. */
  const PERIODS = [1, 2, 3, 4];
  const PERIOD_LABELS = { 1: 'Period 1', 2: 'Period 2', 3: 'Period 3', 4: 'Förlängning' };
  const PERIOD_SHORT = { 1: 'P1', 2: 'P2', 3: 'P3', 4: 'FL' };

  /* Så många minuter utan registrering krävs för att det ska se ut som en periodpaus. */
  const MIN_BREAK = 5;

  /* Spelform vid mål, alltid sett från vårt lag. Allt utom PP och BP påverkar plus/minus.
   * '6mot5' = vi har tagit ut målvakten, '5mot6' = motståndarna har gjort det.
   * Äldre matcher kan ha sådana mål registrerade som 'lika'.
   * 'lika' = ingen av lagen har färre spelare på grund av utvisning.
   * Det gäller även 6 mot 5 / 5 mot 6 (tom kasse), 4 mot 4 och 3 mot 3. */
  const STRENGTHS = ['lika', '6mot5', '5mot6', 'pp', 'bp'];
  const STRENGTH_LABELS = { lika: 'Lika', '6mot5': '6 mot 5', '5mot6': '5 mot 6', pp: 'PP', bp: 'BP' };
  function givesPlusMinus(strength) { return strength !== 'pp' && strength !== 'bp'; }

  /* Matchtyp. Matcher sparade före uppdelningen räknas som serie. */
  const MATCH_TYPES = ['serie', 'cup', 'traning'];
  const MATCH_TYPE_LABELS = { serie: 'Serie', cup: 'Cup', traning: 'Träningsmatch' };

  /* Var matchen spelas. null = ej angivet, t.ex. matcher från före valet fanns. Vårt lag står alltid först i resultatet. */
  const VENUES = ['hemma', 'borta', 'neutral'];
  const VENUE_LABELS = { hemma: 'Hemma', borta: 'Borta', neutral: 'Neutral' };

  /* Vad som förs i matchen. Målen registreras alltid. Det som inte förs är okänt, inte noll,
   * och hålls därför utanför statistiken. Redan registrerat sparas, så att det går att byta tillbaka. */
  const TRACKS = ['allt', 'plusminus', 'skott'];
  const TRACK_LABELS = { allt: 'Allt', plusminus: 'Plus/minus', skott: 'Skott' };
  function tracksShots(match) { return match.track !== 'plusminus'; }
  function tracksPlayers(match) { return match.track !== 'skott'; }

  /* Antal utespelare som får väljas vid ett mål som ger plus/minus. */
  const MIN_ON_ICE = 3;
  const MAX_ON_ICE = 6;

  /* Högst så här många spelare i en matchtrupp, målvakter inräknade. */
  const MAX_ROSTER = 20;

  /* ---------- Hjälpfunktioner ---------- */

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function todayISO(d) {
    d = d || new Date();
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  /* Datum och klockslag, t.ex. "2026-12-16 14:05". */
  function nowText(d) {
    d = d || new Date();
    const p = (n) => String(n).padStart(2, '0');
    return todayISO(d) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function emptyState() {
    return { schema: SCHEMA_VERSION, settings: defaultSettings(), players: [], lines: [], matches: [] };
  }

  /* Inställningar för hela appen. seasonTypes = matchtyperna som räknas i säsongsvyn.
   * teamName är valfritt och används i delade texter och filnamn. I appen står det "Vi". */
  function defaultSettings() {
    return { teamName: '', showNicknames: false, seasonTypes: ['serie', 'cup'] };
  }

  const MAX_TEAM_NAME = 40;

  function cleanTeamName(name) {
    return typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, MAX_TEAM_NAME).trim() : '';
  }

  function setTeamName(state, name) {
    state.settings.teamName = cleanTeamName(name);
  }

  /* "Västerås IBF" blir "vasteras-ibf". */
  function fileWord(text) {
    return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  /* Början på filnamn: lagets namn, eller "innebandy" om det saknas. */
  function filePrefix(state) {
    return fileWord(state.settings.teamName) || 'innebandy';
  }

  /* ---------- Trupp ---------- */

  /* Femma = högst så här många utespelare. */
  const LINE_SIZE = 5;

  function parseNumber(number) {
    if (number === '' || number == null) return null;
    const n = Number(number);
    if (!Number.isInteger(n) || n < 0 || n > 99) throw new Error('Nummer ska vara 0–99.');
    return n;
  }

  /* Kontrollerar namn och nummer. Två aktiva spelare får inte ha samma nummer. */
  function checkPlayer(state, fields, ignoreId) {
    const name = String(fields.name || '').trim();
    if (!name) throw new Error('Spelaren måste ha ett namn.');
    const number = parseNumber(fields.number);
    if (number !== null) {
      const taken = state.players.find((p) => p.id !== ignoreId && !p.archived && p.number === number);
      if (taken) throw new Error('Nummer ' + number + ' används redan av ' + taken.name + '.');
    }
    const nickname = String(fields.nickname || '').trim();
    return { name, nickname, number, role: fields.role === 'mv' ? 'mv' : 'ute' };
  }

  /* Namnet som visas: smeknamnet om inställningen är på och smeknamn finns, annars namnet. */
  function displayName(state, p) {
    return state.settings && state.settings.showNicknames && p.nickname ? p.nickname : p.name;
  }

  /* Namn med tröjnummer, t.ex. "7. Anna Svensson". Används i listor, statistik och delade filer. */
  function playerLabel(state, p) {
    return (p.number != null ? p.number + '. ' : '') + displayName(state, p);
  }

  /* role: 'ute' (utespelare) eller 'mv' (målvakt). Målvakter ingår aldrig i plus/minus. */
  function addPlayer(state, fields) {
    const player = Object.assign({ id: uid() }, checkPlayer(state, fields, null), { archived: false });
    state.players.push(player);
    return player;
  }

  function updatePlayer(state, id, fields) {
    const p = getPlayer(state, id);
    if (!p) throw new Error('Spelaren finns inte.');
    const next = checkPlayer(state, Object.assign({}, p, fields), id);
    Object.assign(p, next);
    /* En målvakt kan inte ingå i en femma. */
    if (p.role === 'mv') for (const line of state.lines) line.playerIds = line.playerIds.filter((x) => x !== id);
    return p;
  }

  /* Tar tillbaka en arkiverad spelare. Nekas om numret har hunnit tas av någon annan. */
  function restorePlayer(state, id) {
    const p = getPlayer(state, id);
    if (!p) throw new Error('Spelaren finns inte.');
    checkPlayer(state, p, id);
    p.archived = false;
    return p;
  }

  function getPlayer(state, id) {
    return state.players.find((p) => p.id === id) || null;
  }

  /* Aktiva spelare sorterade på nummer (spelare utan nummer sist, sedan namn). */
  function sortedPlayers(state, { includeArchived } = {}) {
    return state.players
      .filter((p) => includeArchived || !p.archived)
      .slice()
      .sort((a, b) => {
        const an = a.number == null ? 1000 : a.number, bn = b.number == null ? 1000 : b.number;
        return an - bn || a.name.localeCompare(b.name, 'sv');
      });
  }

  function isPlayerUsed(state, id) {
    return state.matches.some((m) => m.rosterIds.includes(id));
  }

  /* En spelare som finns i sparade matcher arkiveras i stället för att tas bort,
   * så att säsongsstatistiken behåller namnet. Returnerar 'removed' eller 'archived'. */
  function removePlayer(state, id) {
    for (const line of state.lines) line.playerIds = line.playerIds.filter((p) => p !== id);
    if (isPlayerUsed(state, id)) {
      const p = getPlayer(state, id);
      if (p) p.archived = true;
      return 'archived';
    }
    state.players = state.players.filter((p) => p.id !== id);
    return 'removed';
  }

  /* Kontrollerar en femmas spelare: högst fem aktiva utespelare, inga dubbletter. */
  function checkLinePlayers(state, playerIds) {
    const ids = Array.from(new Set(playerIds || []));
    if (ids.length > LINE_SIZE) throw new Error('En femma kan ha högst ' + LINE_SIZE + ' spelare.');
    for (const id of ids) {
      const p = getPlayer(state, id);
      if (!p || p.archived) throw new Error('Okänd spelare.');
      if (p.role === 'mv') throw new Error(p.name + ' är målvakt och kan inte ingå i en femma.');
    }
    return ids;
  }

  /* En spelare ingår i högst en femma. Den som väljs till en femma flyttas från sin gamla. */
  function takeFromOtherLines(state, lineId, ids) {
    for (const other of state.lines) {
      if (other.id !== lineId) other.playerIds = other.playerIds.filter((id) => !ids.includes(id));
    }
  }

  /* Vilken femma en spelare ingår i, eller null. */
  function lineOfPlayer(state, playerId) {
    return state.lines.find((l) => l.playerIds.includes(playerId)) || null;
  }

  /* Truppens femmor (state.lines) går inte längre att ändra i appen. Femmor hör till matchen, se match.lines.
   * De som lades in tidigare används som förslag i den första matchen och i äldre matcher. */
  function addLine(state, { name, playerIds }) {
    const line = {
      id: uid(),
      name: String(name || '').trim() || 'Femma ' + (state.lines.length + 1),
      playerIds: checkLinePlayers(state, playerIds),
    };
    takeFromOtherLines(state, line.id, line.playerIds);
    state.lines.push(line);
    return line;
  }

  function getLine(state, id) {
    return state.lines.find((l) => l.id === id) || null;
  }

  function updateLine(state, id, { name, playerIds }) {
    const line = getLine(state, id);
    if (!line) throw new Error('Femman finns inte.');
    const ids = playerIds === undefined ? line.playerIds : checkLinePlayers(state, playerIds);
    if (name !== undefined) line.name = String(name).trim() || line.name;
    line.playerIds = ids;
    takeFromOtherLines(state, line.id, ids);
    return line;
  }

  function removeLine(state, id) {
    state.lines = state.lines.filter((l) => l.id !== id);
  }

  /* ---------- Match ---------- */

  /* Kontrollerar motståndare och matchtrupp. */
  function checkMatch(state, { opponent, date, rosterIds, type = 'serie', track = 'allt', venue = null }) {
    if (venue !== null && !VENUES.includes(venue)) throw new Error('Okänd plats.');
    if (!MATCH_TYPES.includes(type)) throw new Error('Okänd matchtyp.');
    if (!TRACKS.includes(track)) throw new Error('Okänt val av statistik.');
    const name = String(opponent || '').trim();
    if (!name) throw new Error('Skriv vilka ni möter.');
    const ids = Array.from(new Set(rosterIds || [])).filter((id) => getPlayer(state, id));
    if (ids.length > MAX_ROSTER) {
      throw new Error('Högst ' + MAX_ROSTER + ' spelare i matchtruppen (du har valt ' + ids.length + ').');
    }
    if (ids.filter((id) => getPlayer(state, id).role !== 'mv').length < MIN_ON_ICE) {
      throw new Error('Välj minst ' + MIN_ON_ICE + ' utespelare.');
    }
    return { opponent: name, date: date || todayISO(), type, venue, track, rosterIds: ids };
  }

  /* ---------- Matchens femmor ----------
   * Varje match har egna femmor (match.lines), så att de kan ändras utan att truppen eller andra
   * matcher påverkas. Saknas de, som i äldre matcher, gäller truppens femmor. */

  /* Kopia med bara de utespelare som finns i matchtruppen. Femmor som blir tomma utelämnas. */
  function linesForRoster(state, lines, rosterIds) {
    const ok = (id) => { const p = getPlayer(state, id); return rosterIds.includes(id) && p && p.role !== 'mv'; };
    return lines.map((l) => ({ id: l.id, name: l.name, playerIds: l.playerIds.filter(ok) })).filter((l) => l.playerIds.length);
  }

  function matchLines(state, match) {
    return linesForRoster(state, match.lines || state.lines, match.rosterIds);
  }

  /* Förslag till en ny match: femmorna från den senaste matchen som har egna, annars truppens. */
  function suggestLines(state, rosterIds) {
    const prev = state.matches.filter((m) => m.lines && m.lines.length)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt)).pop();
    const fromPrev = prev ? linesForRoster(state, prev.lines, rosterIds) : [];
    return fromPrev.length ? fromPrev : linesForRoster(state, state.lines, rosterIds);
  }

  /* Flyttar en spelare och returnerar nya femmor. target är
   *   { playerId }: byt plats med den spelaren, som kan vara utan femma
   *   { lineId }:   till en tom plats i femman
   *   null:         ut ur sin femma */
  function movePlayer(lines, playerId, target) {
    const next = lines.map((l) => Object.assign({}, l, { playerIds: l.playerIds.slice() }));
    if (target && target.playerId) {
      for (const l of next) {
        l.playerIds = l.playerIds.map((id) => (id === playerId ? target.playerId : id === target.playerId ? playerId : id));
      }
      return next;
    }
    const to = target && next.find((l) => l.id === target.lineId);
    if (to && !to.playerIds.includes(playerId) && to.playerIds.length >= LINE_SIZE) throw new Error('Femman är full.');
    for (const l of next) l.playerIds = l.playerIds.filter((id) => id !== playerId);
    if (to) to.playerIds.push(playerId);
    return next;
  }

  /* En ny tom femma med första lediga namn, "Femma 1", "Femma 2" ... */
  function addMatchLine(lines) {
    let n = 1;
    while (lines.some((l) => l.name === 'Femma ' + n)) n++;
    return lines.concat({ id: uid(), name: 'Femma ' + n, playerIds: [] });
  }

  function setMatchLines(state, match, lines) {
    const all = lines.flatMap((l) => l.playerIds);
    if (new Set(all).size !== all.length) throw new Error('En spelare kan bara ingå i en femma.');
    if (lines.some((l) => l.playerIds.length > LINE_SIZE)) throw new Error('En femma kan ha högst ' + LINE_SIZE + ' spelare.');
    match.lines = linesForRoster(state, lines, match.rosterIds);
  }

  /* ---------- Målvakt ----------
   * match.keeperId = den som står nu (sist i en avslutad match), null = inte valt.
   * Varje skott och mål mot oss märks med vem som stod (event.keeperId). Finns det bara en målvakt i
   * matchtruppen behövs ingen märkning, så äldre matcher med en målvakt räknas av sig själva. */

  function matchKeepers(state, rosterIds) {
    return sortedPlayers(state, { includeArchived: true }).filter((p) => p.role === 'mv' && rosterIds.includes(p.id));
  }
  function onlyKeeper(state, rosterIds) {
    const all = matchKeepers(state, rosterIds);
    return all.length === 1 ? all[0].id : null;
  }
  function currentKeeper(state, match) {
    return match.keeperId || onlyKeeper(state, match.rosterIds);
  }
  function eventKeeper(state, match, e) {
    return e.team !== 'against' ? null : e.keeperId || onlyKeeper(state, match.rosterIds);
  }

  /* För det som läggs till i efterhand: den som stod sist i perioden, annars i närmast tidigare period. */
  function keeperInPeriod(state, match, period) {
    const known = match.events.filter((e) => e.keeperId && e.period <= period).sort((a, b) => a.period - b.period).pop();
    return known ? known.keeperId : currentKeeper(state, match);
  }

  /* Skott och mål mot oss, i den ordning de registrerades. */
  function againstEvents(match) {
    return match.events.filter((e) => e.team === 'against' && !e.added && (e.type === 'goal' || tracksShots(match)));
  }

  /* Väljer målvakt. from: 'now' = från och med nu, 'start' = hela matchen, annars id för det första
   * skottet eller målet som den nya målvakten stod för. Allt efter det räknas också på den nya. */
  function setKeeper(state, match, keeperId, from) {
    if (!matchKeepers(state, match.rosterIds).some((p) => p.id === keeperId)) throw new Error('Välj en målvakt som är med i matchen.');
    const start = from === 'start' ? 0 : from === 'now' ? match.events.length : match.events.findIndex((e) => e.id === from);
    if (start === -1) throw new Error('Händelsen finns inte.');
    match.events.forEach((e, i) => {
      if (i >= start && e.team === 'against' && (from === 'start' || !e.added || !e.keeperId)) e.keeperId = keeperId;
    });
    match.keeperId = keeperId;
  }

  /* När matchtruppen ändras: en ensam målvakt som får sällskap behåller sina skott, och en målvakt
   * som tas bort (var inte med) lämnar sina till den som är kvar, eller till "inte valt". */
  function keepersAfterRosterChange(state, match, onlyBefore) {
    const now = matchKeepers(state, match.rosterIds).map((p) => p.id);
    if (onlyBefore && now.length > 1 && now.includes(onlyBefore)) {
      for (const e of match.events) if (e.team === 'against' && !e.keeperId) e.keeperId = onlyBefore;
      match.keeperId = match.keeperId || onlyBefore;
    }
    for (const e of match.events) if (e.keeperId && !now.includes(e.keeperId)) delete e.keeperId;
    if (now.length === 1) match.keeperId = now[0];
    else if (!now.includes(match.keeperId)) match.keeperId = null;
  }

  /* Räddningsprocent räknas på skott på mål. Mål när vår målvakt var uttagen (6 mot 5) belastar ingen.
   * missing = skott på mål där det inte går att veta vem som stod. */
  function keeperStats(state, match) {
    const players = {};
    let missing = 0;
    if (!tracksShots(match)) return { players, missing };
    const of = (id) => players[id] || (players[id] = { shots: 0, goals: 0, saves: 0 });
    const now = currentKeeper(state, match);
    if (now) of(now);
    for (const e of match.events) {
      if (e.team !== 'against' || !isOnTarget(e) || (e.type === 'goal' && e.strength === '6mot5')) continue;
      const id = eventKeeper(state, match, e);
      if (!id) { missing++; continue; }
      const x = of(id);
      x.shots++;
      if (e.type === 'goal') x.goals++;
      else x.saves++;
    }
    return { players, missing };
  }

  /* Flest skott först. */
  function keeperOrder(state, keepers) {
    return sortedPlayers(state, { includeArchived: true }).filter((p) => keepers[p.id])
      .sort((a, b) => keepers[b.id].shots - keepers[a.id].shots);
  }

  function createMatch(state, fields) {
    const checked = checkMatch(state, fields);
    const keepers = matchKeepers(state, checked.rosterIds).map((p) => p.id);
    if (fields.keeperId && !keepers.includes(fields.keeperId)) throw new Error('Välj en målvakt som är med i matchen.');
    const lines = suggestLines(state, checked.rosterIds);
    const match = {
      id: uid(),
      date: checked.date,
      opponent: checked.opponent,
      type: checked.type,
      venue: checked.venue,
      track: checked.track,
      rosterIds: checked.rosterIds,
      keeperId: fields.keeperId || (keepers.length === 1 ? keepers[0] : null),
      period: 1,
      events: [],
      finished: false,
      createdAt: Date.now(),
    };
    if (lines.length) match.lines = lines;
    state.matches.push(match);
    return match;
  }

  function getMatch(state, id) {
    return state.matches.find((m) => m.id === id) || null;
  }

  /* Ändra motståndare, datum eller trupp. En spelare som redan är registrerad
   * vid ett mål kan inte tas bort ur truppen, då skulle plus/minus bli fel. */
  function updateMatch(state, match, fields) {
    const checked = checkMatch(state, Object.assign({}, match, fields));
    for (const e of match.events) {
      const gone = (e.onIce || []).find((id) => !checked.rosterIds.includes(id));
      if (gone) throw new Error(getPlayer(state, gone).name + ' är registrerad vid ett mål och kan inte tas bort ur matchtruppen.');
    }
    const onlyBefore = onlyKeeper(state, match.rosterIds);
    Object.assign(match, checked);
    keepersAfterRosterChange(state, match, onlyBefore);
    if (match.lines) match.lines = linesForRoster(state, match.lines, match.rosterIds);
    return match;
  }

  function removeMatch(state, id) {
    state.matches = state.matches.filter((m) => m.id !== id);
  }

  /* Den pågående matchen, eller null. */
  function activeMatch(state) {
    return state.matches.find((m) => !m.finished) || null;
  }

  /* Matchens utespelare grupperade per femma, spelare utan femma sist. Tomma grupper utelämnas. */
  function rosterGroups(state, match) {
    const out = sortedPlayers(state, { includeArchived: true })
      .filter((p) => p.role !== 'mv' && match.rosterIds.includes(p.id));
    const lines = matchLines(state, match);
    const groups = lines.map((l) => ({ lineId: l.id, name: l.name, players: out.filter((p) => l.playerIds.includes(p.id)) }));
    groups.push({ lineId: null, name: 'Utan femma', players: out.filter((p) => !lines.some((l) => l.playerIds.includes(p.id))) });
    return groups.filter((g) => g.players.length);
  }

  /* Kontrollerar vilka som var inne vid ett mål som ger plus/minus.
   * Returnerar null om det är giltigt, annars ett felmeddelande. */
  function validateOnIce(state, match, onIce) {
    const ids = Array.from(new Set(onIce || []));
    if (ids.length < MIN_ON_ICE || ids.length > MAX_ON_ICE) {
      return 'Välj ' + MIN_ON_ICE + '–' + MAX_ON_ICE + ' utespelare (du har valt ' + ids.length + ').';
    }
    for (const id of ids) {
      const p = getPlayer(state, id);
      if (!p) return 'Okänd spelare.';
      if (p.role === 'mv') return p.name + ' är målvakt och ingår inte i plus/minus.';
      if (!match.rosterIds.includes(id)) return p.name + ' är inte med i dagens trupp.';
    }
    return null;
  }

  /* Lägger till en händelse.
   *   type:     'goal' eller 'shot'
   *   team:     'for' eller 'against'
   *   onTarget: bara för skott, false = ej på mål (utanför, över eller täckt)
   *   strength: bara för mål, se STRENGTHS
   *   onIce:    bara för mål som ger plus/minus, 3–6 utespelare, eller null = fylls i senare
   *   added:    true = tillagt i efterhand, så klockslaget säger inget om när det hände
   * Ett mål räknas automatiskt även som ett skott på mål i beräkningarna. */
  function addEvent(state, match, { type, team, onTarget, strength, onIce, period, added }) {
    if (type !== 'goal' && type !== 'shot') throw new Error('Okänd händelsetyp.');
    if (team !== 'for' && team !== 'against') throw new Error('Okänt lag.');
    const ev = { id: uid(), type, team, period: period || match.period, at: Date.now() };
    if (type === 'shot') ev.onTarget = onTarget !== false;
    if (type === 'goal') {
      if (!STRENGTHS.includes(strength)) throw new Error('Välj spelform.');
      ev.strength = strength;
      if (givesPlusMinus(strength) && onIce !== null) {
        const err = validateOnIce(state, match, onIce);
        if (err) throw new Error(err);
        ev.onIce = Array.from(new Set(onIce));
      }
    }
    if (added) ev.added = true;
    const keeper = team === 'against' && (added ? keeperInPeriod(state, match, ev.period) : currentKeeper(state, match));
    if (keeper) ev.keeperId = keeper;
    match.events.push(ev);
    return ev;
  }

  /* Målen som ger plus/minus där det inte är ifyllt vilka som var inne.
   * De räknas som mål och skott men ger inget plus/minus förrän spelarna är ifyllda. */
  function goalsMissingPlayers(match) {
    if (!tracksPlayers(match)) return [];
    return goalList(match).map((g) => g.event).filter((e) => givesPlusMinus(e.strength) && !e.onIce);
  }

  /* Senaste registreringen som syns i matchvyn: skott hoppas över när de inte förs. */
  function lastEvent(match) {
    return match.events.filter((e) => e.type === 'goal' || tracksShots(match)).pop() || null;
  }

  /* Ångra senaste registrering. Returnerar den borttagna händelsen eller null. */
  function undoLast(match) {
    const last = lastEvent(match);
    return last && removeEvent(match, last.id);
  }

  function removeEvent(match, eventId) {
    const i = match.events.findIndex((e) => e.id === eventId);
    if (i === -1) return null;
    return match.events.splice(i, 1)[0];
  }

  /* Rättning: tar bort det senaste skottet av en viss sort i en period.
   * Mål räknas inte hit. Returnerar skottet, eller null om det inte fanns något. */
  function removeShot(match, { team, onTarget, period }) {
    for (let i = match.events.length - 1; i >= 0; i--) {
      const e = match.events[i];
      if (e.type === 'shot' && e.team === team && e.period === period && isOnTarget(e) === onTarget) {
        return match.events.splice(i, 1)[0];
      }
    }
    return null;
  }

  /* ---------- Glömt byta period ---------- */

  /* Det som registrerades under spel i en period, i tidsordning. Rättningar i efterhand ingår inte.
   * gap = hela minuter sedan förra registreringen. */
  function periodEvents(match, period) {
    let prev = null;
    return match.events
      .filter((e) => e.period === period && !e.added && (e.type === 'goal' || tracksShots(match)))
      .map((event) => {
        const at = Number.isFinite(event.at) ? event.at : null;
        const gap = at !== null && prev !== null ? Math.max(0, Math.floor((at - prev) / 60000)) : 0;
        if (at !== null) prev = at;
        return { event, gap };
      });
  }

  /* Längsta uppehållet i perioden är troligen pausen. Returnerar { event, gap }, eller null om inget är långt nog. */
  function suggestPeriodStart(match, period) {
    let best = null;
    for (const x of periodEvents(match, period)) if (x.gap >= MIN_BREAK && (!best || x.gap > best.gap)) best = x;
    return best;
  }

  /* Flyttar händelsen och allt som registrerades efter den i samma period till nästa period.
   * Står en pågående match kvar i den gamla perioden byts den också. Svaret används för att ångra. */
  function moveToNextPeriod(match, eventId) {
    const start = match.events.findIndex((e) => e.id === eventId);
    if (start === -1) throw new Error('Händelsen finns inte.');
    const from = match.events[start].period, to = from + 1;
    if (!PERIODS.includes(to)) throw new Error('Det finns ingen period efter förlängningen.');
    const moved = match.events.slice(start).filter((e) => e.period === from && !e.added);
    for (const e of moved) e.period = to;
    const switched = !match.finished && match.period === from;
    if (switched) match.period = to;
    return { ids: moved.map((e) => e.id), from, to, switched };
  }

  function undoPeriodMove(match, move) {
    for (const e of match.events) if (move.ids.includes(e.id)) e.period = move.from;
    if (move.switched) match.period = move.from;
  }

  /* Alla mål i periodordning med ställningen efter varje mål.
   * Ett mål som läggs till i efterhand hamnar sist i sin period. */
  function goalList(match) {
    let goalsFor = 0, goalsAgainst = 0;
    return match.events.filter((e) => e.type === 'goal')
      .sort((a, b) => a.period - b.period)
      .map((event) => {
        if (event.team === 'for') goalsFor++;
        else goalsAgainst++;
        return { event, goalsFor, goalsAgainst };
      });
  }

  /* Rättning: ändra lag, period, spelform eller vilka som var inne. */
  function updateEvent(state, match, eventId, changes) {
    const ev = match.events.find((e) => e.id === eventId);
    if (!ev) throw new Error('Händelsen finns inte.');
    const next = Object.assign({}, ev, changes);
    if (next.team !== 'for' && next.team !== 'against') throw new Error('Okänt lag.');
    if (!PERIODS.includes(next.period)) throw new Error('Okänd period.');
    if (next.type === 'goal') {
      if (!STRENGTHS.includes(next.strength)) throw new Error('Välj spelform.');
      if (givesPlusMinus(next.strength) && next.onIce !== null) {
        const err = validateOnIce(state, match, next.onIce);
        if (err) throw new Error(err);
        next.onIce = Array.from(new Set(next.onIce));
      } else {
        delete next.onIce;
      }
    }
    Object.assign(ev, next);
    if (!('onIce' in next)) delete ev.onIce;
    if (ev.team === 'for') delete ev.keeperId;
    else if (!ev.keeperId) {
      const keeper = keeperInPeriod(state, match, ev.period);
      if (keeper) ev.keeperId = keeper;
    }
    return ev;
  }

  /* Förslag på vilka som är inne: femman från förra målet i Lika,
   * bara spelare som fortfarande är med i dagens trupp. */
  function suggestOnIce(match) {
    for (let i = match.events.length - 1; i >= 0; i--) {
      const e = match.events[i];
      if (e.type === 'goal' && e.strength === 'lika' && e.onIce) {
        return e.onIce.filter((id) => match.rosterIds.includes(id));
      }
    }
    return [];
  }

  /* ---------- Beräkningar ---------- */

  function emptyCounts() {
    const per = {};
    for (const p of PERIODS) per[p] = 0;
    return { total: 0, perPeriod: per };
  }

  function bump(counts, period) {
    counts.total++;
    counts.perPeriod[period] = (counts.perPeriod[period] || 0) + 1;
  }

  /* Mål och skott på mål. Skott sparade före uppdelningen saknar onTarget och räknas som på mål. */
  function isOnTarget(e) {
    return e.type === 'goal' || (e.type === 'shot' && e.onTarget !== false);
  }

  /* Andel skott på mål i hela procent, eller null om det inte finns några skott. */
  function onTargetPercent(onTarget, total) {
    return total ? Math.round((100 * onTarget) / total) : null;
  }

  /* Andel av skotten på mål som blev mål, i hela procent, eller null utan skott. */
  function scoringPercent(goals, onTarget) {
    return onTarget ? Math.round((100 * goals) / onTarget) : null;
  }

  /* Andel av skotten på mål som räddades. Täckta skott räknas som ej på mål och ingår inte.
   * Gäller laget: vilken målvakt som stod registreras inte. */
  function savePercent(goals, onTarget) {
    return onTarget ? 100 - scoringPercent(goals, onTarget) : null;
  }

  /* Mål per spelform, alltid sett från vårt lag: bp.against = insläppta när vi var färre. */
  function emptyStrengthGoals() {
    const r = {};
    for (const k of STRENGTHS) r[k] = { for: 0, against: 0 };
    return r;
  }

  /* Sammanställning av en match. shotsFor/shotsAgainst är alla skott, onTarget* är de på mål. */
  function matchSummary(state, match) {
    const goalsFor = emptyCounts(), goalsAgainst = emptyCounts();
    const shotsFor = emptyCounts(), shotsAgainst = emptyCounts();
    const onTargetFor = emptyCounts(), onTargetAgainst = emptyCounts();
    const strengthGoals = emptyStrengthGoals();
    const plusMinus = {};
    const players = tracksPlayers(match);
    for (const id of players ? match.rosterIds : []) {
      const p = getPlayer(state, id);
      if (p && p.role !== 'mv') plusMinus[id] = { plus: 0, minus: 0, net: 0 };
    }

    for (const e of match.events) {
      const isFor = e.team === 'for';
      if (e.type === 'shot' || e.type === 'goal') bump(isFor ? shotsFor : shotsAgainst, e.period);
      if (isOnTarget(e)) bump(isFor ? onTargetFor : onTargetAgainst, e.period);
      if (e.type !== 'goal') continue;
      bump(isFor ? goalsFor : goalsAgainst, e.period);
      strengthGoals[e.strength][e.team]++;
      if (!players || !givesPlusMinus(e.strength) || !e.onIce) continue;
      for (const id of e.onIce) {
        const p = getPlayer(state, id);
        if (p && p.role === 'mv') continue;
        if (!plusMinus[id]) plusMinus[id] = { plus: 0, minus: 0, net: 0 };
        if (isFor) plusMinus[id].plus++;
        else plusMinus[id].minus++;
      }
    }
    for (const id in plusMinus) plusMinus[id].net = plusMinus[id].plus - plusMinus[id].minus;

    const usedPeriods = PERIODS.filter(
      (p) => p <= 3 || match.period >= p || match.events.some((e) => e.period === p)
    );
    return { goalsFor, goalsAgainst, shotsFor, shotsAgainst, onTargetFor, onTargetAgainst, strengthGoals, plusMinus, keepers: keeperStats(state, match), periods: usedPeriods };
  }

  /* Säsongssummering: plus/minus per spelare och skott över alla matcher.
   * "Matcher" räknar de matcher spelaren var med i truppen.
   * finishedOnly: hoppa över en pågående match, så att vinster och förluster blir rätt.
   * types: räkna bara de här matchtyperna.
   * Skott räknas bara från matcher där skott förs (shotMatches), plus/minus bara där det förs (playerMatches).
   * shotGoals* är målen i matcherna med skott, och används till räddningsprocent och effektivitet. */
  function seasonSummary(state, { finishedOnly, types } = {}) {
    const players = {}, keepers = {};
    const matches = [];
    let missingKeeper = 0;   /* matcher där det går att välja målvakt men inte är gjort */
    let onTargetFor = 0, onTargetAgainst = 0;
    let shotsFor = 0, shotsAgainst = 0, goalsFor = 0, goalsAgainst = 0;
    let wins = 0, draws = 0, losses = 0, missingPlayers = 0;
    let shotMatches = 0, playerMatches = 0, shotGoalsFor = 0, shotGoalsAgainst = 0;
    const strengthGoals = emptyStrengthGoals();
    /* En rad per plats. 'okand' = matcher där platsen inte är angiven. */
    const perVenue = {};
    for (const v of VENUES.concat('okand')) perVenue[v] = { matches: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0 };
    const perPeriod = {};
    const measures = ['goalsFor', 'goalsAgainst', 'onTargetFor', 'onTargetAgainst', 'shotsFor', 'shotsAgainst'];
    for (const p of PERIODS) {
      perPeriod[p] = {};
      for (const k of measures) perPeriod[p][k] = 0;
    }

    const sorted = state.matches
      .filter((m) => (m.finished || !finishedOnly) && (!types || types.includes(m.type)))
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt));
    for (const m of sorted) {
      const s = matchSummary(state, m);
      const shots = tracksShots(m);
      if (tracksPlayers(m)) playerMatches++;
      if (shots) {
        shotMatches++;
        shotsFor += s.shotsFor.total;
        shotsAgainst += s.shotsAgainst.total;
        onTargetFor += s.onTargetFor.total;
        onTargetAgainst += s.onTargetAgainst.total;
        shotGoalsFor += s.goalsFor.total;
        shotGoalsAgainst += s.goalsAgainst.total;
      }
      goalsFor += s.goalsFor.total;
      goalsAgainst += s.goalsAgainst.total;
      const noKeeper = s.keepers.missing > 0 && matchKeepers(state, m.rosterIds).length > 0;
      if (noKeeper) missingKeeper++;
      for (const id in s.keepers.players) {
        const x = keepers[id] || (keepers[id] = { games: 0, shots: 0, goals: 0, saves: 0 });
        x.games++;
        for (const k of ['shots', 'goals', 'saves']) x[k] += s.keepers.players[id][k];
      }
      const missing = goalsMissingPlayers(m).length;
      missingPlayers += missing;
      for (const p of PERIODS) for (const k of measures) {
        if (shots || k.startsWith('goals')) perPeriod[p][k] += s[k].perPeriod[p];
      }
      for (const k of STRENGTHS) {
        strengthGoals[k].for += s.strengthGoals[k].for;
        strengthGoals[k].against += s.strengthGoals[k].against;
      }
      const venue = perVenue[m.venue || 'okand'];
      venue.matches++;
      venue.goalsFor += s.goalsFor.total;
      venue.goalsAgainst += s.goalsAgainst.total;
      if (s.goalsFor.total > s.goalsAgainst.total) { wins++; venue.wins++; }
      else if (s.goalsFor.total < s.goalsAgainst.total) { losses++; venue.losses++; }
      else { draws++; venue.draws++; }
      matches.push({
        id: m.id, date: m.date, opponent: m.opponent, type: m.type, venue: m.venue || null, tracksShots: shots, missingPlayers: missing, missingKeeper: noKeeper,
        goalsFor: s.goalsFor.total, goalsAgainst: s.goalsAgainst.total,
        shotsFor: s.shotsFor.total, shotsAgainst: s.shotsAgainst.total,
        onTargetFor: s.onTargetFor.total, onTargetAgainst: s.onTargetAgainst.total,
      });
      for (const id of tracksPlayers(m) ? m.rosterIds : []) {
        const p = getPlayer(state, id);
        if (!p || p.role === 'mv') continue;
        if (!players[id]) players[id] = { games: 0, plus: 0, minus: 0, net: 0 };
        players[id].games++;
      }
      for (const id in s.plusMinus) {
        if (!players[id]) players[id] = { games: 0, plus: 0, minus: 0, net: 0 };
        players[id].plus += s.plusMinus[id].plus;
        players[id].minus += s.plusMinus[id].minus;
      }
    }
    for (const id in players) players[id].net = players[id].plus - players[id].minus;

    return { players, keepers, missingKeeper, matches, wins, draws, losses, missingPlayers, shotMatches, playerMatches, shotGoalsFor, shotGoalsAgainst, perPeriod, perVenue, strengthGoals, shotsFor, shotsAgainst, onTargetFor, onTargetAgainst, goalsFor, goalsAgainst };
  }

  /* Säsongen som den visas och delas: avslutade matcher av de valda typerna. */
  function selectedSeason(state) {
    return seasonSummary(state, { finishedOnly: true, types: state.settings.seasonTypes });
  }

  /* En spelares plus/minus match för match i den valda säsongen, senaste matchen först.
   * total har samma siffror som säsongstabellen, eller null om spelaren inte finns där.
   * playerMatches = alla matcher där plus/minus fördes, även de spelaren inte var med i.
   * keeper = samma sak för den som har stått i mål. */
  function playerSeason(state, playerId) {
    const season = selectedSeason(state);
    const matches = [], kept = [];
    for (const x of season.matches) {
      const s = matchSummary(state, getMatch(state, x.id));
      if (s.plusMinus[playerId]) matches.push(Object.assign({}, x, s.plusMinus[playerId]));
      if (s.keepers.players[playerId]) kept.push(Object.assign({}, x, s.keepers.players[playerId]));
    }
    return { total: season.players[playerId] || null, matches: matches.reverse(), playerMatches: season.playerMatches,
      keeper: { total: season.keepers[playerId] || null, matches: kept.reverse() } };
  }

  /* Slår av eller på en matchtyp i säsongen. Den sista går inte att slå av. */
  function toggleSeasonType(state, type) {
    const now = state.settings.seasonTypes;
    const next = MATCH_TYPES.filter((t) => (t === type ? !now.includes(t) : now.includes(t)));
    if (!next.length) return false;
    state.settings.seasonTypes = next;
    return true;
  }

  /* ---------- Dela ---------- */

  /* T.ex. "1. Maja: 92 % (22 räddningar, 2 insläppta)" */
  function keeperLines(state, keepers) {
    return keeperOrder(state, keepers).map((p) => {
      const x = keepers[p.id];
      return playerLabel(state, p) + ': ' + percentText(savePercent(x.goals, x.shots)) + ' (' + x.saves + (x.saves === 1 ? ' räddning, ' : ' räddningar, ') + x.goals +
        (x.goals === 1 ? ' insläppt' : ' insläppta') + (x.games ? ', ' + x.games + (x.games === 1 ? ' match' : ' matcher') : '') + ')';
    });
  }

  function percentText(x) { return x === null ? '–' : x + ' %'; }

  function netText(n) { return n > 0 ? '+' + n : n < 0 ? '−' + -n : '0'; }

  /* Spelare med plus/minus, högst först, sedan på nummer. */
  /* key: 'net', 'plus', 'minus', 'games' (högst först) eller 'player' (samma ordning som i truppen).
   * reverse vänder på ordningen. Vid lika avgör bäst netto, sedan truppens ordning. */
  function plusMinusOrder(state, plusMinus, key = 'net', reverse = false) {
    const players = sortedPlayers(state, { includeArchived: true }).filter((p) => plusMinus[p.id]);
    if (key === 'player') return reverse ? players.reverse() : players;
    const x = (p) => plusMinus[p.id];
    return players.sort((a, b) => (x(b)[key] - x(a)[key]) * (reverse ? -1 : 1) || x(b).net - x(a).net);
  }

  /* " (6 av 8 matcher)" när något inte har förts i alla matcher, annars tomt. */
  function coverageText(n, all) { return n === all ? '' : ' (' + n + ' av ' + all + ' matcher)'; }

  function missingText(n) { return n ? ' (inte komplett, ' + n + ' mål saknar spelare)' : ''; }

  /* Matchen som text för sms, WhatsApp och liknande. */
  function matchText(state, match) {
    const s = matchSummary(state, match);
    const us = state.settings.teamName || 'Vi';
    const all = sortedPlayers(state, { includeArchived: true });
    const shots = (get) => 'på mål ' + get(s.onTargetFor) + '–' + get(s.onTargetAgainst) + ', alla skott ' + get(s.shotsFor) + '–' + get(s.shotsAgainst);
    const out = [
      us + ' – ' + match.opponent + ' ' + s.goalsFor.total + '–' + s.goalsAgainst.total,
      match.date + ', ' + MATCH_TYPE_LABELS[match.type].toLowerCase() + (match.venue ? ', ' + VENUE_LABELS[match.venue].toLowerCase() : '') + (match.finished ? '' : ' (pågår, ' + PERIOD_LABELS[match.period].toLowerCase() + ')'),
    ];
    if (tracksShots(match)) out.push('', 'Skott (' + us + ' – ' + match.opponent + ')');
    for (const p of tracksShots(match) ? s.periods : []) {
      if (!match.finished && p > match.period && !match.events.some((e) => e.period === p)) continue;
      out.push(PERIOD_SHORT[p] + ': ' + shots((c) => c.perPeriod[p]));
    }
    if (tracksShots(match)) out.push('Totalt: ' + shots((c) => c.total), '',
      'Vår räddningsprocent: ' + percentText(savePercent(s.goalsAgainst.total, s.onTargetAgainst.total)),
      'Vår effektivitet: ' + percentText(scoringPercent(s.goalsFor.total, s.onTargetFor.total)));
    const kept = keeperLines(state, s.keepers.players);
    if (kept.length) out.push('', 'Målvakter' + (s.keepers.missing ? ' (inte komplett)' : ''), ...kept);
    const goals = goalList(match);
    if (goals.length) out.push('', 'Mål');
    for (const g of goals) {
      const names = all.filter((p) => tracksPlayers(match) && (g.event.onIce || []).includes(p.id)).map((p) => playerLabel(state, p));
      out.push(g.goalsFor + '–' + g.goalsAgainst + ' ' + (g.event.team === 'for' ? us : match.opponent) + ' (' + PERIOD_SHORT[g.event.period] + ', ' +
        STRENGTH_LABELS[g.event.strength] + ')' + (names.length ? ', inne: ' + names.join(', ') : givesPlusMinus(g.event.strength) && tracksPlayers(match) ? ', spelare saknas' : ''));
    }
    if (tracksPlayers(match)) out.push('', 'Plus/minus' + missingText(goalsMissingPlayers(match).length));
    for (const p of plusMinusOrder(state, s.plusMinus)) {
      const x = s.plusMinus[p.id];
      out.push(playerLabel(state, p) + ': ' + netText(x.net) + ' (' + x.plus + ' plus, ' + x.minus + ' minus)');
    }
    return out.join('\n');
  }

  /* Säsongen som text. Bara avslutade matcher. */
  function seasonText(state) {
    const s = selectedSeason(state);
    const out = [
      (state.settings.teamName ? state.settings.teamName + ', säsongen (' : 'Säsongen (') + state.settings.seasonTypes.map((t) => MATCH_TYPE_LABELS[t].toLowerCase()).join(', ') + '), ' + s.matches.length + (s.matches.length === 1 ? ' match' : ' matcher'),
      'Vinster ' + s.wins + ', oavgjorda ' + s.draws + ', förluster ' + s.losses,
      'Mål ' + s.goalsFor + '–' + s.goalsAgainst,
    ];
    for (const v of VENUES) {
      const x = s.perVenue[v];
      if (x.matches) out.push(VENUE_LABELS[v] + ': vinster ' + x.wins + ', oavgjorda ' + x.draws + ', förluster ' + x.losses + ', mål ' + x.goalsFor + '–' + x.goalsAgainst);
    }
    if (s.shotMatches) {
      out.push('Skott' + coverageText(s.shotMatches, s.matches.length) + ': på mål ' + s.onTargetFor + '–' + s.onTargetAgainst + ', alla skott ' + s.shotsFor + '–' + s.shotsAgainst,
        'Vår räddningsprocent: ' + percentText(savePercent(s.shotGoalsAgainst, s.onTargetAgainst)),
        'Vår effektivitet: ' + percentText(scoringPercent(s.shotGoalsFor, s.onTargetFor)));
    }
    const kept = keeperLines(state, s.keepers);
    if (kept.length) out.push('', 'Målvakter' + (s.missingKeeper ? ' (inte komplett)' : ''), ...kept);
    if (s.playerMatches) out.push('', 'Plus/minus' + coverageText(s.playerMatches, s.matches.length) + missingText(s.missingPlayers));
    for (const p of plusMinusOrder(state, s.players)) {
      const x = s.players[p.id];
      out.push(playerLabel(state, p) + ': ' + netText(x.net) + ' (' + x.plus + ' plus, ' + x.minus + ' minus, ' + x.games + (x.games === 1 ? ' match)' : ' matcher)'));
    }
    out.push('', 'Matcher');
    for (const m of s.matches) out.push(m.date + ' ' + m.opponent + ' ' + m.goalsFor + '–' + m.goalsAgainst);
    return out.join('\n');
  }

  /* Säsongen för Excel: semikolon och BOM gör att svensk Excel öppnar filen rätt. */
  function seasonCsv(state) {
    const s = selectedSeason(state);
    const cell = (v) => {
      if (typeof v === 'number') return String(v);
      let t = String(v == null ? '' : v);
      if (/^[=+\-@]/.test(t)) t = "'" + t;   /* ska inte tolkas som en formel */
      return /[";\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    };
    const rows = [['Nummer', 'Spelare', 'Matcher', 'Plus', 'Minus', 'Netto']];
    for (const p of plusMinusOrder(state, s.players)) {
      const x = s.players[p.id];
      rows.push([p.number, displayName(state, p), x.games, x.plus, x.minus, x.net]);
    }
    rows.push([], ['Datum', 'Motståndare', 'Typ', 'Plats', 'Mål vi', 'Mål de', 'På mål vi', 'På mål de', 'Miss vi', 'Miss de', 'Alla skott vi', 'Alla skott de']);
    for (const m of s.matches) {
      rows.push([m.date, m.opponent, MATCH_TYPE_LABELS[m.type], m.venue ? VENUE_LABELS[m.venue] : '', m.goalsFor, m.goalsAgainst].concat(m.tracksShots ? [m.onTargetFor, m.onTargetAgainst,
        m.shotsFor - m.onTargetFor, m.shotsAgainst - m.onTargetAgainst, m.shotsFor, m.shotsAgainst] : ['', '', '', '', '', '']));
    }
    const keepers = keeperOrder(state, s.keepers);
    if (keepers.length) rows.push([], ['Nummer', 'Målvakt', 'Matcher', 'Skott på mål', 'Räddningar', 'Insläppta', 'Räddningsprocent']);
    for (const p of keepers) {
      const x = s.keepers[p.id], percent = savePercent(x.goals, x.shots);
      rows.push([p.number, displayName(state, p), x.games, x.shots, x.saves, x.goals, percent === null ? '' : percent]);
    }
    return '\ufeff' + rows.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
  }

  /* ---------- Säkerhetskopia ---------- */

  const BACKUP_APP = 'innebandystatistik';

  function createBackup(state, now) {
    return JSON.stringify({ app: BACKUP_APP, savedAt: nowText(now), data: state });
  }

  /* Klockslaget är med så att flera kopior från samma dag går att skilja åt.
   * Punkt i stället för kolon, eftersom kolon inte är tillåtet i filnamn. */
  function backupName(state, now) {
    return filePrefix(state) + '-' + nowText(now).replace(' ', '-').replace(':', '.') + '.txt';
  }

  /* Matchfil: en enda match och spelarna i den, för att läggas till i en annan telefon.
   * Samma format som en säkerhetskopia, så att den kontrolleras på samma sätt. */
  function createMatchFile(state, match, now) {
    const data = {
      schema: SCHEMA_VERSION, lines: [], matches: [match],
      players: state.players.filter((p) => match.rosterIds.includes(p.id)),
    };
    return JSON.stringify({ app: BACKUP_APP, kind: 'match', savedAt: nowText(now), data });
  }

  function matchFileName(match) {
    return ['match', fileWord(match.opponent), match.date].filter(Boolean).join('-') + '.txt';
  }

  /* Lägger till matchen från en matchfil. Ändrar inte state utan returnerar ett nytt läge,
   * så att användaren kan godkänna först. Finns matchen redan ersätts den (replaced = den gamla).
   * Spelare känns igen på id, annars på namn. Okända läggs till i truppen (added). */
  function importMatch(state, incoming) {
    const next = JSON.parse(JSON.stringify(state));
    const match = JSON.parse(JSON.stringify(incoming.matches[0]));
    const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
    const ids = {}, added = [];
    for (const p of incoming.players) if (getPlayer(next, p.id)) ids[p.id] = p.id;
    for (const p of incoming.players) {
      if (ids[p.id]) continue;
      const free = next.players.filter((x) => same(x.name, p.name) && !Object.values(ids).includes(x.id));
      const known = free.find((x) => x.number === p.number) || (free.length === 1 ? free[0] : null);
      if (known) { ids[p.id] = known.id; continue; }
      const player = Object.assign({}, p, { archived: false });
      if (next.players.some((x) => !x.archived && x.number != null && x.number === p.number)) player.number = null;
      next.players.push(player);
      added.push(player);
      ids[p.id] = p.id;
    }
    match.rosterIds = match.rosterIds.map((id) => ids[id]);
    for (const e of match.events) if (e.onIce) e.onIce = e.onIce.map((id) => ids[id]);
    for (const l of match.lines || []) l.playerIds = l.playerIds.map((id) => ids[id]);
    for (const x of [match].concat(match.events)) if (x.keeperId) x.keeperId = ids[x.keeperId];
    match.finished = true;
    const i = next.matches.findIndex((m) => m.id === match.id);
    const replaced = i === -1 ? null : next.matches[i];
    /* Målvakter som är ifyllda här men saknas i filen behålls. */
    const keeps = (id) => id && match.rosterIds.includes(id);
    if (replaced && !match.keeperId && !match.events.some((e) => e.keeperId)) {
      for (const e of match.events) {
        const old = replaced.events.find((x) => x.id === e.id);
        if (old && e.team === 'against' && keeps(old.keeperId)) e.keeperId = old.keeperId;
      }
      if (keeps(replaced.keeperId)) match.keeperId = replaced.keeperId;
    }
    if (replaced && !match.venue) match.venue = replaced.venue;   /* en ifylld plats försvinner inte */
    if (replaced) next.matches[i] = match;
    else next.matches.push(match);
    return { state: next, match, replaced, added };
  }

  /* Läser en säkerhetskopia eller matchfil (kind: 'backup' eller 'match'). Allt kontrolleras innan något
   * används, så att en trasig eller främmande fil aldrig kan ersätta datan i telefonen. */
  function readBackup(text) {
    let raw;
    try { raw = JSON.parse(String(text).replace(/^\ufeff/, '')); } catch (e) { raw = null; }
    if (!raw || raw.app !== BACKUP_APP || !raw.data) throw new Error('Filen är inte från Innebandystatistik.');
    if (raw.data.schema > SCHEMA_VERSION) throw new Error('Filen kommer från en nyare version av appen. Ladda om sidan och försök igen.');
    const ok = (cond) => { if (!cond) throw new Error('Filen är skadad och kan inte läsas in.'); };
    const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
    const isId = (x) => typeof x === 'string' && /^[a-z0-9]+$/i.test(x);
    const isText = (x) => typeof x === 'string';
    const unique = (list) => new Set(list.map((x) => x.id)).size === list.length;
    const d = raw.data;
    ok(isObj(d) && Array.isArray(d.players) && Array.isArray(d.lines) && Array.isArray(d.matches));
    for (const p of d.players) {
      ok(isObj(p) && isId(p.id) && isText(p.name) && (p.nickname == null || isText(p.nickname)) && ['ute', 'mv'].includes(p.role));
      ok(p.number == null || (Number.isInteger(p.number) && p.number >= 0 && p.number <= 99));
    }
    const known = new Set(d.players.map((p) => p.id));
    const areKnown = (ids) => Array.isArray(ids) && ids.every((id) => known.has(id));
    for (const l of d.lines) ok(isObj(l) && isId(l.id) && isText(l.name) && areKnown(l.playerIds));
    for (const m of d.matches) {
      ok(isObj(m) && isId(m.id) && isText(m.opponent) && /^\d{4}-\d\d-\d\d$/.test(m.date) && areKnown(m.rosterIds));
      ok(PERIODS.includes(m.period) && Array.isArray(m.events));
      ok(m.lines === undefined || (Array.isArray(m.lines) && m.lines.every((l) => isObj(l) && isId(l.id) && isText(l.name) &&
        areKnown(l.playerIds) && l.playerIds.every((id) => m.rosterIds.includes(id)))));
      for (const e of m.events) {
        ok(isObj(e) && isId(e.id) && ['goal', 'shot'].includes(e.type) && ['for', 'against'].includes(e.team) && PERIODS.includes(e.period));
        ok(e.type !== 'goal' || STRENGTHS.includes(e.strength));
        ok(e.onIce === undefined || areKnown(e.onIce));
        ok(e.keeperId === undefined || m.rosterIds.includes(e.keeperId));
      }
      ok(m.keeperId == null || m.rosterIds.includes(m.keeperId));
      ok(unique(m.events));
    }
    ok(unique(d.players) && unique(d.lines) && unique(d.matches));
    const kind = raw.kind === 'match' ? 'match' : 'backup';
    ok(kind === 'backup' || d.matches.length === 1);
    return { kind, state: normalize(d), savedAt: /^\d{4}-\d\d-\d\d( \d\d:\d\d)?$/.test(raw.savedAt) ? raw.savedAt : null };
  }

  /* ---------- Lagring ---------- */

  /* Gör om sparad data till aktuellt format och fyller i det som saknas. */
  function normalize(raw) {
    const s = emptyState();
    if (!raw || typeof raw !== 'object') return s;
    s.settings = Object.assign(defaultSettings(), raw.settings && typeof raw.settings === 'object' ? raw.settings : {});
    s.settings.teamName = cleanTeamName(s.settings.teamName);
    const types = s.settings.seasonTypes;
    s.settings.seasonTypes = MATCH_TYPES.filter((t) => Array.isArray(types) && types.includes(t));
    if (!s.settings.seasonTypes.length) s.settings.seasonTypes = defaultSettings().seasonTypes;
    s.players = Array.isArray(raw.players) ? raw.players : [];
    s.lines = Array.isArray(raw.lines) ? raw.lines : [];
    s.matches = Array.isArray(raw.matches) ? raw.matches : [];
    for (const m of s.matches) {
      if (!Array.isArray(m.events)) m.events = [];
      if (!Array.isArray(m.rosterIds)) m.rosterIds = [];
      if (!m.period) m.period = 1;
      if (!MATCH_TYPES.includes(m.type)) m.type = 'serie';
      if (!TRACKS.includes(m.track)) m.track = 'allt';
      if (!VENUES.includes(m.venue)) m.venue = null;
      if (!m.keeperId) m.keeperId = null;
    }
    return s;
  }

  function load(storage) {
    try {
      const text = storage.getItem(STORAGE_KEY);
      return text ? normalize(JSON.parse(text)) : emptyState();
    } catch (e) {
      return emptyState();
    }
  }

  function save(storage, state) {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  return {
    SCHEMA_VERSION, STORAGE_KEY, PERIODS, PERIOD_LABELS, PERIOD_SHORT, MIN_BREAK,
    STRENGTHS, STRENGTH_LABELS, givesPlusMinus, MATCH_TYPES, MATCH_TYPE_LABELS, VENUES, VENUE_LABELS, TRACKS, TRACK_LABELS, tracksShots, tracksPlayers, MIN_ON_ICE, MAX_ON_ICE, MAX_ROSTER, LINE_SIZE,
    uid, todayISO, nowText, emptyState,
    defaultSettings, MAX_TEAM_NAME, setTeamName, filePrefix, displayName, playerLabel,
    addPlayer, updatePlayer, restorePlayer, getPlayer, sortedPlayers, removePlayer, isPlayerUsed,
    addLine, getLine, updateLine, removeLine, lineOfPlayer,
    matchKeepers, currentKeeper, eventKeeper, againstEvents, setKeeper, keeperOrder,
    createMatch, getMatch, updateMatch, removeMatch, activeMatch, rosterGroups, linesForRoster, matchLines, movePlayer, addMatchLine, setMatchLines, validateOnIce, addEvent, lastEvent, undoLast, removeEvent, removeShot, periodEvents, suggestPeriodStart, moveToNextPeriod, undoPeriodMove, goalList, goalsMissingPlayers, updateEvent, suggestOnIce,
    isOnTarget, onTargetPercent, scoringPercent, savePercent, matchSummary, seasonSummary, selectedSeason, playerSeason, toggleSeasonType, plusMinusOrder, netText,
    matchText, seasonText, seasonCsv, createBackup, backupName, readBackup, createMatchFile, matchFileName, importMatch,
    normalize, load, save,
  };
});
