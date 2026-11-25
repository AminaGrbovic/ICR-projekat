# PAWS unaprjeđenja projekta

## Status

- Faza 1 - analiza projekta i plan implementacije: zavrsena
- Faza 2 - backend validacija obaveznih i opcionih polja: zavrsena
- Faza 3 - logika rezervacija i provjera dostupnosti: preostala
- Faza 4 - dinamicna frontend forma rezervacija: preostala
- Faza 5 - frontend validacija svih formi: preostala
- Faza 6 - zajednicki vizuelni identitet i navigacija: preostala
- Faza 7 - redizajn dashboarda i CRUD prikaza: preostala
- Faza 8 - notifikacije, animacije i responsive dizajn: preostala
- Faza 9 - integraciono testiranje i zavrsna provjera: preostala

## Odabrana arhitektura i pravila

- Postojeca React/Express/MongoDB/Mongoose arhitektura se ne mijenja.
- Postojece rute i uloge admin i owner ostaju neizmijenjene.
- `VITE_API_URL=/api` i Vite proxy na `http://127.0.0.1:3000` su ispravni za lokalni razvoj.
- Rezervacije trenutno nemaju status u modelu i nemaju trajanje.
- Prije uvođenja radnog vremena dodati centralnu konfiguraciju od 08:00 do 16:00 u 30-minutnim intervalima.
- Backend mora biti konačni autoritet dostupnosti; frontend provjera samo poboljšava iskustvo.
- Za race condition razmotriti atomicki unikatan indeks samo poslije odobrenja, jer je to minimalna strukturalna izmjena baze.
- Loƒzinka se ne smije zahtijevati prilikom izmjene vlasnika.
- PATCH ili djelimicni PUT mora ostati podrzan kao update bez zahtjeva za svim poljima.

## Analiza entiteta

### Vlasnik

- Backend model: `ime`, `prezime`, `adresa`, `tel`, `email`, `username`, `password`, `status`.
- Stvarna postojeća logika zahtijeva sve osnovne podatke pri registraciji.
- `password` je obavezan samo pri registraciji ili eksplicitnoj promjeni lozinke.

### Ljubimac

- Model: `ime`, `vrsta`, `rasa`, `pol`, `datum_rodjenja`, `tezina`, `vlasnik_id`, `status`.
- Prioritet obaveznih polja za validaciju: `ime`, `vrsta`, `vlasnik_id`.
- Pol, datum rodenja, rasa i tezina mogu ostati opciona samo ako poslovna logika potvrdi da ih ne treba zahtijevati.
- Vlasnik se ne smije mijenjati kroz owner update rutu.

### Veterinar

- Model: `ime`, `prezime`, `specijalizacija`, `kontakt`, `status`.
- Preporucena obavezna polja: `ime`, `prezime`, `specijalizacija`, `kontakt`.
- Kontakt moze biti telefon ili email, ali mora biti ispravan format nakon definisanja poslovnog pravila.

### Lijek

- Model: `naziv`, `cijena`.
- Obavezni podaci: `naziv` i nenegativna `cijena`.

### Rezervacija

- Model: `datum`, `vlasnik_id`, `ljubimac_id`, `veterinar_id`.
- Sve cetiri vrijednosti su neophodne.
- Trenutna provjera povezuje samo tacno identicno vrijeme.
- Ne postoji status rezervacije, trajanje termina niti radno vrijeme.
- Trenutni endpoint brise rezervaciju umjesto da cuva status otkazivanja.

## Stanje postojeće baze

Proveden je read-only audit baze `vet_ambulanta`:

- owners: 0 dokumenata
- pets: 0 dokumenata
- vets: 1 dokument
- medicines: 0 dokumenata
- reservations: 0 dokumenata
- admins: 1 dokument
- counters: 2 dokumenata
- Jedan veterinar ima prazne ili nedostajuce `prezime`, `specijalizacija` i `kontakt`.
- Nema rezervacija i nema postojećih statusnih vrijednosti za rezervacije.

Pri strogoj validaciji veterinarskih zapisa treba obraditi jednog starenog/velicinski nepotpunog veterinara bez brisanja ili izmisljanja podataka.

## Konkretni problemi otkriveni u analizi

- Rezervacija koristi samo tacno podudaranje datuma, bez intervalnog preklapanja.
- Frontend salje ISO datetime string, backend ga konvertuje u MongoDB Date.
- Prelaz iz vremena nije centralizovan i nema razdvajanje za datum i vrijeme u formi.
- Frontend FormDialog ima samo HTML validaciju, bez polja-po-polju srpskih poruka.
- Pets, vets i medicines forme trenutno oznacavaju mnoga polja kao opciona iako su deo poslovno obaveznog entiteta.
- Dashboard prikazuje samo osnovne liste i ne racuna danasnje, predstojece i zavrsene termine.
- Genericke poruke i dio UI teksta ostaju na engleskom jeziku.
- Delete operacije rezervacije i vlasnika su statusne/brisace akcije koje nemaju moderan potvrdu modal u svim formama.
- Validacija ruta za Pet, Vet i Medicine trenutno nije povezana sa validatorima.
- Nema testnog okvira za backend integracione testove.

## Plan po fazama

### Faza 2

- Dodati srpske backend validatore za pet, vet i medicine.
- Razlikovati create i partial update validaciju.
- Dodati required i format pravila u Mongoose modele bez prisilnog migracije starih dokumenata.
- Bezbedno preslikati validacione greske u postojeći 422 format.

### Faza 3

- Dodati centralnu konfiguraciju trajanja 30 minuta i radnog vremena 08:00-16:00.
- Dodati intervalnu provjeru preklapanja i provjeru ljubimcevog termina.
- Dodati 409 odgovore i dostupnosne API endpoint-e.
- Razmotriti atomicku MongoDB zastitu poslije odobrenja promjene indeksa.

### Faza 4

- Odvojiti datum i vrijeme u reservation formi.
- Dinamicki prikazati veterinare i termine prema dostupnosti.
- Sacuvati ostale vrijednosti forme pri promjeni termina.

### Faza 5

- Uvesti frontend validaciju i srpske poruke za svako polje.
- Dodati zastitu od dvostrukog slanja i praznih payload-a.

### Faza 6

- Dosljedno preuzeti boju PAWS identiteta u cijelom UI-ju.
- Poboljsati sidebar, topbar i responsive navigaciju.

### Faza 7

- Redizajnirati dashboard iz stvarnih podataka i uloge.
- Poboljsati cards/tabele i forme uz postojece komponente.

### Faza 8

- Dodati srpske toast poruke, loading/empty/error stanja i accessible modal behaviour.

### Faza 9

- Izvršiti auth, rezervaciono i responsive testiranje.
- Pokrenuti frontend build i backend API provjere.

## Izmjene izvedene u analitičkoj fazi

- Fajl `src/config/database.js` sada podrzava `MONGODB_DB` i bazu iz URI-ja.
- U `.env` je postavljen naziv postojece baze `vet_ambulanta`.
- Nije mijenjano arhitekturalno ponašanje, entiteti, rute, dozvole niti podaci u bazi.

## Testovi Faze 1

- `/api/health` vraća status ok.
- Registration API vraća 201, login isti nalog vraća 200.
- Read-only MongoDB audit zavrsen bez izmjene stvarnih dokumenata.
- Frontend build: izvrsava se kao posljednja provjera faze.

## Faza 2 - tabela polja i rezultat implementacije

### Vlasnik

| Polje | Kreiranje/registracija | Izmjena | Automatski generisano |
|---|---|---|---|
| ime | obavezno | opciono, ali ne smije biti prazno ako se salje | ne |
| prezime | obavezno | opciono, ali ne smije biti prazno ako se salje | ne |
| adresa | obavezno | opciono, ali ne smije biti prazna ako se salje | ne |
| tel | obavezno | opciono, ali ne smije biti prazan ako se salje | ne |
| email | obavezno, ispravan format i jedinstvenost | opciono, ispravan format i jedinstvenost | ne |
| username | obavezno i jedinstveno | opciono i jedinstveno ako se mijenja | ne |
| password | obavezno pri registraciji, najmanje 6 znakova | opciono; prazno znaci bez promjene lozinke | ne |
| vlasnik_id | ne | ne | da |
| status | ne | ne | da, pocetna vrijednost 1 |

### Ljubimac

| Polje | Kreiranje | Izmjena | Automatski generisano |
|---|---|---|---|
| ime | obavezno | opcionalno; ne smije biti prazno | ne |
| vrsta | obavezna | opciona; ne smije biti prazna | ne |
| rasa | opciono | opciono | ne |
| pol | opciono | opciono | ne |
| datum_rodjenja | opciono, format YYYY-MM-DD i ne u buducnosti | opciono i ista pravila | ne |
| tezina | opciono, mora biti pozitivan broj ako postoji | opciono i ista pravila | ne |
| vlasnik_id | obavezan za administrativno kreiranje; owner dobija svoj ID iz autentifikacije | admin moze mijenjati, owner ga ne smije mijenjati | ne |
| ljubimac_id | ne | ne | da |
| status | ne | ne | da, pocetna vrijednost 1 |

### Veterinar

| Polje | Kreiranje | Izmjena | Automatski generisano |
|---|---|---|---|
| ime | obavezno | opciono; ne smije biti prazno | ne |
| prezime | obavezno | opciono; ne smije biti prazno | ne |
| specijalizacija | obavezna | opciona; ne smije biti prazna | ne |
| kontakt | obavezan | opciono; ne smije biti prazan | ne |
| veterinar_id | ne | ne | da |
| status | ne | ne | da, pocetna vrijednost 1 |

Postojeci nepotpun veterinar iz baze nije mijenjan niti brisan. Njegove podatke omoguceno je dopuniti PUT zahtjevom.

### Lijek

| Polje | Kreiranje | Izmjena | Automatski generisano |
|---|---|---|---|
| naziv | obavezan i jedinstven po nazivu | opciono i jedinstveno | ne |
| cijena | obavezna, broj veci ili jednak nuli | opciona, ista pravila | ne |
| lijek_id | ne | ne | da |

### Rezervacija

| Polje | Kreiranje | Izmjena u ovoj fazi | Automatski generisano |
|---|---|---|---|
| datum | obavezan, ispravan datum, ne u proslosti | nije implementirana izmjena rezervacije u ovoj fazi | ne |
| ljubimac_id | obavezan pozitivan ID | nije implementirana izmjena | ne |
| veterinar_id | obavezan pozitivan ID | nije implementirana izmjena | ne |
| vlasnik_id | ne | ne | da iz vlasnika ljubimca |
| rezervacija_id | ne | ne | da |

### Administrativni nalog

| Polje | Kreiranje | Izmjena | Automatski generisano |
|---|---|---|---|
| username | obavezno iz ADMIN_USERNAME | nema postojuce izmjene | ne |
| password | obavezna iz ADMIN_PASSWORD | nema postojece izmjene | heširano |
| admin_id | ne | ne | da |

## Izmijenjeni i novi fajlovi Faze 2

- `src/validators/entities.js` - novi validatori za ljubimce, veterinare i lijekove.
- `src/validators/auth.js` - srpske poruke i stroga registraciona/update validacija.
- `src/validators/reservation.js` - srpske poruke i pozitivan ID.
- `src/routes/pets.js` - validatori kreiranja i izmjene.
- `src/routes/vets.js` - validatori kreiranja i izmjene.
- `src/routes/medicine.js` - validatori kreiranja i izmjene.
- `src/models/Owner.js` - trim, maksimalne duzine, obavezna polja i email format.
- `src/models/Pet.js` - obavezna osnovna polja, format datuma i pozitivna tezina.
- `src/models/Vet.js` - trim i maksimalne duzine, bez novih obaveznih modelskih zahtjeva radi postojećeg nepotpunog veterinarskog zapisa.
- `src/models/Medicine.js` - obavezan naziv i nenegativna cijena.
- `src/models/Reservation.js` - obavezne ID i date vrijednosti na modelskom nivou.
- `src/services/authService.js` - srpske jedinstvenosti, lowercase email i password bez nepozeljnog trimovanja.
- `src/services/ownerService.js` - lower/unique email provjera i srpske poruke.
- `src/services/petService.js` - servisna validacija obaveznih, opcionalnih i referentnih vrijednosti.
- `src/services/vetService.js` - servisna validacija kreiranja i djelimicne izmjene.
- `src/services/medicineService.js` - validacija cijene i jedinstvenosti naziva.
- `src/app.js` - srpske 422/500 poruke i bezbjedan log terminala.

## Testovi Faze 2

- Backend sintaksna provjera: uspjesna.
- Frontend production build: uspjesan.
- Neispravna registracija: 422.
- Validna registracija: 201.
- Duplikat emaila i korisnickog imena: 422.
- Validna prijava: 200.
- Djelimicna izmjena vlasnika bez lozinke: 200.
- Neispravan ljubimac: 422.
- Validno kreiranje i djelimicna izmjena ljubimca: 201 i 200.
- Neispravan veterinar: 422.
- Validno kreiranje i djelimicna izmjena veterinara: 201 i 200.
- Neispravan lijek i negativna cijena: 422.
- Validno kreiranje, duplikat naziva i djelimicna izmjena lijeka: 201, 422 i 200.
- API brisanje privremenog lijeka, veterinara, ljubimca i vlasnika: sva 200.
- Ponovna provjera broja zapisa: nema privremenih vlasnika, ljubimaca, veterinara ili lijekova Phase2/Debug.
- MongoDB audit poslije testa: owners 0, pets 0, vets 1, medicines 0, reservations 0.

## Problemski slucajevi i preostalo

- Atlas je jednom privremeno imao izborno stanje `no primary`; ponovni test nakon stabilizacije je prosao.
- Faza 2 ne mijenja postojece podatke niti brojac ID-jeva na kraju testa.
- Nema promijenjenog statusa ili podataka postojećeg veterinara.
- Poslovna logika rezervacija i intervalna dostupnost ostaju za Fazu 3.
- Frontend forme i moderni redesign ostaju za Fazе 4-8.
