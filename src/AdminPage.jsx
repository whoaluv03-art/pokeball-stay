import { useEffect, useState } from "react";
import "./admin.css";

const TOKEN_KEY = "pokeball_token";
const emptyCabin = { name: "", location: "", price: "", capacity: "2", image: "", description: "", features: "" };
const sections = [
  { id: "overview", label: "Обзор", icon: "◫" },
  { id: "cabins", label: "Домики", icon: "⌂" },
  { id: "bookings", label: "Бронирования", icon: "▣" },
  { id: "statistics", label: "Статистика", icon: "↗" }
];
const statuses = {
  pending: "Новая",
  confirmed: "Подтверждена",
  cancelled: "Отменена"
};
const money = value => new Intl.NumberFormat("ru-RU").format(Number(value || 0)) + " ₸";

async function requestJson(path, token, options = {}) {
  let response;
  try {
    response = await fetch(path, {
      ...options,
      headers: {
        ...(options.headers || {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      }
    });
  } catch {
    throw new Error("Не удалось связаться с сервером");
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("Сервер вернул некорректный ответ");
  }
  if (!response.ok) {
    const error = new Error(data.message || "Не удалось выполнить запрос");
    error.status = response.status;
    throw error;
  }
  return data;
}

function dateLabel(value) {
  if (!value) return "—";
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", year: "numeric" })
    .format(new Date(year, month - 1, day));
}

function StatCard({ label, value, note, icon }) {
  return (
    <article className="admin-stat-card">
      <span className="admin-stat-icon" aria-hidden="true">{icon}</span>
      <span className="admin-stat-label">{label}</span>
      <strong>{value}</strong>
      <small>{note}</small>
    </article>
  );
}

export default function AdminPage() {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || "");
  const [adminEmail, setAdminEmail] = useState("");
  const [authLoading, setAuthLoading] = useState(true);
  const [email, setEmail] = useState("admin@pokeballstay.kz");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [section, setSection] = useState("overview");
  const [cabins, setCabins] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [stats, setStats] = useState(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState("");
  const [notice, setNotice] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editingCabin, setEditingCabin] = useState(null);
  const [cabinForm, setCabinForm] = useState(emptyCabin);
  const [savingCabin, setSavingCabin] = useState(false);
  const [savingBooking, setSavingBooking] = useState("");

  const clearSession = message => {
    localStorage.removeItem(TOKEN_KEY);
    setToken("");
    setAdminEmail("");
    if (message) setLoginError(message);
  };

  const authorizedRequest = async (path, options = {}) => {
    try {
      return await requestJson(path, token, options);
    } catch (error) {
      if (error.status === 401) clearSession("Сессия истекла. Войдите снова.");
      throw error;
    }
  };

  useEffect(() => {
    let active = true;
    if (!token) {
      setAuthLoading(false);
      return () => { active = false; };
    }

    setAuthLoading(true);
    requestJson("/api/admin/session", token)
      .then(admin => {
        if (active) {
          setAdminEmail(admin.email);
          setLoginError("");
        }
      })
      .catch(error => {
        if (active) clearSession(error.status === 401 ? "Сессия истекла. Войдите снова." : error.message);
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });

    return () => { active = false; };
  }, [token]);

  const loadAdminData = async () => {
    setDataLoading(true);
    setDataError("");
    try {
      const [cabinData, bookingData, statsData] = await Promise.all([
        authorizedRequest("/api/admin/cabins"),
        authorizedRequest("/api/admin/bookings"),
        authorizedRequest("/api/admin/stats")
      ]);
      setCabins(cabinData);
      setBookings(bookingData);
      setStats(statsData);
    } catch (error) {
      setDataError(error.message || "Не удалось загрузить данные");
    } finally {
      setDataLoading(false);
    }
  };

  useEffect(() => {
    if (token && adminEmail) loadAdminData();
  }, [token, adminEmail]);

  const login = async event => {
    event.preventDefault();
    setLoginError("");
    try {
      const data = await requestJson("/api/auth/login", "", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
      });
      localStorage.setItem(TOKEN_KEY, data.token);
      setPassword("");
      setToken(data.token);
    } catch (error) {
      setLoginError(error.message || "Не удалось войти");
    }
  };

  const logout = () => {
    clearSession("");
    setPassword("");
    setCabins([]);
    setBookings([]);
    setStats(null);
  };

  const openNewCabin = () => {
    setEditingCabin(null);
    setCabinForm(emptyCabin);
    setFormOpen(true);
    setNotice("");
  };

  const openCabinEdit = cabin => {
    setEditingCabin(cabin._id);
    setCabinForm({
      name: cabin.name || "",
      location: cabin.location || "",
      price: String(cabin.price ?? ""),
      capacity: String(cabin.capacity ?? 2),
      image: cabin.image || "",
      description: cabin.description || "",
      features: (cabin.features || []).join(", ")
    });
    setFormOpen(true);
    setNotice("");
  };

  const saveCabin = async event => {
    event.preventDefault();
    setSavingCabin(true);
    setDataError("");
    setNotice("");
    const payload = {
      ...cabinForm,
      price: Number(cabinForm.price),
      capacity: Number(cabinForm.capacity),
      features: cabinForm.features.split(",").map(feature => feature.trim()).filter(Boolean)
    };
    try {
      await authorizedRequest(editingCabin ? `/api/cabins/${editingCabin}` : "/api/cabins", {
        method: editingCabin ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      setNotice(editingCabin ? "Изменения домика сохранены." : "Новый домик добавлен.");
      setFormOpen(false);
      setEditingCabin(null);
      setCabinForm(emptyCabin);
      await loadAdminData();
    } catch (error) {
      setDataError(error.message || "Не удалось сохранить домик");
    } finally {
      setSavingCabin(false);
    }
  };

  const deleteCabin = async cabin => {
    if (!window.confirm(`Удалить домик «${cabin.name}»?`)) return;
    setDataError("");
    setNotice("");
    try {
      await authorizedRequest(`/api/cabins/${cabin._id}`, { method: "DELETE" });
      setNotice("Домик удалён.");
      if (editingCabin === cabin._id) {
        setEditingCabin(null);
        setFormOpen(false);
        setCabinForm(emptyCabin);
      }
      await loadAdminData();
    } catch (error) {
      setDataError(error.message || "Не удалось удалить домик");
    }
  };

  const changeBookingStatus = async (booking, status) => {
    setSavingBooking(booking._id);
    setDataError("");
    setNotice("");
    try {
      await authorizedRequest(`/api/admin/bookings/${booking._id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status })
      });
      setNotice("Статус бронирования обновлён.");
      await loadAdminData();
    } catch (error) {
      setDataError(error.message || "Не удалось изменить статус");
    } finally {
      setSavingBooking("");
    }
  };

  const deleteBooking = async booking => {
    if (!window.confirm(`Удалить заявку ${booking.guestName}?`)) return;
    setDataError("");
    setNotice("");
    try {
      await authorizedRequest(`/api/admin/bookings/${booking._id}`, { method: "DELETE" });
      setNotice("Заявка удалена.");
      await loadAdminData();
    } catch (error) {
      setDataError(error.message || "Не удалось удалить заявку");
    }
  };

  if (authLoading) {
    return <main className="admin-auth-loading" aria-live="polite">Проверяем доступ…</main>;
  }

  if (!token || !adminEmail) {
    return (
      <main className="admin-login-page">
        <a className="admin-back-link" href="/">← На главную</a>
        <form className="admin-login-card" onSubmit={login}>
          <a className="brand" href="/"><span className="brand-ball"><i /></span><span>POKEBALL<span className="brand-light"> STAY</span></span></a>
          <span className="admin-eyebrow">ЗАЩИЩЁННЫЙ РАЗДЕЛ</span>
          <h1>Вход администратора</h1>
          <p>Войдите с существующей учётной записью администратора.</p>
          <label>Email
            <input type="email" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} required />
          </label>
          <label>Пароль
            <input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required />
          </label>
          {loginError && <p className="admin-error" role="alert">{loginError}</p>}
          <button className="admin-primary-button" type="submit">Войти в панель <span>→</span></button>
        </form>
      </main>
    );
  }

  const currentSection = sections.find(item => item.id === section);

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <a className="brand" href="/"><span className="brand-ball"><i /></span><span>POKEBALL<span className="brand-light"> STAY</span></span></a>
        <div className="admin-sidebar-caption">РАБОЧЕЕ ПРОСТРАНСТВО</div>
        <nav className="admin-nav" aria-label="Разделы панели">
          {sections.map(item => (
            <button key={item.id} className={section === item.id ? "is-active" : ""} onClick={() => setSection(item.id)}>
              <span className="admin-nav-icon" aria-hidden="true">{item.icon}</span>{item.label}
              {item.id === "bookings" && stats?.newBookings > 0 && <span className="admin-nav-count">{stats.newBookings}</span>}
            </button>
          ))}
        </nav>
        <a className="admin-sidebar-home" href="/">← Вернуться на сайт</a>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div><span className="admin-eyebrow">POKEBALL STAY / ADMIN</span><h1>{currentSection?.label || "Панель"}</h1></div>
          <div className="admin-user">
            <span className="admin-avatar">{adminEmail.slice(0, 1).toUpperCase()}</span>
            <span>{adminEmail}</span>
            <button onClick={logout}>Выйти</button>
          </div>
        </header>

        <div className="admin-content">
          {(dataError || notice) && <div className={`admin-flash ${dataError ? "is-error" : "is-success"}`} role={dataError ? "alert" : "status"}>{dataError || notice}</div>}
          {dataLoading && <div className="admin-loading" aria-live="polite">Обновляем данные из базы…</div>}
          {!stats && !dataLoading && !dataError && <div className="admin-empty">Данные пока не загружены.</div>}

          {section === "overview" && stats && (
            <>
              <div className="admin-welcome"><div><span>РАБОЧИЙ ОБЗОР</span><h2>Здравствуйте, администратор</h2><p>Здесь собраны актуальные данные Pokéball Stay из MongoDB.</p></div><button className="admin-secondary-button" onClick={loadAdminData}>Обновить данные ↻</button></div>
              <div className="admin-stat-grid">
                <StatCard label="Всего домиков" value={stats.totalCabins} note="Записи в каталоге" icon="⌂" />
                <StatCard label="Бронирования" value={stats.totalBookings} note="Все заявки клиентов" icon="▣" />
                <StatCard label="Новые заявки" value={stats.newBookings} note="Ожидают подтверждения" icon="✳" />
                <StatCard label="Подтверждённая сумма" value={money(stats.confirmedRevenue)} note="По подтверждённым заявкам" icon="₸" />
              </div>
              <section className="admin-panel-card">
                <div className="admin-panel-heading"><div><span className="admin-eyebrow">ПОСЛЕДНИЕ ЗАЯВКИ</span><h2>Бронирования</h2></div><button className="admin-text-button" onClick={() => setSection("bookings")}>Все заявки →</button></div>
                <BookingsTable bookings={bookings.slice(0, 5)} onStatusChange={changeBookingStatus} onDelete={deleteBooking} savingBooking={savingBooking} compact />
                {!bookings.length && !dataLoading && <p className="admin-empty">Заявок пока нет.</p>}
              </section>
            </>
          )}

          {section === "cabins" && (
            <section className="admin-panel-card">
              <div className="admin-panel-heading"><div><span className="admin-eyebrow">КАТАЛОГ</span><h2>Управление домиками <small>{cabins.length}</small></h2></div><button className="admin-primary-button admin-small-button" onClick={openNewCabin}>＋ Добавить домик</button></div>
              {formOpen && (
                <form className="admin-cabin-form" onSubmit={saveCabin}>
                  <div className="admin-panel-heading"><h3>{editingCabin ? "Редактирование домика" : "Новый домик"}</h3><button type="button" className="admin-close-button" onClick={() => setFormOpen(false)} aria-label="Закрыть форму">×</button></div>
                  <div className="admin-form-grid">
                    <label>Название<input value={cabinForm.name} onChange={event => setCabinForm({ ...cabinForm, name: event.target.value })} maxLength="100" required /></label>
                    <label>Местоположение<input value={cabinForm.location} onChange={event => setCabinForm({ ...cabinForm, location: event.target.value })} maxLength="150" required /></label>
                    <label>Цена за ночь (₸)<input type="number" min="0" step="1" value={cabinForm.price} onChange={event => setCabinForm({ ...cabinForm, price: event.target.value })} required /></label>
                    <label>Вместимость гостей<input type="number" min="1" max="100" step="1" value={cabinForm.capacity} onChange={event => setCabinForm({ ...cabinForm, capacity: event.target.value })} required /></label>
                    <label className="admin-form-wide">Фото — URL или путь<input type="text" value={cabinForm.image} onChange={event => setCabinForm({ ...cabinForm, image: event.target.value })} placeholder="/images/cabin-forest.jpg или https://..." /></label>
                    <label className="admin-form-wide">Особенности, через запятую<input value={cabinForm.features} onChange={event => setCabinForm({ ...cabinForm, features: event.target.value })} placeholder="Терраса, панорамный вид, Wi-Fi" /></label>
                    <label className="admin-form-wide">Описание<textarea rows="4" maxLength="3000" value={cabinForm.description} onChange={event => setCabinForm({ ...cabinForm, description: event.target.value })} /></label>
                  </div>
                  {cabinForm.image && <img className="admin-image-preview" src={cabinForm.image} alt="Предпросмотр фотографии домика" onError={event => { event.currentTarget.style.visibility = "hidden"; }} onLoad={event => { event.currentTarget.style.visibility = "visible"; }} />}
                  <div className="admin-form-actions"><button className="admin-primary-button" disabled={savingCabin}>{savingCabin ? "Сохраняем…" : editingCabin ? "Сохранить изменения" : "Добавить домик"}</button><button type="button" className="admin-secondary-button" onClick={() => setFormOpen(false)}>Отмена</button></div>
                </form>
              )}
              <CabinsTable cabins={cabins} onEdit={openCabinEdit} onDelete={deleteCabin} />
              {!cabins.length && !dataLoading && <p className="admin-empty">В MongoDB пока нет домиков.</p>}
            </section>
          )}

          {section === "bookings" && (
            <section className="admin-panel-card">
              <div className="admin-panel-heading"><div><span className="admin-eyebrow">ЗАЯВКИ КЛИЕНТОВ</span><h2>Бронирования <small>{bookings.length}</small></h2></div><button className="admin-secondary-button" onClick={loadAdminData}>Обновить ↻</button></div>
              <BookingsTable bookings={bookings} onStatusChange={changeBookingStatus} onDelete={deleteBooking} savingBooking={savingBooking} />
              {!bookings.length && !dataLoading && <p className="admin-empty">Заявок пока нет.</p>}
            </section>
          )}

          {section === "statistics" && stats && (
            <>
              <div className="admin-welcome"><div><span>ПОКАЗАТЕЛИ ПРОЕКТА</span><h2>Статистика</h2><p>Значения рассчитываются по текущим записям MongoDB.</p></div><button className="admin-secondary-button" onClick={loadAdminData}>Обновить данные ↻</button></div>
              <div className="admin-stat-grid">
                <StatCard label="Всего домиков" value={stats.totalCabins} note="Все домики в базе" icon="⌂" />
                <StatCard label="Всего бронирований" value={stats.totalBookings} note="Заявки за всё время" icon="▣" />
                <StatCard label="Новые заявки" value={stats.newBookings} note="Статус «Новая»" icon="✳" />
                <StatCard label="Подтверждённая сумма" value={money(stats.confirmedRevenue)} note="Сумма totalPrice подтверждённых заявок" icon="₸" />
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

function CabinsTable({ cabins, onEdit, onDelete }) {
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead><tr><th>Домик</th><th>Цена / ночь</th><th>Вместимость</th><th>Особенности</th><th>Действия</th></tr></thead>
        <tbody>
          {cabins.map(cabin => (
            <tr key={cabin._id}>
              <td><div className="admin-cabin-cell"><img src={cabin.image || "/images/cabin-forest.jpg"} alt="" /><span><strong>{cabin.name}</strong><small>{cabin.location}</small></span></div></td>
              <td>{money(cabin.price)}</td><td>{cabin.capacity} гост.</td>
              <td>{(cabin.features || []).slice(0, 3).join(", ") || "—"}</td>
              <td><div className="admin-row-actions"><button onClick={() => onEdit(cabin)}>Изменить</button><button className="is-danger" onClick={() => onDelete(cabin)}>Удалить</button></div></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BookingsTable({ bookings, onStatusChange, onDelete, savingBooking, compact = false }) {
  return (
    <div className="admin-table-wrap">
      <table className="admin-table admin-bookings-table">
        <thead><tr><th>Клиент</th><th>Домик</th><th>Заезд / выезд</th><th>Гости</th><th>Сумма</th><th>Статус</th>{!compact && <th>Действия</th>}</tr></thead>
        <tbody>
          {bookings.map(booking => (
            <tr key={booking._id}>
              <td><span className="admin-booking-guest"><strong>{booking.guestName}</strong><small>{booking.phone}{booking.email ? ` · ${booking.email}` : ""}</small></span></td>
              <td>{booking.cabinName}</td>
              <td><span className="admin-date-range">{dateLabel(booking.checkInDate)}<small>до {dateLabel(booking.checkOutDate)}</small></span></td>
              <td>{booking.guests} гост. · {booking.nights} ноч.</td>
              <td>{money(booking.totalPrice)}</td>
              <td><select className={`admin-status-select status-${booking.status}`} value={booking.status} disabled={savingBooking === booking._id} onChange={event => onStatusChange(booking, event.target.value)} aria-label={`Статус бронирования ${booking.guestName}`}>{Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></td>
              {!compact && <td><button className="admin-delete-button" onClick={() => onDelete(booking)}>Удалить</button></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
