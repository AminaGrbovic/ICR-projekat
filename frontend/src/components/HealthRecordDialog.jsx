import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, PawPrint, Stethoscope, X } from "lucide-react";
import api, { getApiError } from "../api.js";
import ExaminationDetails from "./ExaminationDetails.jsx";
import useModalFocus from "./useModalFocus.js";

const clinicDate = new Intl.DateTimeFormat("sr-Latn", {
  dateStyle: "long",
  timeZone: "Europe/Sarajevo",
});

const displayDate = (value) => {
  const date = new Date(value);
  return value && Number.isFinite(date.getTime()) ? clinicDate.format(date) : "—";
};

export default function HealthRecordDialog({ pet, onClose }) {
  const dialogRef = useRef(null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const [selectedLoading, setSelectedLoading] = useState(false);
  const [selectedError, setSelectedError] = useState("");
  const recordRequestRef = useRef(0);
  const detailRequestRef = useRef(0);
  useModalFocus(dialogRef, onClose);

  const loadRecords = useCallback(async () => {
    const requestId = ++recordRequestRef.current;
    setLoading(true);
    setError("");
    setRecords([]);
    try {
      const result = await api.pets.examinations(pet.ljubimac_id);
      if (!Array.isArray(result)) throw new Error("Server nije vratio očekivanu listu pregleda.");
      if (requestId === recordRequestRef.current) setRecords(result);
    } catch (requestError) {
      if (requestId === recordRequestRef.current) setError(getApiError(requestError));
    } finally {
      if (requestId === recordRequestRef.current) setLoading(false);
    }
  }, [pet.ljubimac_id]);

  useEffect(() => {
    loadRecords();
    return () => {
      recordRequestRef.current += 1;
      detailRequestRef.current += 1;
    };
  }, [loadRecords]);

  const openRecord = async (record) => {
    const requestId = ++detailRequestRef.current;
    setSelectedLoading(true);
    setSelectedError("");
    try {
      const result = await api.examinations.get(record.pregled_id);
      if (!result) throw new Error("Ovaj pregled više nije dostupan.");
      if (requestId === detailRequestRef.current) setSelected(result);
    } catch (requestError) {
      if (requestId === detailRequestRef.current) {
        setSelectedError(getApiError(requestError));
        setSelected(record);
      }
    } finally {
      if (requestId === detailRequestRef.current) setSelectedLoading(false);
    }
  };

  const retrySelected = () => selected && openRecord(selected);

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section ref={dialogRef} className="modal-card form-modal health-record-modal" role="dialog" aria-modal="true" aria-labelledby="health-record-title">
        <div className="modal-heading">
          <div><span className="section-kicker">ZDRASTVENI KARTON</span><h2 id="health-record-title">{pet.ime || "Ljubimac"}</h2><p>Pregledi, nalazi i evidentirana terapija.</p></div>
          <button type="button" className="icon-button modal-close" onClick={onClose} aria-label="Zatvori"><X size={19} /></button>
        </div>
        <div className="dialog-scroll">
          <div className="health-pet-summary">
            <div><PawPrint size={16} /><strong>{pet.vrsta || "Ljubimac"}</strong>{pet.rasa && <span>{pet.rasa}</span>}</div>
            {pet.tezina !== undefined && pet.tezina !== null && pet.tezina !== "" && <span>Trenutna težina: {pet.tezina} kg</span>}
          </div>
          {selected ? <div className="health-record-selected">
            <button type="button" className="health-record-back" onClick={() => { setSelected(null); setSelectedError(""); }}><span aria-hidden="true">←</span> Svi pregledi</button>
            {selectedLoading ? <div className="availability-state" role="status">Učitavam pregled…</div>
              : selectedError ? <div className="inline-error" role="alert"><span>{selectedError}</span><button type="button" className="availability-retry" onClick={retrySelected}>Pokušaj ponovo</button></div>
                : <ExaminationDetails examination={selected} />}
          </div> : loading ? <div className="availability-state" role="status">Učitavam zdravstveni karton…</div>
            : error ? <div className="inline-error" role="alert"><span>{error}</span><button type="button" className="availability-retry" onClick={loadRecords}>Pokušaj ponovo</button></div>
              : records.length === 0 ? <div className="empty-state"><CalendarDays size={26} /><h3>Nema evidentiranih pregleda</h3><p>Zdravstveni karton će prikazati preglede nakon što budu evidentirani.</p></div>
                : <div className="health-record-list">
                  {records.map((record) => <button type="button" className="health-record-entry" key={record.pregled_id} onClick={() => openRecord(record)}>
                    <span className="health-record-date"><CalendarDays size={15} />{displayDate(record.datum_pregleda)}</span>
                    <strong>{record.razlog_dolaska || "Medicinski pregled"}</strong>
                    <span className="health-record-diagnosis">{record.dijagnoza || "Dijagnoza nije evidentirana"}</span>
                    <span className="health-record-vet"><Stethoscope size={14} />{record.veterinar ? `Dr ${record.veterinar.ime} ${record.veterinar.prezime}` : "Veterinar"}</span>
                    <span className="health-record-open">Detalji pregleda <span aria-hidden="true">→</span></span>
                  </button>)}
                </div>}
        </div>
        <div className="modal-actions"><button type="button" className="button primary" onClick={onClose}>Zatvori</button></div>
      </section>
    </div>,
    document.body,
  );
}
