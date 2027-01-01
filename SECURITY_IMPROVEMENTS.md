# PAWS sigurnosna poboljšanja

## Implementirano

- Telefon je ograničen na 10 znakova nakon trimovanja na frontendu i backendu.
- Naziv lijeka i cijena su obavezni; cijena ne smije biti negativna.
- Ljubimci zahtijevaju ime, vrstu, rasu, pol, datum rođenja i pozitivnu težinu.
- Veterinarska specijalizacija se ograničava na tri postojeće vrijednosti; stara vrijednost se ne mijenja automatski.
- Administrator ne može poslati ili sačuvati lozinku vlasnika preko forme ili API-ja.
- Vlasnik može izmijeniti svoju lozinku putem zaštićene rute identiteta iz JWT tokena.
- Nova lozinka ima najmanje 8 znakova, mora se potvrditi i mora se razlikovati od trenutne.
- JWT provjera ograničava algoritam na `HS256`, a tokeni zadržavaju postojeći rok od 60 minuta.
- Promjena lozinke vlasnika povećava verziju tokena, čime se poništavaju sve ranije owner JWT sesije; frontend odjavljuje korisnika i traži novu prijavu.
- Prijava ima posebnu 5-pokušaja/15-minuta zaštitu po IP adresi i korisničkom imenu.
- Dodana Helmet zaštitna zaglavlja i limit JSON/tijela zahtjeva od 50 KB.
- Dodana provjera radnog vremena, 30-minutnih slotova, prošlih termina i preklapanja rezervacija.
- Dodana read-only dostupnost rezervacija po veterinaru i datumu.
- Brisanje vlasnika, ljubimca i veterinara sada provjerava povezane rezervacije/ljubimce.
- Dodan osnovni audit zapis za prijavu i promjenu lozinke bez lozinki i tokena.
- Dodani izolovani testovi za najvažnije validacione i sigurnosne granične slučajeve.

## API izmjene

- `PUT /api/owners/me/password` — promjena sopstvene lozinke vlasnika.
- `GET /api/reservations/availability?veterinar_id=<id>&datum=<YYYY-MM-DD>` — zauzeti termini.

## Ograničenja i rizici

- Prethodno izložen JWT_SECRET ne smije ostati u upotrebi; tajnu potrebno zamijeniti ručno bez mijenjanja ovog projekta.
- Jedinstveni indeks na veterinar + datum je definisan radi zaštite duplih početnih termina, ali atomsku zaštitu postojanja preklapajućih proizvoljnih intervala treba provjeriti nad stvarnim indeksima i podatkovnim stanjem.
- U ovoj fazi nisu izvodeni integracioni testovi nad stvarnom MongoDB bazom.
- Nema trajne audit kolekcije; audit se šalje u postojeći server log bez tajnih polja.

## Faza 10 - završna sigurnosna poboljšanja

- Javna registracija vlasnika ograničena je na pet pokušaja po IP adresi u 60 minuta. Ograničenje ne utiče na administrativnu kreaciju naloga niti na prijavu postojećih korisnika.
- Render proxy računanje IP adrese aktivira se samo kada je `RENDER=true` ili `TRUST_PROXY=1`; proizvoljna `X-Forwarded-For` zaglavlja se ne prihvataju kao pouzdana konfiguracija bez te postavke.
- Login limiter koristi odvojene proračune po IP adresi i normalizovanom korisničkom imenu, sa pet neuspjelih pokušaja u 15 minuta za sve uloge i nepostojeća imena.
- Stvaranje rezervacije ograničeno je na pet aktivnih termina po vlasniku, dva po ljubimcu i deset uspješno kreiranih termina u 24 sata. Aktivne su samo `PENDING` i `CONFIRMED` buduće rezervacije.
- Brojevi i kratkoročni POST limit centralizovani su u `src/config/reservation.js`; kratak atomski lock po vlasniku sprečava istovremeno obilaženje quota.
- JWT tokeni dobili su jedinstveni `jti` identifikator, a zaštićena odjava evidentira kriptografski sažetak tokena u dedikovanoj `revoked_tokens` kolekciji sa TTL istekom.
- Uvedena je nova dedikovana `security_audit` kolekcija sa 90-dnevnim TTL-om. Evidentiraju se tip, vrijeme, uloga/ID izvršioca, ID zapisa i rezultat; lozinke, JWT vrijednosti i tijela zahtjeva se ne čuvaju.
- Lozinke su ograničene na 72 bajta/znaka gdje se koristi bcrypt radi sprečavanja tihog skraćivanja. Frontend i backend zajedno odbijaju duže vrijednosti.

### API izmjene Faze 10

- `POST /api/logout` — proverava i poništava trenutno emitovani JWT.
- `POST /api/owners/register` — javna registracija sa IP limitom od 5/60 minuta.

### Preostale integracione provjere

- Konkurentni limit rezervacija mora se provjeriti na izolovanoj MongoDB instanci koja podržava transakcije i više procesa.
- Email verifikacija, administrator 2FA i reset lozinke nisu aktivirani jer email/autentifikatorski servis nije konfigurisan.
- Produkcijski JWT tajni ključ i administrativni kredencijali moraju biti postavljeni ručno u produkcionom okruženju.
- Nema integracionog testa stvarnog Render proxyja niti stvarne Atlas baze u ovom lokalnom testnom okruženju.

## Završna funkcionalna i sigurnosna usklađenost

- Lozinke se provjeravaju i po 72 UTF-8 bajta na backendu i frontendu, bez trimovanja ili skraćivanja.
- Polovi ljubimaca ograničeni su na `Mužjak` i `Ženka`; nepoznat datum rođenja može se sačuvati bez retroaktivne izmjene postojećih zapisa.
- Veterinar može dobiti kompletnu istoriju samo za ljubimca za kojeg ima potvrđen/trenutni ili predstojeći termin. Globalna lista pregleda veterinaru ostaje ograničena na vlastite evidentirane preglede.
- Arhiviranje vlasnika, ljubimaca i veterinara koristi statusna polja i sprječava arhiviranje dok postoje aktivni ili neriješeni termini.
- Administrativna promjena vlasništva ljubimca provjerava aktivnog novog vlasnika i zabranjuje se dok postoje aktivni termini.
- Rezervacijskom atomskom zaključavanju po vlasniku vraća se 503 ako se MongoDB lock ne može pouzdano uspostaviti; zaključavanje se oslobađa u `finally` bloku.
- Revoked-token i security-audit kolekcije ostaju novododijeljene, sa TTL pravilima i bez čuvanja JWT vrijednosti ili lozinki.

### Testirano

- Backend i frontend testne komande pokrenute su lokalno, uz mockovane MongoDB operacije gdje realna Atlas instanca nije korištena.
- Integracioni testovi na višepocesnoj MongoDB transakciji, stvarnom Render proxyju i Atlas bazi nisu pokrenuti bez izolovane testne instance.
