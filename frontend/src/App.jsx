import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { CalendarDays, LayoutDashboard, LogOut, PawPrint, Pill, Stethoscope, Users, UserRound } from "lucide-react";
import AuthPage from "./pages/AuthPage.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import ExaminationsPage from "./pages/ExaminationsPage.jsx";
import HomePage from "./pages/HomePage.jsx";
import ProfilePage from "./pages/ProfilePage.jsx";
import ResourcePage from "./pages/ResourcePage.jsx";
import ReservationPage from "./pages/ReservationPage.jsx";
import VetProfilePage from "./pages/VetProfilePage.jsx";
import NotificationBell from "./components/NotificationBell.jsx";
import api from "./api.js";

const storedSession = () => {
  try {
    const saved = JSON.parse(localStorage.getItem("vet-session") || "null");
    const token = localStorage.getItem("vet-token");
    return saved && token && ["admin", "owner", "vet"].includes(saved.role) ? saved : null;
  } catch {
    return null;
  }
};

function Guard({ session, children }) {
  const location = useLocation();
  return session ? children : <Navigate to="/login" replace state={{ from: location.pathname }} />;
}

function AppLayout({ session, onLogout, toast, notify, children }) {
  const location = useLocation();
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  const desktopLinks = useMemo(() => session.role === "vet"
    ? [
        { to: "/dashboard", label: "Pregled", icon: LayoutDashboard },
        { to: "/reservations", label: "Termini", icon: CalendarDays },
        { to: "/profile", label: "Moj profil", icon: UserRound },
      ]
    : [
        { to: "/dashboard", label: "Pregled", icon: LayoutDashboard },
        ...(session.role === "admin" ? [{ to: "/owners", label: "Vlasnici", icon: Users }] : [{ to: "/profile", label: "Moj profil", icon: UserRound }]),
        { to: "/pets", label: "Ljubimci", icon: PawPrint },
        { to: "/vets", label: "Veterinari", icon: Stethoscope },
        ...(session.role === "admin" ? [{ to: "/medicines", label: "Lekovi", icon: Pill }] : []),
        { to: "/reservations", label: "Termini", icon: CalendarDays },
      ], [session.role]);
  const mobileLinks = useMemo(() => session.role === "vet"
    ? [
        { to: "/dashboard", label: "Pregled", icon: LayoutDashboard },
        { to: "/reservations", label: "Termini", icon: CalendarDays },
        { to: "/profile", label: "Moj profil", icon: UserRound },
      ]
    : [
        { to: "/dashboard", label: "Pregled", icon: LayoutDashboard },
        ...(session.role === "admin"
          ? [
          { to: "/owners", label: "Vlasnici", icon: Users },
          { to: "/pets", label: "Ljubimci", icon: PawPrint },
          { to: "/vets", label: "Veterinari", icon: Stethoscope },
          { to: "/medicines", label: "Lekovi", icon: Pill },
          { to: "/reservations", label: "Termini", icon: CalendarDays },
        ]
          : [
              { to: "/pets", label: "Ljubimci", icon: PawPrint },
              { to: "/vets", label: "Veterinari", icon: Stethoscope },
              { to: "/reservations", label: "Termini", icon: CalendarDays },
              { to: "/profile", label: "Moj profil", icon: UserRound },
            ]),
      ], [session.role]);

  return <div className="app-shell" data-role={session.role}>
    <aside className="sidebar">
      <Link className="brand paws-brand" to="/"><span className="brand-mark"><PawPrint size={21} /></span><span>PAWS</span></Link>
      <div className="clinic-label">PAWS · AMBULANTA</div>
      <nav className="side-nav">
        <div className="desktop-nav-links">
        {desktopLinks.map(({ to, label, icon: Icon }) => <Link key={to} to={to} className={`nav-link ${location.pathname === to ? "active" : ""}`} aria-current={location.pathname === to ? "page" : undefined}>
          <Icon size={18} /><span>{label}</span>
        </Link>)}
        </div>
        <div className="mobile-nav-links" style={{ "--nav-count": mobileLinks.length }}>
          {mobileLinks.map(({ to, label, icon: Icon }) => <Link key={to} to={to} className={`nav-link ${location.pathname === to ? "active" : ""}`} aria-current={location.pathname === to ? "page" : undefined}>
            <Icon size={17} /><span>{label}</span>
          </Link>)}
        </div>
      </nav>
      <div className="sidebar-bottom">
        <div className="profile-chip"><div className="avatar">{(session.user?.ime || session.user?.username || "U").slice(0, 1).toUpperCase()}</div><div className="profile-copy"><strong>{session.user?.ime ? `${session.user.ime} ${session.user.prezime || ""}` : session.user?.username}</strong><span>{session.role === "admin" ? "Administrator" : session.role === "vet" ? "Veterinar" : "Vlasnik ljubimca"}</span></div></div>
        <button className="logout-button" onClick={onLogout}><LogOut size={17} /> Odjavi se</button>
      </div>
    </aside>
    <main className="main-panel">
      <header className="topbar"><div className="mobile-brand"><PawPrint size={20} /> PAWS</div><div className="topbar-meta"><span className="status-dot" /> PAWS ambulanta <span className="topbar-divider">/</span> {session.role === "admin" ? "Administrator" : session.role === "vet" ? "Veterinar" : "Vlasnik"}</div><div className="topbar-user-area"><NotificationBell role={session.role} toast={notify} /><div className="topbar-user topbar-user-display">{session.user?.username}</div>{session.role === "admin" && <div className="admin-user-menu"><button className="topbar-user admin-mobile-logout" type="button" onClick={() => setAdminMenuOpen((open) => !open)} aria-expanded={adminMenuOpen} aria-haspopup="menu" aria-label={`Korisnički meni, ${session.user?.username || "administrator"}`} title="Korisnički meni">{session.user?.username}</button>{adminMenuOpen && <div className="admin-menu-popover" role="menu"><button type="button" role="menuitem" onClick={() => onLogout()}><LogOut size={16} /> Odjavi se</button></div>}</div>}<button className="logout-icon-button" type="button" onClick={onLogout} aria-label="Odjavi se" title="Odjavi se"><LogOut size={17} /></button></div></header>
      <div className="page-wrap">{children}</div>
    </main>
    {toast && <div className={`toast ${toast.type}`} role="status">{toast.message}</div>}
  </div>;
}

export default function App() {
  const [session, setSession] = useState(storedSession);
  const [toast, setToast] = useState(null);
  const [authMessage, setAuthMessage] = useState("");
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const handleSessionExpired = () => {
      if (!localStorage.getItem("vet-token")) return;

      localStorage.removeItem("vet-token");
      localStorage.removeItem("vet-session");
      setSession(null);
      navigate("/login", {
        replace: true,
        state: { message: "Vaša sesija je istekla. Prijavite se ponovo." },
      });
    };

    window.addEventListener("paws:session-expired", handleSessionExpired);
    return () => window.removeEventListener("paws:session-expired", handleSessionExpired);
  }, [navigate]);

  const notify = (message, type = "success") => {
    setToast({ message, type });
    window.setTimeout(() => setToast(null), 3600);
  };
  const signIn = (result) => {
    const user = result.vet || result.owner || result.admin;
    const value = { role: result.role, user };
    setAuthMessage("");
    localStorage.setItem("vet-token", result.token);
    localStorage.setItem("vet-session", JSON.stringify(value));
    setSession(value);
    notify(`Dobrodošli${user?.ime ? `, ${user.ime}` : ""}!`);
  };
  const signOut = async (message) => {
    const token = localStorage.getItem("vet-token");
    if (token) {
      try {
        await api.logout();
      } catch {
        // Local session cleanup is mandatory even if server revocation cannot be confirmed.
      }
    }
    localStorage.removeItem("vet-token");
    localStorage.removeItem("vet-session");
    setSession(null);
    if (typeof message === "string" && message) {
      setAuthMessage(message);
      navigate("/login", { replace: true, state: { message } });
    } else {
      setAuthMessage("");
      navigate("/login");
    }
  };

  const role = session?.role;
  const managedResource = (type) => <ResourcePage kind={type} role={role} toast={notify} />;

  return <Routes>
    <Route path="/" element={<HomePage session={session} />} />
    <Route path="/login" element={session ? <Navigate to="/dashboard" replace /> : <AuthPage onSignIn={signIn} toast={notify} initialMessage={location.state?.message || authMessage} />} />
    <Route path="/register" element={session ? <Navigate to="/dashboard" replace /> : <AuthPage register onSignIn={signIn} toast={notify} />} />
    <Route path="*" element={<Guard session={session}><AppLayout session={session} onLogout={signOut} toast={toast} notify={notify}>
      <Routes>
        <Route path="/dashboard" element={<Dashboard session={session} />} />
        <Route path="/owners" element={role === "admin" ? managedResource("owners") : <Navigate to="/dashboard" replace />} />
        <Route
          path="/profile"
          element={
            role === "vet" ? (
              <VetProfilePage
                toast={notify}
                onLogout={signOut}
                onPasswordChanged={() =>
                  signOut("Lozinka je uspješno promijenjena. Iz sigurnosnih razloga, prijavite se ponovo.")
                }
              />
            ) : role === "owner" ? (
              <ProfilePage
                toast={notify}
                onLogout={signOut}
                onPasswordChanged={() =>
                  signOut("Lozinka je uspešno promenjena. Iz sigurnosnih razloga, prijavite se ponovo.")
                }
              />
            ) : (
              <Navigate to="/dashboard" replace />
            )
          }
        />
        <Route path="/pets" element={role === "vet" ? <Navigate to="/dashboard" replace /> : managedResource("pets")} />
        <Route path="/vets" element={role === "admin" || role === "owner" ? managedResource("vets") : <Navigate to="/dashboard" replace />} />
        <Route path="/medicines" element={role === "admin" ? managedResource("medicines") : <Navigate to="/dashboard" replace />} />
        <Route path="/reservations" element={<ReservationPage role={role} toast={notify} />} />
        <Route path="/examinations" element={role === "admin" || role === "vet" ? <ExaminationsPage role={role} /> : <Navigate to="/dashboard" replace />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </AppLayout></Guard>} />
  </Routes>;
}
