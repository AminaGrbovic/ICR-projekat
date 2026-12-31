
import { useEffect, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  CalendarX,
  CalendarDays,
  ClipboardList,
  CircleCheck,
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
  timeZone: "Europe/Sarajevo",
});

const clinicDateKey = (value) => {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Sarajevo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
};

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
  const isVet = session.role === "vet";

  useEffect(() => {
    let active = true;

    setLoading(true);
    setErrors([]);
    setSummary(initialSummary);
    if (isVet) {
      api.vet.reservations()
        .then((result) => {
          if (!Array.isArray(result)) throw new Error("Neočekivan format termina sa servera.");
          if (active) setSummary({ ...initialSummary, reservations: result });
        })
        .catch((error) => {
          if (active) {
            setSummary({ ...initialSummary, reservations: null });
            setErrors([`Termini: ${getApiError(error)}`]);
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }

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
  }, [isVet, session.role]);

  const metrics = [
    ...(isAdmin
      ? [
          {
            label: "Registrovani vlasnici",
            value: summary.owners,
            icon: Users,
            tone: "rose",
            route: "/owners",
          },
        ]
      : []),

    {
      label: isAdmin ? "Registrovani ljubimci" : "Moji ljubimci",
      value: summary.pets?.length ?? null,
      icon: PawPrint,
      tone: "peach",
      route: "/pets",
    },

    {
      label: "Veterinari",
      value: summary.vets,
      icon: Stethoscope,
      tone: "lilac",
      route: "/vets",
    },

    {
      label: "Predstojeći termini",
      value: summary.reservations
        ? summary.reservations.filter((visit) => {
            const visitTime = new Date(visit.datum).getTime();
            const status = String(visit.status || "CONFIRMED").trim().toUpperCase();
            return Number.isFinite(visitTime) && visitTime >= Date.now()
              && ["PENDING", "CONFIRMED"].includes(status);
          }).length
        : null,
      icon: CalendarDays,
      tone: "mint",
      route: "/reservations",
    },
  ];

  const nextVisits = (summary.reservations ?? [])
    .filter((visit) => {
      if (!visit.datum) return false;

      const visitTime = new Date(visit.datum).getTime();
      const status = String(visit.status || "CONFIRMED")
        .trim()
        .toUpperCase();

      return (
        Number.isFinite(visitTime) &&
        visitTime >= Date.now() &&
        ["PENDING", "CONFIRMED"].includes(status)
      );
    })
    .sort(
      (a, b) =>
        new Date(a.datum).getTime() -
        new Date(b.datum).getTime()
    )
    .slice(0, 4);

  if (isVet) {
    const dataAvailable = Array.isArray(summary.reservations);
    const now = Date.now();
    const today = clinicDateKey(now);
    const vetVisits = summary.reservations ?? [];
    const isScheduled = (visit) => ["PENDING", "CONFIRMED"].includes(
      String(visit.status || "CONFIRMED").trim().toUpperCase()
    );
    const todayVisits = vetVisits
      .filter((visit) => clinicDateKey(visit.datum) === today && isScheduled(visit))
      .sort((a, b) => new Date(a.datum).getTime() - new Date(b.datum).getTime());
    const upcomingVisits = vetVisits
      .filter((visit) => {
        const time = new Date(visit.datum).getTime();
        return Number.isFinite(time) && time >= now && isScheduled(visit);
      })
      .sort((a, b) => new Date(a.datum).getTime() - new Date(b.datum).getTime())
      .slice(0, 5);
    const vetMetrics = [
      { label: "Termini danas", value: dataAvailable ? todayVisits.length : null, icon: CalendarDays, tone: "mint" },
      { label: "Predstojeći termini", value: dataAvailable ? vetVisits.filter((visit) => {
        const time = new Date(visit.datum).getTime();
        return Number.isFinite(time) && time >= now && isScheduled(visit);
      }).length : null, icon: Activity, tone: "peach" },
      { label: "Završeni termini", value: dataAvailable ? vetVisits.filter((visit) => String(visit.status).toUpperCase() === "COMPLETED").length : null, icon: CircleCheck, tone: "lilac" },
      { label: "Otkazani termini", value: dataAvailable ? vetVisits.filter((visit) => String(visit.status).toUpperCase() === "CANCELLED").length : null, icon: CalendarX, tone: "rose" },
    ];
    const renderVetVisit = (visit) => {
      const status = String(visit.status || "CONFIRMED").toUpperCase();
      return <div className="visit-row vet-visit-row" key={visit.rezervacija_id}>
        <div className="visit-date"><CalendarDays size={17} /></div>
        <div className="visit-copy">
          <strong>{visit.pet?.ime || "Ljubimac"}</strong>
          <span>{visit.owner ? `${visit.owner.ime || ""} ${visit.owner.prezime || ""}`.trim() : "Vlasnik"} · {status === "PENDING" ? "Na čekanju" : status === "CONFIRMED" ? "Potvrđen" : status}</span>
        </div>
        <time>{displayDate(visit.datum)}</time>
      </div>;
    };

    return <div className="dashboard-page vet-dashboard">
      <section className="welcome-banner">
        <div>
          <div className="eyebrow"><Heart size={14} fill="currentColor" /> VETERINARSKI PANEL</div>
          <h1>Dobrodošli{session.user?.ime ? `, ${session.user.ime}` : ""}.</h1>
          <p>Pregled vaših dodijeljenih termina i aktivnosti.</p>
        </div>
        <div className="banner-illustration"><Stethoscope size={78} strokeWidth={1} /></div>
      </section>

      {errors.length > 0 && <div className="inline-error" role="alert">
        <strong>Podaci trenutno nisu dostupni:</strong>
        {errors.map((message, index) => <div key={index}>{message}</div>)}
      </div>}

      <section className="metric-grid">
        {vetMetrics.map(({ label, value, icon: Icon, tone }) => (
          <Link className="metric-card" key={label} to="/reservations" aria-label={`Otvori ${label.toLocaleLowerCase("sr-Latn")}`}>
            <div className={`metric-icon ${tone}`}><Icon size={19} /></div>
            <div className="metric-copy"><span>{label}</span><strong>{loading || value === null ? "—" : value}</strong></div>
            <ArrowUpRight className="metric-arrow" size={17} aria-hidden="true" />
          </Link>
        ))}
      </section>

      <section className="dashboard-columns vet-dashboard-columns">
        {[["Današnji termini", todayVisits], ["Predstojeći pregledi", upcomingVisits]].map(([title, visits]) => (
          <article className="panel visits-panel" key={title}>
            <div className="panel-heading"><div><span className="section-kicker">MOJ RASPORED</span><h2>{title}</h2></div><div className="panel-heading-links"><Link className="text-link" to="/examinations">Moji pregledi <ArrowUpRight size={15} /></Link><Link className="text-link" to="/reservations">Svi termini <ArrowUpRight size={15} /></Link></div></div>
            {loading ? <div className="skeleton-list"><i /><i /><i /></div> : !dataAvailable ? <div className="empty-state"><Activity size={25} /><p>Termini trenutno nisu dostupni.</p></div> : visits.length ? <div className="visit-list">{visits.map(renderVetVisit)}</div> : <div className="empty-state"><CalendarDays size={25} /><p>Nema zakazanih pregleda.</p></div>}
          </article>
        ))}
      </section>
    </div>;
  }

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
          ({ label, value, icon: Icon, tone, route }) => (
            <Link className="metric-card" key={label} to={route} aria-label={`Otvori ${label.toLocaleLowerCase("sr-Latn")}`}>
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
                aria-hidden="true"
              />
            </Link>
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
                      {visit.pet?.ime || "Ljubimac"}
                    </strong>

                    <span>
                      Dr {visit.vet?.ime || "Veterinar"}{" "}
                      {visit.vet?.prezime || ""}

                      {isAdmin && visit.owner?.ime
                        ? ` · ${visit.owner.ime} ${
                            visit.owner.prezime || ""
                          }`
                        : ""}
                      {` · ${String(visit.status || "CONFIRMED") === "PENDING" ? "Na čekanju" : "Potvrđen"}`}
                    </span>
                  </div>

                  <time>{displayDate(visit.datum)}</time>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <CalendarDays size={25} />
              <p>Trenutno nemate predstojećih termina.</p>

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
            {isAdmin && <Link to="/examinations">
              <span className="quick-icon mint">
                <ClipboardList size={17} />
              </span>
              <span>
                <strong>Medicinski pregledi</strong>
                <small>Nalazi, dijagnoze i terapije</small>
              </span>
              <ArrowUpRight size={16} />
            </Link>}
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
