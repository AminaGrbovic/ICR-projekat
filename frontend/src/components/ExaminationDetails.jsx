import { CalendarDays, PawPrint, Pill, Stethoscope } from "lucide-react";
import { formatCalendarDate } from "../utils/calendarDate.js";

const clinicDate = new Intl.DateTimeFormat("sr-Latn", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "Europe/Sarajevo",
});

const displayDate = (value) => {
  const date = new Date(value);
  return value && Number.isFinite(date.getTime()) ? clinicDate.format(date) : "Datum nije dostupan";
};

const displayValue = (value, suffix = "") => (
  value === undefined || value === null || value === "" ? "Nije evidentirano" : `${value}${suffix}`
);

export default function ExaminationDetails({ examination }) {
  const medicines = Array.isArray(examination.lijekovi) ? examination.lijekovi : [];

  return <div className="examination-details">
    <div className="examination-summary">
      <div><CalendarDays size={16} /><span>{displayDate(examination.datum_pregleda)}</span></div>
      {examination.pet?.ime && <div><PawPrint size={16} /><span>{examination.pet.ime}</span></div>}
      {examination.veterinar && <div><Stethoscope size={16} /><span>Dr {examination.veterinar.ime} {examination.veterinar.prezime}</span></div>}
    </div>
    <dl className="examination-fields">
      <div><dt>Razlog dolaska</dt><dd>{displayValue(examination.razlog_dolaska)}</dd></div>
      <div><dt>Simptomi i anamneza</dt><dd>{displayValue(examination.simptomi_i_anamneza)}</dd></div>
      <div><dt>Nalaz</dt><dd>{displayValue(examination.nalaz)}</dd></div>
      <div><dt>Dijagnoza</dt><dd>{displayValue(examination.dijagnoza)}</dd></div>
      <div><dt>Težina pri pregledu</dt><dd>{displayValue(examination.tezina, " kg")}</dd></div>
      <div><dt>Temperatura</dt><dd>{displayValue(examination.temperatura, " °C")}</dd></div>
      <div><dt>Napomene o terapiji</dt><dd>{displayValue(examination.napomene_o_terapiji)}</dd></div>
      <div><dt>Preporuke</dt><dd>{displayValue(examination.preporuke)}</dd></div>
      <div><dt>Naredna kontrola</dt><dd>{examination.datum_naredne_kontrole ? formatCalendarDate(examination.datum_naredne_kontrole) : "Nije zakazana"}</dd></div>
    </dl>
    <section className="examination-medicines">
      <h3><Pill size={16} /> Propisani lijekovi</h3>
      {medicines.length ? <ul>
        {medicines.map((medicine, index) => <li key={`${medicine.lijek_id || medicine.naziv_lijeka}-${index}`}>
          <strong>{medicine.naziv_lijeka || "Lijek"}</strong>
          <span>{medicine.doza} · {medicine.ucestalost} · {medicine.trajanje}</span>
          {medicine.uputstva && <p>{medicine.uputstva}</p>}
        </li>)}
      </ul> : <p className="examination-no-medicines">Nisu propisani lijekovi.</p>}
    </section>
  </div>;
}
