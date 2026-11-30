import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  CalendarDays, ChevronLeft, ChevronRight, Clock3, Grid2X2, List,
  PawPrint, Plus, Search, Stethoscope, Trash2, X,
} from "lucide-react";
import api, { getApiError } from "../api.js";
import LoadingState from "../components/LoadingState.jsx";
import { handleFormEnter } from "../utils/keyboardNavigation.js";

const monthNames = [
  "Januar", "Februar", "Mart", "April", "Maj", "Jun",
  "Jul", "Avgust", "Septembar", "Oktobar", "Novembar", "Decembar",
];
const weekdayNames = ["Pon", "Uto", "Sre", "Čet", "Pet", "Sub", "Ned"];
const dateFormat = new Intl.DateTimeFormat("sr-Latn", {
  weekday: "long", year: "numeric", month: "long", day: "numeric",
  hour: "numeric", minute: "2-digit",
});

const getPet = (reservation) => reservation.pet?.ime || `Ljubimac #${reservation.ljubimac_id}`;
const getVet = (reservation) => reservation.vet
  ? `Dr ${reservation.vet.ime} ${reservation.vet.prezime}`
  : `Veterinar #${reservation.veterinar_id}`;

function dateKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isPastDate(year, month, day) {
  const date = new Date(year, month, day);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return date < today;
}

export default function ReservationPage({ role, toast }) {
  const [reservations, setReservations] = useState([]);
  const [pets, setPets] = useState([]);
  const [vets, setVets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [view, setView] = useState("calendar");
  const [vetFilter, setVetFilter] = useState("");
  const [booking, setBooking] = useState(null);
  const [detail, setDetail] = useState(null);
  const [selectedPet, setSelectedPet] = useState("");
  const [selectedVet, setSelectedVet] = useState("");
  const [selectedTime, setSelectedTime] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [occupied, setOccupied] = useState([]);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityError, setAvailabilityError] = useState("");
  const [saving, setSaving] = useState(false);
  const isAdmin = role === "admin";
  const today = new Date();
  const [visibleYear, setVisibleYear] = useState(today.getFullYear());
  const [visibleMonth, setVisibleMonth] = useState(today.getMonth());

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [visits, petRecords, vetRecords] = await Promise.all([
        api.reservations.list(),
        api.pets.list(),
        api.vets.list(),
      ]);
      setReservations(visits);
      setPets(petRecords);
      setVets(vetRecords);
    } catch (requestError) {
      setError(getApiError(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const filteredReservations = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("sr-Latn");
    return reservations.filter((visit) => {
      const matchesVet = !vetFilter || String(visit.veterinar_id) === String(vetFilter);
      const matchesSearch = !term || [
        getPet(visit), getVet(visit), visit.owner?.ime, visit.owner?.prezime, visit.datum,
      ].some((value) => String(value || "").toLocaleLowerCase("sr-Latn").includes(term));
      return matchesVet && matchesSearch;
    });
  }, [reservations, search, vetFilter]);

  const monthReservations = useMemo(() => filteredReservations.filter((visit) => {
    const date = new Date(visit.datum);
    return date.getFullYear() === visibleYear && date.getMonth() === visibleMonth;
  }), [filteredReservations, visibleYear, visibleMonth]);

  const reservationsByDay = useMemo(() => {
    const map = new Map();
    filteredReservations.forEach((visit) => {
      const key = dateKey(visit.datum);
      map.set(key, [...(map.get(key) || []), visit]);
    });
    return map;
  }, [filteredReservations]);

  const firstWeekday = (new Date(visibleYear, visibleMonth, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(visibleYear, visibleMonth + 1, 0).getDate();
  const daysInPreviousMonth = new Date(visibleYear, visibleMonth, 0).getDate();
  const calendarDays = [];
  for (let index = 0; index < 42; index += 1) {
    const offset = index - firstWeekday;
    let year = visibleYear;
    let month = visibleMonth;
    let day = offset + 1;
    if (offset < 0) {
      month -= 1;
      if (month < 0) { month = 11; year -= 1; }
      day = daysInPreviousMonth + offset + 1;
    } else if (day > daysInMonth) {
      month += 1;
      if (month > 11) { month = 0; year += 1; }
      day = day - daysInMonth;
    }
    calendarDays.push({ year, month, day, current: month === visibleMonth });
  }

  const changeMonth = (amount) => {
    const next = new Date(visibleYear, visibleMonth + amount, 1);
    setVisibleYear(next.getFullYear());
    setVisibleMonth(next.getMonth());
  };

  const goToday = () => {
    setVisibleYear(today.getFullYear());
    setVisibleMonth(today.getMonth());
    setSelectedDate(dateKey(today));
  };

  const loadAvailability = useCallback(async (vetId, dateKeyValue) => {
    if (!vetId || !dateKeyValue) {
      setOccupied([]);
      setAvailabilityError("");
      return;
    }
    setAvailabilityLoading(true);
    setAvailabilityError("");
    try {
      const result = await api.reservations.availability(vetId, dateKeyValue);
      setOccupied(Array.isArray(result.zauzeti_termini) ? result.zauzeti_termini : []);
    } catch (requestError) {
      setOccupied([]);
      setAvailabilityError(getApiError(requestError));
    } finally {
      setAvailabilityLoading(false);
    }
  }, []);

  useEffect(() => {
    if (booking) loadAvailability(selectedVet, booking);
  }, [booking, selectedVet, loadAvailability]);

  const openBooking = (year, month, day) => {
    if (isPastDate(year, month, day)) {
      const key = dateKey(new Date(year, month, day));
      const visits = reservationsByDay.get(key) || [];
      if (visits.length) setDetail(visits[0]);
      else toast("Nema rezervacija za izabrani istorijski datum.", "info");
      return;
    }
    const key = dateKey(new Date(year, month, day));
    setSelectedDate(key);
    setBooking(key);
    setSelectedPet("");
    setSelectedVet("");
    setSelectedTime("");
    setOccupied([]);
  };

  const openBookingGeneral = () => {
    const next = new Date();
    next.setSeconds(0, 0);
    setSelectedDate(dateKey(next));
    setBooking(dateKey(next));
    setSelectedPet("");
    setSelectedVet("");
    setSelectedTime("");
  };

  const slotList = useMemo(() => {
    const slots = [];
    for (let minute = 8 * 60; minute < 16 * 60; minute += 30) {
      slots.push(`${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`);
    }
    return slots;
  }, []);

  const isSlotOccupied = (time) => {
    if (!booking) return true;
    const slotDate = new Date(`${booking}T${time}:00`);
    if (slotDate.getTime() <= Date.now()) return true;
    return occupied.some((value) => Math.abs(new Date(value).getTime() - slotDate.getTime()) < 60000);
  };

  const submitBooking = async (event) => {
    event.preventDefault();
    if (!selectedPet || !selectedVet || !selectedTime) {
      toast("Izaberite ljubimca, veterinara i slobodan termin.", "error");
      return;
    }
    if (isSlotOccupied(selectedTime)) {
      toast("Odabrani veterinar je već zauzet. Odaberite drugog veterinara ili drugi termin.", "error");
      return;
    }
    setSaving(true);
    try {
      const datum = new Date(`${booking}T${selectedTime}:00`).toISOString();
      await api.reservations.create({
        ljubimac_id: Number(selectedPet),
        veterinar_id: Number(selectedVet),
        datum,
      });
      setBooking(null);
      toast("Termin je uspešno zakazan.");
      await refresh();
    } catch (requestError) {
      toast(getApiError(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  const cancel = async (visit) => {
    if (!window.confirm(`Otkažite termin za ljubimca ${getPet(visit)}?`)) return;
    try {
      await api.reservations.remove(visit.rezervacija_id);
      setDetail(null);
      toast("Termin je otkazan.");
      await refresh();
    } catch (requestError) {
      toast(getApiError(requestError), "error");
    }
  };

  return <section className="resource-page reservation-page">
    <div className="page-heading">
      <div>
        <div className="eyebrow"><span className="eyebrow-dot" /> PAWS · TERMINI</div>
        <h1>Kalendar pregleda</h1>
        <p>{isAdmin ? "Pregledajte sve termine i zakazujte nove preglede." : "Zakažite pregled i pratite svoje predstojeće termine."}</p>
      </div>
      <button className="button primary" onClick={openBookingGeneral} disabled={!pets.length || !vets.length}>
        <Plus size={18} /> Zakaži pregled
      </button>
    </div>

    {!loading && (!pets.length || !vets.length) && (
      <div className="info-banner"><PawPrint size={18} />
        {!pets.length ? "Dodajte aktivnog ljubimca pre zakazivanja pregleda." : "Trenutno nema dostupnih veterinara za zakazivanje."}
      </div>
    )}

    <section className="panel calendar-panel">
      <div className="calendar-toolbar">
        <div className="calendar-navigation">
          <button className="icon-button" onClick={() => changeMonth(-1)} aria-label="Prethodni mjesec"><ChevronLeft size={20} /></button>
          <div className="calendar-selectors">
            <select value={visibleMonth} onChange={(event) => setVisibleMonth(Number(event.target.value))} aria-label="Mjesec">
              {monthNames.map((name, index) => <option value={index} key={name}>{name}</option>)}
            </select>
            <select value={visibleYear} onChange={(event) => setVisibleYear(Number(event.target.value))} aria-label="Godina">
              {Array.from({ length: 61 }, (_, index) => today.getFullYear() - 50 + index).map((year) => <option value={year} key={year}>{year}</option>)}
            </select>
          </div>
          <button className="icon-button" onClick={() => changeMonth(1)} aria-label="Sljedeći mjesec"><ChevronRight size={20} /></button>
          <button className="button secondary today-button" onClick={goToday}>Danas</button>
        </div>
        <div className="calendar-tools">
          <label className="search-field"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Pretraži termine" aria-label="Pretraži termine" /></label>
          <select className="calendar-vet-filter" value={vetFilter} onChange={(event) => setVetFilter(event.target.value)} aria-label="Filter veterinar">
            <option value="">Svi veterinari</option>
            {vets.map((vet) => <option value={vet.veterinar_id} key={vet.veterinar_id}>Dr {vet.ime} {vet.prezime}</option>)}
          </select>
          <div className="view-switch" aria-label="Izbor prikaza">
            <button className={view === "calendar" ? "active" : ""} onClick={() => setView("calendar")} title="Kalendar" aria-label="Kalendar"><Grid2X2 size={18} /></button>
            <button className={view === "table" ? "active" : ""} onClick={() => setView("table")} title="Lista" aria-label="Lista"><List size={18} /></button>
          </div>
        </div>
      </div>

      {error && <div className="inline-error table-error" role="alert">{error}<button onClick={refresh}>Pokušaj ponovo</button></div>}
      {loading ? <LoadingState label="Učitavam kalendar…" /> : view === "calendar" ? (
        <div className="calendar-content">
          <div className="calendar-weekdays">{weekdayNames.map((name) => <div key={name}>{name}</div>)}</div>
          <div className="calendar-grid">
            {calendarDays.map(({ year, month, day, current }) => {
              const key = dateKey(new Date(year, month, day));
              const visits = reservationsByDay.get(key) || [];
              const past = isPastDate(year, month, day);
              const isToday = key === dateKey(today);
              const isSelected = key === selectedDate;
              return (
                <div
                  role="button"
                  tabIndex={0}
                  className={`calendar-day ${current ? "" : "outside"} ${past ? "past" : "future"} ${isToday ? "today" : ""} ${isSelected ? "selected" : ""}`}
                  key={key}
                  onClick={() => openBooking(year, month, day)}
                  onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") openBooking(year, month, day); }}
                  aria-label={`${day}. ${monthNames[month]} ${year}${visits.length ? `, ${visits.length} rezervacija` : ""}`}
                >
                  <span className="calendar-date">{day}</span>
                  {visits.length > 0 && (
                    <span className="calendar-reservations">
                      {visits.slice(0, 3).map((visit) => (
                        <button type="button" className="calendar-reservation" key={visit.rezervacija_id} onClick={(event) => { event.stopPropagation(); setDetail(visit); }}>
                          <i /><span>{getPet(visit)}</span><time>{new Date(visit.datum).toLocaleTimeString("sr-Latn", { hour: "2-digit", minute: "2-digit" })}</time>
                        </button>
                      ))}
                      {visits.length > 3 && <span className="calendar-more">+{visits.length - 3} još</span>}
                    </span>
                  )}
                  {!past && <span className="calendar-add"><Plus size={15} /></span>}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="appointment-list">
          {filteredReservations.length ? filteredReservations.map((visit) => (
            <article className="appointment-card" key={visit.rezervacija_id}>
              <div className="appointment-date">
                <span>{new Date(visit.datum).toLocaleDateString("sr-Latn", { month: "short" })}</span>
                <strong>{new Date(visit.datum).getDate()}</strong>
                <small>{new Date(visit.datum).toLocaleDateString("sr-Latn", { weekday: "short" })}</small>
              </div>
              <button className="appointment-main appointment-detail-button" onClick={() => setDetail(visit)}>
                <div className="appointment-title"><h3>{getPet(visit)}</h3><span className="appointment-id">Poseta #{visit.rezervacija_id}</span></div>
                <div className="appointment-meta"><span><Clock3 size={14} /> {dateFormat.format(new Date(visit.datum))}</span><span><Stethoscope size={14} /> {getVet(visit)}</span>{isAdmin && visit.owner && <span><PawPrint size={14} /> {visit.owner.ime} {visit.owner.prezime}</span>}</div>
              </button>
              <button className="icon-button danger-icon cancel-visit" title="Otkaži termin" aria-label="Otkaži termin" onClick={() => cancel(visit)}><Trash2 size={17} /></button>
            </article>
          )) : <div className="empty-state"><CalendarDays size={28} /><h3>Nema rezervacija</h3><p>Izabrani filteri nemaju pronađene termine.</p></div>}
        </div>
      )}
      <div className="table-footer">{filteredReservations.length} rezervacija ukupno · {monthReservations.length} u prikazanom mjesecu</div>
    </section>

    {booking && createPortal(
      <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setBooking(null); }}>
        <section className="modal-card form-modal booking-modal" role="dialog" aria-modal="true" aria-labelledby="booking-title">
          <div className="modal-heading">
            <div><span className="section-kicker">NOVI TERMIN</span><h2 id="booking-title">{new Date(`${booking}T12:00:00`).toLocaleDateString("sr-Latn", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</h2><p>Izaberite ljubimca, veterinara i jedno od slobodnih vremena.</p></div>
            <button className="icon-button modal-close" onClick={() => setBooking(null)} aria-label="Zatvori" disabled={saving}><X size={19} /></button>
          </div>
          <form className="dialog-form" onSubmit={submitBooking} onKeyDown={handleFormEnter}>
            <div className="dialog-scroll">
              <div className="booking-date-summary"><CalendarDays size={22} /><div><span>Izabrani datum</span><strong>{booking}</strong></div></div>
              <div className="field-grid">
                <label className="field-control">
                  <span className="field-label">Ljubimac<i>*</i></span>
                  <select value={selectedPet} onChange={(event) => setSelectedPet(event.target.value)} required>
                    <option value="">Izaberite ljubimca</option>
                    {pets.map((pet) => <option value={pet.ljubimac_id} key={pet.ljubimac_id}>{pet.ime} · #{pet.ljubimac_id}</option>)}
                  </select>
                </label>
                <label className="field-control">
                  <span className="field-label">Veterinar<i>*</i></span>
                  <select value={selectedVet} onChange={(event) => { setSelectedVet(event.target.value); setSelectedTime(""); }} required>
                    <option value="">Izaberite veterinara</option>
                    {vets.map((vet) => <option value={vet.veterinar_id} key={vet.veterinar_id}>Dr {vet.ime} {vet.prezime}</option>)}
                  </select>
                </label>
              </div>
              {availabilityError && <div className="inline-error" role="alert">{availabilityError}</div>}
              {selectedVet && (
                <section className="slot-section">
                  <div className="slot-heading"><h3>Vremena termina</h3>{availabilityLoading && <span>Proveravam dostupnost…</span>}</div>
                  <div className="slot-grid">
                    {slotList.map((time) => {
                      const occupiedSlot = isSlotOccupied(time);
                      return <button type="button" key={time} className={`time-slot ${selectedTime === time ? "selected" : ""}`} disabled={occupiedSlot || availabilityLoading} onClick={() => setSelectedTime(time)}><Clock3 size={15} /> {time}<span>{occupiedSlot ? "Zauzeto" : "Slobodno"}</span></button>;
                    })}
                  </div>
                </section>
              )}
              {selectedPet && selectedVet && selectedTime && (
                <div className="booking-summary">
                  <span>Sažetak rezervacije</span>
                  <strong>{pets.find((pet) => String(pet.ljubimac_id) === selectedPet)?.ime} · {vets.find((vet) => String(vet.veterinar_id) === selectedVet)?.ime} · {selectedTime}</strong>
                </div>
              )}
            </div>
            <div className="modal-actions">
              <button type="button" className="button secondary" onClick={() => setBooking(null)} disabled={saving}>Odustani</button>
              <button type="submit" className="button primary" disabled={saving || !selectedPet || !selectedVet || !selectedTime}>{saving ? "Zakazujem…" : "Potvrdi termin"}</button>
            </div>
          </form>
        </section>
      </div>, document.body
    )}

    {detail && createPortal(
      <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetail(null); }}>
        <section className="modal-card detail-modal reservation-detail-modal" role="dialog" aria-modal="true" aria-labelledby="reservation-detail-title">
          <div className="modal-heading"><div><span className="section-kicker">DETALJI TERMINA</span><h2 id="reservation-detail-title">{getPet(detail)}</h2></div><button className="icon-button" onClick={() => setDetail(null)} aria-label="Zatvori"><X size={19} /></button></div>
          <dl className="detail-list">
            <div><dt>Datum i vreme</dt><dd>{dateFormat.format(new Date(detail.datum))}</dd></div>
            <div><dt>Veterinar</dt><dd>{getVet(detail)}</dd></div>
            <div><dt>Ljubimac</dt><dd>{getPet(detail)}</dd></div>
            {isAdmin && detail.owner && <div><dt>Vlasnik</dt><dd>{detail.owner.ime} {detail.owner.prezime}</dd></div>}
            <div><dt>Broj rezervacije</dt><dd>#{detail.rezervacija_id}</dd></div>
          </dl>
          <div className="modal-actions">
            {new Date(detail.datum).getTime() >= Date.now() && <button className="button secondary danger-button" onClick={() => cancel(detail)}><Trash2 size={16} /> Otkaži termin</button>}
            <button className="button primary" onClick={() => setDetail(null)}>Zatvori</button>
          </div>
        </section>
      </div>, document.body
    )}
  </section>;
}
