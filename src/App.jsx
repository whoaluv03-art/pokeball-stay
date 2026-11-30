import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import AdminPage from "./AdminPage.jsx";

const PokeballScene = lazy(() => import("./PokeballScene.jsx"));

const emptyBookingForm = { guestName: "", phone: "", email: "", checkIn: "", nights: "1", guests: "1" };
const money = (n) => new Intl.NumberFormat("ru-RU").format(Number(n || 0)) + " ₸";
const demoCabinImages = {
  "Poké Forest": "/images/cabin-forest.jpg",
  "Poké Lake": "/images/cabin-lake.jpg",
  "Poké Mountain": "/images/cabin-mountain.jpg",
  "Poké Snow": "/images/cabin-winter.jpg",
  "Poké Night": "/images/cabin-night.jpg",
  "Poké Meadow": "/images/cabin-meadow.jpg"
};

function cabinImage(cabin) {
  return cabin.image || demoCabinImages[cabin.name];
}

function dateInputValue(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function tiltCard(event) {
  if (event.pointerType === "touch") return;
  const bounds = event.currentTarget.getBoundingClientRect();
  const x = (event.clientX - bounds.left) / bounds.width;
  const y = (event.clientY - bounds.top) / bounds.height;
  event.currentTarget.style.setProperty("--tilt-x", `${(0.5 - y) * 6}deg`);
  event.currentTarget.style.setProperty("--tilt-y", `${(x - 0.5) * 6}deg`);
}

function resetCardTilt(event) {
  event.currentTarget.style.removeProperty("--tilt-x");
  event.currentTarget.style.removeProperty("--tilt-y");
}

export default function App() {
  return window.location.pathname.replace(/\/+$/, "") === "/admin" ? <AdminPage /> : <PublicSite />;
}

function PublicSite() {
  const [cabins, setCabins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState("");
  const [carouselPosition, setCarouselPosition] = useState(0);
  const [carouselMaxOffset, setCarouselMaxOffset] = useState(0);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingForm, setBookingForm] = useState(emptyBookingForm);
  const [bookingSaving, setBookingSaving] = useState(false);
  const [bookingError, setBookingError] = useState("");
  const [bookingSuccess, setBookingSuccess] = useState("");
  const [mobileCarousel, setMobileCarousel] = useState(false);
  const [carouselDragging, setCarouselDragging] = useState(false);
  const [carouselDragOffset, setCarouselDragOffset] = useState(0);
  const carouselViewportRef = useRef(null);
  const carouselTrackRef = useRef(null);
  const carouselGestureRef = useRef(null);
  const carouselGestureEndRef = useRef(null);
  const mobileCarouselModeRef = useRef(false);
  const suppressCarouselClickRef = useRef(false);
  const suppressCarouselClickTimerRef = useRef(null);

  const loadCabins = async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/cabins");
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Не удалось загрузить домики");
      setCabins(Array.isArray(data) ? data : []);
    } catch (e) {
      setError("Не удалось связаться с сервером. Проверь, что запущен npm run dev и подключена MongoDB.");
    } finally { setLoading(false); }
  };

  useEffect(() => { loadCabins(); }, []);
  const visibleCabins = useMemo(() => {
    const cabinsByName = new Map(cabins.map(cabin => [cabin.name, cabin]));
    const query = search.trim().toLowerCase();
    return Object.keys(demoCabinImages)
      .map(name => cabinsByName.get(name))
      .filter(cabin => cabin && `${cabin.name} ${cabin.location} ${cabin.description}`.toLowerCase().includes(query));
  }, [cabins, search]);
  useEffect(() => {
    const updateCarouselRange = () => {
      const viewport = carouselViewportRef.current;
      const track = carouselTrackRef.current;
      if (viewport && track) {
        setCarouselMaxOffset(Math.max(0, track.scrollWidth - viewport.clientWidth));
      }
    };
    updateCarouselRange();
    window.addEventListener("resize", updateCarouselRange);
    return () => window.removeEventListener("resize", updateCarouselRange);
  }, [visibleCabins]);
  useEffect(() => {
    const phoneQuery = window.matchMedia("(max-width: 600px)");
    const coarseQuery = window.matchMedia("(pointer: coarse)");
    const updateMobileCarousel = () => {
      const nextMobileCarousel = phoneQuery.matches && (coarseQuery.matches || navigator.maxTouchPoints > 0);
      if (mobileCarouselModeRef.current === nextMobileCarousel) return;
      mobileCarouselModeRef.current = nextMobileCarousel;
      setMobileCarousel(nextMobileCarousel);
      setCarouselPosition(0);
      setCarouselDragOffset(0);
      setCarouselDragging(false);
      carouselGestureRef.current = null;
    };
    updateMobileCarousel();
    phoneQuery.addEventListener?.("change", updateMobileCarousel);
    coarseQuery.addEventListener?.("change", updateMobileCarousel);
    window.addEventListener("resize", updateMobileCarousel);
    return () => {
      phoneQuery.removeEventListener?.("change", updateMobileCarousel);
      coarseQuery.removeEventListener?.("change", updateMobileCarousel);
      window.removeEventListener("resize", updateMobileCarousel);
      window.clearTimeout(suppressCarouselClickTimerRef.current);
    };
  }, []);
  const moveCarousel = direction => {
    const firstCard = carouselTrackRef.current?.firstElementChild;
    if (!carouselMaxOffset) return;
    const margin = firstCard ? Number.parseFloat(window.getComputedStyle(firstCard).marginRight) || 0 : 25;
    const step = (firstCard?.offsetWidth || 320) + margin;
    setCarouselPosition(position => {
      const currentOffset = -(position / 100) * carouselMaxOffset;
      const nextOffset = Math.max(-carouselMaxOffset, Math.min(0, currentOffset - direction * step));
      return (-nextOffset / carouselMaxOffset) * 100;
    });
    setCarouselDragOffset(0);
  };
  const startCarouselGesture = event => {
    if (!mobileCarousel || !event.isPrimary || event.pointerType === "mouse") return;
    if (carouselGestureRef.current) return;
    carouselGestureRef.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      dx: 0,
      dy: 0,
      startedAt: event.timeStamp,
      direction: null,
      startOffset: -(carouselPosition / 100) * carouselMaxOffset
    };
  };
  const moveCarouselGesture = event => {
    const gesture = carouselGestureRef.current;
    if (!gesture || gesture.id !== event.pointerId || gesture.direction === "vertical") return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    gesture.dx = dx;
    gesture.dy = dy;
    if (!gesture.direction && Math.max(Math.abs(dx), Math.abs(dy)) >= 10) {
      if (Math.abs(dy) > Math.abs(dx) * 1.15) {
        gesture.direction = "vertical";
        setCarouselDragOffset(0);
        setCarouselDragging(false);
        return;
      }
      if (Math.abs(dx) > Math.abs(dy) * 1.15) {
        gesture.direction = "horizontal";
        setCarouselDragging(true);
      }
    }
    if (gesture.direction === "horizontal") {
      if (event.cancelable) event.preventDefault();
      setCarouselDragOffset(Math.max(
        -carouselMaxOffset - gesture.startOffset,
        Math.min(-gesture.startOffset, dx)
      ));
    }
  };
  const endCarouselGesture = event => {
    const gesture = carouselGestureRef.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    gesture.dx = event.clientX - gesture.x;
    gesture.dy = event.clientY - gesture.y;
    const horizontal = gesture.direction === "horizontal"
      || (!gesture.direction && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.15);
    const elapsed = Math.max(1, event.timeStamp - gesture.startedAt);
    const distance = Math.abs(gesture.dx);
    const fastSwipe = distance >= 30 && elapsed <= 250 && distance / elapsed >= 0.5;
    if (horizontal && (distance >= 50 || fastSwipe)) {
      suppressCarouselClickRef.current = true;
      window.clearTimeout(suppressCarouselClickTimerRef.current);
      suppressCarouselClickTimerRef.current = window.setTimeout(() => {
        suppressCarouselClickRef.current = false;
      }, 400);
      moveCarousel(gesture.dx < 0 ? 1 : -1);
    }
    setCarouselDragOffset(0);
    setCarouselDragging(false);
    carouselGestureRef.current = null;
  };
  carouselGestureEndRef.current = endCarouselGesture;
  const suppressCarouselClick = event => {
    if (!suppressCarouselClickRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    suppressCarouselClickRef.current = false;
    window.clearTimeout(suppressCarouselClickTimerRef.current);
  };
  const cancelCarouselGesture = event => {
    const gesture = carouselGestureRef.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    setCarouselDragOffset(0);
    setCarouselDragging(false);
    carouselGestureRef.current = null;
    suppressCarouselClickRef.current = false;
    window.clearTimeout(suppressCarouselClickTimerRef.current);
  };
  useEffect(() => {
    const handlePointerEnd = event => carouselGestureEndRef.current?.(event);
    const handlePointerCancel = event => cancelCarouselGesture(event);
    window.addEventListener("pointerup", handlePointerEnd, true);
    window.addEventListener("pointercancel", handlePointerCancel, true);
    return () => {
      window.removeEventListener("pointerup", handlePointerEnd, true);
      window.removeEventListener("pointercancel", handlePointerCancel, true);
    };
  }, []);
  const openDetails = cabin => {
    setSelected(cabin);
    setBookingOpen(false);
    setBookingError("");
    setBookingSuccess("");
  };
  const openBooking = cabin => {
    openDetails(cabin);
    setBookingOpen(true);
    setBookingForm({ ...emptyBookingForm, guests: "1" });
  };
  const closeDetails = () => {
    setSelected(null);
    setBookingOpen(false);
  };
  const submitBooking = async event => {
    event.preventDefault();
    if (!selected) return;
    setBookingSaving(true);
    setBookingError("");
    setBookingSuccess("");
    try {
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cabinId: selected._id,
          ...bookingForm,
          nights: Number(bookingForm.nights),
          guests: Number(bookingForm.guests)
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Не удалось отправить заявку");
      setBookingSuccess(`${data.message} Номер заявки: ${data.bookingId}`);
    } catch (error) {
      setBookingError(error.message || "Не удалось отправить заявку");
    } finally {
      setBookingSaving(false);
    }
  };

  return <>
    <header className="topbar"><a className="brand" href="#top"><span className="brand-ball"><i /></span><span>POKEBALL<span className="brand-light"> STAY</span></span></a><nav><a href="#stays">Домики</a><a href="#about">О проекте</a></nav><a className="admin-link" href="/admin">Вход администратора</a></header>

    <main id="top"><section className="hero"><div className="hero-copy"><span className="eyebrow">НЕОБЫЧНЫЙ ОТДЫХ НАЧИНАЕТСЯ ЗДЕСЬ</span><h1>Твой маленький<br/><em>мир приключений.</em></h1><p>Уютные домики в форме покеболов — место, где обычные выходные превращаются в маленькое путешествие.</p><a className="btn btn-red" href="#stays">Выбрать домик <span>↗</span></a><div className="hero-note"><span className="mini-ball">◉</span> Уникальный формат отдыха на природе</div></div><div className="hero-art"><div className="scene-glow"/><Suspense fallback={<div className="hero-scene hero-scene-loading" aria-hidden="true" />}><PokeballScene /></Suspense><div className="art-label label-one">STAY DIFFERENT</div><div className="art-label label-two">01 / 05</div></div><div className="hero-bottom"><span>01 — ВЫБЕРИ СВОЁ МЕСТО</span><span>АСТАНА · КАЗАХСТАН</span></div></section>

    <section className="intro" id="about"><span className="eyebrow">POKEBALL STAY EXPERIENCE</span><h2>Не просто домик.<br/><span>Новый способ отдыхать.</span></h2><p>Выбирай атмосферу, зови близких и отправляйся туда, где можно замедлиться, сменить обстановку и перезагрузиться.</p></section>

    <section className="stays-section" id="stays"><div className="section-head"><div><span className="eyebrow">КОЛЛЕКЦИЯ ПРОЖИВАНИЯ</span><h2>Найди свой <em>покебол.</em></h2></div><div className="search-wrap"><span>⌕</span><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Поиск домика" /></div></div>
      {loading ? (
        <div className="state-message">Загружаем домики…</div>
      ) : error ? (
        <div className="state-message error-state">{error}<button className="btn btn-outline" onClick={loadCabins}>Повторить</button></div>
      ) : visibleCabins.length === 0 ? (
        <div className="state-message">Пока домиков нет. Администратор может добавить первый вариант через панель управления.</div>
      ) : (
        <>
          <div
            className="cabin-marquee"
            ref={carouselViewportRef}
            onPointerDown={startCarouselGesture}
            onPointerMove={moveCarouselGesture}
            onClickCapture={suppressCarouselClick}
          >
            <div
              className={`cabin-track${carouselPosition || mobileCarousel ? " manual-position" : ""}${carouselDragging ? " is-dragging" : ""}`}
              ref={carouselTrackRef}
              style={{
                "--carousel-travel": `${-carouselMaxOffset}px`,
                ...(carouselPosition || mobileCarousel || carouselDragOffset
                  ? { transform: `translateX(${-(carouselPosition / 100) * carouselMaxOffset + carouselDragOffset}px)` }
                  : {})
              }}
            >
              {visibleCabins.map((c, i) => (
                <article className="cabin-card" key={c._id || c.name} onPointerMove={tiltCard} onPointerLeave={resetCardTilt}>
                  <button className="card-image" onClick={() => openDetails(c)} aria-label={`Подробнее: ${c.name}`}>
                    <img src={cabinImage(c)} alt={c.name} onError={e => { e.currentTarget.style.display = "none"; }} />
                    <span className="card-number">0{i + 1}</span>
                  </button>
                  <div className="card-info">
                    <div><h3>{c.name}</h3><p>⌖ {c.location}</p><p className="card-description">{c.description}</p></div>
                    <span className="capacity">♙ {c.capacity}</span>
                  </div>
                  <div className="card-bottom">
                    <strong>{money(c.price)} <small>/ ночь</small></strong>
                    <button className="btn-card-booking" onClick={() => openBooking(c)}>Забронировать</button>
                    <button onClick={() => openDetails(c)} className="round-arrow" aria-label={`Подробнее: ${c.name}`}>↗</button>
                  </div>
                </article>
              ))}
            </div>
          </div>
          <div className="carousel-arrows">
            <button className="carousel-arrow" onClick={() => moveCarousel(-1)} disabled={carouselPosition === 0 || !carouselMaxOffset} aria-label="Назад">←</button>
            <button className="carousel-arrow" onClick={() => moveCarousel(1)} disabled={carouselPosition >= 100 || !carouselMaxOffset} aria-label="Вперёд">→</button>
          </div>
        </>
      )}
    </section>
    <section className="quote-section"><span className="eyebrow">YOUR NEXT ESCAPE</span><p>«Иногда для большого приключения<br/>нужно просто открыть маленькую дверь».</p><a href="#stays">Найти свой домик ↗</a></section>
    </main>
    <footer><a className="brand" href="#top"><span className="brand-ball"><i /></span><span>POKEBALL<span className="brand-light"> STAY</span></span></a><span>© 2026 Pokeball Stay. Учебный проект.</span><a href="#top">Наверх ↑</a></footer>
    {selected && (
      <div className="modal-backdrop" onClick={closeDetails}>
        <div className="detail-modal" onClick={event => event.stopPropagation()}>
          <button className="modal-close" onClick={closeDetails} aria-label="Закрыть">×</button>
          {!bookingOpen ? (
            <>
              <img className="detail-image" src={cabinImage(selected)} alt={selected.name} />
              <span className="eyebrow">POKEBALL STAY</span>
              <h2>{selected.name}</h2>
              <p className="detail-location">⌖ {selected.location} · до {selected.capacity} гостей</p>
              <p>{selected.description || "Уютное место для отдыха и новых впечатлений."}</p>
              {selected.features?.length > 0 && <div className="features">{selected.features.map(feature => <span key={feature}>{feature}</span>)}</div>}
              <div className="detail-rental"><span>Аренда за ночь</span><strong className="detail-price">{money(selected.price)}</strong></div>
              <button className="btn btn-red booking-open" onClick={() => openBooking(selected)}>Забронировать</button>
            </>
          ) : (
            <>
              <span className="eyebrow">ЗАЯВКА НА ПРОЖИВАНИЕ</span>
              <h2>Бронирование</h2>
              <p className="detail-location">{selected.name} · {money(selected.price)} за ночь</p>
              {bookingSuccess ? (
                <>
                  <p className="booking-success" role="status">{bookingSuccess}</p>
                  <button className="booking-back" onClick={() => setBookingOpen(false)}>Вернуться к домику</button>
                </>
              ) : (
                <form className="booking-form" onSubmit={submitBooking}>
                  <label>Ваше имя
                    <input value={bookingForm.guestName} onChange={event => setBookingForm({ ...bookingForm, guestName: event.target.value })} maxLength="100" autoComplete="name" required />
                  </label>
                  <div className="booking-fields">
                    <label>Телефон
                      <input type="tel" value={bookingForm.phone} onChange={event => setBookingForm({ ...bookingForm, phone: event.target.value })} maxLength="30" autoComplete="tel" required />
                    </label>
                    <label>Email (необязательно)
                      <input type="email" value={bookingForm.email} onChange={event => setBookingForm({ ...bookingForm, email: event.target.value })} maxLength="254" autoComplete="email" />
                    </label>
                  </div>
                  <div className="booking-fields">
                    <label>Дата заезда
                      <input type="date" min={dateInputValue()} value={bookingForm.checkIn} onChange={event => setBookingForm({ ...bookingForm, checkIn: event.target.value })} required />
                    </label>
                    <label>Количество ночей
                      <input type="number" min="1" max="30" value={bookingForm.nights} onChange={event => setBookingForm({ ...bookingForm, nights: event.target.value })} required />
                    </label>
                  </div>
                  <label>Количество гостей
                    <input type="number" min="1" max={selected.capacity} value={bookingForm.guests} onChange={event => setBookingForm({ ...bookingForm, guests: event.target.value })} required />
                  </label>
                  <div className="booking-total"><span>Итого за {bookingForm.nights || 0} ноч.</span><strong>{money(selected.price * Number(bookingForm.nights || 0))}</strong></div>
                  {bookingError && <p className="booking-error" role="alert">{bookingError}</p>}
                  <div className="booking-actions">
                    <button className="btn btn-red" disabled={bookingSaving}>{bookingSaving ? "Отправляем…" : "Отправить заявку"}</button>
                    <button type="button" className="booking-back" onClick={() => setBookingOpen(false)}>Назад к домику</button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    )}
  </>;
}
