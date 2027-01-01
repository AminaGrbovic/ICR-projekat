# PAWS veterinarska ambulanta

PAWS je React/Vite i Node.js/Express aplikacija za upravljanje veterinarskom ambulantom. Podaci se čuvaju u MongoDB/Mongoose bazi.

## Uloge

- **Vlasnik**: upravlja svojim ljubimcima, rezervacijama i zdravstvenim kartonima.
- **Veterinar**: pregleda dodijeljene termine i evidentira medicinske preglede koje mu odgovaraju.
- **Administrator**: upravlja vlasnicima, ljubimcima, veterinarima, lijekovima i svim rezervacijama.

## Glavne funkcionalnosti

- Zajedničku prijavu za sve tri uloge i 60-minutne JWT sesije.
- Statusne rezervacije `PENDING`, `CONFIRMED`, `COMPLETED`, `CANCELLED` i `NO_SHOW`.
- Radno vrijeme, dostupnost termina i intervalnu provjeru zauzetosti.
- Medicinske preglede, terapije, preporučene kontrole i zdravstvene kartone.
- Notifikacije i podsjetnike za vlasnike i veterinare.
- Arhiviranje vlasnika, ljubimaca i veterinara bez fizičkog brisanja istorijskih podataka.
- JWT opoziv odjavom i sigurnu promjenu lozinke sa poništenjem prethodnih sesija.

## Pokretanje

Iz glavnog direktorijuma:

```powershell
npm ci
Copy-Item .env.example .env
npm run dev:all
```

Backend je podrazumijevano na `http://127.0.0.1:3000`, a frontend na `http://localhost:5173`. Swagger je dostupan na `/api-docs`.

Za `.env` postavite stvarni `MONGODB_URI`, `JWT_SECRET`, `ADMIN_USERNAME` i `ADMIN_PASSWORD`. Nemojte koristiti primjer kredencijala u produkciji.

## Testovi i provjere

```powershell
npm test
npm run test --workspace=frontend
npm audit
npm run build --workspace=frontend
git diff --check
```

GitHub Actions CI pokreće iste backend i frontend testove, npm audit i production build na Node.js 22.

## Konfiguracija

- Render i Vercel konfiguracija ostaje van izvornog koda.
- Frontend koristi `VITE_API_URL`; lokalna podrazumijevana vrijednost je `/api`.
- Produkcijske tajne ne čuvati u Git repozitorijumu. `.env`, `node_modules` i `dist` su isključeni u `.gitignore`.
