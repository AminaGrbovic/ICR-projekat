import { useEffect, useState } from "react";
import { KeyRound, LogOut, UserRound } from "lucide-react";
import api, { getApiError } from "../api.js";
import LoadingState from "../components/LoadingState.jsx";
import PasswordInput from "../components/PasswordInput.jsx";
import { handleFormEnter } from "../utils/keyboardNavigation.js";

const profileFields = [
  ["ime", "Ime"],
  ["prezime", "Prezime"],
  ["specijalizacija", "Specijalizacija"],
  ["kontakt", "Kontakt"],
  ["username", "Korisničko ime"],
];

export default function VetProfilePage({ toast, onPasswordChanged, onLogout }) {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [values, setValues] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  });
  const [passwordError, setPasswordError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api.vet.me()
      .then((result) => {
        if (active) setProfile(result);
      })
      .catch((requestError) => {
        if (active) setError(getApiError(requestError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const updatePassword = (event) => {
    setValues((current) => ({ ...current, [event.target.name]: event.target.value }));
  };

  const changePassword = async (event) => {
    event.preventDefault();
    setPasswordError("");
    if (!values.current_password) {
      setPasswordError("Unesite trenutnu lozinku.");
      return;
    }
    if (values.new_password.length < 8) {
      setPasswordError("Nova lozinka mora imati najmanje 8 karaktera.");
      return;
    }
    if (new TextEncoder().encode(values.new_password).length > 72) {
      setPasswordError("Nova lozinka smije imati najviše 72 UTF-8 bajta.");
      return;
    }
    if (values.new_password !== values.confirm_password) {
      setPasswordError("Potvrda lozinke mora biti identična novoj lozinci.");
      return;
    }
    if (values.new_password === values.current_password) {
      setPasswordError("Nova lozinka mora biti različita od trenutne lozinke.");
      return;
    }

    setBusy(true);
    try {
      await api.vet.changePassword(values);
      setValues({ current_password: "", new_password: "", confirm_password: "" });
      onPasswordChanged();
    } catch (requestError) {
      const message = getApiError(requestError);
      setPasswordError(message);
      toast(message, "error");
    } finally {
      setBusy(false);
    }
  };

  return <section className="profile-page vet-profile-page">
    <div className="page-heading">
      <div>
        <div className="eyebrow"><span className="eyebrow-dot" /> PAWS · MOJ PROFIL</div>
        <h1>Moj profil</h1>
        <p>Pregled ličnih i profesionalnih podataka veterinara.</p>
      </div>
    </div>

    {loading ? <section className="panel profile-card"><LoadingState label="Učitavam profil…" /></section> : error ? (
      <div className="inline-error" role="alert">{error}</div>
    ) : profile && <>
      <section className="panel profile-card">
        <div className="profile-card-heading">
          <div className="metric-icon rose"><UserRound size={20} /></div>
          <div><h2>Podaci veterinara</h2><p>Ove podatke održava administrator ambulante.</p></div>
        </div>
        <dl className="detail-list vet-profile-details">
          {profileFields.filter(([key]) => profile[key] !== undefined && profile[key] !== null && profile[key] !== "").map(([key, label]) => (
            <div key={key}><dt>{label}</dt><dd>{profile[key]}</dd></div>
          ))}
        </dl>
      </section>

      <section className="panel profile-card vet-password-card">
        <div className="profile-card-heading">
          <div className="metric-icon rose"><KeyRound size={20} /></div>
          <div><h2>Promjena lozinke</h2><p>Nova lozinka mora imati najmanje 8 karaktera.</p></div>
        </div>
        <form className="form-stack password-form" onSubmit={changePassword} onKeyDown={handleFormEnter}>
          {passwordError && <div className="inline-error" role="alert">{passwordError}</div>}
          <div className="profile-fields">
            <label>Trenutna lozinka<PasswordInput name="current_password" autoComplete="current-password" maxLength={72} value={values.current_password} onChange={updatePassword} required /></label>
            <label>Nova lozinka<PasswordInput name="new_password" autoComplete="new-password" minLength={8} maxLength={72} value={values.new_password} onChange={updatePassword} required /></label>
            <label>Potvrdi novu lozinku<PasswordInput name="confirm_password" autoComplete="new-password" minLength={8} maxLength={72} value={values.confirm_password} onChange={updatePassword} required /></label>
          </div>
          <div className="profile-actions">
            <span>Iz sigurnosnih razloga, nakon promjene prijavite se ponovo.</span>
            <button type="submit" className="button primary" disabled={busy}><KeyRound size={16} />{busy ? "Čuvanje…" : "Promeni lozinku"}</button>
          </div>
        </form>
      </section>
    </>}
    <div className="profile-logout-actions">
      <button type="button" className="button secondary" onClick={() => onLogout()}>
        <LogOut size={17} /> Odjavi se
      </button>
    </div>
  </section>;
}
