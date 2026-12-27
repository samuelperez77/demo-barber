import React, { useEffect, useMemo, useState } from "react";
import {
  collection,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  deleteDoc,
  doc,
  serverTimestamp,
} from "firebase/firestore";
import {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  User,
} from "firebase/auth";
import { db, auth } from "./firebase";

// =========================================================================
// 1. CONFIGURACIÓN CENTRAL DE LA DEMO (BARBERÍA)
// =========================================================================
const BUSINESS_CONFIG = {
  name: "Black Blade Barber",
  tagline: "Reserva tu corte o barba sin esperar turno.",
  whatsapp: "584244738500",
  locationLabel: "C.C. Trigaleña Plaza, Valencia, Carabobo",
  mapsUrl:
    "https://www.google.com/maps/search/?api=1&query=10.2099537,-67.9922179&hl=es",
  logoUrl: "/logo.png",
  primaryColor: "#d4af37",
  backgroundColor: "#0b0b0d",
  cardColor: "#151518",
  specialistLabel: "Barbero",
  serviceSingular: "servicio disponible",
  servicePlural: "servicios disponibles",
};

const TIME_SLOTS = [
  "09:00",
  "10:00",
  "11:00",
  "13:00",
  "14:00",
  "15:00",
  "16:00",
  "17:00",
  "18:00",
  "19:00",
];

type Service = {
  id: string;
  name: string;
  description?: string;
  price: number;
  duration: number;
};

type Barber = {
  id: string;
  name: string;
  specialty?: string;
};

type Appointment = {
  id: string;
  serviceId: string;
  serviceName: string;
  price: number;
  barberId: string;
  barberName: string;
  date: string;
  time: string;
  clientName: string;
  clientPhone: string;
  createdAt?: any;
};

export default function App() {
  const [activeTab, setActiveTab] = useState<"reservar" | "citas" | "admin">(
    "reservar"
  );

  // Datos de Firebase
  const [services, setServices] = useState<Service[]>([]);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);

  // Estado del formulario de reserva
  const [selectedService, setSelectedService] = useState<Service | null>(null);
  const [selectedBarber, setSelectedBarber] = useState<Barber | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const today = new Date();
    return today.toISOString().split("T")[0];
  });
  const [selectedTime, setSelectedTime] = useState<string>("");
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [bookingLoading, setBookingLoading] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState<Appointment | null>(null);

  // Estado de Auth (Propietario)
  const [user, setUser] = useState<User | null>(null);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");

  // Formularios del panel de propietario
  const [newServiceName, setNewServiceName] = useState("");
  const [newServiceDesc, setNewServiceDesc] = useState("");
  const [newServicePrice, setNewServicePrice] = useState("");
  const [newServiceDuration, setNewServiceDuration] = useState("45");

  const [newBarberName, setNewBarberName] = useState("");
  const [newBarberSpecialty, setNewBarberSpecialty] = useState("");

  // Suscripción a Firestore
  useEffect(() => {
    const unsubServices = onSnapshot(
      collection(db, "services"),
      (snap) => {
        setServices(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Service, "id">) }))
        );
      }
    );

    const unsubBarbers = onSnapshot(
      collection(db, "barbers"),
      (snap) => {
        setBarbers(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Barber, "id">) }))
        );
      }
    );

    const qAppts = query(
      collection(db, "appointments"),
      orderBy("date", "asc")
    );
    const unsubAppts = onSnapshot(qAppts, (snap) => {
      setAppointments(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Appointment, "id">),
        }))
      );
    });

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });

    return () => {
      unsubServices();
      unsubBarbers();
      unsubAppts();
      unsubAuth();
    };
  }, []);

  // Horarios ocupados para la fecha y barbero seleccionados
  const occupiedTimes = useMemo(() => {
    if (!selectedDate) return new Set<string>();
    return new Set(
      appointments
        .filter(
          (a) =>
            a.date === selectedDate &&
            (!selectedBarber || a.barberId === selectedBarber.id)
        )
        .map((a) => a.time)
    );
  }, [appointments, selectedDate, selectedBarber]);

  const serviceCountLabel =
    services.length === 1
      ? `1 ${BUSINESS_CONFIG.serviceSingular}`
      : `${services.length} ${BUSINESS_CONFIG.servicePlural}`;

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !selectedService ||
      !selectedDate ||
      !selectedTime ||
      !clientName.trim() ||
      !clientPhone.trim()
    ) {
      alert("Por favor completa todos los campos para agendar tu turno.");
      return;
    }

    setBookingLoading(true);
    try {
      const apptData = {
        serviceId: selectedService.id,
        serviceName: selectedService.name,
        price: selectedService.price,
        barberId: selectedBarber ? selectedBarber.id : "any",
        barberName: selectedBarber ? selectedBarber.name : "Cualquier barbero",
        date: selectedDate,
        time: selectedTime,
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim(),
        createdAt: serverTimestamp(),
      };

      const docRef = await addDoc(collection(db, "appointments"), apptData);
      const saved: Appointment = { id: docRef.id, ...apptData };
      setBookingSuccess(saved);

      // Abrir WhatsApp con el resumen de la cita
      const msg = encodeURIComponent(
        `¡Hola *${BUSINESS_CONFIG.name}*! Quiero confirmar mi cita:\n\n` +
          `✂️ *Servicio:* ${saved.serviceName} ($${saved.price})\n` +
          `💈 *${BUSINESS_CONFIG.specialistLabel}:* ${saved.barberName}\n` +
          `📅 *Fecha:* ${saved.date}\n` +
          `⏰ *Hora:* ${saved.time}\n` +
          `👤 *Cliente:* ${saved.clientName}\n` +
          `📱 *Teléfono:* ${saved.clientPhone}`
      );
      window.open(
        `https://wa.me/${BUSINESS_CONFIG.whatsapp}?text=${msg}`,
        "_blank"
      );

      // Limpiar selección
      setSelectedTime("");
      setClientName("");
      setClientPhone("");
    } catch (err) {
      console.error(err);
      alert("No se pudo guardar la cita. Revisa las reglas de Firestore.");
    } finally {
      setBookingLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    try {
      await signInWithEmailAndPassword(auth, loginEmail, loginPassword);
      setLoginEmail("");
      setLoginPassword("");
    } catch {
      setLoginError("Correo o contraseña incorrectos.");
    }
  };

  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newServiceName.trim() || !newServicePrice) return;
    await addDoc(collection(db, "services"), {
      name: newServiceName.trim(),
      description: newServiceDesc.trim(),
      price: Number(newServicePrice),
      duration: Number(newServiceDuration) || 45,
    });
    setNewServiceName("");
    setNewServiceDesc("");
    setNewServicePrice("");
  };

  const handleAddBarber = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBarberName.trim()) return;
    await addDoc(collection(db, "barbers"), {
      name: newBarberName.trim(),
      specialty: newBarberSpecialty.trim(),
    });
    setNewBarberName("");
    setNewBarberSpecialty("");
  };

  const handleDeleteDoc = async (col: string, id: string) => {
    if (!window.confirm("¿Seguro que deseas eliminar este elemento?")) return;
    await deleteDoc(doc(db, col, id));
  };

  return (
    <div
      style={{ backgroundColor: BUSINESS_CONFIG.backgroundColor }}
      className="min-h-screen text-zinc-100 font-sans selection:bg-amber-500/30"
    >
      {/* Aviso sutil de demo */}
      <div className="bg-amber-500/10 border-b border-amber-500/20 text-amber-300 text-xs text-center py-2 px-4 tracking-wide">
        MODO DEMOSTRACIÓN — Sistema de reservas personalizable para barberías
      </div>

      {/* Header */}
      <header className="sticky top-0 z-20 backdrop-blur-md bg-[#0b0b0d]/85 border-b border-zinc-800/80">
        <div className="max-w-5xl mx-auto px-4 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src={BUSINESS_CONFIG.logoUrl}
              alt={BUSINESS_CONFIG.name}
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = "none";
              }}
              className="w-10 h-10 rounded-full object-cover border border-amber-500/40"
            />
            <div>
              <h1 className="font-bold text-lg tracking-tight text-white leading-none">
                {BUSINESS_CONFIG.name}
              </h1>
              <p className="text-[11px] uppercase tracking-widest text-amber-400/90 mt-1">
                Reserva Online
              </p>
            </div>
          </div>

          <nav className="flex items-center gap-1.5 bg-zinc-900/90 p-1 rounded-xl border border-zinc-800">
            <button
              onClick={() => setActiveTab("reservar")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                activeTab === "reservar"
                  ? "bg-amber-500 text-black shadow"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              Reservar
            </button>
            <button
              onClick={() => setActiveTab("citas")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                activeTab === "citas"
                  ? "bg-amber-500 text-black shadow"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              Mis Citas
            </button>
            <button
              onClick={() => setActiveTab("admin")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                activeTab === "admin"
                  ? "bg-amber-500 text-black shadow"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              Propietario
            </button>
          </nav>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-8">
        {/* ======================== TAB: RESERVAR ======================== */}
        {activeTab === "reservar" && (
          <div className="space-y-8">
            {/* Hero */}
            <section className="rounded-3xl border border-zinc-800 bg-gradient-to-br from-[#18181c] via-[#121215] to-[#0b0b0d] p-6 sm:p-10 relative overflow-hidden">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-medium mb-4">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                Agenda abierta hoy
              </div>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight max-w-xl">
                {BUSINESS_CONFIG.tagline}
              </h2>
              <p className="text-zinc-400 text-sm sm:text-base mt-3 max-w-lg">
                Elige tu servicio, selecciona tu barbero favorito y aparta tu
                hora en segundos.
              </p>
              <a
                href={BUSINESS_CONFIG.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 mt-5 text-xs sm:text-sm text-amber-400 hover:text-amber-300 transition underline-offset-4 hover:underline"
              >
                📍 {BUSINESS_CONFIG.locationLabel} · Ver en Google Maps →
              </a>
            </section>

            {/* Mensaje de confirmación */}
            {bookingSuccess && (
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="font-bold text-emerald-400">
                    ¡Cita agendada con éxito!
                  </h3>
                  <p className="text-sm text-zinc-300 mt-1">
                    {bookingSuccess.serviceName} con{" "}
                    <strong>{bookingSuccess.barberName}</strong> el{" "}
                    <strong>{bookingSuccess.date}</strong> a las{" "}
                    <strong>{bookingSuccess.time}</strong>.
                  </p>
                </div>
                <button
                  onClick={() => setBookingSuccess(null)}
                  className="text-xs px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-200 hover:bg-zinc-800"
                >
                  Cerrar
                </button>
              </div>
            )}

            {/* Paso 1: Servicios */}
            <section>
              <div className="flex items-end justify-between mb-4">
                <h3 className="text-lg font-bold text-white">
                  1. Selecciona un servicio
                </h3>
                <span className="text-xs text-zinc-400">
                  {serviceCountLabel}
                </span>
              </div>

              {services.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-zinc-800 p-8 text-center text-sm text-zinc-400">
                  Aún no hay servicios cargados. Entra a la pestaña{" "}
                  <strong>Propietario</strong> para agregar los primeros cortes.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {services.map((service) => {
                    const active = selectedService?.id === service.id;
                    return (
                      <button
                        key={service.id}
                        type="button"
                        onClick={() => setSelectedService(service)}
                        style={{
                          backgroundColor: BUSINESS_CONFIG.cardColor,
                        }}
                        className={`text-left p-5 rounded-2xl border transition ${
                          active
                            ? "border-amber-500 ring-1 ring-amber-500/40"
                            : "border-zinc-800 hover:border-zinc-600"
                        }`}
                      >
                        <div className="flex justify-between items-start gap-2">
                          <h4 className="font-semibold text-white">
                            {service.name}
                          </h4>
                          <span className="font-bold text-amber-400 text-sm">
                            ${service.price}
                          </span>
                        </div>
                        {service.description && (
                          <p className="text-xs text-zinc-400 mt-2 leading-relaxed">
                            {service.description}
                          </p>
                        )}
                        <div className="mt-4 text-[11px] text-zinc-500 uppercase tracking-wider">
                          Duración aprox: {service.duration} min
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Paso 2: Barbero, Fecha y Hora */}
            <form
              onSubmit={handleConfirmBooking}
              className="rounded-3xl border border-zinc-800 p-6 sm:p-8 space-y-6"
              style={{ backgroundColor: BUSINESS_CONFIG.cardColor }}
            >
              <h3 className="text-lg font-bold text-white">
                2. Agenda tu turno
              </h3>

              {/* Barberos */}
              {barbers.length > 0 && (
                <div>
                  <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">
                    Elige tu {BUSINESS_CONFIG.specialistLabel.toLowerCase()}
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedBarber(null)}
                      className={`px-4 py-2 rounded-xl text-xs font-medium border transition ${
                        selectedBarber === null
                          ? "bg-amber-500 text-black border-amber-500"
                          : "bg-zinc-900 border-zinc-700 text-zinc-300 hover:border-zinc-500"
                      }`}
                    >
                      Cualquiera disponible
                    </button>
                    {barbers.map((barber) => (
                      <button
                        key={barber.id}
                        type="button"
                        onClick={() => setSelectedBarber(barber)}
                        className={`px-4 py-2 rounded-xl text-xs font-medium border transition ${
                          selectedBarber?.id === barber.id
                            ? "bg-amber-500 text-black border-amber-500"
                            : "bg-zinc-900 border-zinc-700 text-zinc-300 hover:border-zinc-500"
                        }`}
                      >
                        {barber.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Fecha y Horas */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">
                    Fecha
                  </label>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => {
                      setSelectedDate(e.target.value);
                      setSelectedTime("");
                    }}
                    className="w-full rounded-xl bg-zinc-900 border border-zinc-700 px-4 py-3 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">
                    Hora disponible
                  </label>
                  <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                    {TIME_SLOTS.map((time) => {
                      const isTaken = occupiedTimes.has(time);
                      const isSelected = selectedTime === time;
                      return (
                        <button
                          key={time}
                          type="button"
                          disabled={isTaken}
                          onClick={() => setSelectedTime(time)}
                          className={`py-2 rounded-lg text-xs font-medium border transition ${
                            isTaken
                              ? "bg-zinc-900/40 border-zinc-800 text-zinc-600 line-through cursor-not-allowed"
                              : isSelected
                              ? "bg-amber-500 text-black border-amber-500"
                              : "bg-zinc-900 border-zinc-700 text-zinc-200 hover:border-amber-500/60"
                          }`}
                        >
                          {time}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Datos del cliente */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div>
                  <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">
                    Tu nombre
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ej: Carlos Méndez"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    className="w-full rounded-xl bg-zinc-900 border border-zinc-700 px-4 py-3 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">
                    WhatsApp / Teléfono
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="Ej: 0424-0000000"
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    className="w-full rounded-xl bg-zinc-900 border border-zinc-700 px-4 py-3 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={bookingLoading}
                className="w-full py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-bold text-sm transition shadow-lg shadow-amber-500/10 disabled:opacity-50"
              >
                {bookingLoading
                  ? "Agendando..."
                  : "Confirmar Reserva y Enviar por WhatsApp"}
              </button>
            </form>
          </div>
        )}

        {/* ======================== TAB: MIS CITAS ======================== */}
        {activeTab === "citas" && (
          <section className="space-y-4">
            <h2 className="text-xl font-bold text-white">Citas agendadas</h2>
            {appointments.length === 0 ? (
              <p className="text-sm text-zinc-400 rounded-2xl border border-dashed border-zinc-800 p-8 text-center">
                No hay citas registradas por ahora.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {appointments.map((a) => (
                  <div
                    key={a.id}
                    style={{ backgroundColor: BUSINESS_CONFIG.cardColor }}
                    className="rounded-2xl border border-zinc-800 p-5"
                  >
                    <div className="flex justify-between items-start">
                      <div>
                        <h3 className="font-bold text-white">
                          {a.serviceName}
                        </h3>
                        <p className="text-xs text-zinc-400 mt-1">
                          {BUSINESS_CONFIG.specialistLabel}: {a.barberName}
                        </p>
                      </div>
                      <span className="text-amber-400 font-bold text-sm">
                        ${a.price}
                      </span>
                    </div>
                    <div className="mt-4 pt-3 border-t border-zinc-800 flex justify-between text-xs text-zinc-300">
                      <span>📅 {a.date} · {a.time}</span>
                      <span>👤 {a.clientName}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* ======================== TAB: PROPIETARIO ======================== */}
        {activeTab === "admin" && (
          <section className="space-y-8">
            {!user ? (
              <form
                onSubmit={handleLogin}
                style={{ backgroundColor: BUSINESS_CONFIG.cardColor }}
                className="max-w-md mx-auto rounded-3xl border border-zinc-800 p-8 space-y-4"
              >
                <h2 className="text-xl font-bold text-white">
                  Acceso Propietario
                </h2>
                <p className="text-xs text-zinc-400">
                  Inicia sesión para administrar servicios, barberos y citas.
                </p>
                {loginError && (
                  <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-2.5">
                    {loginError}
                  </p>
                )}
                <input
                  type="email"
                  required
                  placeholder="Correo electrónico"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-700 px-4 py-3 text-sm text-white"
                />
                <input
                  type="password"
                  required
                  placeholder="Contraseña"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-700 px-4 py-3 text-sm text-white"
                />
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-bold text-sm"
                >
                  Entrar al panel
                </button>
              </form>
            ) : (
              <div className="space-y-8">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-xl font-bold text-white">
                      Panel de Administración
                    </h2>
                    <p className="text-xs text-zinc-400">{user.email}</p>
                  </div>
                  <button
                    onClick={() => signOut(auth)}
                    className="px-4 py-2 rounded-xl border border-zinc-700 text-xs text-zinc-300 hover:bg-zinc-800"
                  >
                    Cerrar sesión
                  </button>
                </div>

                {/* Agregar servicio */}
                <form
                  onSubmit={handleAddService}
                  style={{ backgroundColor: BUSINESS_CONFIG.cardColor }}
                  className="rounded-2xl border border-zinc-800 p-6 space-y-4"
                >
                  <h3 className="font-bold text-white text-sm">
                    Agregar nuevo servicio
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <input
                      type="text"
                      required
                      placeholder="Nombre (ej: Fade + Barba)"
                      value={newServiceName}
                      onChange={(e) => setNewServiceName(e.target.value)}
                      className="sm:col-span-2 rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-sm text-white"
                    />
                    <input
                      type="number"
                      required
                      placeholder="Precio ($)"
                      value={newServicePrice}
                      onChange={(e) => setNewServicePrice(e.target.value)}
                      className="rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-sm text-white"
                    />
                    <input
                      type="number"
                      placeholder="Minutos"
                      value={newServiceDuration}
                      onChange={(e) => setNewServiceDuration(e.target.value)}
                      className="rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="Descripción corta (opcional)"
                    value={newServiceDesc}
                    onChange={(e) => setNewServiceDesc(e.target.value)}
                    className="w-full rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-sm text-white"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-amber-500 text-black font-bold text-xs"
                  >
                    + Guardar servicio
                  </button>
                </form>

                {/* Lista de servicios */}
                <div className="space-y-2">
                  <h3 className="font-bold text-white text-sm">
                    Servicios actuales ({services.length})
                  </h3>
                  {services.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between bg-zinc-900/70 border border-zinc-800 rounded-xl px-4 py-3 text-sm"
                    >
                      <span>
                        <strong>{s.name}</strong> — ${s.price} ({s.duration} min)
                      </span>
                      <button
                        onClick={() => handleDeleteDoc("services", s.id)}
                        className="text-xs text-red-400 hover:underline"
                      >
                        Eliminar
                      </button>
                    </div>
                  ))}
                </div>

                {/* Agregar barbero */}
                <form
                  onSubmit={handleAddBarber}
                  style={{ backgroundColor: BUSINESS_CONFIG.cardColor }}
                  className="rounded-2xl border border-zinc-800 p-6 space-y-4"
                >
                  <h3 className="font-bold text-white text-sm">
                    Agregar {BUSINESS_CONFIG.specialistLabel.toLowerCase()}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      placeholder="Nombre (ej: Luis R.)"
                      value={newBarberName}
                      onChange={(e) => setNewBarberName(e.target.value)}
                      className="rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-sm text-white"
                    />
                    <input
                      type="text"
                      placeholder="Especialidad (ej: Degradados)"
                      value={newBarberSpecialty}
                      onChange={(e) => setNewBarberSpecialty(e.target.value)}
                      className="rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-amber-500 text-black font-bold text-xs"
                  >
                    + Guardar {BUSINESS_CONFIG.specialistLabel.toLowerCase()}
                  </button>
                </form>

                {/* Lista de barberos */}
                <div className="space-y-2">
                  <h3 className="font-bold text-white text-sm">
                    Barberos actuales ({barbers.length})
                  </h3>
                  {barbers.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between bg-zinc-900/70 border border-zinc-800 rounded-xl px-4 py-3 text-sm"
                    >
                      <span>
                        <strong>{b.name}</strong>
                        {b.specialty ? ` · ${b.specialty}` : ""}
                      </span>
                      <button
                        onClick={() => handleDeleteDoc("barbers", b.id)}
                        className="text-xs text-red-400 hover:underline"
                      >
                        Eliminar
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
