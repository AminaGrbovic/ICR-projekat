
import { useEffect, useState } from "react";
import { Save, UserRound, KeyRound, LogOut } from "lucide-react";
import api, { getApiError } from "../api.js";
import LoadingState from "../components/LoadingState.jsx";
import { handleFormEnter } from "../utils/keyboardNavigation.js";
import PasswordInput from "../components/PasswordInput.jsx";

const fields = [
  ["ime", "Ime"],
  ["prezime", "Prezime"],
  ["adresa", "Adresa"],
  ["tel", "Telefon"],
  ["email", "E-pošta"],
  ["username", "Korisničko ime"],
];

const emptyValues = Object.fromEntries(
  fields.map(([key]) => [key, ""])
);

export default function ProfilePage({ toast, onPasswordChanged, onLogout }) {
  const [values, setValues] = useState(emptyValues);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [passwordValues, setPasswordValues] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  });

  const [passwordError, setPasswordError] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);

  useEffect(() => {
    let active = true;

    api.owners
      .me()
      .then((owner) => {
        if (active) {
          setValues(
            Object.fromEntries(
              fields.map(([key]) => [key, owner[key] ?? ""])
            )
          );
        }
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

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setBusy(true);

    try {
      const payload = Object.fromEntries(
        Object.entries(values).filter(([, value]) => value !== "")
      );

      const updated = await api.owners.updateMe(payload);

      setValues((current) => ({
        ...current,
        ...Object.fromEntries(
          fields.map(([key]) => [key, updated[key] ?? ""])
        ),
      }));

      toast("Vaš profil je uspešno ažuriran.");
    } catch (requestError) {
      const message = getApiError(requestError);
      setError(message);
      toast(message, "error");
    } finally {
      setBusy(false);
    }
  };

  const updatePassword = (event) => {
    const { name, value } = event.target;

    setPasswordValues((current) => ({
      ...current,
      [name]: value,
    }));
  };

  const changePassword = async (event) => {
    event.preventDefault();
    setPasswordError("");

    if (!passwordValues.current_password) {
      setPasswordError("Unesite trenutnu lozinku.");
      return;
    }

    if (passwordValues.new_password.length < 8) {
      setPasswordError(
        "Nova lozinka mora imati najmanje 8 karaktera."
      );
      return;
    }
    if (new TextEncoder().encode(passwordValues.new_password).length > 72) {
      setPasswordError("Nova lozinka smije imati najviše 72 UTF-8 bajta.");
      return;
    }

    if (
      passwordValues.new_password !==
      passwordValues.confirm_password
    ) {
      setPasswordError(
        "Potvrda lozinke mora biti identična novoj lozinci."
      );
      return;
    }

    if (
      passwordValues.new_password ===
      passwordValues.current_password
    ) {
      setPasswordError(
        "Nova lozinka mora biti različita od trenutne lozinke."
      );
      return;
    }

    setPasswordBusy(true);

    try {
      await api.owners.changePassword(passwordValues);

      setPasswordValues({
        current_password: "",
        new_password: "",
        confirm_password: "",
      });

      onPasswordChanged();

    } catch (requestError) {
      const message = getApiError(requestError);
      setPasswordError(message);
      toast(message, "error");
    } finally {
      setPasswordBusy(false);
    }
  };

  return (
    <section className="profile-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-dot" />
            PODEŠAVANJA NALOGA
          </div>

          <h1>Moj profil</h1>

          <p>
            Ažurirajte svoje kontakt podatke kako bi briga
            o vašem ljubimcu bila jednostavnija.
          </p>
        </div>
      </div>

      {loading ? (
        <section className="panel profile-card">
          <LoadingState label="Učitavam profil…" />
        </section>
      ) : (
        <section className="panel profile-card">
          <div className="profile-card-heading">
            <div className="metric-icon rose">
              <UserRound size={20} />
            </div>

            <div>
              <h2>Lični podaci</h2>
              <p>
                Vaši podaci su vidljivi samo vašoj ambulanti.
              </p>
            </div>
          </div>

          {error && (
            <div className="inline-error" role="alert">
              {error}
            </div>
          )}

          <form
            className="form-stack profile-form"
            onSubmit={submit}
            onKeyDown={handleFormEnter}
          >
            <div className="profile-fields">
              {fields.map(([name, label]) => (
                <label key={name}>
                  {label}

                  <input
                    name={name}
                    type={name === "email" ? "email" : "text"}
                    value={values[name] ?? ""}
                    onChange={(event) =>
                      setValues((current) => ({
                        ...current,
                        [name]: event.target.value,
                      }))
                    }
                    maxLength={name === "tel" ? 10 : 255}
                  />
                </label>
              ))}
            </div>

            <div className="profile-actions">
              <span>
                Izmene se čuvaju na vašem PAWS nalogu.
              </span>

              <button
                type="submit"
                className="button primary"
                disabled={busy}
              >
                <Save size={16} />
                {busy ? "Čuvanje…" : "Sačuvaj profil"}
              </button>
            </div>
          </form>

          <form
            className="form-stack password-form"
            onSubmit={changePassword}
            onKeyDown={handleFormEnter}
          >
            <div className="profile-card-heading">
              <div className="metric-icon rose">
                <KeyRound size={20} />
              </div>

              <div>
                <h2>Promena lozinke</h2>
                <p>
                  Lozinku možete promeniti samo za svoj nalog.
                </p>
              </div>
            </div>

            {passwordError && (
              <div className="inline-error" role="alert">
                {passwordError}
              </div>
            )}

            <div className="profile-fields">
              <label>
                Trenutna lozinka

                <PasswordInput
                  name="current_password"
                  autoComplete="current-password"
                  maxLength={72}
                  value={passwordValues.current_password}
                  onChange={updatePassword}
                  required
                />
              </label>

              <label>
                Nova lozinka

                <PasswordInput
                  name="new_password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={72}
                  value={passwordValues.new_password}
                  onChange={updatePassword}
                  required
                />
              </label>

              <label>
                Potvrdi novu lozinku

                <PasswordInput
                  name="confirm_password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={72}
                  value={passwordValues.confirm_password}
                  onChange={updatePassword}
                  required
                />
              </label>
            </div>

            <div className="profile-actions">
              <span>
                Nova lozinka mora imati najmanje 8 karaktera.
              </span>

              <button
                type="submit"
                className="button primary"
                disabled={passwordBusy}
              >
                <KeyRound size={16} />

                {passwordBusy
                  ? "Čuvanje…"
                  : "Promeni lozinku"}
              </button>
            </div>
          </form>
        </section>
      )}
      <div className="profile-logout-actions">
        <button type="button" className="button secondary" onClick={() => onLogout()}>
          <LogOut size={17} /> Odjavi se
        </button>
      </div>
    </section>
  );
}
