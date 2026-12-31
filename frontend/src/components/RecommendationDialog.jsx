import { useRef } from "react";
import { createPortal } from "react-dom";
import { CalendarCheck2, PawPrint, Pill, Stethoscope, UserRound, X } from "lucide-react";
import { formatCalendarDate } from "../utils/calendarDate.js";
import useModalFocus from "./useModalFocus.js";

export default function RecommendationDialog({ recommendation, canBook, onBook, onClose }) {
  const dialogRef = useRef(null);
  useModalFocus(dialogRef, onClose);
  const medicines = Array.isArray(recommendation.lijekovi) ? recommendation.lijekovi : [];

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section ref={dialogRef} className="modal-card form-modal recommendation-dialog" role="dialog" aria-modal="true" aria-labelledby="recommendation-title">
        <div className="modal-heading">
          <div><span className="section-kicker">MEDICINSKA PREPORUKA</span><h2 id="recommendation-title">{recommendation.pet?.ime || "Ljubimac"}</h2></div>
          <button type="button" className="icon-button modal-close" onClick={onClose} aria-label="Zatvori"><X size={19} /></button>
        </div>
        <div className="dialog-scroll">
          <div className="recommendation-badge"><CalendarCheck2 size={21} /><span>Preporučena kontrola</span></div>
          <div className="recommendation-date"><span>Preporučeni datum</span><strong>{formatCalendarDate(recommendation.datum_naredne_kontrole)}</strong></div>
          <div className="recommendation-pet-details">
            <div><PawPrint size={20} /><strong>{recommendation.pet?.ime || "Ljubimac"}</strong>{recommendation.pet?.vrsta && <span>{recommendation.pet.vrsta}</span>}</div>
            {recommendation.veterinar && <div><Stethoscope size={20} /><span>Dr {recommendation.veterinar.ime} {recommendation.veterinar.prezime}</span></div>}
            {recommendation.vlasnik && <div><UserRound size={20} /><span>Vlasnik: {recommendation.vlasnik.ime} {recommendation.vlasnik.prezime}</span></div>}
          </div>
          <dl className="recommendation-fields">
            <div><dt>Razlog dolaska</dt><dd>{recommendation.razlog_dolaska || "Nije evidentiran"}</dd></div>
            <div><dt>Simptomi i anamneza</dt><dd>{recommendation.simptomi_i_anamneza || "Nije evidentirano"}</dd></div>
            <div><dt>Težina pri pregledu</dt><dd>{recommendation.tezina ? `${recommendation.tezina} kg` : "Nije evidentirana"}</dd></div>
            <div><dt>Temperatura</dt><dd>{recommendation.temperatura ? `${recommendation.temperatura} °C` : "Nije evidentirana"}</dd></div>
            <div><dt>Dijagnoza</dt><dd>{recommendation.dijagnoza || "Nije evidentirana"}</dd></div>
            <div><dt>Nalaz</dt><dd>{recommendation.nalaz || "Nije evidentiran"}</dd></div>
            <div><dt>Preporuke</dt><dd>{recommendation.preporuke || "Nema dodatnih preporuka."}</dd></div>
            <div><dt>Napomene o terapiji</dt><dd>{recommendation.napomene_o_terapiji || "Nema dodatnih napomena."}</dd></div>
          </dl>
          <section className="recommendation-medicines">
            <h3><Pill size={20} /> Evidentirani lijekovi</h3>
            {medicines.length ? <ul>{medicines.map((medicine, index) => <li key={`${medicine.lijek_id || medicine.naziv_lijeka}-${index}`}>
              <strong>{medicine.naziv_lijeka || "Lijek"}</strong>
              <span>{[medicine.doza, medicine.ucestalost, medicine.trajanje, medicine.uputstva].filter(Boolean).join(" · ")}</span>
            </li>)}</ul> : <p>Nisu evidentirani lijekovi.</p>}
          </section>
        </div>
        <div className="modal-actions">
          {canBook && <button type="button" className="button primary" onClick={onBook}><CalendarCheck2 size={19} /> Rezerviši kontrolu</button>}
          <button type="button" className="button secondary" onClick={onClose}>Zatvori</button>
        </div>
      </section>
    </div>,
    document.body,
  );
}
