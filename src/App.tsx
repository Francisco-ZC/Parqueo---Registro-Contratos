/**
 * APP.TSX — correcciones
 * ========================
 * Fix 1: campos opcionales vacíos no se envían a Firestore (evita undefined)
 * Fix 3: logout conectado a authService
 */

import { useEffect, useState } from "react";
import { AuthProvider, useAuth } from "./hooks/useAuth";
import { LoginPage } from "./pages/LoginPage";

import { useClientes } from "./hooks/useClientes";
import { usePagos }    from "./hooks/usePagos";

import DashboardPage     from "./pages/DashboardPage";
import ClienteDetailPage from "./pages/ClienteDetailPage";
import ReportesPage      from "./pages/ReportesPage";

import Sidebar            from "./components/Sidebar";
import NuevoClienteModal  from "./components/NuevoClienteModal";
import ConfirmarPagoModal from "./components/ConfirmarPagoModal";
import AnularPagoModal    from "./components/AnularPagoModal";
import { ToastArea }      from "./components/Uicomponents";

import { crearClienteConAlquileres } from "./services/clienteService";
import { registrarPagos }  from "./services/pagoService";
import { mensajeDeError }  from "./services/errores";
import { isoATimestamp }   from "./utils/DateUtils";
import { formatMonto }     from "./utils/Formatters";
import { sumarPagos }      from "./utils/Calculos";
import { alquilerDelPago } from "./utils/Clientes";
import { logout }                                                          from "./services/authService"; // ← Fix 3

import type { Cliente, ClienteInput, Pago, PagoSolicitud, ToastItem, ToastType } from "./models/Types";

import "./css/Variables.css";
import "./css/Components.css";
import "./App.css";

type ActiveView = "dashboard" | "detalle" | "reportes";

interface UsuarioSesion {
  email: string;
  nombre: string;
  usuario: string;
}

/** Se monta solo con sesión iniciada: por eso los datos nunca se piden antes. */
function AppConSesion({ usuario }: { usuario: UsuarioSesion }) {
  const {
    clientes,
    loading:  clientesLoading,
    error:    clientesError,
    recargar: recargarClientes,
  } = useClientes();

  const {
    pagos,
    loading:  pagosLoading,
    error:    pagosError,
    recargar: recargarPagos,
  } = usePagos();

  const [activeView, setActiveView]           = useState<ActiveView>("dashboard");
  const [selectedCliente, setSelectedCliente] = useState<Cliente | null>(null);
  const [showNuevoCliente, setShowNuevoCliente] = useState(false);
  const [clienteParaPago, setClienteParaPago]   = useState<Cliente | null>(null);
  const [pagoParaAnular, setPagoParaAnular]     = useState<Pago | null>(null);
  const [menuAbierto, setMenuAbierto]           = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  function addToast(msg: string, type: ToastType = "success") {
    const id = Date.now();
    setToasts((t) => [...t, { id, msg, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
  }

  useEffect(() => {
    if (!menuAbierto) return;
    const cerrar = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuAbierto(false); };
    window.addEventListener("keydown", cerrar);
    return () => window.removeEventListener("keydown", cerrar);
  }, [menuAbierto]);

  // ─── HANDLERS ─────────────────────────────────────────────────

  /** Devuelve null si se registró, o el mensaje de error para el modal. */
  async function handleConfirmarPago(cliente: Cliente, solicitud: PagoSolicitud): Promise<string | null> {
    try {
      await registrarPagos({
        ...solicitud,
        clienteId:     cliente.id,
        clienteNombre: cliente.nombre,
        registradoPor: usuario.email,
      });
    } catch (err) {
      console.error("Error registrando pago:", err);
      // Lo que se ve puede estar desactualizado: se refresca detrás del modal
      void Promise.all([recargarClientes(), recargarPagos()]);
      return mensajeDeError(err, "No se pudo registrar el pago. Intentá de nuevo.");
    }
    const total = solicitud.items.reduce((s, i) => s + i.monto * i.periodos, 0);
    addToast(`Pago de ${cliente.nombre} registrado: ${formatMonto(total)}.`, "success");
    void Promise.all([recargarClientes(), recargarPagos()]);
    return null;
  }

  /**
   * FIX 1 — campos opcionales vacíos
   * ==================================
   * Firestore no acepta `undefined` como valor de campo.
   * Si mandamos { telefono: undefined }, lanza el error que viste.
   *
   * La solución es construir el objeto de entrada solo con los campos
   * que tienen valor real, usando un objeto parcial y spread condicional:
   *
   *   ...(valor ? { campo: valor } : {})
   *
   * Si `valor` es '' (vacío), la condición es falsa y el campo
   * simplemente no existe en el objeto — Firestore lo acepta sin problema.
   */
  /** Devuelve null si se guardó, o el mensaje de error para el modal. */
  async function handleGuardarCliente(data: ClienteInput): Promise<string | null> {
    try {
      await crearClienteConAlquileres(
        {
          nombre: data.nombre.trim(),
          // Solo incluimos el campo si tiene contenido real
          ...(data.cedula.trim()    ? { cedula:    data.cedula.trim()    } : {}),
          ...(data.telefono.trim()  ? { telefono:  data.telefono.trim()  } : {}),
          ...(data.correo.trim()    ? { correo:    data.correo.trim()    } : {}),
        },
        data.alquileres.map(({ fechaPrimerPago, ...alq }) => ({
          ...alq,
          fechaPrimerPago: isoATimestamp(fechaPrimerPago),
        }))
      );
    } catch (err) {
      console.error("Error guardando cliente:", err);
      return mensajeDeError(err, "No se pudo guardar el cliente. Intentá de nuevo.");
    }
    addToast(`Cliente "${data.nombre.trim()}" guardado correctamente.`, "success");
    void recargarClientes();
    return null;
  }

  /**
   * FIX 3 — logout conectado
   * =========================
   * Llamamos a logout() de authService.
   * Cuando Firebase cierra la sesión, onAuthChange() en useAuth
   * detecta el cambio automáticamente y setea firebaseUser = null,
   * lo que hace que AppRouter renderice <LoginPage /> sin necesidad
   * de hacer nada más.
   */
  async function handleLogout() {
    try {
      await logout();
      // No hace falta navegar manualmente — useAuth lo detecta solo
    } catch (err) {
      console.error("Error cerrando sesión:", err);
      addToast("Error al cerrar sesión.", "error");
    }
  }

  const viewConfig: Record<ActiveView, { title: string; sub: string }> = {
    dashboard: { title: "Dashboard",          sub: "Resumen general del parqueo" },
    detalle:   { title: "Detalle de cliente", sub: selectedCliente?.nombre ?? "" },
    reportes:  { title: "Reportes de pagos",  sub: "Resumen, atrasos, próximos cobros e historial" },
  };
  const { title, sub } = viewConfig[activeView];
  // Solo la primera carga oculta la pantalla: al recargar se conserva la búsqueda
  const datosLoading = (clientesLoading && !clientes.length) || (pagosLoading && !pagos.length);

  return (
    <div className="app-shell">
      <Sidebar
        activeView={activeView === "detalle" ? "dashboard" : activeView}
        onNavigate={(view) => setActiveView(view)}
        onNuevoCliente={() => setShowNuevoCliente(true)}
        usuario={usuario}
        onLogout={handleLogout}
        abierto={menuAbierto}
        onCerrar={() => setMenuAbierto(false)}
      />

      <main className="main-content">
        <header className="topbar">
          <button
            className="menu-btn" aria-label="Abrir menú" aria-controls="menu" aria-expanded={menuAbierto}
            onClick={() => setMenuAbierto(true)}
          >
            ☰
          </button>
          <div className="topbar-textos">
            <div className="topbar-title">{title}</div>
            {sub && <div className="topbar-sub">{sub}</div>}
          </div>
          <div className="topbar-actions">
            <div className="topbar-date">
              {new Date().toLocaleDateString("es-CR", {
                weekday: "long", day: "numeric", month: "long", year: "numeric",
              })}
            </div>
          </div>
        </header>

        <div className="page-body">
          {datosLoading && (
            <div style={{
              display: "flex", alignItems: "center", justifyContent: "center",
              height: 200, color: "var(--text-3)", fontFamily: "var(--font-head)", gap: 10,
            }}>
              <span style={{ animation: "pulse 1.5s infinite" }}>⏳</span>
              Cargando datos…
            </div>
          )}

          {(clientesError || pagosError) && !datosLoading && (
            <div style={{
              margin: "0 0 24px", padding: "16px 20px",
              background: "var(--danger-bg)", border: "1px solid var(--danger-bd)",
              borderRadius: "var(--radius-md)", color: "var(--danger)",
              fontFamily: "var(--font-head)", fontSize: 13,
              display: "flex", alignItems: "center", gap: 10,
            }}>
              ⚠ {clientesError ?? pagosError}
              <button
                className="btn btn-danger-soft btn-sm"
                style={{ marginLeft: "auto" }}
                onClick={() => { void recargarClientes(); void recargarPagos(); }}
              >
                Reintentar
              </button>
            </div>
          )}

          {!datosLoading && !clientesError && (
            <>
              {activeView === "dashboard" && (
                <DashboardPage
                  clientes={clientes}
                  pagos={pagosError ? null : pagos}
                  onClienteClick={(c) => { setSelectedCliente(c); setActiveView("detalle"); }}
                  onNuevoCliente={() => setShowNuevoCliente(true)}
                  onConfirmarPago={(c) => setClienteParaPago(c)}
                  onVerReportes={() => setActiveView("reportes")}
                />
              )}

              {activeView === "detalle" && selectedCliente && (
                <ClienteDetailPage
                  cliente={clientes.find((c) => c.id === selectedCliente.id) ?? selectedCliente}
                  clientes={clientes}
                  pagos={pagosError ? null : pagos}
                  usuario={usuario.email}
                  onAnularPago={setPagoParaAnular}
                  onBack={() => setActiveView("dashboard")}
                  onDatosActualizados={recargarClientes}
                  addToast={addToast}
                />
              )}

              {activeView === "reportes" && !pagosError && (
                <ReportesPage
                  clientes={clientes}
                  pagos={pagos}
                  onAnularPago={setPagoParaAnular}
                  onBack={() => setActiveView("dashboard")}
                />
              )}
            </>
          )}
        </div>
      </main>

      <NuevoClienteModal
        open={showNuevoCliente}
        clientes={clientes}
        onClose={() => setShowNuevoCliente(false)}
        onGuardar={handleGuardarCliente}
      />

      {clienteParaPago && (
        <ConfirmarPagoModal
          key={clienteParaPago.id}
          cliente={clienteParaPago}
          registradoPor={usuario.email}
          onClose={() => setClienteParaPago(null)}
          onConfirmar={(solicitud) => handleConfirmarPago(clienteParaPago, solicitud)}
        />
      )}

      {pagoParaAnular && (
        <AnularPagoModal
          pago={pagoParaAnular}
          hermanos={pagos.filter((p) =>
            p.id !== pagoParaAnular.id && !p.anulado && !!p.operacionId &&
            p.operacionId === pagoParaAnular.operacionId && p.placa === pagoParaAnular.placa
          )}
          alquiler={alquilerDelPago(pagoParaAnular, clientes)}
          usuario={usuario.email}
          onClose={() => setPagoParaAnular(null)}
          onFallo={() => void Promise.all([recargarClientes(), recargarPagos()])}
          onAnulado={(anulados) => {
            setPagoParaAnular(null);
            addToast(`Se anularon ${formatMonto(sumarPagos(anulados))}.`, "success");
            void Promise.all([recargarClientes(), recargarPagos()]);
          }}
        />
      )}

      <ToastArea toasts={toasts} />
    </div>
  );
}

function AppRouter() {
  const { firebaseUser, loading } = useAuth();

  if (loading) {
    return (
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "center",
        height: "100vh", fontFamily: "var(--font-head)", color: "var(--text-3)",
      }}>
        Cargando…
      </div>
    );
  }

  if (!firebaseUser) return <LoginPage />;

  return (
    <AppConSesion
      key={firebaseUser.uid}
      usuario={{
        email:   firebaseUser.email  ?? "",
        nombre:  firebaseUser.displayName ?? "Administrador",
        usuario: "admin",
      }}
    />
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppRouter />
    </AuthProvider>
  );
}