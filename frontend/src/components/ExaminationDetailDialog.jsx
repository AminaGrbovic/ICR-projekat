import { createPortal } from "react-dom";
import { X } from "lucide-react";
import ExaminationDetails from "./ExaminationDetails.jsx";
import useModalFocus from "./useModalFocus.js";
import { useRef } from "react";

export default function ExaminationDetailDialog({ examination, loading, error, onRetry, onClose }) {
  const dialogRef = useRef(null);
  useModalFocus(dialogRef, onClose);
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section ref={dialogRef} className="modal-card form-modal examination-detail-modal" role="dialog" aria-modal="true" aria-labelledby="examination-detail-title">
        <div className="modal-heading">
          <div><span className="section-kicker">MEDICINSKI PREGLED</span><h2 id="examination-detail-title">{examination?.pet?.ime || "Detalji pregleda"}</h2></div>
          <button type="button" className="icon-button modal-close" onClick={onClose} aria-label="Zatvori"><X size={19} /></button>
        </div>
        <div className="dialog-scroll">
          {loading ? <div className="availability-state" role="status">Učitavam pregled…</div>
            : error ? <div className="inline-error" role="alert"><span>{error}</span>{onRetry && <button type="button" className="availability-retry" onClick={onRetry}>Pokušaj ponovo</button>}</div>
              : examination && <ExaminationDetails examination={examination} />}
        </div>
        <div className="modal-actions"><button type="button" className="button primary" onClick={onClose}>Zatvori</button></div>
      </section>
    </div>,
    document.body,
  );
}
