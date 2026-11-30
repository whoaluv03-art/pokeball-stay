require("dotenv").config();
require("node:dns").setServers(["1.1.1.1"]);
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const path = require("path");
const Cabin = require("./src/models/Cabin");
const Admin = require("./src/models/Admin");
const Booking = require("./src/models/Booking");
const SeedState = require("./src/models/SeedState");

const demoCabins = [
  { name: "Poké Forest", location: "Лесная зона", price: 45000, capacity: 2, image: "/images/cabin-forest.jpg", description: "Тихий домик среди деревьев для спокойного отдыха вдвоём.", features: ["Лес", "Терраса", "Для двоих"] },
  { name: "Poké Lake", location: "У озера", price: 58000, capacity: 4, image: "/images/cabin-lake.jpg", description: "Уютный домик у озера с видом на горы и воду.", features: ["Озеро", "Панорамный вид", "Камин"] },
  { name: "Poké Mountain", location: "Горная местность", price: 65000, capacity: 3, image: "/images/cabin-mountain.jpg", description: "Горный домик среди высоких вершин и альпийских лугов.", features: ["Горы", "Уютный интерьер", "Wi-Fi"] },
  { name: "Poké Snow", location: "Снежная поляна", price: 52000, capacity: 2, image: "/images/cabin-winter.jpg", description: "Тёплый покебол-домик для отдыха среди зимнего леса.", features: ["Зимний лес", "Камин", "Для двоих"] },
  { name: "Poké Night", location: "Ночной лес", price: 49000, capacity: 2, image: "/images/cabin-night.jpg", description: "Уединённый домик с мягким светом для тихих вечеров.", features: ["Лес", "Подсветка", "Терраса"] },
  { name: "Poké Meadow", location: "Цветочная поляна", price: 47000, capacity: 3, image: "/images/cabin-meadow.jpg", description: "Светлый домик на лугу для отдыха на свежем воздухе.", features: ["Луг", "Панорамные окна", "Терраса"] }
];

const app = express();
app.use(cors());
app.use(express.json());

async function auth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: "Требуется авторизация" });

  let claims;
  try {
    claims = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ message: "Недействительный токен" });
  }
  if (!claims || typeof claims !== "object" || claims.role !== "admin" || !mongoose.isValidObjectId(claims.id)) {
    return res.status(403).json({ message: "Недостаточно прав" });
  }

  try {
    const admin = await Admin.findById(claims.id).select("_id email");
    if (!admin) return res.status(401).json({ message: "Учётная запись администратора не найдена" });
    req.admin = { id: String(admin._id), email: admin.email, role: "admin" };
    next();
  } catch (error) {
    console.error("Не удалось проверить администратора:", error);
    res.status(500).json({ message: "Не удалось проверить права доступа" });
  }
}

function validateCabinPayload(input) {
  const data = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  if (data.image != null && typeof data.image !== "string") return { error: "Ссылка на фотографию должна быть текстом" };
  if (data.description != null && typeof data.description !== "string") return { error: "Описание должно быть текстом" };
  if (data.features != null && !Array.isArray(data.features) && typeof data.features !== "string") return { error: "Особенности должны быть списком или строкой" };
  if (Array.isArray(data.features) && data.features.some(feature => typeof feature !== "string")) return { error: "Каждая особенность должна быть текстом" };
  if (data.price == null || data.price === "") return { error: "Укажите цену" };
  if (data.capacity == null || data.capacity === "") return { error: "Укажите вместимость" };
  const name = typeof data.name === "string" ? data.name.trim() : "";
  const location = typeof data.location === "string" ? data.location.trim() : "";
  const description = typeof data.description === "string" ? data.description.trim() : "";
  const image = typeof data.image === "string" ? data.image.trim() : "";
  const price = Number(data.price);
  const capacity = Number(data.capacity);
  const features = Array.isArray(data.features)
    ? data.features.map(feature => feature.trim()).filter(Boolean)
    : typeof data.features === "string"
      ? data.features.split(",").map(feature => feature.trim()).filter(Boolean)
      : [];

  if (!name || name.length > 100) return { error: "Название обязательно и должно быть не длиннее 100 символов" };
  if (!location || location.length > 150) return { error: "Укажите местоположение (до 150 символов)" };
  if (!Number.isFinite(price) || price < 0) return { error: "Цена должна быть неотрицательным числом" };
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100) return { error: "Вместимость должна быть целым числом от 1 до 100" };
  if (description.length > 3000) return { error: "Описание не должно превышать 3000 символов" };
  if (image.length > 2048) return { error: "Ссылка на фотографию слишком длинная" };
  if (features.length > 20 || features.some(feature => feature.length > 80)) return { error: "Можно указать до 20 особенностей длиной не более 80 символов" };

  return { value: { name, location, price, capacity, description, image, features } };
}

function formatLocalDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addNights(dateText, nights) {
  const [year, month, day] = dateText.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + nights));
  return date.toISOString().slice(0, 10);
}

app.get("/api/cabins", async (req, res) => {
  try {
    const storedCabins = await Cabin.find({ name: { $in: demoCabins.map(cabin => cabin.name) } }).lean();
    const cabinsByName = new Map(storedCabins.map(cabin => [cabin.name, cabin]));
    const cabins = demoCabins.map(cabin => cabinsByName.get(cabin.name)).filter(Boolean);
    res.json(cabins);
  } catch { res.status(500).json({ message: "Не удалось загрузить домики" }); }
});

app.get("/api/cabins/:id", async (req, res) => {
  try {
    const cabin = await Cabin.findById(req.params.id);
    if (!cabin) return res.status(404).json({ message: "Домик не найден" });
    res.json(cabin);
  } catch { res.status(400).json({ message: "Некорректный идентификатор" }); }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const admin = await Admin.findOne({ email });
    if (!admin || !(await bcrypt.compare(password, admin.passwordHash))) {
      return res.status(401).json({ message: "Неверный логин или пароль" });
    }
    const token = jwt.sign({ id: admin._id, role: "admin" }, process.env.JWT_SECRET, { expiresIn: "8h" });
    res.json({ token, email: admin.email });
  } catch (err) {
    console.error("Ошибка входа:", err);
    res.status(500).json({ message: "Ошибка сервера при входе" });
  }
});

app.get("/api/admin/session", auth, (req, res) => {
  res.json({ id: req.admin.id, email: req.admin.email });
});

app.get("/api/admin/cabins", auth, async (req, res) => {
  try {
    const cabins = await Cabin.find().sort({ createdAt: -1 });
    res.json(cabins);
  } catch (error) {
    console.error("Не удалось загрузить домики для панели:", error);
    res.status(500).json({ message: "Не удалось загрузить домики" });
  }
});

app.get("/api/admin/bookings", auth, async (req, res) => {
  try {
    const bookings = await Booking.find().sort({ createdAt: -1 }).lean();
    res.json(bookings.map(booking => {
      const checkInDate = booking.checkInDate || formatLocalDate(new Date(booking.checkIn));
      return {
        ...booking,
        checkInDate,
        checkOutDate: addNights(checkInDate, booking.nights)
      };
    }));
  } catch (error) {
    console.error("Не удалось загрузить бронирования:", error);
    res.status(500).json({ message: "Не удалось загрузить бронирования" });
  }
});

app.patch("/api/admin/bookings/:id/status", auth, async (req, res) => {
  const { status } = req.body || {};
  if (!["pending", "confirmed", "cancelled"].includes(status)) {
    return res.status(400).json({ message: "Недопустимый статус бронирования" });
  }
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: "Некорректный идентификатор бронирования" });
  }
  try {
    const booking = await Booking.findByIdAndUpdate(req.params.id, { status }, { new: true, runValidators: true });
    if (!booking) return res.status(404).json({ message: "Бронирование не найдено" });
    res.json(booking);
  } catch (error) {
    console.error("Не удалось изменить статус бронирования:", error);
    res.status(500).json({ message: "Не удалось изменить статус бронирования" });
  }
});

app.delete("/api/admin/bookings/:id", auth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: "Некорректный идентификатор бронирования" });
  }
  try {
    const booking = await Booking.findByIdAndDelete(req.params.id);
    if (!booking) return res.status(404).json({ message: "Бронирование не найдено" });
    res.json({ message: "Бронирование удалено" });
  } catch (error) {
    console.error("Не удалось удалить бронирование:", error);
    res.status(500).json({ message: "Не удалось удалить бронирование" });
  }
});

app.get("/api/admin/stats", auth, async (req, res) => {
  try {
    const [totalCabins, totalBookings, newBookings, confirmedRevenue] = await Promise.all([
      Cabin.countDocuments(),
      Booking.countDocuments(),
      Booking.countDocuments({ status: "pending" }),
      Booking.aggregate([
        { $match: { status: "confirmed" } },
        { $group: { _id: null, total: { $sum: "$totalPrice" } } }
      ])
    ]);
    res.json({
      totalCabins,
      totalBookings,
      newBookings,
      confirmedRevenue: confirmedRevenue[0]?.total || 0
    });
  } catch (error) {
    console.error("Не удалось рассчитать статистику:", error);
    res.status(500).json({ message: "Не удалось загрузить статистику" });
  }
});

app.post("/api/bookings", async (req, res) => {
  const input = req.body && typeof req.body === "object" ? req.body : {};
  const cabinId = input.cabinId;
  const guestName = typeof input.guestName === "string" ? input.guestName.trim() : "";
  const phone = typeof input.phone === "string" ? input.phone.trim() : "";
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const checkInText = typeof input.checkIn === "string" ? input.checkIn.trim() : "";
  const nights = Number(input.nights);
  const guests = Number(input.guests);
  const dateParts = /^\d{4}-\d{2}-\d{2}$/.test(checkInText) ? checkInText.split("-").map(Number) : [];
  const [year, month, day] = dateParts;
  const checkIn = year ? new Date(year, month - 1, day) : null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (!mongoose.isValidObjectId(cabinId)) {
    return res.status(400).json({ message: "Выберите корректный домик" });
  }
  if (!guestName || guestName.length > 100) {
    return res.status(400).json({ message: "Укажите имя (не более 100 символов)" });
  }
  if (phone.replace(/\D/g, "").length < 6 || phone.length > 30) {
    return res.status(400).json({ message: "Укажите корректный номер телефона" });
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ message: "Укажите корректный email" });
  }
  if (!checkIn || checkIn.getFullYear() !== year || checkIn.getMonth() !== month - 1 || checkIn.getDate() !== day || checkIn < today) {
    return res.status(400).json({ message: "Выберите корректную дату заезда" });
  }
  if (!Number.isInteger(nights) || nights < 1 || nights > 30) {
    return res.status(400).json({ message: "Количество ночей должно быть от 1 до 30" });
  }
  if (!Number.isInteger(guests) || guests < 1) {
    return res.status(400).json({ message: "Укажите количество гостей" });
  }

  try {
    const cabin = await Cabin.findById(cabinId);
    if (!cabin) return res.status(404).json({ message: "Домик не найден" });
    if (guests > cabin.capacity) {
      return res.status(400).json({ message: `Вместимость домика — до ${cabin.capacity} гостей` });
    }

    const booking = await Booking.create({
      cabin: cabin._id,
      cabinName: cabin.name,
      guestName,
      phone,
      email,
      checkIn,
      checkInDate: checkInText,
      nights,
      guests,
      pricePerNight: cabin.price,
      totalPrice: cabin.price * nights
    });
    res.status(201).json({
      message: "Заявка на бронирование отправлена. Мы свяжемся с вами для подтверждения.",
      bookingId: booking._id,
      totalPrice: booking.totalPrice
    });
  } catch (error) {
    console.error("Не удалось создать заявку на бронирование:", error);
    res.status(500).json({ message: "Не удалось сохранить заявку. Попробуйте ещё раз." });
  }
});

app.post("/api/cabins", auth, async (req, res) => {
  const result = validateCabinPayload(req.body);
  if (result.error) return res.status(400).json({ message: result.error });
  try {
    const cabin = await Cabin.create(result.value);
    res.status(201).json(cabin);
  } catch (error) {
    console.error("Не удалось создать домик:", error);
    res.status(400).json({ message: error.message || "Не удалось создать домик" });
  }
});

app.put("/api/cabins/:id", auth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: "Некорректный идентификатор домика" });
  }
  const result = validateCabinPayload(req.body);
  if (result.error) return res.status(400).json({ message: result.error });
  try {
    const cabin = await Cabin.findByIdAndUpdate(req.params.id, result.value, { new: true, runValidators: true });
    if (!cabin) return res.status(404).json({ message: "Домик не найден" });
    res.json(cabin);
  } catch (error) {
    console.error("Не удалось изменить домик:", error);
    res.status(400).json({ message: error.message || "Не удалось изменить домик" });
  }
});

app.delete("/api/cabins/:id", auth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: "Некорректный идентификатор домика" });
  }
  try {
    const cabin = await Cabin.findByIdAndDelete(req.params.id);
    if (!cabin) return res.status(404).json({ message: "Домик не найден" });
    res.json({ message: "Домик удалён" });
  } catch (error) {
    console.error("Не удалось удалить домик:", error);
    res.status(500).json({ message: "Не удалось удалить домик" });
  }
});

app.use(express.static(path.join(__dirname, "dist")));
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) return next();
  res.sendFile(path.join(__dirname, "dist", "index.html"));
});

async function start() {
  if (!process.env.MONGODB_URI || !process.env.JWT_SECRET) {
    console.error("Заполните MONGODB_URI и JWT_SECRET в .env");
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGODB_URI);
  const email = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (email && password) {
    const passwordHash = await bcrypt.hash(password, 12);
    await Admin.findOneAndUpdate(
      { email },
      { $set: { email, passwordHash } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    console.log(`Администратор готов: ${email}. Данные входа берутся из .env.`);
  } else {
    console.warn("ADMIN_EMAIL или ADMIN_PASSWORD не заданы: вход администратора отключён.");
  }

  if (!(await SeedState.exists({ _id: "canonical-cabins" }))) {
    const snowCabin = demoCabins.find(cabin => cabin.name === "Poké Snow");
    const oldWinterCabin = await Cabin.findOne({ name: "Poké Winter" });
    if (snowCabin && oldWinterCabin && !(await Cabin.exists({ name: snowCabin.name }))) {
      oldWinterCabin.name = snowCabin.name;
      oldWinterCabin.location = snowCabin.location;
      oldWinterCabin.price = snowCabin.price;
      oldWinterCabin.capacity = snowCabin.capacity;
      oldWinterCabin.image = oldWinterCabin.image || snowCabin.image;
      oldWinterCabin.description = snowCabin.description;
      oldWinterCabin.features = snowCabin.features;
      await oldWinterCabin.save();
    }

    for (const defaults of demoCabins) {
      const existing = await Cabin.findOne({ name: defaults.name });
      if (!existing) {
        await Cabin.create(defaults);
        console.log(`Добавлен домик: ${defaults.name}.`);
      } else if (!existing.image) {
        existing.image = defaults.image;
        await existing.save();
      }
    }
    await SeedState.create({ _id: "canonical-cabins" });
  }
  const port = process.env.PORT || 5000;
  app.listen(port, () => console.log(`Pokeball Stay запущен на порту ${port}`));
}
start().catch(err => { console.error(err); process.exit(1); });
