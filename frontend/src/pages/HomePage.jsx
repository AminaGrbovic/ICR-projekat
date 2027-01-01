import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowRight, CalendarDays, Check, Clock3, Heart, HeartPulse, MapPin, PawPrint, ShieldPlus, Stethoscope, X } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

const services = [
  { key: "preventive", icon: HeartPulse, title: "Preventivni pregledi", text: "Redovne provere pomažu da na vreme brinemo o zdravlju i dobrom raspoloženju vašeg ljubimca.", color: "coral" },
  { key: "advice", icon: ShieldPlus, title: "Vakcinacija i saveti", text: "Podrška u planiranju nege, zaštite i svakodnevnih navika za svaku životnu dob.", color: "lavender" },
  { key: "booking", icon: CalendarDays, title: "Jednostavno zakazivanje", text: "Izaberite svog ljubimca, veterinara i termin koji vam odgovara kroz PAWS portal.", color: "mint" },
];

export default function HomePage({ session }) {
  const [serviceDialog, setServiceDialog] = useState(null);
  const navigate = useNavigate();
  const reservationTarget = session ? "/reservations" : "/login";
  const bookingLabel = session?.role === "vet" ? "Moj raspored" : "Zakažite pregled";
  const bookingPath = session?.role === "vet" ? "/reservations" : reservationTarget;

  useEffect(() => {
    const items = document.querySelectorAll(".care-section, .about-section, .home-appointment, .service-card");
    if (!("IntersectionObserver" in window)) {
      items.forEach((item) => item.classList.add("is-visible"));
      return undefined;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    items.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, []);

  const openService = (key) => {
    if (key === "booking") {
      navigate(reservationTarget);
      return;
    }
    setServiceDialog(key);
  };

  const serviceDialogContent = serviceDialog === "preventive" ? {
    eyebrow: "PREVENTIVNA BRIGA",
    title: "Šta je preventivni pregled?",
    text: "Preventivni pregled je sistematski razgovor i pregled kojim veterinar procenjuje opšte stanje ljubimca i prati promene kroz vreme.",
    bullets: ["Pregled opšteg zdravstvenog stanja", "Razgovor o svakodnevnoj nezi i promenama", "Plan daljih kontrole uz savet veterinara"],
    action: "Zakažite pregled",
  } : serviceDialog === "advice" ? {
    eyebrow: "ZAŠTITA I SAVJETI",
    title: "Vakcinacija i redovna veterinarska nega",
    text: "Vakcinacija je važan deo preventivne zaštite. Precizan plan zaštite i red veterinarskih poseta najbolje se definišu tokom konsultacije sa veterinarom.",
    bullets: ["Važnost preventivne zaštite", "Redovna veterinarska nega", "Individualno savjetovanje sa veterinarom"],
    action: "Zakažite konsultaciju",
  } : null;

  return <main className="home-page">
    <header className="home-nav">
      <a className="home-logo" href="#pocetna" aria-label="PAWS početna strana"><span className="home-logo-icon"><PawPrint size={21} /></span><span>PAWS<span className="home-logo-dot">.</span></span></a>
      <nav className="home-nav-links" aria-label="Glavna navigacija">
        <a href="#usluge">Naša briga</a>
        <a href="#o-nama">O nama</a>
        <a href="#kontakt">Kontakt</a>
      </nav>
      <div className="home-nav-actions">
        {session ? <Link className="home-login" to="/dashboard">Moj portal <ArrowRight size={15} /></Link> : <>
          <Link className="home-login" to="/login">Prijava</Link>
          <Link className="button primary home-register" to="/register">Registracija <ArrowRight size={15} /></Link>
        </>}
      </div>
    </header>

    <section className="home-hero" id="pocetna">
      <div className="hero-glow hero-glow-a" /><div className="hero-glow hero-glow-b" />
      <div className="hero-content">
        <div className="home-eyebrow"><span className="home-eyebrow-icon"><Heart size={13} fill="currentColor" /></span> VETERINARSKA AMBULANTA PAWS</div>
        <h1>Njihove šape.<br />Naše <span>srce.</span></h1>
        <p className="hero-description">Svaki ljubimac zaslužuje pažnju, nežnost i brigu koja počinje slušanjem. Tu smo da zajedno čuvamo svaki njihov radosni korak.</p>
        <div className="hero-actions">
          <button type="button" className="button primary hero-button" onClick={() => navigate(bookingPath)}>{bookingLabel} <ArrowRight size={17} /></button>
          <a className="button secondary hero-button" href="#usluge">Upoznajte naše usluge <ArrowRight size={17} /></a>
          <a className="hero-discover" href="#o-nama"><span><ArrowDown size={16} /></span> Više o nama</a>
        </div>
        <div className="hero-reassurance"><div className="reassurance-icon"><Heart size={15} /></div><div><strong>Pažnja za svakog ljubimca</strong><span>Jer su porodica, a ne samo šape.</span></div></div>
      </div>
      <div className="hero-visual" aria-label="Ilustracija ljubimca">
        <div className="hero-sun" />
        <div className="hero-image-frame">
          <img src="https://images.unsplash.com/photo-1552053831-71594a27632d?auto=format&fit=crop&w=1100&q=85" alt="Pas koji radoznalo gleda u kameru" />
          <div className="hero-image-wash" />
        </div>
        <div className="floating-note note-top"><span className="floating-icon"><HeartPulse size={17} /></span><span><strong>Briga sa srcem</strong><small>U svakom susretu</small></span></div>
        <div className="floating-note note-bottom"><span className="floating-icon peach"><PawPrint size={17} /></span><span><strong>Mali koraci, veliko zdravlje</strong><small>Za srećnije zajedničke dane</small></span></div>
      </div>
      <a className="hero-scroll" href="#usluge" aria-label="Skroluj do usluga"><span /> POMERITE NADOLE</a>
    </section>

    <section className="care-section" id="usluge">
      <div className="section-intro"><div className="home-eyebrow"><span className="home-eyebrow-icon"><PawPrint size={13} /></span> NEGA KOJA PRATI NJIHOVE POTREBE</div><h2>Sve za njihove<br /><span>zdrave i srećne dane.</span></h2><p>Od prvog upoznavanja do redovnih kontrola, tu smo da vam olakšamo brigu o onima koje volite.</p></div>
      <div className="service-grid">{services.map(({ key, icon: Icon, title, text, color }, index) =>
        <article className={`service-card service-card-${key}`} key={title}>
          <div className={`service-icon ${color}`}><Icon size={25} /></div>
          <span className="service-number">0{index + 1}</span>
          <h3>{title}</h3>
          <p>{text}</p>
          <button type="button" className="service-action" onClick={() => openService(key)} aria-label={key === "booking" ? "Otvorite zakazivanje termina" : `Saznajte više: ${title}`}>
            {key === "booking" ? "Zakažite termin" : "Saznajte više"} <ArrowRight size={17} />
          </button>
        </article>)}</div>
    </section>

    <section className="about-section" id="o-nama">
      <div className="about-photo"><img src="https://images.unsplash.com/photo-1548199973-03cce0bbc87b?auto=format&fit=crop&w=1000&q=85" alt="Dva psa uživaju u zajedničkoj igri" /><div className="photo-caption"><PawPrint size={17} /><span>Svaki karakter je poseban.<br /><strong>I svaka priča nam je važna.</strong></span></div></div>
      <div className="about-copy"><div className="home-eyebrow"><span className="home-eyebrow-icon"><Heart size={13} fill="currentColor" /></span> DOBRODOŠLI U PAWS</div><h2>Briga počinje<br />poverenjem.</h2><p>Znamo da je vaš ljubimac mnogo više od kućnog ljubimca. Zato želimo da svaki dolazak u ambulantu bude prijatan, a svaki savet razumljiv i koristan.</p><div className="about-points"><div><span><Check size={14} /></span><p><strong>Topao pristup</strong><small>Sa strpljenjem i pažnjom prema svakom ljubimcu.</small></p></div><div><span><Check size={14} /></span><p><strong>Vaša briga, na jednom mestu</strong><small>Pratite ljubimce i termine kroz svoj PAWS nalog.</small></p></div><div><span><Check size={14} /></span><p><strong>Tu smo za vaša pitanja</strong><small>Otvorena komunikacija je deo dobre nege.</small></p></div></div>      <a className="about-link" href="mailto:zdravo@paws.rs">Kontaktirajte PAWS <ArrowRight size={16} /></a></div>
    </section>

    <section className="home-appointment">
      <div className="appointment-paw"><PawPrint size={58} strokeWidth={1.2} /></div>
      <div><span>VREME JE ZA MALO VIŠE PAŽNJE?</span><h2>Njihov sledeći pregled počinje ovde.</h2><p>Napravite nalog i jednostavno zakažite termin za svog ljubimca.</p></div>
      <Link className="button home-cta-button" to={reservationTarget}>Zakažite pregled <ArrowRight size={16} /></Link>
    </section>

    <footer className="home-footer" id="kontakt">
      <div className="footer-brand"><a className="home-logo" href="#pocetna"><span className="home-logo-icon"><PawPrint size={19} /></span><span>PAWS<span className="home-logo-dot">.</span></span></a><p>Veterinarska ambulanta sa pažnjom<br />za svaki važan korak.</p></div>
      <div className="footer-contact"><span className="footer-heading">TU SMO ZA VAS</span><a href="mailto:zdravo@paws.rs">zdravo@paws.rs</a><span><Clock3 size={14} /> Za termine, posetite PAWS portal</span><span><MapPin size={14} /> Dobro došli u našu ambulantu</span></div>
      <div className="footer-action"><span>Vaš PAWS kutak za brigu o ljubimcima</span><a href="#pocetna">Nazad na početak <ArrowRight size={14} /></a></div>
      <div className="footer-bottom"><span>© {new Date().getFullYear()} PAWS Veterinarska ambulanta</span><span>Sa pažnjom, za svaku šapu <Heart size={12} fill="currentColor" /></span></div>
    </footer>
    {serviceDialogContent && createPortal(<div className="modal-backdrop service-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setServiceDialog(null); }}>
      <section className="modal-card service-modal" role="dialog" aria-modal="true" aria-labelledby="service-modal-title">
        <div className="modal-heading"><div><span className="section-kicker">{serviceDialogContent.eyebrow}</span><h2 id="service-modal-title">{serviceDialogContent.title}</h2></div><button className="icon-button" onClick={() => setServiceDialog(null)} aria-label="Zatvori"><X size={20} /></button></div>
        <p className="service-modal-lead">{serviceDialogContent.text}</p>
        <ul className="service-modal-list">{serviceDialogContent.bullets.map((item) => <li key={item}><Check size={16} /> {item}</li>)}</ul>
        <div className="modal-actions"><button type="button" className="button secondary" onClick={() => setServiceDialog(null)}>Zatvori</button><Link className="button primary" to={reservationTarget}>{serviceDialogContent.action} <ArrowRight size={16} /></Link></div>
      </section>
    </div>, document.body)}
  </main>;
}
