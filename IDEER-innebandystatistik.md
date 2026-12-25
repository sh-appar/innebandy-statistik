# Idéer – Innebandystatistik

Idéer och förbättringar som inte ingår i version 1. Den övergripande app-backloggen ligger i `mina app ideer/BACKLOG.md`.

*Påbörjad: 2026-12-14*

---

## Skönhetsfixar

- **Matchtröja i stället för cirkel runt tröjnumret.** I truppen (och där nummer visas som etikett) ritas numret i en liten tröjsiluett i stället för den blå cirkeln. Målvakter kan få en tröja i annan färg. *Tillagd 2026-12-14.*

## Förbättringar av appen

*Tillagda 2026-12-16.*

- **Dela på jobbet:** en person för plus/minus och en för skott på varsin telefon, och appen slår ihop dem till en match. Större ändring. *Tillagd 2026-12-17.*
- **Dela upp i säsonger,** t.ex. 2026/27 och 2027/28. I version 1 räknas alla avslutade matcher som en säsong.
- **Anteckning per match:** några rader fritext, t.ex. "två ordinarie borta".
- **Dela utan spelare:** ett val när en match eller säsong delas, så att bara resultat och skott skickas, utan namn och plus/minus. Bra för större grupper.
- **Mörkt läge.**

## Version 2 (bestämd som nästa steg)

- **Gemensam lagring på nätet**, så att tränaren ser statistiken live i sin egen telefon och datan inte är bunden till en enda telefon. Kräver någon form av inloggning eller lagkod.
- **Skottstatistik live** för spelarna under match, t.ex. på tränarens telefon eller en surfplatta vid bänken. Plus/minus behöver inte vara live.

## Senare versioner

- Skott per spelare, målskyttar och assist.
- Statistik per femma.
- **Mer ur datan som redan finns** *(tillagd 2026-12-16)*: snitt per match, skottandel (hur stor del av alla skott som var våra), första målet (hur ofta vi gör 1–0 och hur det går då) och spelarpar (vilka som ofta är inne tillsammans vid mål).
- **Kräver ny registrering** *(tillagd 2026-12-16)*: PP och BP i procent (utvisningar).

## Plugins till Claude

*Tillagd 2026-12-25.* Plugins gör Claude bättre på att bygga appen. Inget av dem följer med in i appen. Valda bland de plugins som är granskade av Anthropic eller en partner, utifrån beskrivningarna. Inget är provat än. Installeras med /plugin i Claude Code, och kräver troligen en ny session.

**Förslag nu:**

- **Design** (Anthropic): granskning av appen som den är. Tillgänglighetsgranskning (kontrast, knappar minst 44 × 44, skärmläsare), designgranskning (användbarhet, vad som syns först) och gränssnittstexter (knappar, felmeddelanden). Fungerar utan Figma och andra kopplingar. Exemplen är på engelska, texterna skrivs ändå på svenska.
- **Axe Accessibility** (Deque, partner): mäter och rättar tillgänglighet, till exempel kontrast. Kompletterar Design.

**Kanske senare:**

- **Smooth UX** (partner): att varje tryck ger tydlig respons. Kan passa matchvyn.
- **frontend-design** (Anthropic): bygger ett nytt, eget utseende. Bara om appen ska få en ny stil. Uppmuntrar djärva val, vilket är fel riktning för snabb registrering under match.

**Inför version 2 (gemensam lagring):**

- **Supabase** eller **Firebase** (partner): databas, inloggning och live-uppdatering. Välj när det blir dags, utifrån kostnad och hur laget ska logga in.

**Behövs inte:** playwright (webbläsartester görs redan), code-review och Security Guidance (finns redan), Data (diagram finns redan via dataviz), Vercel och AWS Amplify (GitHub Pages räcker), exotool (skulle ersätta appen i stället för att förbättra den).
