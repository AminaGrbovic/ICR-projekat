
import { useEffect, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  CalendarDays,
  Heart,
  PawPrint,
  Stethoscope,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";
import api, { getApiError } from "../api.js";

const dateLabel = new Intl.DateTimeFormat("sr-Latn", {
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const displayDate = (value) => {
  const date = new Date(value);

  return value && Number.isFinite(date.getTime())
    ? dateLabel.format(date)
    : "Datum nije podešen";
};

const initialSummary = {
  health: null,
  vets: null,
  pets: null,
  reservations: null,
  owners: null,
};

const getList = (data) => {
  if (!Array.isArray(data)) {
    throw new Error("Neočekivan format podataka sa servera.");
  }

  return data;
};

export default function Dashboard({ session }) {
  const [summary, setSummary] = useState(initialSummary);
  const [errors, setErrors] = useState([]);
  const [loading, setLoading] = useState(true);

  const isAdmin = session.role === "admin";

  useEffect(() => {
    let active = true;

    setLoading(true);
    setErrors([]);
    setSummary(initialSummary);

    const calls = [
      {
        key: "health",
        label: "Veza sa serverom",
        load: () => api.health(),
      },
      {
        key: "vets",
        label: "Veterinari",
        load: async () => {
          const result = await api.vetsCount();

          if (
            typeof result?.count !== "number" ||
            !Number.isFinite(result.count) ||
            result.count < 0
          ) {
            throw new Error("Broj veterinara nije dostupan.");
          }

          return result.count;
        },
      },
      {
        key: "pets",
        label: "Ljubimci",
        load: async () => getList(await api.pets.list()),
      },
      {
        key: "reservations",
        label: "Rezervacije",
        load: async () => getList(await api.reservations.list()),
      },
    ];

    if (isAdmin) {
      calls.push(
        {
          key: "owners",
          label: "Vlasnici",
          load: async () => getList(await api.owners.list()).length,
        },
      );
    }

    Promise.allSettled(
      calls.map(async ({ load }) => load())
    ).then((results) => {
      if (!active) return;

      const updatedSummary = { ...initialSummary };
      const requestErrors = [];

      results.forEach((result, index) => {
        const call = calls[index];

        if (result.status === "fulfilled") {
          updatedSummary[call.key] = result.value;
        } else {
          requestErrors.push(
            `${call.label}: ${getApiError(result.reason)}`
          );
        }
      });

      setSummary(updatedSummary);
      setErrors(requestErrors);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [session.role]);

  const metrics = [
    ...(isAdmin
      ? [
          {
            label: "Registrovani vlasnici",
            value: summary.owners,
            icon: Users,
            tone: "rose",
          },
        ]
      : []),

    {
      label: isAdmin ? "Registrovani ljubimci" : "Moji ljubimci",
      value: summary.pets?.length ?? null,
      icon: PawPrint,
      tone: "peach",
    },

    {
      label: "Veterinari",
      value: summary.vets,
      icon: Stethoscope,
      tone: "lilac",
    },

    {
      label: "Zakazani termini",
      value: summary.reservations?.length ?? null,
      icon: CalendarDays,
      tone: "mint",
    },
  ];

  const nextVisits = (summary.reservations ?? [])
    .filter((visit) => {
      if (!visit.datum) return false;

      const visitTime = new Date(visit.datum).getTime();
      const status = String(visit.status ?? "")
        .trim()
        .toLowerCase();

      const cancelled =
        status.startsWith("otkazan") ||
        status === "cancelled" ||
        status === "canceled";

      return (
        Number.isFinite(visitTime) &&
        visitTime >= Date.now() &&
        !cancelled
      );
    })
    .sort(
      (a, b) =>
        new Date(a.datum).getTime() -
        new Date(b.datum).getTime()
    )
    .slice(0, 4);

  return (
    <div className="dashboard-page">
      <section className="welcome-banner">
        <div>
          <div className="eyebrow">
            <Heart size={14} fill="currentColor" />
            VAŠ PAWS PROSTOR
          </div>

          <h1>
            {isAdmin
              ? "Dobar dan za brigu."
              : `Dobrodošli${
                  session.user?.ime
                    ? `, ${session.user.ime}`
                    : " nazad"
                }.`}
          </h1>

          <p>
            {isAdmin
              ? "Pregledajte stanje i aktivnosti svoje ambulante."
              : "Zdravlje i dobrobit vašeg ljubimca na jednom mestu."}
          </p>
        </div>

        <div className="banner-illustration">
          <PawPrint size={94} strokeWidth={1} />
          <span className="sparkle sparkle-a" />
          <span className="sparkle sparkle-b" />
        </div>
      </section>

      {errors.length > 0 && (
        <div className="inline-error" role="alert">
          <strong>
            Pojedini podaci trenutno nisu dostupni:
          </strong>

          {errors.map((message, index) => (
            <div key={index}>{message}</div>
          ))}
        </div>
      )}

      <section className="metric-grid">
        {metrics.map(
          ({ label, value, icon: Icon, tone }) => (
            <article className="metric-card" key={label}>
              <div className={`metric-icon ${tone}`}>
                <Icon size={19} />
              </div>

              <div className="metric-copy">
                <span>{label}</span>

                <strong>
                  {loading || value === null ? "—" : value}
                </strong>
              </div>

              <ArrowUpRight
                className="metric-arrow"
                size={17}
              />
            </article>
          )
        )}
      </section>

      <section className="dashboard-columns">
        <article className="panel visits-panel">
          <div className="panel-heading">
            <div>
              <span className="section-kicker">
                SLEDEĆI TERMINI
              </span>

              <h2>Pregledi koji dolaze</h2>
            </div>

            <Link className="text-link" to="/reservations">
              Svi termini <ArrowUpRight size={15} />
            </Link>
          </div>

          {loading ? (
            <div className="skeleton-list">
              <i />
              <i />
              <i />
            </div>
          ) : summary.reservations === null ? (
            <div className="empty-state">
              <Activity size={25} />
              <p>Termini trenutno nisu dostupni.</p>
            </div>
          ) : nextVisits.length > 0 ? (
            <div className="visit-list">
              {nextVisits.map((visit) => (
                <div
                  className="visit-row"
                  key={visit.rezervacija_id}
                >
                  <div className="visit-date">
                    <CalendarDays size={17} />
                  </div>

                  <div className="visit-copy">
                    <strong>
                      {visit.pet?.ime ||
                        `Ljubimac #${visit.ljubimac_id}`}
                    </strong>

                    <span>
                      Dr {visit.vet?.ime || "Veterinar"}{" "}
                      {visit.vet?.prezime || ""}

                      {isAdmin && visit.owner?.ime
                        ? ` · ${visit.owner.ime} ${
                            visit.owner.prezime || ""
                          }`
                        : ""}
                    </span>
                  </div>

                  <time>{displayDate(visit.datum)}</time>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <CalendarDays size={25} />

              <p>Nema predstojećih zakazanih pregleda.</p>

              <Link to="/reservations">
                Pogledajte termine
              </Link>
            </div>
          )}
        </article>

        <article className="panel quick-panel">
          <div className="panel-heading">
            <div>
              <span className="section-kicker">
                BRZI PRISTUP
              </span>

              <h2>Briga na jednom mestu</h2>
            </div>
          </div>

          <div className="quick-links">
            <Link to="/pets">
              <span className="quick-icon rose">
                <PawPrint size={17} />
              </span>

              <span>
                <strong>Ljubimci</strong>
                <small>Profili i podaci ljubimaca</small>
              </span>

              <ArrowUpRight size={16} />
            </Link>

            <Link to="/reservations">
              <span className="quick-icon pink">
                <CalendarDays size={17} />
              </span>

              <span>
                <strong>Termini</strong>
                <small>Zakažite ili pregledajte posete</small>
              </span>

              <ArrowUpRight size={16} />
            </Link>

            <Link to="/vets">
              <span className="quick-icon lilac">
                <Stethoscope size={17} />
              </span>

              <span>
                <strong>Naš tim</strong>
                <small>Upoznajte veterinare</small>
              </span>

              <ArrowUpRight size={16} />
            </Link>
          </div>
        </article>
      </section>

      <div className="connection-line">
        <span
          className={`connection-indicator ${
            summary.health?.status === "ok" ? "online" : ""
          }`}
        />

        {summary.health?.status === "ok"
          ? "PAWS server je povezan"
          : loading
          ? "Proveravam vezu sa serverom…"
          : "Veza sa serverom trenutno nije dostupna"}

        <span className="connection-separator">·</span>

        PAWS portal ambulante
      </div>
    </div>
  );
}
