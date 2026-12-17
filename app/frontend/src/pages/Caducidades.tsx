import { useState } from "react";
import { CalendarClock, CalendarPlus, Check, PartyPopper, Search, Trash2 } from "lucide-react";
import { cantidad, diaISO, fecha, post, type Caducidad } from "../api";
import type { PropsPagina } from "../App";
import { Cabecera, Confirmar, Esqueleto, Insignia, Pestañas, Vacio, emitirCambio, useAviso, useDatos } from "../ui";

type Filtro = "todos" | "caducados" | "proximos" | "sin-fecha";

interface SinFecha { id: number; producto: string; categoria: string; unidad_medida: string; controla_caducidad: number; vida_util_dias: number | null; stock_sin_fecha: number }

export default function Caducidades({ usuario }: PropsPagina) {
  const { datos } = useDatos<Caducidad[]>("/alertas/caducidades");
  const admin = usuario.rol === "admin";
  const sinFecha = useDatos<SinFecha[]>(admin ? "/caducidades/sin-fecha" : null);
  const pendientes = (sinFecha.datos ?? []).filter((p) => p.controla_caducidad).length;
  const avisar = useAviso();
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [aRetirar, setARetirar] = useState<Caducidad | null>(null);

  const caducados = (datos ?? []).filter((c) => c.estado !== "PROXIMO");
  const proximos = (datos ?? []).filter((c) => c.estado === "PROXIMO");
  const lista = filtro === "caducados" ? caducados : filtro === "proximos" ? proximos : datos ?? [];

  async function retirar(c: Caducidad) {
    try {
      await post("/mermas", { producto_id: c.producto_id, lote_id: c.lote_id, cantidad: c.cantidad_restante, motivo: "caducado" });
      avisar("ok", `${c.producto} retirado y registrado como merma`);
      emitirCambio();
    } catch (e) {
      avisar("error", (e as Error).message);
    }
  }

  return (
    <>
      <Cabecera titulo="Caducidades" subtitulo="Solo aparece lo caducado o lo que caduca pronto. No hace falta revisar producto por producto." />

      {datos && (datos.length > 0 || admin) && (
        <div className="mb-5 overflow-x-auto">
          <Pestañas<Filtro>
            valor={filtro}
            alCambiar={setFiltro}
            opciones={[
              { id: "todos", nombre: "Todos", cuenta: datos.length },
              { id: "caducados", nombre: "Retirar ya", cuenta: caducados.length },
              { id: "proximos", nombre: "Próximos días", cuenta: proximos.length },
              ...(admin ? [{ id: "sin-fecha" as const, nombre: "Sin fecha", cuenta: pendientes }] : []),
            ]}
          />
        </div>
      )}

      {filtro === "sin-fecha" ? (
        <PonerFechas filas={sinFecha.datos} />
      ) : !datos ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{[1, 2, 3].map((i) => <Esqueleto key={i} className="h-36" />)}</div>
      ) : !datos.length ? (
        <div className="tarjeta"><Vacio icono={<PartyPopper className="size-6" />} titulo="Todo en orden">No hay nada caducado ni a punto de caducar.</Vacio></div>
      ) : !lista.length ? (
        <div className="tarjeta"><Vacio icono={<CalendarClock className="size-6" />} titulo="Nada en esta lista" /></div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {lista.map((c) => {
            const urgente = c.estado !== "PROXIMO";
            return (
              <div key={c.lote_id} className="tarjeta relative overflow-hidden p-5">
                <div className={`absolute inset-y-0 left-0 w-1 ${urgente ? "bg-rose-500" : "bg-amber-400"}`} />
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{c.producto}</p>
                    <p className="text-xs text-tenue">{c.categoria}</p>
                  </div>
                  <Insignia color={urgente ? "rojo" : "ambar"}>
                    {c.estado === "CADUCADO" ? "caducado" : c.estado === "CADUCA HOY" ? "caduca hoy" : c.dias_restantes === 1 ? "mañana" : `en ${c.dias_restantes} días`}
                  </Insignia>
                </div>
                <div className="mt-5 flex items-end justify-between gap-3">
                  <div className="text-sm">
                    <p className="text-tenue">{c.estado === "CADUCADO" ? "Caducó" : "Caduca"} el {fecha(c.fecha_caducidad)}</p>
                    <p className="font-semibold">Quedan {cantidad(c.cantidad_restante, c.unidad_medida)}</p>
                  </div>
                  {urgente && (
                    <button className="boton-sec px-3 py-2 text-rose-600 hover:text-rose-700 dark:text-rose-400" onClick={() => setARetirar(c)}>
                      <Trash2 className="size-4" /> Retirar
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Confirmar
        abierto={!!aRetirar}
        alCerrar={() => setARetirar(null)}
        alConfirmar={() => aRetirar && retirar(aRetirar)}
        titulo="Retirar producto caducado"
        textoBoton="Retirar"
        peligro
        mensaje={aRetirar && (
          <>Se quitarán <b>{cantidad(aRetirar.cantidad_restante, aRetirar.unidad_medida)}</b> de <b>{aRetirar.producto}</b> del stock y se registrarán como merma por caducidad.</>
        )}
      />
    </>
  );
}

/* =====================================================================
   Poner fechas al stock que entró sin ella (solo administrador)
   ===================================================================== */
const RAPIDAS: [string, number][] = [["+1 sem.", 7], ["+1 mes", 30], ["+3 meses", 91], ["+6 meses", 182], ["+1 año", 365]];

function PonerFechas({ filas }: { filas: SinFecha[] | null }) {
  const [todos, setTodos] = useState(false);
  const [q, setQ] = useState("");
  if (!filas) return <div className="space-y-3">{[1, 2, 3].map((i) => <Esqueleto key={i} className="h-28" />)}</div>;
  const conCaducidad = filas.filter((p) => p.controla_caducidad);
  const lista = (todos ? filas : conCaducidad)
    .filter((p) => `${p.producto} ${p.categoria}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      <p className="mb-3 text-sm text-suave">
        Stock que entró sin fecha (antes de marcar el producto o sin compra registrada). Mientras no tenga fecha no sale en
        Caducidades. Pon la del envase que caduque antes.
      </p>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-60 flex-1 sm:max-w-sm">
          <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-tenue" />
          <input className="campo pl-10" placeholder="Buscar producto o categoría…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-suave">
          <input type="checkbox" className="size-4 accent-emerald-600" checked={todos} onChange={(e) => setTodos(e.target.checked)} />
          Ver también productos sin caducidad ({filas.length - conCaducidad.length})
        </label>
      </div>
      {!lista.length ? (
        <div className="tarjeta">
          <Vacio icono={<PartyPopper className="size-6" />} titulo={q ? "Sin resultados" : "Todo tiene fecha"}>
            {q ? "Prueba con otro nombre." : todos ? "No hay stock sin fecha." : "Si algún producto debería caducar, marca arriba \"Ver también productos sin caducidad\"."}
          </Vacio>
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">{lista.map((p) => <FilaFecha key={p.id} p={p} />)}</div>
      )}
    </>
  );
}

function FilaFecha({ p }: { p: SinFecha }) {
  const avisar = useAviso();
  const [valor, setValor] = useState(p.vida_util_dias ? diaISO(p.vida_util_dias) : "");
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    if (!valor) return;
    setGuardando(true);
    try {
      await post(`/productos/${p.id}/caducidad`, { fecha_caducidad: valor, activar: !p.controla_caducidad });
      avisar("ok", `${p.producto}: ${cantidad(p.stock_sin_fecha, p.unidad_medida)} caducan el ${fecha(valor)}`);
      emitirCambio();
    } catch (e) {
      avisar("error", (e as Error).message);
      setGuardando(false);
    }
  }

  return (
    <div className="tarjeta p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold">{p.producto}</p>
          <p className="text-xs text-tenue">{p.categoria}{p.controla_caducidad ? "" : " · se marcará \"con caducidad\""}</p>
        </div>
        <Insignia color={p.controla_caducidad ? "ambar" : "gris"}>{cantidad(p.stock_sin_fecha, p.unidad_medida)} sin fecha</Insignia>
      </div>
      <div className="mt-3 flex gap-2">
        <input className="campo" type="date" min={diaISO(-30)} value={valor} onChange={(e) => setValor(e.target.value)} aria-label={`Fecha de caducidad de ${p.producto}`} />
        <button className="boton shrink-0 px-3" disabled={!valor || guardando} onClick={guardar}>
          {guardando ? <CalendarPlus className="size-4 animate-pulse" /> : <Check className="size-4" />} Guardar
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {RAPIDAS.map(([texto, dias]) => (
          <button key={dias} type="button" onClick={() => setValor(diaISO(dias))}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${valor === diaISO(dias) ? "border-marca-500 bg-marca-suave text-marca-fuerte" : "border-borde text-suave hover:bg-superficie-2"}`}>
            {texto}
          </button>
        ))}
      </div>
    </div>
  );
}
