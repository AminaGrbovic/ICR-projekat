import { useCallback, useEffect, useMemo, useState } from "react";
import { Archive, ArrowDownWideNarrow, ArrowUpWideNarrow, ClipboardList, Eye, PawPrint, Pencil, Pill, Plus, Search, Stethoscope, Users } from "lucide-react";
import api, { getApiError } from "../api.js";
import DetailDialog from "../components/DetailDialog.jsx";
import HealthRecordDialog from "../components/HealthRecordDialog.jsx";
import FormDialog from "../components/FormDialog.jsx";
import LoadingState from "../components/LoadingState.jsx";

const inferPetCategory = (species) => {
  const normalized = String(species || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("sr-Latn")
    .trim();
  if (["pas", "macka"].includes(normalized)) return "Kućni ljubimci";
  if (["papagaj", "zmija", "iguana"].includes(normalized)) return "Egzotični ljubimci";
  if (["krava", "ovca", "koza", "konj"].includes(normalized)) return "Domaće životinje";
  return "";
};

const definitions = {
  owners: {
    title: "Vlasnici", singular: "vlasnika", addLabel: "vlasnika", subtitle: "Pregled aktivnih vlasnika ljubimaca i njihovih kontakt podataka.", idKey: "vlasnik_id", icon: Users,
    resource: api.owners, canCreate: true, canEdit: true, canDelete: true, adminOnly: true,
    columns: [["ime", "Ime"], ["prezime", "Prezime"], ["username", "Korisničko ime"], ["email", "E-pošta"], ["tel", "Telefon"]],
    fields: [
      { name: "ime", label: "Ime", section: "Lični podaci", required: true, maxLength: 255 },
      { name: "prezime", label: "Prezime", section: "Lični podaci", required: true, maxLength: 255 },
      { name: "adresa", label: "Adresa", section: "Kontakt podaci", required: true, maxLength: 255 },
      { name: "tel", label: "Telefon", section: "Kontakt podaci", required: true, maxLength: 10 },
      { name: "email", label: "E-pošta", section: "Kontakt podaci", type: "email", required: true, maxLength: 255 },
      { name: "username", label: "Korisničko ime", section: "Nalog", required: true, maxLength: 255 },
    ],
  },
  pets: {
    title: "Ljubimci", singular: "ljubimca", addLabel: "ljubimca", subtitle: "Vaši ljubimci, njihove važne informacije i sledeći koraci nege.", idKey: "ljubimac_id", icon: PawPrint,
    resource: api.pets, canCreate: true, canEdit: true, canDelete: true,
    columns: [["ime", "Ime"], ["vrsta", "Vrsta"], ["rasa", "Rasa"], ["pol", "Pol"], ["datum_rodjenja", "Datum rođenja"], ["tezina", "Težina"]],
    fields: [
      { name: "ime", label: "Ime ljubimca", section: "O ljubimcu", placeholder: "npr. Luna", required: true, maxLength: 255 },
      { name: "vrsta", label: "Vrsta", section: "O ljubimcu", placeholder: "npr. Pas, mačka", required: true, maxLength: 255,
        onChange: (value, applyChanges) => {
          const suggested = inferPetCategory(value);
          if (suggested) applyChanges({ kategorija: suggested });
        },
      },
      { name: "kategorija", label: "Kategorija životinje", section: "O ljubimcu", type: "select", required: true, options: [
        { value: "", label: "Odaberite kategoriju" },
        { value: "Kućni ljubimci", label: "Kućni ljubimci" },
        { value: "Egzotični ljubimci", label: "Egzotični ljubimci" },
        { value: "Domaće životinje", label: "Domaće životinje" },
      ] },
      { name: "rasa", label: "Rasa", section: "O ljubimcu", placeholder: "npr. Zlatni retriver", required: false, maxLength: 255 },
      { name: "pol", label: "Pol", section: "O ljubimcu", type: "select", required: true, options: [
        { value: "", label: "Odaberite pol" },
        { value: "Mužjak", label: "Mužjak" },
        { value: "Ženka", label: "Ženka" },
      ] },
      { name: "datum_rodjenja_nepoznat", label: "Datum rođenja nije poznat", section: "Dodatne informacije", type: "checkbox", includeEmpty: true,
        onChange: (value, applyChanges) => applyChanges(value ? { datum_rodjenja: "" } : {}) },
      { name: "datum_rodjenja", label: "Datum rođenja", section: "Dodatne informacije", type: "date", required: true,
        disabled: false,
        onChange: undefined },
      { name: "tezina", label: "Težina (kg)", section: "Dodatne informacije", type: "number", min: 0.01, step: "0.01", placeholder: "npr. 4.5", required: true },
    ],
    adminOnly: false,
  },
  vets: {
    title: "Veterinari", singular: "veterinara", addLabel: "veterinara", subtitle: "Upoznajte tim koji brine o zdravlju vaših ljubimaca.", idKey: "veterinar_id", icon: Stethoscope,
    resource: api.vets, canCreate: true, canEdit: true, canDelete: true, adminOnly: true,
    columns: [["ime", "Ime"], ["prezime", "Prezime"], ["specijalizacija", "Specijalizacija"], ["kontakt", "Kontakt"]],
    fields: [
      { name: "ime", label: "Ime", section: "Podaci o veterinaru", required: true, maxLength: 255 },
      { name: "prezime", label: "Prezime", section: "Podaci o veterinaru", required: true, maxLength: 255 },
      { name: "specijalizacija", label: "Specijalizacija", section: "Profesionalni podaci", type: "select", required: true, options: [
        { value: "", label: "Odaberite specijalizaciju" },
        { value: "Kućni ljubimci", label: "Kućni ljubimci" },
        { value: "Egzotični ljubimci", label: "Egzotični ljubimci" },
        { value: "Domaće životinje", label: "Domaće životinje" },
      ] },
      { name: "kontakt", label: "Kontakt", section: "Profesionalni podaci", required: true, maxLength: 255 },
    ],
  },
  medicines: {
    title: "Lekovi", singular: "leka", addLabel: "lek", subtitle: "Pregledajte i ažurirajte katalog lekova u ambulanti.", idKey: "lijek_id", icon: Pill,
    resource: api.medicines, canCreate: true, canEdit: true, canDelete: true,
    columns: [["naziv", "Naziv leka"], ["cijena", "Cena"]],
    fields: [
      { name: "naziv", label: "Naziv leka", section: "Podaci o leku", placeholder: "Unesite naziv leka", required: true, maxLength: 255 },
      { name: "cijena", label: "Cena", section: "Podaci o leku", type: "number", min: 0, step: "0.01", placeholder: "0.00", required: true, allowZero: true },
    ],
  },
};

const valueFor = (record, field) => {
  const value = record[field];
  if (value === undefined || value === null || value === "") return "—";
  if (field === "cijena") return Number(value).toFixed(2);
  if (field === "tezina") return `${value} kg`;
  if (field === "datum_rodjenja") return String(value).match(/^\d{4}-\d{2}-\d{2}$/) ? String(value) : "Nije poznat";
  return String(value);
};

export default function ResourcePage({ kind, role, toast }) {
  const spec = definitions[kind];
  const admin = role === "admin";
  const canCreate = spec.canCreate && (!spec.adminOnly || admin);
  const canEdit = spec.canEdit && (!spec.adminOnly || admin);
  const canDelete = spec.canDelete && (!spec.adminOnly || admin);
  const [records, setRecords] = useState([]);
  const [vetAccounts, setVetAccounts] = useState({});
  const [accountStatusError, setAccountStatusError] = useState("");
  const [owners, setOwners] = useState([]);
  const [ownersLoading, setOwnersLoading] = useState(false);
  const [ownersError, setOwnersError] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState(spec.idKey);
  const [sortDirection, setSortDirection] = useState(-1);
  const [editor, setEditor] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [accountEditor, setAccountEditor] = useState(null);
  const [healthPet, setHealthPet] = useState(null);
  const [archiveFilter, setArchiveFilter] = useState("active");

  const fields = useMemo(() => {
    if (kind === "owners" && editor?.mode === "create") {
      return [...spec.fields, {
        name: "password", label: "Početna lozinka", section: "Nalog", type: "password",
        required: true, minLength: 8, maxLength: 255, autoComplete: "new-password",
      }];
    }
    if (kind !== "pets" || !admin) return spec.fields;
    return [...spec.fields, {
      name: "vlasnik_id", label: "Vlasnik ljubimca", section: "Dodela vlasniku", type: "select", valueType: "number", required: true,
      disabled: ownersLoading || owners.length === 0,
      disabledMessage: ownersError ? "Osvežite listu vlasnika" : ownersLoading ? "Učitavam vlasnike…" : "Dodajte vlasnika za nastavak",
      options: [{ value: "", label: owners.length ? "Izaberite vlasnika" : "Nema aktivnih vlasnika" }, ...owners.map((owner) => ({ value: owner.vlasnik_id, label: `${owner.ime} ${owner.prezime} · #${owner.vlasnik_id}` }))],
      hint: owners.length ? "Izaberite aktivnog vlasnika kojem pripada ovaj ljubimac." : "Najpre dodajte vlasnika, pa onda možete da evidentirate ljubimca.",
    }];
  }, [admin, editor?.mode, kind, owners, spec]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const statusFilter = kind !== "medicines" && admin
        ? { status: archiveFilter }
        : {};
      const result = await spec.resource.list(statusFilter);
      if (!Array.isArray(result)) throw new Error("Server nije vratio očekivanu listu podataka.");
      setRecords(result);
      if (kind === "vets" && admin) {
        const accountResults = await Promise.all(result.map(async (vet) => {
          try {
            return [String(vet.veterinar_id), await api.vets.account(vet.veterinar_id)];
          } catch (error) {
            return [String(vet.veterinar_id), { error: getApiError(error) }];
          }
        }));
        const statuses = Object.fromEntries(accountResults);
        setVetAccounts(statuses);
        const firstError = Object.values(statuses).find((status) => status.error);
        setAccountStatusError(firstError?.error || "");
      } else {
        setVetAccounts({});
        setAccountStatusError("");
      }
    } catch (error) {
      setLoadError(getApiError(error));
    } finally {
      setLoading(false);
    }
  }, [admin, archiveFilter, kind, spec]);

  const refreshOwners = useCallback(async () => {
    setOwnersLoading(true);
    setOwnersError("");
    try {
      setOwners(await api.owners.list());
    } catch (error) {
      setOwnersError(getApiError(error));
    } finally {
      setOwnersLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    if (kind !== "pets" || !admin) return undefined;
    refreshOwners();
  }, [admin, kind, refreshOwners]);

  const visible = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    return records.filter((record) => !term || Object.entries(record).some(([key, value]) => key !== "password" && String(value ?? "").toLocaleLowerCase().includes(term)))
      .sort((left, right) => String(left[sortKey] ?? "").localeCompare(String(right[sortKey] ?? ""), undefined, { numeric: true, sensitivity: "base" }) * sortDirection);
  }, [records, query, sortKey, sortDirection]);

  const openDetail = async (record) => {
    setDetailLoading(true);
    try {
      const result = await spec.resource.get(record[spec.idKey]);
      if (!result) throw new Error("Ovaj zapis više nije dostupan.");
      setDetail(result);
    } catch (error) {
      const message = getApiError(error);
      setLoadError(message);
      toast(message, "error");
    } finally {
      setDetailLoading(false);
    }
  };

  const openHealthRecord = (record) => {
    setDetail(null);
    setHealthPet(record);
  };

  const save = async (payload) => {
    if (kind === "pets" && admin && editor.mode === "edit"
      && payload.vlasnik_id !== undefined
      && Number(payload.vlasnik_id) !== Number(editor.record.vlasnik_id)) {
      const previousOwner = editor.record.vlasnik_id;
      const confirmed = window.confirm(
        `Promijeniti vlasnika ljubimca „${editor.record.ime || "Ljubimac"}“ iz #${previousOwner} u #${payload.vlasnik_id}? Trenutni vlasnik će izgubiti pristup profilu i budućim zdravstvenim podacima, a novi vlasnik će dobiti pristup trenutnom kartonu. Ranija istorija rezervacija ostaje kod prethodnog vlasnika.`
      );
      if (!confirmed) return;
    }
    try {
      if (editor.mode === "create") await spec.resource.create(payload);
      else await spec.resource.update(editor.record[spec.idKey], payload);
      setEditor(null);
      toast(editor.mode === "create" ? "Novi zapis je uspešno dodat." : "Izmene su uspešno sačuvane.");
      await refresh();
    } catch (error) {
      const message = getApiError(error);
      toast(message, "error");
      throw new Error(message);
    }
  };

  const saveVetAccount = async (payload) => {
    if (payload.password !== payload.confirm_password) {
      throw new Error("Potvrda lozinke mora biti identična početnoj lozinci.");
    }
    const accountData = { username: payload.username, password: payload.password };
    try {
      const account = await api.vets.createAccount(accountEditor.veterinar_id, accountData);
      setVetAccounts((current) => ({
        ...current,
        [String(accountEditor.veterinar_id)]: { hasAccount: true, ...account },
      }));
      setAccountEditor(null);
      toast("Veterinarski nalog je uspješno kreiran.");
    } catch (error) {
      const message = getApiError(error);
      toast(message, "error");
      throw new Error(message);
    }
  };

  const accountFields = [
    { name: "username", label: "Korisničko ime", section: "Pristup nalogu", required: true, maxLength: 255, autoComplete: "username" },
    { name: "password", label: "Početna lozinka", section: "Pristup nalogu", type: "password", required: true, minLength: 8, maxLength: 255, autoComplete: "new-password" },
    { name: "confirm_password", label: "Potvrda lozinke", section: "Pristup nalogu", type: "password", required: true, minLength: 8, maxLength: 255, autoComplete: "new-password" },
  ];

  const remove = async (record) => {
    const label = record.ime || record.naziv || record.username || spec.singular;
    if (!window.confirm(`Da li sigurno želite da arhivirate zapis „${label}“? Istorijski podaci će biti sačuvani.`)) return;
    try {
      await spec.resource.remove(record[spec.idKey]);
      toast("Zapis je arhiviran; istorijski podaci su sačuvani.");
      await refresh();
    } catch (error) {
      const message = getApiError(error);
      setLoadError(message);
      toast(message, "error");
    }
  };

  const reactivate = async (record) => {
    const label = record.ime || record.naziv || record.username || spec.singular;
    if (!window.confirm(`Ponovo aktivirati zapis „${label}“?`)) return;
    try {
      await spec.resource.reactivate(record[spec.idKey]);
      toast("Zapis je ponovo aktiviran.");
      await refresh();
    } catch (error) {
      const message = getApiError(error);
      setLoadError(message);
      toast(message, "error");
    }
  };

  const changeSort = (field) => {
    if (sortKey === field) setSortDirection((value) => value * -1);
    else { setSortKey(field); setSortDirection(1); }
  };

  return <section className="resource-page">
    <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-dot" /> PAWS · EVIDENCIJA</div><h1>{spec.title}</h1><p>{spec.subtitle}</p></div>{canCreate && <button className="button primary" onClick={() => setEditor({ mode: "create", record: {} })}><Plus size={17} /> Dodaj {spec.addLabel}</button>}</div>
    <section className={`panel data-panel ${kind === "pets" ? "pet-data-panel" : ""}`}>
      <div className="table-toolbar"><div><strong>{loading ? "—" : records.length}</strong><span> {spec.title.toLocaleLowerCase()} ukupno</span></div>
        <div className="directory-tools"><label className="search-field"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Pretraži: ${spec.title.toLocaleLowerCase()}…`} aria-label={`Pretraži ${spec.title}`} /></label>
          {admin && kind !== "medicines" && <label className="sort-field"><span>Status</span><select value={archiveFilter} onChange={(event) => setArchiveFilter(event.target.value)} aria-label="Filter aktivnih i arhiviranih zapisa"><option value="active">Aktivni</option><option value="archived">Arhivirani</option><option value="all">Svi zapisi</option></select></label>}
          <label className="sort-field"><span>Sortiraj</span><select value={sortKey} onChange={(event) => { setSortKey(event.target.value); setSortDirection(event.target.value === spec.idKey ? -1 : 1); }}><option value={spec.idKey}>Najnoviji dodati</option>{spec.columns.map(([field, label]) => <option value={field} key={field}>{label}</option>)}</select><button type="button" className="sort-direction" aria-label="Promeni smer sortiranja" onClick={() => setSortDirection((direction) => direction * -1)}>{sortDirection === 1 ? <ArrowDownWideNarrow size={16} /> : <ArrowUpWideNarrow size={16} />}</button></label>
        </div>
      </div>
      {loadError && <div className="directory-alert" role="alert"><span>{loadError}</span><button className="button secondary" onClick={refresh}>Pokušaj ponovo</button></div>}
      {kind === "vets" && admin && accountStatusError && <div className="directory-alert" role="alert"><span>Ne mogu da učitam status jednog ili više naloga: {accountStatusError}</span><button className="button secondary" onClick={refresh}>Pokušaj ponovo</button></div>}
      {kind === "pets" && admin && ownersError && <div className="directory-alert owner-alert" role="alert"><span>Ne mogu da učitam listu vlasnika: {ownersError}</span><button className="button secondary" onClick={refreshOwners}>Pokušaj ponovo</button></div>}
      {loading ? <LoadingState label="Učitavam podatke…" /> : loadError ? <div className="directory-empty"><div className="empty-illustration"><Search size={25} /></div><h3>Podaci trenutno nisu dostupni</h3><p>Proverite vezu sa serverom i pokušajte ponovo.</p><button className="button primary" onClick={refresh}>Osveži podatke</button></div> : visible.length === 0 ? <div className="directory-empty"><div className="empty-illustration"><spec.icon size={25} /></div><h3>{records.length ? "Nema rezultata pretrage" : `Još nema podataka za: ${spec.title.toLocaleLowerCase()}`}</h3><p>{records.length ? "Pokušajte sa drugim pojmom ili promenite filter." : canCreate ? "Dodajte prvi zapis i svi podaci će biti prikazani ovde." : "Aktivni zapisi će se pojaviti na ovom mestu."}</p>{canCreate && !records.length && <button className="button primary" onClick={() => setEditor({ mode: "create", record: {} })}><Plus size={16} /> Dodaj {spec.addLabel}</button>}</div> :
        <div className={`record-grid ${kind === "pets" ? "pet-grid" : ""}`}>{visible.map((record) => {
          const title = kind === "vets" ? `Dr ${record.ime || ""} ${record.prezime || ""}`.trim() : kind === "owners" ? `${record.ime || ""} ${record.prezime || ""}`.trim() : valueFor(record, spec.columns[0][0]);
          const subtitle = kind === "pets" ? (record.vrsta || "Ljubimac") : kind === "vets" ? (record.specijalizacija || "Veterinar") : kind === "owners" ? (record.email || record.username || "Vlasnik ljubimca") : kind === "medicines" ? "Katalog ambulante" : "";
          const accountStatus = kind === "vets" && admin ? vetAccounts[String(record.veterinar_id)] : null;
          const displayColumns = kind === "owners" ? [["tel", "Telefon"], ["adresa", "Adresa"]] : kind === "pets" ? spec.columns.slice(2) : kind === "vets" ? [["kontakt", "Kontakt"]] : [["cijena", "Cena"]];
          return <article className="record-card" key={record[spec.idKey]}>
            <div className="record-card-top"><div className={`record-avatar record-avatar-${kind}`}><spec.icon size={20} /></div>{kind !== "pets" && <span className="record-id">#{record[spec.idKey]}</span>}<div className="record-actions"><button className="icon-button" title="Pogledaj detalje" aria-label={`Pogledaj detalje: ${title}`} disabled={detailLoading} onClick={() => openDetail(record)}><Eye size={16} /></button>{record.status !== 0 && canEdit && <button className="icon-button" title="Izmeni zapis" aria-label={`Izmeni: ${title}`} onClick={() => setEditor({ mode: "edit", record })}><Pencil size={15} /></button>}{record.status !== 0 && canDelete && <button className="icon-button danger-icon" title="Arhiviraj zapis" aria-label={`Arhiviraj: ${title}`} onClick={() => remove(record)}><Archive size={16} /></button>}{record.status === 0 && admin && <button className="icon-button" title="Ponovo aktiviraj zapis" aria-label={`Ponovo aktiviraj: ${title}`} onClick={() => reactivate(record)}><Archive size={16} /></button>}</div></div>
            <div className="record-card-title"><h2>{title || (kind === "pets" ? "Ljubimac" : `${spec.singular} #${record[spec.idKey]}`)}</h2><p>{subtitle}</p></div>
            {kind === "pets" && record.status === 0 && <span className="record-tag">Arhivirano · samo čitanje</span>}
            {kind === "vets" && admin && <div className={`vet-account-status ${accountStatus?.hasAccount ? "created" : ""}`}>
              <span>{accountStatus?.error ? "Status naloga nije dostupan" : accountStatus?.hasAccount ? "Nalog je kreiran" : accountStatus ? "Nalog nije kreiran" : "Učitavam status naloga…"}</span>
              {accountStatus && !accountStatus.error && !accountStatus.hasAccount && <button type="button" className="button secondary" onClick={() => setAccountEditor(record)}>Kreiraj nalog</button>}
            </div>}
            {kind === "pets" && record.rasa && <span className="record-tag">{record.rasa}</span>}
            <div className="record-facts">{displayColumns.map(([field, label]) => <div key={field}><span>{label}</span><strong>{valueFor(record, field)}</strong></div>)}</div>
            <button type="button" className="record-detail-link" onClick={() => openDetail(record)}>Otvori ceo profil <span>→</span></button>
            {kind === "pets" && <button type="button" className="health-record-link" onClick={() => openHealthRecord(record)}><ClipboardList size={15} /> Zdravstveni karton</button>}
          </article>;
        })}</div>}
      <div className="table-footer">Prikazano {visible.length} od {records.length} {spec.title.toLocaleLowerCase()}</div>
    </section>
    {editor && <FormDialog title={editor.mode === "create" ? `Dodaj ${spec.addLabel}` : `Izmeni podatke · ${editor.record.ime || editor.record.naziv || ""}`} description={editor.mode === "create" ? "Popunite podatke ispod. Možete ih dopuniti i kasnije." : "Ažurirajte podatke i sačuvajte izmene."} fields={fields} initial={editor.record} submitLabel={editor.mode === "create" ? "Sačuvaj zapis" : "Sačuvaj izmene"} onClose={() => setEditor(null)} onSubmit={save} />}
    {detail && <DetailDialog
      title={kind === "pets" ? `Podaci · ${detail.ime || "Ljubimac"}` : `Podaci · ${spec.singular} #${detail[spec.idKey]}`}
      record={detail}
      extraFields={kind === "vets" && admin ? [{
        label: "Nalog aplikacije",
        value: vetAccounts[String(detail.veterinar_id)]?.error ? "Status nije dostupan" : vetAccounts[String(detail.veterinar_id)]?.hasAccount ? "Nalog je kreiran" : "Nalog nije kreiran",
      }] : []}
      extraAction={kind === "vets" && admin && vetAccounts[String(detail.veterinar_id)]?.hasAccount === false
        ? <button type="button" className="button secondary" onClick={() => { setDetail(null); setAccountEditor(detail); }}>Kreiraj nalog</button>
        : kind === "pets" && role !== "vet"
          ? <button type="button" className="button secondary" onClick={() => openHealthRecord(detail)}><ClipboardList size={16} /> Zdravstveni karton</button>
          : null}
      onClose={() => setDetail(null)}
    />}
    {healthPet && <HealthRecordDialog key={healthPet.ljubimac_id} pet={healthPet} onClose={() => setHealthPet(null)} />}
    {accountEditor && <FormDialog
      title={`Kreiraj nalog · ${accountEditor.ime} ${accountEditor.prezime}`}
      description="Postavite korisničko ime i početnu lozinku za prijavu veterinara."
      fields={accountFields}
      onClose={() => setAccountEditor(null)}
      onSubmit={saveVetAccount}
      submitLabel="Kreiraj nalog"
    />}
  </section>;
}
