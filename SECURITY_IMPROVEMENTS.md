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
