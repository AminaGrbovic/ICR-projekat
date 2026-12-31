import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Plus, Trash2, X } from "lucide-react";
import api, { getApiError } from "../api.js";
import useModalFocus from "./useModalFocus.js";

const textFields = [
  ["razlog_dolaska", "Razlog dolaska", 500, true],
  ["simptomi_i_anamneza", "Simptomi i anamneza", 5000, false],
  ["nalaz", "Nalaz", 5000, true],
  ["dijagnoza", "Dijagnoza", 2000, true],
  ["napomene_o_terapiji", "Napomene o terapiji", 2000, false],
  ["preporuke", "Preporuke", 3000, false],
];

const initialValues = Object.fromEntries(textFields.map(([name]) => [name, ""]));
const todayKey = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Sarajevo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
};

export default function ExaminationFormDialog({ reservation, onClose, onSubmit }) {
  const [values, setValues] = useState(initialValues);
  const [weight, setWeight] = useState("");
  const [temperature, setTemperature] = useState("");
  const [nextVisitDate, setNextVisitDate] = useState("");
  const [medicines, setMedicines] = useState([]);
  const [medicineCatalog, setMedicineCatalog] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const modalRef = useRef(null);
  const savingRef = useRef(false);
  const catalogRequestRef = useRef(0);
  const requestClose = useCallback(() => {
    if (savingRef.current) return;
    if (dirty && !window.confirm("Imate nesačuvane izmjene. Da li želite da zatvorite formu?")) return;
    onClose();
  }, [dirty, onClose]);
  useModalFocus(modalRef, requestClose);

  const loadMedicines = useCallback(async () => {
    const requestId = ++catalogRequestRef.current;
    setCatalogLoading(true);
    setCatalogError("");
    try {
      const result = await api.vet.medicines();
      if (!Array.isArray(result)) throw new Error("Server nije vratio očekivani katalog lijekova.");
      if (requestId === catalogRequestRef.current) setMedicineCatalog(result);
    } catch (requestError) {
      if (requestId === catalogRequestRef.current) {
        setMedicineCatalog([]);
        setCatalogError(getApiError(requestError));
      }
    } finally {
      if (requestId === catalogRequestRef.current) setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMedicines();
    return () => { catalogRequestRef.current += 1; };
  }, [loadMedicines]);

  const updateText = (name, value) => {
    setValues((current) => ({ ...current, [name]: value }));
    setDirty(true);
    setFieldErrors((current) => ({ ...current, [name]: "" }));
  };

  const updateMedicine = (index, field, value) => {
    setMedicines((current) => current.map((medicine, medicineIndex) => (
      medicineIndex === index ? { ...medicine, [field]: value } : medicine
    )));
    setDirty(true);
    setFieldErrors((current) => ({ ...current, [`lijekovi.${index}.${field}`]: "" }));
  };

  const addMedicine = () => {
    if (medicines.length >= 20) return;
    setMedicines((current) => [...current, { lijek_id: "", doza: "", ucestalost: "", trajanje: "", uputstva: "" }]);
    setDirty(true);
  };

  const removeMedicine = (index) => {
    setMedicines((current) => current.filter((_, medicineIndex) => medicineIndex !== index));
    setDirty(true);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (savingRef.current) return;
    const nextErrors = {};
    for (const [name, label, maxLength, required] of textFields) {
      const value = values[name];
      if (required && !value.trim()) nextErrors[name] = `${label} je obavezno polje.`;
      else if (value.length > maxLength) nextErrors[name] = `Polje može sadržati najviše ${maxLength} znakova.`;
    }
    const normalizedWeight = weight.trim().replace(",", ".");
    const normalizedTemperature = temperature.trim().replace(",", ".");
    if (normalizedWeight && (!/^\d+(?:\.\d+)?$/.test(normalizedWeight) || Number(normalizedWeight) < 0.01 || Number(normalizedWeight) > 1000)) {
      nextErrors.tezina = "Težina mora biti broj između 0.01 i 1000 kg.";
    }
    if (normalizedTemperature && (!/^\d+(?:\.\d+)?$/.test(normalizedTemperature) || Number(normalizedTemperature) < 25 || Number(normalizedTemperature) > 45)) {
      nextErrors.temperatura = "Temperatura mora biti broj između 25 i 45 °C.";
    }
    if (nextVisitDate && nextVisitDate < todayKey()) nextErrors.datum_naredne_kontrole = "Datum naredne kontrole ne može biti prije pregleda.";
    medicines.forEach((medicine, index) => {
      if (!medicine.lijek_id) nextErrors[`lijekovi.${index}.lijek_id`] = "Izaberite lijek.";
      for (const [field, label] of [["doza", "Doza"], ["ucestalost", "Učestalost"], ["trajanje", "Trajanje"]]) {
        if (!medicine[field].trim()) nextErrors[`lijekovi.${index}.${field}`] = `${label} je obavezno polje.`;
        else if (medicine[field].length > 100) nextErrors[`lijekovi.${index}.${field}`] = "Polje može sadržati najviše 100 znakova.";
      }
      if (medicine.uputstva.length > 1000) nextErrors[`lijekovi.${index}.uputstva`] = "Uputstva mogu sadržati najviše 1000 znakova.";
    });
    setFieldErrors(nextErrors);
    setError("");
    if (Object.keys(nextErrors).length) return;
    if (!window.confirm("Potvrdite da su podaci pregleda tačni prije nego što ih sačuvate.")) return;

    const payload = {
      rezervacija_id: reservation.rezervacija_id,
      razlog_dolaska: values.razlog_dolaska.trim(),
      nalaz: values.nalaz.trim(),
      dijagnoza: values.dijagnoza.trim(),
      lijekovi: medicines.map((medicine) => ({
        lijek_id: Number(medicine.lijek_id),
        doza: medicine.doza.trim(),
        ucestalost: medicine.ucestalost.trim(),
        trajanje: medicine.trajanje.trim(),
        ...(medicine.uputstva.trim() ? { uputstva: medicine.uputstva.trim() } : {}),
      })),
      ...(values.simptomi_i_anamneza.trim() ? { simptomi_i_anamneza: values.simptomi_i_anamneza.trim() } : {}),
      ...(normalizedWeight ? { tezina: Number(normalizedWeight) } : {}),
      ...(normalizedTemperature ? { temperatura: Number(normalizedTemperature) } : {}),
      ...(values.napomene_o_terapiji.trim() ? { napomene_o_terapiji: values.napomene_o_terapiji.trim() } : {}),
      ...(values.preporuke.trim() ? { preporuke: values.preporuke.trim() } : {}),
      ...(nextVisitDate ? { datum_naredne_kontrole: nextVisitDate } : {}),
    };
    savingRef.current = true;
    setSaving(true);
    try {
      await onSubmit(payload);
    } catch (submitError) {
      setError(submitError.message || "Pregled nije sačuvan. Pokušajte ponovo.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const pet = reservation.pet || {};
  const statusLabel = catalogLoading ? "Učitavam katalog lijekova…" : catalogError ? `Katalog nije dostupan: ${catalogError}` : medicineCatalog.length ? "Izaberite lijek iz kataloga ambulante." : "Katalog trenutno nema dostupnih lijekova.";

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) requestClose(); }}>
      <section ref={modalRef} className="modal-card form-modal examination-form-modal" role="dialog" aria-modal="true" aria-labelledby="examination-form-title">
        <div className="modal-heading">
          <div><span className="section-kicker">MEDICINSKI PREGLED</span><h2 id="examination-form-title">{pet.ime || "Ljubimac"}</h2><p>{reservation.owner ? `${reservation.owner.ime || ""} ${reservation.owner.prezime || ""}`.trim() : "Evidentirajte nalaz i preporučenu terapiju."}</p></div>
          <button type="button" className="icon-button modal-close" onClick={requestClose} aria-label="Zatvori" disabled={saving}><X size={19} /></button>
        </div>
        <form className="dialog-form" onSubmit={handleSubmit}>
          <div className="dialog-scroll">
            <div className="examination-reference">
              <span>Podaci za referencu</span>
              <strong>{pet.vrsta || "Ljubimac"}{pet.rasa ? ` · ${pet.rasa}` : ""}{pet.tezina ? ` · ${pet.tezina} kg` : ""}</strong>
              <small>Referentna težina ljubimca ne popunjava automatski težinu pri pregledu.</small>
            </div>
            <div className="field-grid examination-fields-grid">
              {textFields.map(([name, label, maxLength, required]) => (
                <label className={`field-control ${["nalaz", "dijagnoza", "simptomi_i_anamneza", "napomene_o_terapiji", "preporuke"].includes(name) ? "field-full" : ""}`} key={name}>
                  <span className="field-label">{label}{required && <i>*</i>}<small>{values[name].length}/{maxLength}</small></span>
                  <textarea rows={name === "razlog_dolaska" ? 3 : 4} maxLength={maxLength} required={required} value={values[name]} onChange={(event) => updateText(name, event.target.value)} aria-invalid={Boolean(fieldErrors[name])} />
                  {fieldErrors[name] && <span className="field-error" role="alert">{fieldErrors[name]}</span>}
                </label>
              ))}
              <label className="field-control">
                <span className="field-label">Težina pri pregledu (kg)</span>
                <input type="text" inputMode="decimal" value={weight} onChange={(event) => { setWeight(event.target.value); setDirty(true); }} aria-invalid={Boolean(fieldErrors.tezina)} placeholder="npr. 4,5" />
                {fieldErrors.tezina && <span className="field-error" role="alert">{fieldErrors.tezina}</span>}
              </label>
              <label className="field-control">
                <span className="field-label">Temperatura (°C)</span>
                <input type="text" inputMode="decimal" value={temperature} onChange={(event) => { setTemperature(event.target.value); setDirty(true); }} aria-invalid={Boolean(fieldErrors.temperatura)} placeholder="npr. 38,5" />
                {fieldErrors.temperatura && <span className="field-error" role="alert">{fieldErrors.temperatura}</span>}
              </label>
              <label className="field-control field-full">
                <span className="field-label">Datum naredne kontrole</span>
                <input type="date" min={todayKey()} value={nextVisitDate} onChange={(event) => { setNextVisitDate(event.target.value); setDirty(true); }} aria-invalid={Boolean(fieldErrors.datum_naredne_kontrole)} />
                {fieldErrors.datum_naredne_kontrole && <span className="field-error" role="alert">{fieldErrors.datum_naredne_kontrole}</span>}
              </label>
            </div>
            <section className="medicine-editor">
              <div className="medicine-editor-heading"><div><h3>Lijekovi</h3><p>{statusLabel}</p></div><button type="button" className="button secondary" onClick={addMedicine} disabled={medicines.length >= 20 || catalogLoading || !medicineCatalog.length}><Plus size={15} /> Dodaj lijek</button></div>
              {catalogError && <div className="inline-error" role="alert"><span>{catalogError}</span><button type="button" className="availability-retry" onClick={loadMedicines}>Pokušaj ponovo</button></div>}
              {medicines.map((medicine, index) => <fieldset className="medicine-editor-card" key={`medicine-${index}`}>
                <legend>Lijek {index + 1}</legend>
                <button type="button" className="icon-button danger-icon medicine-remove" onClick={() => removeMedicine(index)} aria-label={`Ukloni lijek ${index + 1}`} disabled={saving}><Trash2 size={16} /></button>
                <label className="field-control field-full"><span className="field-label">Naziv lijeka<i>*</i></span>
                  <select value={medicine.lijek_id} onChange={(event) => updateMedicine(index, "lijek_id", event.target.value)} required aria-invalid={Boolean(fieldErrors[`lijekovi.${index}.lijek_id`])}>
                    <option value="">Izaberite lijek</option>{medicineCatalog.map((item) => <option key={item.lijek_id} value={item.lijek_id}>{item.naziv}</option>)}
                  </select>{fieldErrors[`lijekovi.${index}.lijek_id`] && <span className="field-error" role="alert">{fieldErrors[`lijekovi.${index}.lijek_id`]}</span>}
                </label>
                <div className="field-grid">
                  {[["doza", "Doza"], ["ucestalost", "Učestalost"], ["trajanje", "Trajanje"]].map(([field, label]) => <label className="field-control" key={field}>
                    <span className="field-label">{label}<i>*</i></span><input value={medicine[field]} maxLength={100} onChange={(event) => updateMedicine(index, field, event.target.value)} required aria-invalid={Boolean(fieldErrors[`lijekovi.${index}.${field}`])} />
                    {fieldErrors[`lijekovi.${index}.${field}`] && <span className="field-error" role="alert">{fieldErrors[`lijekovi.${index}.${field}`]}</span>}
                  </label>)}
                  <label className="field-control field-full"><span className="field-label">Uputstva</span><textarea rows={2} maxLength={1000} value={medicine.uputstva} onChange={(event) => updateMedicine(index, "uputstva", event.target.value)} /></label>
                </div>
              </fieldset>)}
            </section>
            {error && <div className="form-error" role="alert"><AlertCircle size={16} />{error}</div>}
          </div>
          <div className="modal-actions">
            <button type="button" className="button secondary" onClick={requestClose} disabled={saving}>Odustani</button>
            <button type="submit" className="button primary" disabled={saving}>{saving ? "Čuvam pregled…" : "Sačuvaj pregled"}</button>
          </div>
        </form>
      </section>
    </div>,
    document.body,
  );
}
