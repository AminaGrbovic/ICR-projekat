import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, X } from "lucide-react";
import PasswordInput from "./PasswordInput.jsx";

export default function FormDialog({ title, description, fields, initial = {}, onClose, onSubmit, submitLabel = "Save changes" }) {
  const [values, setValues] = useState(() => Object.fromEntries(fields.map((field) => [field.name, initial[field.name] ?? ""])));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const formRef = useRef(null);
  const today = useMemo(() => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10), []);

  const validateField = (field, value) => {
    const rawValue = value === null || value === undefined ? "" : String(value);
    const text = field.type === "password" ? rawValue : rawValue.trim();
    if (field.required && !text) return `Unesite ${field.label.toLocaleLowerCase("sr-Latn")}.`;
    if (field.minLength && text.length < field.minLength) {
      return `${field.label} mora imati najmanje ${field.minLength} znakova.`;
    }
    if (field.type === "date" && text > today) return "Datum rođenja ne može biti u budućnosti.";
    if (field.type === "number" && text && Number(text) <= 0) return "Unesite vrednost veću od nule.";
    if (field.type === "email" && text && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return "Unesite ispravnu adresu e-pošte.";
    if (field.name === "tel" && text && text.length > 10) return "Broj telefona može sadržati najviše 10 karaktera.";
    return "";
  };

  const validateAll = () => {
    const nextErrors = {};
    fields.forEach((field) => {
      const message = validateField(field, values[field.name]);
      if (message) nextErrors[field.name] = message;
    });
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      requestAnimationFrame(() => formRef.current?.querySelector(`[name="${Object.keys(nextErrors)[0]}"]`)?.focus());
    }
    return nextErrors;
  };

  const handleEnter = (event) => {
    if (event.key !== "Enter") return;
    const control = event.target;
    if (control.tagName === "TEXTAREA" || control.tagName === "BUTTON") return;
    event.preventDefault();
    const field = fields.find((item) => item.name === control.name);
    if (field) {
      const message = validateField(field, values[field.name]);
      setFieldErrors((current) => ({ ...current, [field.name]: message }));
      if (message) { control.focus(); return; }
    }
    const controls = Array.from(formRef.current?.querySelectorAll("input, select, textarea, button") || [])
      .filter((item) =>
  !item.disabled &&
  !item.hidden &&
  item.type !== "hidden" &&
  item.readOnly !== true &&
  !item.hasAttribute("data-password-toggle")
);
    const index = controls.indexOf(control);
    const next = controls[index + 1];
    if (next && next.tagName !== "BUTTON") next.focus();
    else formRef.current?.querySelector("button[type='submit']")?.focus();
  };

  const submit = async (event) => {
    event.preventDefault();
    const validationErrors = validateAll();
    if (Object.keys(validationErrors).length) return;
    setError("");
    setBusy(true);
    try {
      const payload = {};
      for (const field of fields) {
        const value = values[field.name];
        if (field.type === "number") {
          if (value !== "") payload[field.name] = Number(value);
        } else if (field.valueType === "number") {
          if (value !== "") payload[field.name] = Number(value);
        } else if (field.type === "password" && !value) {
          continue;
        } else if (value !== "" || field.includeEmpty) {
          payload[field.name] = value;
        }
      }
      await onSubmit(payload);
    } catch (requestError) {
      const message = typeof requestError === "string" ? requestError : requestError?.message || "Promene trenutno nije moguće sačuvati.";
      setError(message);
    } finally {
      setBusy(false);
    }
  };

  const sections = fields.reduce((result, field) => {
    const section = field.section || "Osnovni podaci";
    if (!result.length || result[result.length - 1].title !== section) result.push({ title: section, fields: [] });
    result[result.length - 1].fields.push(field);
    return result;
  }, []);
  const unavailableRequiredField = fields.find((field) => field.required && field.disabled);

  return createPortal(<div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="modal-card form-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div className="modal-heading"><div><span className="section-kicker">PAWS · EVIDENCIJA</span><h2 id="modal-title">{title}</h2>{description && <p>{description}</p>}</div><button className="icon-button modal-close" onClick={onClose} aria-label="Zatvori" disabled={busy}><X size={19} /></button></div>
      <form ref={formRef} className="dialog-form" onSubmit={submit} onKeyDown={handleEnter}>
        <div className="dialog-scroll">
          {error && <div className="form-error" role="alert"><AlertCircle size={17} /><span>{error}</span></div>}
          {sections.map((section) => <section className="field-section" key={section.title}><h3>{section.title}</h3><div className="field-grid">{section.fields.map((field) => {
            const InputComponent = field.type === "password" ? PasswordInput : "input";
            const initialOptionMissing = field.type === "select" && values[field.name] && !field.options?.some((option) => String(option.value) === String(values[field.name]));
            const options = initialOptionMissing ? [{ value: values[field.name], label: `${values[field.name]} (postojeća vrednost)` }, ...(field.options || [])] : field.options;
            return <label className={`field-control ${field.fullWidth ? "field-full" : ""} ${fieldErrors[field.name] ? "field-invalid" : ""}`} key={field.name} htmlFor={`record-${field.name}`}><span className="field-label">{field.label}{field.required && <i aria-label="obavezno polje">*</i>}{!field.required && <small>opciono</small>}</span>
            {field.type === "select" ? <select id={`record-${field.name}`} name={field.name} value={values[field.name] ?? ""} onChange={(event) => { const value = event.target.value; setValues((current) => ({ ...current, [field.name]: value })); setFieldErrors((current) => ({ ...current, [field.name]: validateField(field, value) })); }} required={field.required} disabled={field.disabled}>{options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select> : <InputComponent id={`record-${field.name}`} name={field.name} type={field.type || "text"} value={values[field.name] ?? ""} onChange={(event) => { const value = event.target.value; setValues((current) => ({ ...current, [field.name]: value })); setFieldErrors((current) => ({ ...current, [field.name]: validateField(field, value) })); }} onBlur={(event) => setFieldErrors((current) => ({ ...current, [field.name]: validateField(field, event.target.value) }))} required={field.required} maxLength={field.maxLength} minLength={field.minLength} min={field.type === "date" ? undefined : field.min} max={field.type === "date" ? today : field.max} step={field.step} placeholder={field.placeholder || (field.type === "number" ? "Unesite broj" : "Unesite podatak")} autoComplete={field.autoComplete} />}
            {field.hint && <span className="field-hint">{field.hint}</span>}
            {fieldErrors[field.name] && <span className="field-error" role="alert">{fieldErrors[field.name]}</span>}
          </label>;
          })}</div></section>)}
        </div>
        <div className="modal-actions"><button type="button" className="button secondary" onClick={onClose} disabled={busy}>Odustani</button><button type="submit" className="button primary" disabled={busy || unavailableRequiredField}>{busy ? "Čuvanje…" : unavailableRequiredField?.disabledMessage || submitLabel}</button></div>
      </form>
    </section>
  </div>, document.body);
}
