# Innebandystatistik

App för telefonen där en ledare för plus/minus, skott och målvakter under innebandymatcher.
Den används live vid sidan av planen, så registreringen måste gå snabbt och fungera utan nät.
Appen är utlagd på https://sh-appar.github.io/innebandy-statistik/ och används på riktigt.

## Filer
- `core.js`: datamodell, lagring och alla beräkningar. Inget om utseendet här.
- `index.html`: allt som syns, med utseende och kod i samma fil.
- `sw.js`: gör att appen fungerar offline och hämtar nya versioner.
- `bump.js`: märker filerna med rätt version före publicering.
- `IDEER-innebandystatistik.md`: önskemål och version 2. Lägg nya idéer där, bygg dem inte direkt.

## Regler
- Matcher och trupp finns bara i användarens telefon. Äldre sparade matcher, säkerhetskopior och
  matchfiler måste alltid gå att läsa. Ändras datamodellen: höj `SCHEMA_VERSION` och testa med äldre data.
- All statistik räknas fram ur matchens händelselista. Spara aldrig ett uträknat värde.
- Det som inte har förts är okänt, inte noll, och hålls utanför statistiken.
- Appen ska inte behöva några paket. `puppeteer-core` är bara för testerna.
- Texterna i appen är på svenska. Ändras en funktion ska även hjälpen i appen uppdateras.

## Testa och publicera
- `npm test` kör alla tester. `npm run test:core` kör bara beräkningarna och går snabbast.
- Nya beräkningar får test i `test/core.test.js`, nya skärmfunktioner i `test/ui/`.
- Efter ändringar i `core.js` eller `index.html`: kör `npm run release`, som märker versionen och testar.
- Att skicka upp till GitHub kan uppdatera den riktiga appen. Fråga alltid först.
