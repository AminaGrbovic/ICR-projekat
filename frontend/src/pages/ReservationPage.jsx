import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { createPortal } from "react-dom";
import {
  CalendarDays, CalendarX, CheckCircle2, ChevronLeft, ChevronRight, CircleCheck, ClipboardPlus, ClipboardList, Clock3, Grid2X2, List,
  CalendarCheck2, PawPrint, Plus, Search, Stethoscope, X,
  UserX,
} from "lucide-react";
import api, { getApiError } from "../api.js";
import ExaminationDetailDialog from "../components/ExaminationDetailDialog.jsx";
import ExaminationFormDialog from "../components/ExaminationFormDialog.jsx";
import HealthRecordDialog from "../components/HealthRecordDialog.jsx";
import LoadingState from "../components/LoadingState.jsx";
import RecommendationDialog from "../components/RecommendationDialog.jsx";
import { calendarDateKey, formatCalendarDate } from "../utils/calendarDate.js";
import { handleFormEnter } from "../utils/keyboardNavigation.js";

const monthNames = [
  "Januar", "Februar", "Mart", "April", "Maj", "Jun",
  "Jul", "Avgust", "Septembar", "Oktobar", "Novembar", "Decembar",
];
const weekdayNames = ["Pon", "Uto", "Sre", "Čet", "Pet", "Sub", "Ned"];
const CLINIC_TIME_ZONE = "Europe/Sarajevo";
const dateFormat = new Intl.DateTimeFormat("sr-Latn", {
  weekday: "long", year: "numeric", month: "long", day: "numeric",
  hour: "numeric", minute: "2-digit",
  timeZone: CLINIC_TIME_ZONE,
});

const getPet = (reservation) => reservation.pet?.ime || "Ljubimac";
const getVet = (reservation) => reservation.vet
  ? `Dr ${reservation.vet.ime} ${reservation.vet.prezime}`
  : "Veterinar";

const normalizeSearch = (value) => String(value || "")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLocaleLowerCase("sr-Latn")
  .replace(/\s+/g, " ")
  .trim();

const formatLocalDateSearch = (value) => {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "";
  return [
    date.toLocaleDateString("sr-Latn", { timeZone: CLINIC_TIME_ZONE }),
    date.toLocaleString("sr-Latn", { dateStyle: "medium", timeStyle: "short", timeZone: CLINIC_TIME_ZONE }),
  ].join(" ");
};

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

function clinicDateKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: CLINIC_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function zonedClinicDateTimeToIso(dateKeyValue, time) {
  const [year, month, day] = dateKeyValue.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const desiredUtc = Date.UTC(year, month - 1, day, hour, minute, 0);
  let result = desiredUtc;
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: CLINIC_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(result))
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]));
    const representedUtc = Date.UTC(
      Number(parts.year), Number(parts.month) - 1, Number(parts.day),
      Number(parts.hour), Number(parts.minute), Number(parts.second)
    );
    const adjustment = desiredUtc - representedUtc;
    if (adjustment === 0) break;
    result += adjustment;
  }
  return new Date(result).toISOString();
}

const reservationStatusLabels = {
  PENDING: "Na čekanju",
  CONFIRMED: "Potvrđen",
  COMPLETED: "Završen",
  CANCELLED: "Otkazan",
  NO_SHOW: "Nije se pojavio",
};

const reservationStatusIcons = {
  PENDING: Clock3,
  CONFIRMED: CheckCircle2,
  COMPLETED: CircleCheck,
  CANCELLED: CalendarX,
  NO_SHOW: UserX,
};

function dateKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isPastDate(year, month, day) {
  const date = new Date(year, month, day);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return date < today;
}

export default function ReservationPage({ role, toast }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const routeSelectionRef = useRef("");
  const [reservations, setReservations] = useState([]);
  const [examinations, setExaminations] = useState([]);
  const [examinationsLoading, setExaminationsLoading] = useState(false);
  const [examinationsError, setExaminationsError] = useState("");
  const [pets, setPets] = useState([]);
  const [vets, setVets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [view, setView] = useState("calendar");
  const [vetFilter, setVetFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [listScope, setListScope] = useState("upcoming");
  const [statusBusyId, setStatusBusyId] = useState(null);
  const [booking, setBooking] = useState(null);
  const [recommendationBooking, setRecommendationBooking] = useState(false);
  const [detail, setDetail] = useState(null);
  const [dayAgenda, setDayAgenda] = useState(null);
  const [recommendation, setRecommendation] = useState(null);
  const [examinationForm, setExaminationForm] = useState(null);
  const [selectedExamination, setSelectedExamination] = useState(null);
  const [healthPet, setHealthPet] = useState(null);
  const [selectedPet, setSelectedPet] = useState("");
  const [selectedVet, setSelectedVet] = useState("");
  const [selectedTime, setSelectedTime] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [occupied, setOccupied] = useState([]);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityError, setAvailabilityError] = useState("");
  const [availabilityStatus, setAvailabilityStatus] = useState("idle");
  const [saving, setSaving] = useState(false);
  const bookingModalRef = useRef(null);
  const detailModalRef = useRef(null);
  const bookingOpenerRef = useRef(null);
  const detailOpenerRef = useRef(null);
  const savingRef = useRef(false);
  const availabilityRequestRef = useRef(0);
  const examinationRequestRef = useRef(0);
  const isAdmin = role === "admin";
  const isVet = role === "vet";
  const isOwner = role === "owner";
  const [clockNow, setClockNow] = useState(() => Date.now());
  const today = new Date(clockNow);
  const [visibleYear, setVisibleYear] = useState(today.getFullYear());
  const [visibleMonth, setVisibleMonth] = useState(today.getMonth());
  const [isMobileViewport, setIsMobileViewport] = useState(
    () => window.matchMedia?.("(max-width: 600px)").matches ?? false
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia?.("(max-width: 600px)");
    if (!mediaQuery) return undefined;

    const updateViewport = (event) => {
      setIsMobileViewport(event.matches);
      if (event.matches) setView("table");
    };
    updateViewport(mediaQuery);
    if (mediaQuery.addEventListener) {
      mediaQuery.addEventListener("change", updateViewport);
      return () => mediaQuery.removeEventListener("change", updateViewport);
    }

    mediaQuery.addListener(updateViewport);
    return () => mediaQuery.removeListener(updateViewport);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    setExaminationsLoading(true);
    setExaminationsError("");
    try {
      if (isVet) {
        setExaminationsLoading(true);
        setExaminationsError("");
        const [visitResult, examinationResult] = await Promise.allSettled([
          api.vet.reservations(),
          api.examinations.list(),
        ]);
        if (visitResult.status === "rejected") throw visitResult.reason;
        const visits = visitResult.value;
        if (!Array.isArray(visits)) throw new Error("Server nije vratio očekivanu listu termina.");
        setReservations(visits);
        setPets([]);
        setVets([]);
        if (examinationResult.status === "fulfilled" && Array.isArray(examinationResult.value)) {
          setExaminations(examinationResult.value);
        } else {
          setExaminations([]);
          setExaminationsError(examinationResult.status === "rejected"
            ? getApiError(examinationResult.reason)
            : "Server nije vratio očekivanu listu pregleda.");
        }
        return;
      }
      const [visits, petRecords, vetRecords, examinationResult] = await Promise.all([
        api.reservations.list(),
        api.pets.list(),
        api.vets.list(),
        Promise.resolve().then(() => api.examinations.list()).then(
          (value) => ({ value }),
          (reason) => ({ reason }),
        ),
      ]);
      setReservations(visits);
      setPets(petRecords);
      setVets(vetRecords);
      if ("reason" in examinationResult) {
        setExaminations([]);
        setExaminationsError(getApiError(examinationResult.reason));
      } else if (Array.isArray(examinationResult.value)) {
        setExaminations(examinationResult.value);
        setExaminationsError("");
      } else {
        setExaminations([]);
        setExaminationsError("Server nije vratio očekivanu listu pregleda.");
      }
    } catch (requestError) {
      setExaminations([]);
      setExaminationsError(getApiError(requestError));
      if (isVet) {
        setReservations([]);
      }
      setError(getApiError(requestError));
    } finally {
      setExaminationsLoading(false);
      setLoading(false);
    }
  }, [isVet]);

  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    if (!isVet) return undefined;
    const handleResume = () => {
      if (document.visibilityState === "visible") setClockNow(Date.now());
    };
    window.addEventListener("focus", handleResume);
    document.addEventListener("visibilitychange", handleResume);
    return () => {
      window.removeEventListener("focus", handleResume);
      document.removeEventListener("visibilitychange", handleResume);
    };
  }, [isVet]);

  useEffect(() => {
    if (!isVet) return undefined;
    const timeBoundaries = reservations
      .filter((visit) => String(visit.status || "CONFIRMED").toUpperCase() === "CONFIRMED")
      .flatMap((visit) => {
        const start = new Date(visit.datum).getTime();
        return Number.isFinite(start) ? [start, start + 30 * 60000] : [];
      })
      .filter((boundary) => boundary > clockNow);
    if (!timeBoundaries.length) return undefined;
    const delay = Math.min(...timeBoundaries) - Date.now();
    const timer = window.setTimeout(() => setClockNow(Date.now()), Math.min(2147483647, Math.max(0, delay)));
    return () => window.clearTimeout(timer);
  }, [clockNow, isVet, reservations]);

  const examinationByReservation = useMemo(
    () => new Map(examinations.map((record) => [String(record.rezervacija_id), record])),
    [examinations],
  );

  const selectedPetRecord = useMemo(
    () => pets.find((pet) => String(pet.ljubimac_id) === String(selectedPet)),
    [pets, selectedPet]
  );
  const selectedPetCategory = selectedPetRecord
    ? (selectedPetRecord.kategorija || inferPetCategory(selectedPetRecord.vrsta))
    : "";
  const matchingVets = useMemo(
    () => selectedPetCategory
      ? vets.filter((vet) => vet.specijalizacija === selectedPetCategory)
      : [],
    [selectedPetCategory, vets]
  );

  const recommendations = useMemo(() => examinations.flatMap((record) => {
    const key = calendarDateKey(record.datum_naredne_kontrole);
    if (!key || !record.ljubimac_id) return [];
    return [{
      ...record,
      dateKey: key,
      pet: record.pet || pets.find((pet) => String(pet.ljubimac_id) === String(record.ljubimac_id)),
    }];
  }), [examinations, pets]);

  const filteredReservations = useMemo(() => {
    const term = normalizeSearch(search);
    const now = clockNow;
    return reservations.filter((visit) => {
      const status = String(visit.status || "CONFIRMED").toUpperCase();
      const appointmentTime = new Date(visit.datum).getTime();
      const inScope = listScope === "upcoming"
        ? Number.isFinite(appointmentTime) && appointmentTime >= now && ["PENDING", "CONFIRMED"].includes(status)
        : !Number.isFinite(appointmentTime) || appointmentTime < now || ["COMPLETED", "CANCELLED", "NO_SHOW"].includes(status);
      const matchesVet = isVet || !vetFilter || String(visit.veterinar_id) === String(vetFilter);
      const matchesStatus = !statusFilter || status === statusFilter;
      const searchableValues = [
        getPet(visit),
        getVet(visit),
        ...((isAdmin || isVet) && visit.owner ? [`${visit.owner.ime || ""} ${visit.owner.prezime || ""}`] : []),
        ...(isVet && visit.pet ? [visit.pet.vrsta, visit.pet.kategorija, visit.pet.rasa, visit.pet.pol] : []),
        visit.datum,
        formatLocalDateSearch(visit.datum),
      ];
      const matchesSearch = !term || searchableValues.some((value) => normalizeSearch(value).includes(term));
      return inScope && matchesVet && matchesStatus && matchesSearch;
    }).sort((left, right) => {
      const byDate = new Date(left.datum).getTime() - new Date(right.datum).getTime();
      if (listScope === "history") return -byDate;
      if (byDate !== 0) return byDate;
      return (right.rezervacija_id || 0) - (left.rezervacija_id || 0);
    });
  }, [clockNow, isAdmin, isVet, listScope, reservations, search, statusFilter, vetFilter]);

  const filteredRecommendations = useMemo(() => {
    const term = normalizeSearch(search);
    const todayKey = clinicDateKey(new Date(clockNow));
    return recommendations.filter((record) => {
      const inScope = listScope === "upcoming" ? record.dateKey >= todayKey : record.dateKey < todayKey;
      const matchesVet = !vetFilter || String(record.veterinar_id) === String(vetFilter);
      const matchesSearch = !term || [
        record.pet?.ime,
        record.veterinar ? `Dr ${record.veterinar.ime} ${record.veterinar.prezime}` : "",
        record.razlog_dolaska,
        record.dijagnoza,
        formatCalendarDate(record.dateKey),
      ].some((value) => normalizeSearch(value).includes(term));
      return inScope && matchesVet && matchesSearch;
    }).sort((left, right) => listScope === "history"
      ? right.dateKey.localeCompare(left.dateKey)
      : left.dateKey.localeCompare(right.dateKey));
  }, [clockNow, listScope, recommendations, search, vetFilter]);

  const listItems = useMemo(() => [
    ...filteredReservations.map((visit) => ({ type: "reservation", dateKey: clinicDateKey(visit.datum), visit })),
    ...filteredRecommendations.map((record) => ({ type: "recommendation", dateKey: record.dateKey, record })),
  ].sort((left, right) => {
    const comparison = left.dateKey.localeCompare(right.dateKey);
    return listScope === "history" ? -comparison : comparison;
  }), [filteredRecommendations, filteredReservations, listScope]);

  const filtersActive = Boolean(search.trim() || (!isVet && vetFilter) || statusFilter);
  const clearFilters = () => {
    setSearch("");
    setVetFilter("");
    setStatusFilter("");
  };

  const monthReservations = useMemo(() => filteredReservations.filter((visit) => {
    const key = clinicDateKey(visit.datum);
    if (!key) return false;
    const [year, month] = key.split("-").map(Number);
    return year === visibleYear && month - 1 === visibleMonth;
  }), [filteredReservations, visibleYear, visibleMonth]);

  const monthRecommendations = useMemo(() => filteredRecommendations.filter((record) => {
    const [year, month] = record.dateKey.split("-").map(Number);
    return year === visibleYear && month - 1 === visibleMonth;
  }), [filteredRecommendations, visibleYear, visibleMonth]);

  const reservationsByDay = useMemo(() => {
    const map = new Map();
    filteredReservations.forEach((visit) => {
      const key = clinicDateKey(visit.datum);
      map.set(key, [...(map.get(key) || []), visit]);
    });
    map.forEach((items, key) => map.set(key, [...items].sort((left, right) =>
      new Date(left.datum).getTime() - new Date(right.datum).getTime()
    )));
    return map;
  }, [filteredReservations]);

  const firstWeekday = (new Date(visibleYear, visibleMonth, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(visibleYear, visibleMonth + 1, 0).getDate();
  const daysInPreviousMonth = new Date(visibleYear, visibleMonth, 0).getDate();
  const calendarDays = [];
  for (let index = 0; index < 42; index += 1) {
    const offset = index - firstWeekday;
    let year = visibleYear;
    let month = visibleMonth;
    let day = offset + 1;
    if (offset < 0) {
      month -= 1;
      if (month < 0) { month = 11; year -= 1; }
      day = daysInPreviousMonth + offset + 1;
    } else if (day > daysInMonth) {
      month += 1;
      if (month > 11) { month = 0; year += 1; }
      day = day - daysInMonth;
    }
    calendarDays.push({ year, month, day, current: month === visibleMonth });
  }

  const changeMonth = (amount) => {
    const next = new Date(visibleYear, visibleMonth + amount, 1);
    setVisibleYear(next.getFullYear());
    setVisibleMonth(next.getMonth());
  };

  const goToday = () => {
    setVisibleYear(today.getFullYear());
    setVisibleMonth(today.getMonth());
    setSelectedDate(dateKey(today));
  };

  const loadAvailability = useCallback(async (vetId, dateKeyValue) => {
    if (!vetId || !dateKeyValue) {
      availabilityRequestRef.current += 1;
      setOccupied([]);
      setAvailabilityError("");
      setAvailabilityStatus("idle");
      setAvailabilityLoading(false);
      setSelectedTime("");
      return;
    }
    const requestId = ++availabilityRequestRef.current;
    setSelectedTime("");
    setOccupied([]);
    setAvailabilityLoading(true);
    setAvailabilityError("");
    setAvailabilityStatus("loading");
    try {
      const result = await api.reservations.availability(vetId, dateKeyValue);
      if (requestId !== availabilityRequestRef.current) return;
      if (!Array.isArray(result.zauzeti_termini)) throw new Error("Odgovor o dostupnosti nije ispravan.");
      setOccupied(result.zauzeti_termini);
      setAvailabilityStatus("ready");
    } catch (requestError) {
      if (requestId !== availabilityRequestRef.current) return;
      setOccupied([]);
      setAvailabilityError("Trenutno nije moguće provjeriti dostupnost termina. Pokušajte ponovo.");
      setAvailabilityStatus("error");
    } finally {
      if (requestId === availabilityRequestRef.current) setAvailabilityLoading(false);
    }
  }, []);

  useEffect(() => {
    if (booking) loadAvailability(selectedVet, booking);
  }, [booking, selectedVet, loadAvailability]);

  useEffect(() => {
    if (!booking) return undefined;
    const modal = bookingModalRef.current;
    const opener = bookingOpenerRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => modal?.querySelector("select, button:not(:disabled)")?.focus());
    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !savingRef.current) {
        event.preventDefault();
        setBooking(null);
        return;
      }
      if (event.key !== "Tab" || !modal) return;
      const focusable = Array.from(modal.querySelectorAll(
        'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
      ));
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
      opener?.focus();
    };
  }, [booking]);

  useEffect(() => {
    if (!detail) return undefined;
    const modal = detailModalRef.current;
    const opener = detailOpenerRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => modal?.querySelector("button:not(:disabled)")?.focus());
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setDetail(null);
        return;
      }
      if (event.key !== "Tab" || !modal) return;
      const focusable = Array.from(modal.querySelectorAll(
        'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
      ));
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
      opener?.focus();
    };
  }, [detail]);

  const openBooking = (year, month, day) => {
    bookingOpenerRef.current = document.activeElement;
    if (isVet) {
      setSelectedDate(clinicDateKey(new Date(year, month, day)));
      return;
    }
    if (isPastDate(year, month, day)) {
      const key = dateKey(new Date(year, month, day));
      const visits = reservationsByDay.get(key) || [];
      if (visits.length) openDetailVisit(visits[0]);
      else toast("Nema rezervacija za izabrani istorijski datum.", "info");
      return;
    }
    const key = dateKey(new Date(year, month, day));
    setSelectedDate(key);
    setBooking(key);
    setRecommendationBooking(false);
    setSelectedPet("");
    setSelectedVet("");
    setSelectedTime("");
    setOccupied([]);
    setAvailabilityError("");
    setAvailabilityStatus("idle");
    availabilityRequestRef.current += 1;
  };

  const openBookingGeneral = () => {
    bookingOpenerRef.current = document.activeElement;
    const next = new Date();
    next.setSeconds(0, 0);
    setSelectedDate(dateKey(next));
    setBooking(dateKey(next));
    setRecommendationBooking(false);
    setSelectedPet("");
    setSelectedVet("");
    setSelectedTime("");
    setOccupied([]);
    setAvailabilityError("");
    setAvailabilityStatus("idle");
    availabilityRequestRef.current += 1;
  };

  const openRecommendationBooking = (record) => {
    const petId = String(record.ljubimac_id);
    if (!pets.some((pet) => String(pet.ljubimac_id) === petId)) {
      toast("Ljubimac iz preporuke nije dostupan za rezervaciju.", "error");
      return;
    }
    const todayKey = clinicDateKey(new Date(clockNow));
    const targetDate = record.dateKey >= todayKey ? record.dateKey : todayKey;
    bookingOpenerRef.current = document.activeElement;
    setRecommendation(null);
    setRecommendationBooking(true);
    setBooking(targetDate);
    setSelectedDate(targetDate);
    setSelectedPet(petId);
    setSelectedVet("");
    setSelectedTime("");
    setOccupied([]);
    setAvailabilityError("");
    setAvailabilityStatus("idle");
    availabilityRequestRef.current += 1;
  };

  const slotList = useMemo(() => {
    const slots = [];
    for (let minute = 8 * 60; minute < 16 * 60; minute += 30) {
      slots.push(`${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`);
    }
    return slots;
  }, []);

  const isSlotOccupied = (time) => {
    if (!booking || availabilityStatus !== "ready") return true;
    const slotDate = new Date(zonedClinicDateTimeToIso(booking, time));
    if (slotDate.getTime() <= Date.now()) return true;
    return occupied.some((value) => Math.abs(new Date(value).getTime() - slotDate.getTime()) < 60000);
  };

  const submitBooking = async (event) => {
    event.preventDefault();
    if (!selectedPet || !selectedVet || !selectedTime) {
      toast("Izaberite ljubimca, veterinara i slobodan termin.", "error");
      return;
    }
    if (availabilityStatus !== "ready") {
      toast("Dostupnost termina još nije uspješno provjerena. Pokušajte ponovo.", "error");
      return;
    }
    if (isSlotOccupied(selectedTime)) {
      toast("Odabrani veterinar je već zauzet. Odaberite drugog veterinara ili drugi termin.", "error");
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const datum = zonedClinicDateTimeToIso(booking, selectedTime);
      await api.reservations.create({
        ljubimac_id: Number(selectedPet),
        veterinar_id: Number(selectedVet),
        datum,
      });
      setBooking(null);
      toast(isAdmin
        ? "Termin je uspešno zakazan i potvrđen."
        : "Zahtjev za rezervaciju je uspješno poslat. Termin čeka potvrdu administratora.");
      await refresh();
    } catch (requestError) {
      const message = getApiError(requestError);
      toast(message, "error");
      if (requestError?.response?.status === 409) {
        setSelectedTime("");
        await loadAvailability(selectedVet, booking);
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const cancel = async (visit) => {
    if (!window.confirm(`Otkažite termin za ljubimca ${getPet(visit)}?`)) return;
    try {
      await api.reservations.remove(visit.rezervacija_id);
      setDetail(null);
      toast("Termin je otkazan.");
      await refresh();
    } catch (requestError) {
      toast(getApiError(requestError), "error");
    }
  };

  const changeStatus = async (visit, status) => {
    if (statusBusyId) return;
    if (!window.confirm("Potvrdite promjenu statusa rezervacije.")) return;
    setStatusBusyId(visit.rezervacija_id);
    try {
      await api.reservations.changeStatus(visit.rezervacija_id, status);
      toast("Status rezervacije je uspešno promenjen.");
      await refresh();
      setDetail(null);
    } catch (requestError) {
      toast(getApiError(requestError), "error");
    } finally {
      setStatusBusyId(null);
    }
  };

  const openDetailVisit = (visit) => {
    detailOpenerRef.current = document.activeElement;
    setDetail(visit);
  };

  const openExamination = async (record) => {
    const requestId = ++examinationRequestRef.current;
    setSelectedExamination({ id: record.pregled_id, examination: null, loading: true, error: "" });
    try {
      const examination = await api.examinations.get(record.pregled_id);
      if (!examination) throw new Error("Ovaj pregled više nije dostupan.");
      if (requestId === examinationRequestRef.current) {
        setSelectedExamination({ id: record.pregled_id, examination, loading: false, error: "" });
      }
    } catch (requestError) {
      if (requestId === examinationRequestRef.current) {
        setSelectedExamination({ id: record.pregled_id, examination: null, loading: false, error: getApiError(requestError) });
      }
    }
  };

  const retryExamination = () => {
    const record = examinations.find((item) => String(item.pregled_id) === String(selectedExamination?.id));
    if (record) openExamination(record);
  };

  const openPetHealth = (visit) => {
    setDetail(null);
    setHealthPet({ ...visit.pet, ljubimac_id: visit.ljubimac_id });
  };

  const reservationNotificationId = searchParams.get("reservation_id");
  const examinationNotificationId = searchParams.get("examination_id");
  const recommendationNotificationId = searchParams.get("recommended_examination_id");

  useEffect(() => {
    const target = reservationNotificationId
      ? `reservation:${reservationNotificationId}`
      : examinationNotificationId
        ? `examination:${examinationNotificationId}`
        : recommendationNotificationId
          ? `recommendation:${recommendationNotificationId}`
          : "";
    if (!target) {
      routeSelectionRef.current = "";
      return;
    }
    if (loading || examinationsLoading || routeSelectionRef.current === target) return;
    routeSelectionRef.current = target;
    let opened = false;
    if (reservationNotificationId) {
      const id = Number(reservationNotificationId);
      const visit = reservations.find((item) => String(item.rezervacija_id) === String(id));
      if (Number.isSafeInteger(id) && visit) {
        openDetailVisit(visit);
        opened = true;
      }
    } else if (examinationNotificationId) {
      const id = Number(examinationNotificationId);
      const examination = examinations.find((item) => String(item.pregled_id) === String(id));
      if (Number.isSafeInteger(id) && examination) {
        openExamination(examination);
        opened = true;
      }
    } else if (recommendationNotificationId) {
      const id = Number(recommendationNotificationId);
      const record = recommendations.find((item) => String(item.pregled_id) === String(id));
      if (isOwner && Number.isSafeInteger(id) && record) {
        setRecommendation(record);
        opened = true;
      }
    }
    if (!opened) toast("Povezani zapis trenutno nije dostupan.", "info");
    setSearchParams({}, { replace: true });
  }, [
    examinationNotificationId,
    examinations,
    examinationsLoading,
    loading,
    openExamination,
    openDetailVisit,
    recommendationNotificationId,
    recommendations,
    reservationNotificationId,
    reservations,
    isOwner,
    setSearchParams,
    toast,
  ]);

  const saveExamination = async (payload) => {
    try {
      await api.examinations.create(payload);
      setExaminationForm(null);
      toast("Medicinski pregled je uspješno sačuvan.");
      await refresh();
    } catch (requestError) {
      const isUncertain = !requestError?.response || requestError.response.status === 409 || requestError.response.status >= 500;
      if (isUncertain) {
        try {
          const currentRecords = await api.examinations.list();
          if (!Array.isArray(currentRecords)) throw new Error("Server nije vratio očekivanu listu pregleda.");
          setExaminations(currentRecords);
          const existing = currentRecords.find((record) => String(record.rezervacija_id) === String(payload.rezervacija_id));
          if (existing) {
            setExaminationForm(null);
            toast("Pregled za ovaj termin je već evidentiran.");
            await refresh();
            await openExamination(existing);
            return;
          }
        } catch {
          // Keep the original submission error visible if reconciliation is unavailable.
        }
      }
      throw new Error(getApiError(requestError));
    }
  };

  return <section className={`resource-page reservation-page ${isVet ? "vet-reservation-page" : ""}`}>
    <div className="page-heading">
      <div>
        <div className="eyebrow"><span className="eyebrow-dot" /> PAWS · TERMINI</div>
        <h1>Kalendar pregleda</h1>
        <p>{isVet ? "Pregledajte svoje dodijeljene termine i istoriju pregleda." : isAdmin ? "Pregledajte sve termine i zakazujte nove preglede." : "Zakažite pregled i pratite svoje predstojeće termine."}</p>
      </div>
      {!isVet && <button className="button primary" onClick={openBookingGeneral} disabled={!pets.length || !vets.length}>
        <Plus size={18} /> Zakaži pregled
      </button>}
    </div>

    {!isVet && !loading && (!pets.length || !vets.length) && (
      <div className="info-banner"><PawPrint size={18} />
        {!pets.length ? "Dodajte aktivnog ljubimca pre zakazivanja pregleda." : "Trenutno nema dostupnih veterinara za zakazivanje."}
      </div>
    )}

    <section className="panel calendar-panel">
      <div className="reservation-list-tabs" role="tablist" aria-label="Prikaz termina">
        <button type="button" role="tab" aria-selected={listScope === "upcoming"} className={listScope === "upcoming" ? "active" : ""} onClick={() => setListScope("upcoming")}>Predstojeći termini</button>
        <button type="button" role="tab" aria-selected={listScope === "history"} className={listScope === "history" ? "active" : ""} onClick={() => setListScope("history")}>Istorija termina</button>
      </div>
      <div className="calendar-toolbar">
        <div className="calendar-navigation">
          <button className="icon-button" onClick={() => changeMonth(-1)} aria-label="Prethodni mjesec"><ChevronLeft size={20} /></button>
          <div className="calendar-selectors">
            <select value={visibleMonth} onChange={(event) => setVisibleMonth(Number(event.target.value))} aria-label="Mjesec">
              {monthNames.map((name, index) => <option value={index} key={name}>{name}</option>)}
            </select>
            <select value={visibleYear} onChange={(event) => setVisibleYear(Number(event.target.value))} aria-label="Godina">
              {Array.from({ length: 61 }, (_, index) => today.getFullYear() - 50 + index).map((year) => <option value={year} key={year}>{year}</option>)}
            </select>
          </div>
          <button className="icon-button" onClick={() => changeMonth(1)} aria-label="Sljedeći mjesec"><ChevronRight size={20} /></button>
          <button className="button secondary today-button" onClick={goToday}>Danas</button>
        </div>
        <div className="calendar-tools">
          <label className="search-field"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={isMobileViewport ? "Pretraži termine" : isVet || isAdmin ? "Pretraži po ljubimcu, vlasniku ili datumu" : "Pretraži po ljubimcu, veterinaru ili datumu"} aria-label="Pretraži termine" />
            {search && <button type="button" className="search-clear" onClick={() => setSearch("")} aria-label="Obriši tekst pretrage" title="Obriši pretragu"><X size={16} /></button>}
          </label>
          <div className={`calendar-filter-row ${isVet ? "single-filter" : ""}`}>
            {!isVet && <select className="calendar-vet-filter" value={vetFilter} onChange={(event) => setVetFilter(event.target.value)} aria-label="Filter veterinar">
              <option value="">Svi veterinari</option>
              {vets.map((vet) => <option value={vet.veterinar_id} key={vet.veterinar_id}>Dr {vet.ime} {vet.prezime}</option>)}
            </select>}
            <select className="calendar-status-filter" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter statusa">
              <option value="">Svi statusi</option>
              {Object.entries(reservationStatusLabels).map(([status, label]) => <option value={status} key={status}>{label}</option>)}
            </select>
          </div>
          <div className="view-switch" aria-label="Izbor prikaza">
            <button className={view === "calendar" ? "active" : ""} onClick={() => setView("calendar")} title="Kalendar" aria-label="Kalendar" aria-pressed={view === "calendar"}><Grid2X2 size={18} /><span>Kalendar</span></button>
            <button className={view === "table" ? "active" : ""} onClick={() => setView("table")} title="Lista" aria-label="Lista" aria-pressed={view === "table"}><List size={18} /><span>Lista</span></button>
          </div>
        </div>
      </div>

      {error && <div className="inline-error table-error" role="alert">{error}<button onClick={refresh}>Pokušaj ponovo</button></div>}
      {examinationsError && !loading && <div className="inline-error table-error recommendation-load-error" role="alert">
        <span>Preporučene kontrole trenutno nisu dostupne: {examinationsError}</span>
        <button type="button" onClick={refresh}>Pokušaj ponovo</button>
      </div>}
      {!loading && !error && filtersActive && (
        <div className="reservation-results-bar">
          <span>{filteredReservations.length} rezervacija · {filteredRecommendations.length} preporučenih kontrola</span>
          <button type="button" className="text-filter-reset" onClick={clearFilters}>Poništi filtere</button>
        </div>
      )}
      {loading ? <LoadingState label="Učitavam kalendar…" /> : view === "calendar" ? (
        !reservations.length && !filteredRecommendations.length ? (
          <div className="empty-state"><CalendarDays size={28} /><h3>Nema zakazanih termina</h3><p>Trenutno nema termina koje možete pregledati.</p></div>
        ) : filtersActive && !filteredReservations.length && !filteredRecommendations.length ? (
          <div className="empty-state"><Search size={28} /><h3>Nema termina koji odgovaraju pretrazi</h3><p>Pokušajte sa drugim pojmom ili poništite filtere.</p><button type="button" className="button secondary" onClick={clearFilters}>Poništi filtere</button></div>
        ) : (
        <div className="calendar-content">
          <div className="calendar-legend" aria-label="Legenda kalendara">
            <span><i className="reservation-legend-dot" /> Rezervacija</span>
            <span><CalendarCheck2 size={17} /> Preporučena kontrola</span>
          </div>
          <div className="calendar-weekdays">{weekdayNames.map((name) => <div key={name}>{name}</div>)}</div>
          <div className="calendar-grid">
            {calendarDays.map(({ year, month, day, current }) => {
              const key = dateKey(new Date(year, month, day));
              const visits = reservationsByDay.get(key) || [];
              const dayRecommendations = filteredRecommendations.filter((record) => record.dateKey === key);
              const past = isPastDate(year, month, day);
              const isToday = key === dateKey(today);
              const isSelected = key === selectedDate;
              return (
                <div
                  role="button"
                  tabIndex={0}
                  className={`calendar-day ${current ? "" : "outside"} ${past ? "past" : "future"} ${isToday ? "today" : ""} ${isSelected ? "selected" : ""}`}
                  key={key}
                  onClick={() => openBooking(year, month, day)}
                  onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") openBooking(year, month, day); }}
                  aria-label={`${day}. ${monthNames[month]} ${year}${visits.length ? `, ${visits.length} rezervacija` : ""}${dayRecommendations.length ? `, ${dayRecommendations.length} preporučenih kontrola` : ""}`}
                >
                  <span className="calendar-date">{day}</span>
                  {visits.length > 0 && (
                    <span className="calendar-reservations">
                      <button type="button" className="calendar-mobile-count" aria-label={`${visits.length} rezervacija, pogledaj sve termine dana`} onClick={(event) => { event.stopPropagation(); setDayAgenda({ key, visits, recommendations: dayRecommendations }); }}>{visits.length}</button>
                      {visits.slice(0, 3).map((visit) => (
                        <button type="button" className="calendar-reservation" key={visit.rezervacija_id} onClick={(event) => { event.stopPropagation(); openDetailVisit(visit); }}>
                          <i /><span>{getPet(visit)}</span><time>{new Date(visit.datum).toLocaleTimeString("sr-Latn", { hour: "2-digit", minute: "2-digit" })}</time>
                        </button>
                      ))}
                      {visits.length > 3 && <button type="button" className="calendar-more" onClick={(event) => { event.stopPropagation(); setDayAgenda({ key, visits, recommendations: dayRecommendations }); }}>+{visits.length - 3} još</button>}
                    </span>
                  )}
                  {dayRecommendations.length > 0 && (
                    <span className="calendar-recommendations">
                      <button type="button" className="calendar-recommendation-count" aria-label={`${dayRecommendations.length} preporučenih kontrola, pogledaj detalje`} onClick={(event) => { event.stopPropagation(); setRecommendation(dayRecommendations[0]); }}>
                        <CalendarCheck2 size={15} /><span>{dayRecommendations.length}</span>
                      </button>
                      {dayRecommendations.slice(0, 2).map((record) => (
                        <button type="button" className="calendar-recommendation" key={record.pregled_id} onClick={(event) => { event.stopPropagation(); setRecommendation(record); }}>
                          <CalendarCheck2 size={15} /><span>{record.pet?.ime || "Ljubimac"}</span>
                        </button>
                      ))}
                      {dayRecommendations.length > 2 && <button type="button" className="calendar-recommendation-more" onClick={(event) => { event.stopPropagation(); setDayAgenda({ key, visits, recommendations: dayRecommendations }); }}>+{dayRecommendations.length - 2} još</button>}
                    </span>
                  )}
                  {!isVet && !past && <span className="calendar-add"><Plus size={15} /></span>}
                </div>
              );
            })}
          </div>
        </div>
        )
      ) : (
        <div className="appointment-list">
          {!reservations.length && !filteredRecommendations.length ? (
            <div className="empty-state"><CalendarDays size={28} /><h3>Nema zakazanih termina</h3><p>Trenutno nema termina koje možete pregledati.</p></div>
          ) : !listItems.length ? (
            <div className="empty-state"><Search size={28} /><h3>Nema termina koji odgovaraju pretrazi</h3><p>Pokušajte sa drugim pojmom ili poništite filtere.</p><button type="button" className="button secondary" onClick={clearFilters}>Poništi filtere</button></div>
          ) : listItems.map((item) => item.type === "recommendation" ? (
            <article className="appointment-card recommendation-card" key={`recommendation-${item.record.pregled_id}`}>
              <div className="appointment-date recommendation-appointment-date">
                <span>{new Date(`${item.record.dateKey}T00:00:00.000Z`).toLocaleDateString("sr-Latn", { month: "short", timeZone: "UTC" })}</span>
                <strong>{item.record.dateKey.slice(-2)}</strong>
                <small>{new Date(`${item.record.dateKey}T00:00:00.000Z`).toLocaleDateString("sr-Latn", { weekday: "short", timeZone: "UTC" })}</small>
              </div>
              <button type="button" className="appointment-main appointment-detail-button recommendation-main" onClick={() => setRecommendation(item.record)}>
                <div className="appointment-title"><h3>{item.record.pet?.ime || "Ljubimac"}</h3><span className="recommendation-badge"><CalendarCheck2 size={17} /> Preporučena kontrola</span></div>
                <div className="appointment-meta">
                  <span><CalendarDays size={16} /> {formatCalendarDate(item.record.dateKey)}</span>
                  {item.record.veterinar && <span><Stethoscope size={16} /> Dr {item.record.veterinar.ime} {item.record.veterinar.prezime}</span>}
                  {item.record.razlog_dolaska && <span>{item.record.razlog_dolaska}</span>}
                </div>
              </button>
            </article>
          ) : (() => {
            const visit = item.visit;
            return (
            <article className="appointment-card" key={visit.rezervacija_id}>
              <div className="appointment-date">
                <span>{new Date(visit.datum).toLocaleDateString("sr-Latn", { month: "short" })}</span>
                <strong>{new Date(visit.datum).getDate()}</strong>
                <small>{new Date(visit.datum).toLocaleDateString("sr-Latn", { weekday: "short" })}</small>
              </div>
              <button className="appointment-main appointment-detail-button" onClick={() => openDetailVisit(visit)}>
                <div className="appointment-title"><h3>{getPet(visit)}</h3></div>
                <div className="appointment-meta"><span><Clock3 size={14} /> {dateFormat.format(new Date(visit.datum))}</span>{!isVet && <span><Stethoscope size={14} /> {getVet(visit)}</span>}{(isAdmin || isVet) && visit.owner && <span><PawPrint size={14} /> {visit.owner.ime} {visit.owner.prezime}</span>}</div>
                {(() => {
                  const status = String(visit.status || "CONFIRMED").toUpperCase();
                  const StatusIcon = reservationStatusIcons[status] || Clock3;
                  return <span className={`reservation-status status-${status.toLowerCase()}`}><StatusIcon size={14} /> {reservationStatusLabels[status] || "Status nije evidentiran"}</span>;
                })()}
              </button>
              {(() => {
                const status = String(visit.status || "CONFIRMED").toUpperCase();
                const future = new Date(visit.datum).getTime() > Date.now();
                return !isVet && future && ["PENDING", "CONFIRMED"].includes(status)
                  ? <button className="icon-button danger-icon cancel-visit" title="Otkaži termin" aria-label="Otkaži termin" disabled={statusBusyId === visit.rezervacija_id} onClick={() => cancel(visit)}><CalendarX size={17} /><span className="cancel-label">Otkaži termin</span></button>
                  : null;
              })()}
            </article>
            );
          })())}
        </div>
      )}
      <div className="table-footer">{view === "calendar"
        ? `${filteredReservations.length} rezervacija · ${filteredRecommendations.length} preporučenih kontrola · ${monthReservations.length} rezervacija i ${monthRecommendations.length} kontrola u prikazanom mjesecu`
        : `${filteredReservations.length} rezervacija · ${filteredRecommendations.length} preporučenih kontrola`}</div>
    </section>

    {booking && createPortal(
      <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setBooking(null); }}>
        <section ref={bookingModalRef} className="modal-card form-modal booking-modal" role="dialog" aria-modal="true" aria-labelledby="booking-title">
          <div className="modal-heading">
            <div><span className="section-kicker">{recommendationBooking ? "PREPORUČENA KONTROLA" : "NOVI TERMIN"}</span><h2 id="booking-title">{new Date(`${booking}T12:00:00`).toLocaleDateString("sr-Latn", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</h2><p>Izaberite ljubimca, veterinara i jedno od slobodnih vremena.</p></div>
            <button className="icon-button modal-close" onClick={() => setBooking(null)} aria-label="Zatvori" disabled={saving}><X size={19} /></button>
          </div>
          <form className="dialog-form" onSubmit={submitBooking} onKeyDown={handleFormEnter}>
            <div className="dialog-scroll">
              <div className="booking-date-summary"><CalendarDays size={22} /><div><span>{recommendationBooking ? "Datum kontrole (možete izabrati drugi)" : "Izabrani datum"}</span><strong>{formatCalendarDate(booking)}</strong></div></div>
              {recommendationBooking && <label className="field-control booking-date-picker">
                <span className="field-label">Datum termina<i>*</i></span>
                <input type="date" min={clinicDateKey(new Date(clockNow))} value={booking} required onChange={(event) => {
                  setBooking(event.target.value);
                  setSelectedDate(event.target.value);
                  setSelectedTime("");
                  setOccupied([]);
                  setAvailabilityError("");
                  setAvailabilityStatus("idle");
                  availabilityRequestRef.current += 1;
                }} />
              </label>}
              <div className="field-grid">
                <label className="field-control">
                  <span className="field-label">Ljubimac<i>*</i></span>
                  <select aria-label="Ljubimac" value={selectedPet} onChange={(event) => {
                    setSelectedPet(event.target.value);
                    setSelectedVet("");
                    setSelectedTime("");
                    setOccupied([]);
                    setAvailabilityError("");
                    setAvailabilityStatus("idle");
                    availabilityRequestRef.current += 1;
                  }} required>
                    <option value="">Izaberite ljubimca</option>
                    {pets.map((pet) => <option value={pet.ljubimac_id} key={pet.ljubimac_id}>{pet.ime}</option>)}
                  </select>
                </label>
                <label className="field-control">
                  <span className="field-label">Veterinar<i>*</i></span>
                  <select aria-label="Veterinar" value={selectedVet} onChange={(event) => {
                    setSelectedVet(event.target.value);
                    setSelectedTime("");
                    setOccupied([]);
                    setAvailabilityError("");
                    setAvailabilityStatus(event.target.value ? "loading" : "idle");
                    availabilityRequestRef.current += 1;
                  }} required disabled={!selectedPetCategory || matchingVets.length === 0}>
                    <option value="">
                      {selectedPetCategory ? "Izaberite odgovarajućeg veterinara" : "Prvo izaberite ljubimca"}
                    </option>
                    {matchingVets.map((vet) => <option value={vet.veterinar_id} key={vet.veterinar_id}>Dr {vet.ime} {vet.prezime} · {vet.specijalizacija}</option>)}
                  </select>
                </label>
              </div>
              {selectedPetRecord && !selectedPetCategory && (
                <div className="inline-error" role="alert">
                  <span>Potrebno je dopuniti kategoriju ljubimca prije zakazivanja termina.</span>
                  <button type="button" className="availability-retry" onClick={() => navigate("/pets")}>Izmeni ljubimca</button>
                </div>
              )}
              {selectedPetCategory && matchingVets.length === 0 && (
                <div className="availability-state" role="status">
                  Trenutno nema veterinara specijalizovanih za ovu kategoriju životinja.
                </div>
              )}
              {availabilityError && <div className="inline-error" role="alert">
                <span>{availabilityError}</span>
                {selectedVet && <button type="button" className="availability-retry" onClick={() => loadAvailability(selectedVet, booking)}>Pokušaj ponovo</button>}
              </div>}
              {selectedVet && availabilityStatus === "idle" && <div className="availability-state">Dostupnost još nije provjerena.</div>}
              {selectedVet && availabilityStatus === "loading" && <div className="availability-state" role="status">Proveravam dostupnost termina…</div>}
              {selectedVet && availabilityStatus === "ready" && (
                <section className="slot-section">
                  <div className="slot-heading"><h3>Vremena termina</h3>{availabilityLoading && <span>Proveravam dostupnost…</span>}</div>
                  {slotList.every((time) => isSlotOccupied(time)) ? (
                    <div className="availability-state" role="status">Nema slobodnih termina za izabrani datum i veterinara.</div>
                  ) : (
                  <div className="slot-grid">
                    {slotList.map((time) => {
                      const occupiedSlot = isSlotOccupied(time);
                      return <button type="button" key={time} className={`time-slot ${selectedTime === time ? "selected" : ""}`} disabled={occupiedSlot || availabilityLoading} onClick={() => setSelectedTime(time)}><Clock3 size={15} /> {time}<span>{occupiedSlot ? "Zauzeto" : "Slobodno"}</span></button>;
                    })}
                  </div>
                  )}
                </section>
              )}
              {selectedPet && selectedVet && selectedTime && (
                <div className="booking-summary">
                  <span>Sažetak rezervacije</span>
                  <strong>{pets.find((pet) => String(pet.ljubimac_id) === selectedPet)?.ime} · {vets.find((vet) => String(vet.veterinar_id) === selectedVet)?.ime} · {selectedTime}</strong>
                </div>
              )}
            </div>
            <div className="modal-actions">
              <button type="button" className="button secondary" onClick={() => setBooking(null)} disabled={saving}>Odustani</button>
              <button type="submit" className="button primary" disabled={saving || !selectedPet || !selectedVet || !selectedTime || availabilityStatus !== "ready"}>{saving ? "Zakazujem…" : "Potvrdi termin"}</button>
            </div>
          </form>
        </section>
      </div>, document.body
    )}

    {detail && createPortal(
      <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetail(null); }}>
        <section ref={detailModalRef} className="modal-card detail-modal reservation-detail-modal" role="dialog" aria-modal="true" aria-labelledby="reservation-detail-title">
          <div className="modal-heading"><div><span className="section-kicker">DETALJI TERMINA</span><h2 id="reservation-detail-title">{getPet(detail)}</h2></div><button className="icon-button" onClick={() => setDetail(null)} aria-label="Zatvori"><X size={19} /></button></div>
          <dl className="detail-list">
            <div><dt>Datum i vreme</dt><dd>{dateFormat.format(new Date(detail.datum))}</dd></div>
            {!isVet && <div><dt>Veterinar</dt><dd>{getVet(detail)}</dd></div>}
            <div><dt>Ljubimac</dt><dd>{getPet(detail)}</dd></div>
            {isVet && detail.pet && [
              ["vrsta", "Vrsta"],
              ["kategorija", "Kategorija"],
              ["rasa", "Rasa"],
              ["pol", "Pol"],
              ["datum_rodjenja", "Datum rođenja"],
              ["tezina", "Težina"],
            ].filter(([key]) => detail.pet[key] !== undefined && detail.pet[key] !== null && detail.pet[key] !== "").map(([key, label]) => (
              <div key={key}><dt>{label}</dt><dd>{key === "tezina" ? `${detail.pet[key]} kg` : key === "datum_rodjenja" ? new Date(`${detail.pet[key]}T12:00:00`).toLocaleDateString("sr-Latn", { timeZone: CLINIC_TIME_ZONE }) : detail.pet[key]}</dd></div>
            ))}
            <div><dt>Status</dt><dd>{reservationStatusLabels[String(detail.status || "CONFIRMED").toUpperCase()] || "Potvrđen"}</dd></div>
            {(isAdmin || isVet) && detail.owner && <div><dt>Vlasnik</dt><dd>{detail.owner.ime} {detail.owner.prezime}</dd></div>}
            {!isVet && <div><dt>Broj rezervacije</dt><dd>#{detail.rezervacija_id}</dd></div>}
          </dl>
          <div className="modal-actions">
            {isVet && (() => {
              const status = String(detail.status || "CONFIRMED").toUpperCase();
              const start = new Date(detail.datum).getTime();
              const existing = examinationByReservation.get(String(detail.rezervacija_id));
              const canViewHealth = status === "CONFIRMED" && Number.isFinite(start) && start + 30 * 60000 > clockNow;
              const canCreate = ["CONFIRMED", "COMPLETED"].includes(status) && Number.isFinite(start) && start <= clockNow && !existing;
              return <div className="examination-reservation-actions">
                {examinationsLoading ? <span className="availability-state" role="status">Učitavam evidenciju pregleda…</span>
                  : examinationsError ? <div className="inline-error" role="alert"><span>Ne mogu da provjerim postojeći pregled: {examinationsError}</span><button type="button" className="availability-retry" onClick={refresh}>Pokušaj ponovo</button></div>
                    : existing ? <button type="button" className="button secondary" onClick={() => openExamination(existing)}><ClipboardList size={16} /> Pogledaj pregled</button>
                      : canCreate ? <button type="button" className="button primary" onClick={() => { setDetail(null); setExaminationForm(detail); }}><ClipboardPlus size={16} /> Evidentiraj pregled</button>
                        : status === "CONFIRMED" && Number.isFinite(start) && start > clockNow
                          ? <span className="availability-state">Pregled možete evidentirati kada termin počne.</span>
                          : null}
                {!examinationsLoading && !examinationsError && canViewHealth && <button type="button" className="button secondary" onClick={() => openPetHealth(detail)}><PawPrint size={16} /> Zdravstveni karton</button>}
              </div>;
            })()}
            {(() => {
              if (isVet) return null;
              const status = String(detail.status || "CONFIRMED").toUpperCase();
              const start = new Date(detail.datum).getTime();
              const end = start + 30 * 60000;
              const now = Date.now();
              if (["PENDING", "CONFIRMED"].includes(status) && now < start) {
                return <>
                  {isAdmin && status === "PENDING" && <button className="button secondary" disabled={statusBusyId === detail.rezervacija_id} onClick={() => changeStatus(detail, "CONFIRMED")}><CheckCircle2 size={16} /> Potvrdi termin</button>}
                  <button className="button secondary danger-button" disabled={statusBusyId === detail.rezervacija_id} onClick={() => cancel(detail)}><CalendarX size={16} /> Otkaži termin</button>
                </>;
              }
              if (isAdmin && status === "CONFIRMED" && now >= start) {
                return <>
                  <button className="button secondary" disabled={statusBusyId === detail.rezervacija_id} onClick={() => changeStatus(detail, "COMPLETED")}><CircleCheck size={16} /> Označi završen</button>
                  {now >= end && <button className="button secondary danger-button" disabled={statusBusyId === detail.rezervacija_id} onClick={() => changeStatus(detail, "NO_SHOW")}><UserX size={16} /> Označi nedolazak</button>}
                </>;
              }
              if (isAdmin && status === "PENDING" && now >= start) {
                return <button className="button secondary danger-button" disabled={statusBusyId === detail.rezervacija_id} onClick={() => cancel(detail)}><CalendarX size={16} /> Otkaži termin</button>;
              }
              return null;
            })()}
            <button className="button primary" onClick={() => setDetail(null)}>Zatvori</button>
          </div>
        </section>
      </div>, document.body
    )}
    {dayAgenda && createPortal(
      <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDayAgenda(null); }}>
        <section className="modal-card form-modal day-agenda-modal" role="dialog" aria-modal="true" aria-labelledby="day-agenda-title">
          <div className="modal-heading">
            <div><span className="section-kicker">PREGLED DANA</span><h2 id="day-agenda-title">{formatCalendarDate(dayAgenda.key)}</h2></div>
            <button type="button" className="icon-button modal-close" onClick={() => setDayAgenda(null)} aria-label="Zatvori pregled dana"><X size={19} /></button>
          </div>
          <div className="dialog-scroll day-agenda-list">
            {[...dayAgenda.visits].sort((left, right) => new Date(left.datum).getTime() - new Date(right.datum).getTime()).map((visit) => (
              <button type="button" className="day-agenda-entry" key={`visit-${visit.rezervacija_id}`} onClick={() => { setDayAgenda(null); openDetailVisit(visit); }}>
                <Clock3 size={16} /><strong>{new Date(visit.datum).toLocaleTimeString("sr-Latn", { hour: "2-digit", minute: "2-digit", timeZone: CLINIC_TIME_ZONE })}</strong>
                <span>{getPet(visit)}</span><span>{getVet(visit)}</span><span>{reservationStatusLabels[String(visit.status || "CONFIRMED").toUpperCase()] || "Status nije evidentiran"}</span>
              </button>
            ))}
            {dayAgenda.recommendations.map((record) => (
              <button type="button" className="day-agenda-entry recommendation-agenda-entry" key={`recommendation-${record.pregled_id}`} onClick={() => { setDayAgenda(null); setRecommendation(record); }}>
                <CalendarCheck2 size={16} /><strong>Preporučena kontrola</strong><span>{record.pet?.ime || "Ljubimac"}</span>{record.veterinar && <span>Dr {record.veterinar.ime} {record.veterinar.prezime}</span>}
              </button>
            ))}
            {!dayAgenda.visits.length && !dayAgenda.recommendations.length && <div className="empty-state"><CalendarDays size={24} /><p>Nema termina za izabrani dan.</p></div>}
          </div>
          <div className="modal-actions"><button type="button" className="button primary" onClick={() => setDayAgenda(null)}>Vratite se na kalendar</button></div>
        </section>
      </div>, document.body
    )}
    {examinationForm && <ExaminationFormDialog reservation={examinationForm} onClose={() => setExaminationForm(null)} onSubmit={saveExamination} />}
    {selectedExamination && <ExaminationDetailDialog
      examination={selectedExamination.examination}
      loading={selectedExamination.loading}
      error={selectedExamination.error}
      onRetry={retryExamination}
      onClose={() => { examinationRequestRef.current += 1; setSelectedExamination(null); }}
    />}
    {healthPet && <HealthRecordDialog key={healthPet.ljubimac_id} pet={healthPet} onClose={() => setHealthPet(null)} />}
    {recommendation && <RecommendationDialog
      recommendation={recommendation}
      canBook={isOwner}
      onBook={() => openRecommendationBooking(recommendation)}
      onClose={() => setRecommendation(null)}
    />}
  </section>;
}
