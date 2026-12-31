import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, CalendarCheck2, ClipboardList, Clock3, X } from "lucide-react";
import api, { getApiError } from "../api.js";

const pageSize = 20;

function iconFor(type) {
  if (type === "examination_recorded") return ClipboardList;
  if (type === "checkup_reminder") return CalendarCheck2;
  if (type.startsWith("reservation_reminder")) return Clock3;
  return Bell;
}

function targetFor(notification, role) {
  const examinationId = Number(notification.pregled_id);
  if (notification.type === "checkup_reminder" && role === "owner"
      && Number.isSafeInteger(examinationId) && examinationId > 0) {
    return `/reservations?recommended_examination_id=${encodeURIComponent(examinationId)}`;
  }
  if (notification.type === "examination_recorded"
      && Number.isSafeInteger(examinationId) && examinationId > 0) {
    return `/reservations?examination_id=${encodeURIComponent(examinationId)}`;
  }
  const reservationId = Number(notification.rezervacija_id);
  if (Number.isSafeInteger(reservationId) && reservationId > 0) {
    return `/reservations?reservation_id=${encodeURIComponent(reservationId)}`;
  }
  if (Number.isSafeInteger(examinationId) && examinationId > 0) {
    return `/reservations?examination_id=${encodeURIComponent(examinationId)}`;
  }
  return null;
}

function formatCreatedAt(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("sr-Latn", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export default function NotificationBell({ role, toast }) {
  const navigate = useNavigate();
  const rootRef = useRef(null);
  const isOpenRef = useRef(false);
  const requestIdRef = useRef(0);
  const countErrorReportedRef = useRef(false);
  const loadListRef = useRef(null);
  const refreshCountRef = useRef(null);
  const [isOpen, setIsOpen] = useState(false);
  const [filter, setFilter] = useState("all");
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [total, setTotal] = useState(0);
  const [countLoading, setCountLoading] = useState(true);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refreshCount = useCallback(async () => {
    return api.notifications.unreadCount();
  }, []);

  const loadList = useCallback(async (nextFilter = filter, offset = 0, append = false) => {
    const requestId = ++requestIdRef.current;
    setError("");
    if (append) setLoadingMore(true);
    else setLoading(true);
    try {
      const result = await api.notifications.list({ filter: nextFilter, limit: pageSize, offset });
      if (requestId !== requestIdRef.current) return;
      setNotifications((current) => append ? [...current, ...result.notifications] : result.notifications);
      setUnreadCount(result.unreadCount);
      setTotal(result.total);
    } catch (requestError) {
      if (requestId === requestIdRef.current) setError(getApiError(requestError));
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [filter]);

  useEffect(() => {
    loadListRef.current = loadList;
    refreshCountRef.current = refreshCount;
  }, [loadList, refreshCount]);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      if (!active || document.visibilityState === "hidden") return;
      setCountLoading(true);
      try {
        const result = await refreshCountRef.current?.();
        if (active && result) {
          setUnreadCount(result.unreadCount);
          countErrorReportedRef.current = false;
        }
      } catch (requestError) {
        if (active) {
          const message = getApiError(requestError);
          setError(message);
          if (!isOpenRef.current && !countErrorReportedRef.current) {
            toast(message, "error");
            countErrorReportedRef.current = true;
          }
        }
      } finally {
        if (active) setCountLoading(false);
      }
      if (active && isOpenRef.current) await loadListRef.current?.();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") refresh();
    };
    refresh();
    const intervalId = window.setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", refresh);
      requestIdRef.current += 1;
    };
  }, []);

  useEffect(() => {
    isOpenRef.current = isOpen;
    if (!isOpen) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!rootRef.current?.contains(event.target)) setIsOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isOpen]);

  const togglePanel = () => {
    if (isOpen) {
      setIsOpen(false);
      return;
    }
    setFilter("all");
    setIsOpen(true);
    isOpenRef.current = true;
    loadList("all", 0);
  };

  const changeFilter = (nextFilter) => {
    setFilter(nextFilter);
    loadList(nextFilter, 0);
  };

  const markAllRead = async () => {
    if (!unreadCount || busy) return;
    setBusy(true);
    setError("");
    try {
      await api.notifications.markAllRead();
      setUnreadCount(0);
      if (filter === "unread") {
        setNotifications([]);
        setTotal(0);
      } else {
        const now = new Date().toISOString();
        setNotifications((current) => current.map((item) => ({
          ...item,
          is_read: true,
          read_at: item.read_at || now,
        })));
      }
    } catch (requestError) {
      setError(getApiError(requestError));
    } finally {
      setBusy(false);
    }
  };

  const openNotification = async (item) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = item.is_read ? null : await api.notifications.markRead(item.notification_id);
      const updated = result?.notification || { ...item, is_read: true, read_at: new Date().toISOString() };
      setNotifications((current) => current
        .filter((notification) => !(filter === "unread" && notification.notification_id === item.notification_id))
        .map((notification) => notification.notification_id === item.notification_id ? updated : notification));
      if (!item.is_read) setUnreadCount((current) => Math.max(0, current - 1));
      setIsOpen(false);
      const target = targetFor(item, role);
      if (target) navigate(target);
      else toast("Povezani zapis nije dostupan.", "info");
    } catch (requestError) {
      setError(getApiError(requestError));
    } finally {
      setBusy(false);
    }
  };

  return <div className="notification-bell" ref={rootRef}>
    <button
      className="notification-bell-button"
      type="button"
      aria-label={unreadCount ? `Notifikacije, ${unreadCount} nepročitanih` : "Notifikacije"}
      aria-busy={countLoading}
      aria-expanded={isOpen}
      aria-controls="notification-panel"
      onClick={togglePanel}
    >
      <Bell className={countLoading ? "spin" : undefined} size={19} aria-hidden="true" />
      {unreadCount > 0 && <span className="notification-badge">{unreadCount > 99 ? "99+" : unreadCount}</span>}
    </button>
    {isOpen && <section className="notification-panel" id="notification-panel" role="dialog" aria-modal="false" aria-labelledby="notification-heading">
      <header className="notification-panel-heading">
        <div>
          <h2 id="notification-heading">Notifikacije</h2>
          <span>{unreadCount ? `${unreadCount} nepročitanih` : "Sve je ažurirano"}</span>
        </div>
        <button type="button" className="notification-close" aria-label="Zatvori notifikacije" onClick={() => setIsOpen(false)}><X size={18} /></button>
      </header>
      <div className="notification-panel-actions">
        <div className="notification-filters" aria-label="Filter notifikacija">
          <button type="button" className={filter === "all" ? "active" : ""} onClick={() => changeFilter("all")}>Sve</button>
          <button type="button" className={filter === "unread" ? "active" : ""} onClick={() => changeFilter("unread")}>Nepročitane</button>
        </div>
        <button type="button" className="notification-read-all" disabled={!unreadCount || busy} onClick={markAllRead}>Označi sve kao pročitano</button>
      </div>
      {error && <p className="notification-error" role="alert">{error}</p>}
      <div className="notification-list" aria-live="polite">
        {loading && notifications.length === 0
          ? <p className="notification-empty">Učitavanje notifikacija…</p>
          : notifications.length === 0
            ? <p className="notification-empty">{filter === "unread" ? "Nema nepročitanih notifikacija." : "Još nema notifikacija."}</p>
            : notifications.map((item) => {
              const Icon = iconFor(item.type);
              return <button
                className={`notification-item ${item.is_read ? "read" : "unread"}`}
                type="button"
                key={item.notification_id}
                onClick={() => openNotification(item)}
                disabled={busy}
              >
                <span className="notification-item-icon"><Icon size={18} aria-hidden="true" /></span>
                <span className="notification-item-copy">
                  <strong>{item.title}</strong>
                  <span>{item.description}</span>
                  <time dateTime={item.createdAt}>{formatCreatedAt(item.createdAt)}</time>
                </span>
                {!item.is_read && <span className="notification-unread-dot" aria-label="Nepročitano" />}
              </button>;
            })}
      </div>
      {notifications.length < total && <button
        className="notification-load-more"
        type="button"
        disabled={loadingMore}
        onClick={() => loadList(filter, notifications.length, true)}
      >{loadingMore ? "Učitavanje…" : "Prikaži još"}</button>}
    </section>}
  </div>;
}
