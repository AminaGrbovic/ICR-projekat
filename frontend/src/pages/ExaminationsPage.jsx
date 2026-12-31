import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarDays, ClipboardList, PawPrint, Search, Stethoscope } from "lucide-react";
import api, { getApiError } from "../api.js";
import ExaminationDetailDialog from "../components/ExaminationDetailDialog.jsx";
import LoadingState from "../components/LoadingState.jsx";

const clinicDate = new Intl.DateTimeFormat("sr-Latn", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Sarajevo",
});

const displayDate = (value) => {
  const date = new Date(value);
  return value && Number.isFinite(date.getTime()) ? clinicDate.format(date) : "Datum nije dostupan";
};

export default function ExaminationsPage({ role }) {
  const isAdmin = role === "admin";
  const [records, setRecords] = useState([]);
  const [pets, setPets] = useState([]);
  const [vets, setVets] = useState([]);
  const [filterValues, setFilterValues] = useState({ ljubimac_id: "", veterinar_id: "", od: "", do: "" });
  const [filters, setFilters] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [relatedError, setRelatedError] = useState("");
  const [detail, setDetail] = useState(null);
  const detailRequestRef = useRef(0);

  useEffect(() => {
    let active = true;
    if (!isAdmin) return undefined;
    Promise.allSettled([api.pets.list(), api.vets.list()]).then((results) => {
      if (!active) return;
      const failures = [];
      if (results[0].status === "fulfilled" && Array.isArray(results[0].value)) setPets(results[0].value);
      else failures.push(`Ljubimci: ${results[0].status === "rejected" ? getApiError(results[0].reason) : "Neočekivan format podataka."}`);
      if (results[1].status === "fulfilled" && Array.isArray(results[1].value)) setVets(results[1].value);
      else failures.push(`Veterinari: ${results[1].status === "rejected" ? getApiError(results[1].reason) : "Neočekivan format podataka."}`);
      setRelatedError(failures.join(" "));
    });
    return () => { active = false; };
  }, [isAdmin]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setRecords([]);
    api.examinations.list(filters).then((result) => {
      if (!Array.isArray(result)) throw new Error("Server nije vratio očekivanu listu pregleda.");
      if (active) setRecords(result);
    }).catch((requestError) => {
      if (active) setError(getApiError(requestError));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [filters, refreshKey]);

  const applyFilters = (event) => {
    event.preventDefault();
    setFilters(Object.fromEntries(Object.entries(filterValues).filter(([, value]) => value)));
  };

  const clearFilters = () => {
    setFilterValues({ ljubimac_id: "", veterinar_id: "", od: "", do: "" });
    setFilters({});
  };

  const openDetail = useCallback(async (id) => {
    const requestId = ++detailRequestRef.current;
    setDetail({ id, examination: null, loading: true, error: "" });
    try {
      const examination = await api.examinations.get(id);
      if (!examination) throw new Error("Ovaj pregled više nije dostupan.");
      if (requestId === detailRequestRef.current) setDetail({ id, examination, loading: false, error: "" });
    } catch (requestError) {
      if (requestId === detailRequestRef.current) setDetail({ id, examination: null, loading: false, error: getApiError(requestError) });
    }
  }, []);

  const retryDetail = () => detail && openDetail(detail.id);
  const closeDetail = () => {
    detailRequestRef.current += 1;
    setDetail(null);
  };

  return <section className="examinations-page">
    <div className="page-heading">
      <div><div className="eyebrow"><span className="eyebrow-dot" /> PAWS · ZDRAVLJE</div><h1>{isAdmin ? "Medicinski pregledi" : "Moji pregledi"}</h1><p>{isAdmin ? "Pregled evidentiranih nalaza i terapije u ambulanti." : "Pregledi koje ste evidentirali za svoje termine."}</p></div>
    </div>
    {isAdmin && <form className="panel examination-filters" onSubmit={applyFilters}>
      <label className="field-control"><span className="field-label">Ljubimac</span><select value={filterValues.ljubimac_id} onChange={(event) => setFilterValues((current) => ({ ...current, ljubimac_id: event.target.value }))}><option value="">Svi ljubimci</option>{pets.map((pet) => <option value={pet.ljubimac_id} key={pet.ljubimac_id}>{pet.ime}</option>)}</select></label>
      <label className="field-control"><span className="field-label">Veterinar</span><select value={filterValues.veterinar_id} onChange={(event) => setFilterValues((current) => ({ ...current, veterinar_id: event.target.value }))}><option value="">Svi veterinari</option>{vets.map((vet) => <option value={vet.veterinar_id} key={vet.veterinar_id}>Dr {vet.ime} {vet.prezime}</option>)}</select></label>
      <label className="field-control"><span className="field-label">Od datuma</span><input type="date" value={filterValues.od} onChange={(event) => setFilterValues((current) => ({ ...current, od: event.target.value }))} /></label>
      <label className="field-control"><span className="field-label">Do datuma</span><input type="date" value={filterValues.do} onChange={(event) => setFilterValues((current) => ({ ...current, do: event.target.value }))} /></label>
      <div className="examination-filter-actions"><button type="submit" className="button primary"><Search size={16} /> Primijeni filtere</button><button type="button" className="button secondary" onClick={clearFilters}>Poništi</button></div>
    </form>}
    {relatedError && <div className="directory-alert" role="alert">{relatedError}</div>}
    <section className="panel examination-list-panel">
      <div className="table-toolbar"><div><strong>{loading ? "—" : records.length}</strong><span> pregleda prikazano</span></div></div>
      {error && <div className="directory-alert" role="alert"><span>{error}</span><button type="button" className="button secondary" onClick={() => setRefreshKey((key) => key + 1)}>Pokušaj ponovo</button></div>}
      {loading ? <LoadingState label="Učitavam medicinske preglede…" />
        : error ? <div className="directory-empty"><div className="empty-illustration"><ClipboardList size={25} /></div><h3>Pregledi trenutno nisu dostupni</h3><p>Proverite vezu sa serverom i pokušajte ponovo.</p><button type="button" className="button primary" onClick={() => setRefreshKey((key) => key + 1)}>Osveži podatke</button></div>
          : records.length === 0 ? <div className="directory-empty"><div className="empty-illustration"><ClipboardList size={25} /></div><h3>Nema evidentiranih pregleda</h3><p>{isAdmin ? "Pregledi će se pojaviti nakon što ih veterinari evidentiraju." : "Vaši evidentirani pregledi će biti prikazani ovdje."}</p></div>
            : <div className="examination-list">
              {records.map((record) => <button type="button" className="examination-list-row" key={record.pregled_id} onClick={() => openDetail(record.pregled_id)}>
                <span className="examination-list-icon"><PawPrint size={18} /></span>
                <span className="examination-list-main"><strong>{record.pet?.ime || "Ljubimac"} · {record.razlog_dolaska || "Medicinski pregled"}</strong><span>{record.dijagnoza || "Dijagnoza nije evidentirana"}</span><small>{record.veterinar ? `Dr ${record.veterinar.ime} ${record.veterinar.prezime}` : "Veterinar"}{record.vlasnik ? ` · ${record.vlasnik.ime} ${record.vlasnik.prezime}` : ""}</small></span>
                <span className="examination-list-date"><CalendarDays size={15} />{displayDate(record.datum_pregleda)}</span>
                <span className="examination-list-count"><Stethoscope size={15} />{record.lijekovi?.length || 0} lijekova</span>
                <span className="examination-list-open">Detalji <span aria-hidden="true">→</span></span>
              </button>)}
            </div>}
      <div className="table-footer">{loading ? "Učitavanje…" : `${records.length} ${records.length === 1 ? "pregled" : "pregleda"} ukupno`}</div>
    </section>
    {detail && <ExaminationDetailDialog examination={detail.examination} loading={detail.loading} error={detail.error} onRetry={retryDetail} onClose={closeDetail} />}
  </section>;
}
