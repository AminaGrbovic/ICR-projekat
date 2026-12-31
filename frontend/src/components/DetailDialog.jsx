import { X } from "lucide-react";
import { createPortal } from "react-dom";
import { useEffect, useRef } from "react";

const labels = {
  ime: "Ime",
  prezime: "Prezime",
  adresa: "Adresa",
  tel: "Telefon",
  email: "E-pošta",
  username: "Korisničko ime",
  status: "Status",
  vrsta: "Vrsta",
  rasa: "Rasa",
  pol: "Pol",
  datum_rodjenja: "Datum rođenja",
  tezina: "Težina",
  vlasnik_id: "ID vlasnika",
  ljubimac_id: "ID ljubimca",
  veterinar_id: "ID veterinara",
  rezervacija_id: "ID termina",
  datum: "Datum i vreme",
  specijalizacija: "Specijalizacija",
  kontakt: "Kontakt",
  naziv: "Naziv",
  cijena: "Cena",
  owner: "Vlasnik",
  pet: "Ljubimac",
  vet: "Veterinar",
};
const nice = (key) => labels[key] || key.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const format = (key, value) => {
  if (value === null || value === undefined || value === "") return "—";
  if ((key === "datum" || key === "datum_rodjenja") && !Number.isNaN(Date.parse(value))) return new Date(value).toLocaleString("sr-Latn");
  if (key === "status") return Number(value) === 1 ? "Aktivan" : "Neaktivan";
  if (typeof value === "object") return Object.entries(value).filter(([field]) => !["_id", "__v", "password", "passwordHash", "hash", "tokenVersion"].includes(field)).map(([field, item]) => `${nice(field)}: ${String(item ?? "—")}`).join(" · ") || "—";
  return String(value);
};

export default function DetailDialog({ title, record, extraFields = [], extraAction = null, onClose }) {
  const dialogRef = useRef(null);
  const openerRef = useRef(null);
  const hiddenFields = new Set(["_id", "__v", "password", "passwordHash", "hash", "tokenVersion"]);
  const fields = Object.entries(record || {}).filter(([key]) => !hiddenFields.has(key) && key !== "ljubimac_id");

  useEffect(() => {
    openerRef.current = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => dialogRef.current?.querySelector("button:not(:disabled)")?.focus());
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(dialogRef.current?.querySelectorAll(
        'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
      ) || []);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      openerRef.current?.focus();
    };
  }, []);
  return createPortal(<div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={dialogRef} className="modal-card detail-modal" role="dialog" aria-modal="true" aria-labelledby="detail-title">
      <div className="modal-heading"><div><span className="section-kicker">DETALJI ZAPISA</span><h2 id="detail-title">{title}</h2></div><button className="icon-button" onClick={onClose} aria-label="Zatvori"><X size={19} /></button></div>
      <dl className="detail-list">{fields.map(([key, value]) => <div key={key}><dt>{nice(key)}</dt><dd>{format(key, value)}</dd></div>)}{extraFields.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <div className="modal-actions">{extraAction}<button className="button primary" onClick={onClose}>Zatvori</button></div>
    </section>
  </div>, document.body);
}
