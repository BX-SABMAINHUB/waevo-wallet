"use client";

import { useCallback, useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import {
  ArrowDownLeft, ArrowUpRight, BadgeCheck, ChevronDown, Clock, ExternalLink, Loader2, RefreshCw,
} from "lucide-react";

interface Payment {
  hash: string;
  type: "sent" | "received";
  amountLtc: number;
  amountEur: number | null;
  from: string[];
  to: string[];
  confirmations: number;
  timestamp: number;
}

const formatLtc = (n: number) => `${n.toLocaleString("es-ES", { maximumFractionDigits: 8 })} LTC`;
const formatEur = (n: number | null) =>
  n === null
    ? "EUR no disponible"
    : `${n.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const shorten = (a?: string) => (a ? `${a.slice(0, 8)}…${a.slice(-6)}` : "Dirección desconocida");

function StatusBadge({ confirmed }: { confirmed: boolean }) {
  return confirmed ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-400">
      <BadgeCheck size={14} /> Verified
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-400">
      <Clock size={14} /> Pendiente
    </span>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:justify-between sm:gap-6">
      <dt className="shrink-0 text-slate-400">{label}</dt>
      <dd className="break-all text-white sm:text-right">{children}</dd>
    </div>
  );
}

export default function PaymentsPage() {
  // undefined = comprobando la sesión, null = sin sesión
  const [uid, setUid] = useState<string | null | undefined>(undefined);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [openHash, setOpenHash] = useState<string | null>(null);

  useEffect(() => onAuthStateChanged(auth, (user) => setUid(user?.uid ?? null)), []);

  const load = useCallback(async () => {
    if (!uid) return;
    setLoading(true);
    setError(false);
    try {
      const wallet = await getDoc(doc(db, "users", uid, "wallets", "LTC"));
      const address = wallet.data()?.address;
      if (!address) {
        setPayments([]);
        return;
      }
      const res = await fetch("/api/check-deposits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol: "LTC", address, history: true }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setPayments((await res.json()).payments);
    } catch (err) {
      console.error("Error cargando los pagos:", err);
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useEffect(() => { load(); }, [load]);

  let content: React.ReactNode;
  if (uid === null) {
    content = <p className="text-slate-400">Inicia sesión para ver tus pagos. <a href="/login" className="text-indigo-400">Entrar</a></p>;
  } else if (uid === undefined || loading) {
    content = <p className="flex items-center gap-2 text-slate-400"><Loader2 size={18} className="animate-spin" /> Cargando pagos...</p>;
  } else if (error) {
    content = <p className="text-red-400">No se han podido cargar los pagos. Pulsa Actualizar para intentarlo de nuevo.</p>;
  } else if (payments.length === 0) {
    content = <p className="text-slate-400">Todavía no has enviado ni recibido ningún pago en LTC.</p>;
  } else {
    content = (
      <ul className="space-y-3">
        {payments.map((p) => {
          const sent = p.type === "sent";
          const open = openHash === p.hash;
          const Icon = sent ? ArrowUpRight : ArrowDownLeft;
          return (
            <li key={p.hash} className="overflow-hidden rounded-2xl glass">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenHash(open ? null : p.hash)}
                className="flex w-full flex-wrap items-center gap-x-4 gap-y-3 p-5 text-left transition hover:bg-slate-800/40"
              >
                <Icon size={22} className={`shrink-0 ${sent ? "text-indigo-400" : "text-emerald-400"}`} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-white">{sent ? "Pago enviado" : "Pago recibido"}</span>
                  <span className="block text-xs text-slate-400">
                    {sent ? "A" : "De"} {shorten(sent ? p.to[0] : p.from[0])}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block font-semibold text-white">{sent ? "-" : "+"}{formatLtc(p.amountLtc)}</span>
                  <span className="block text-xs text-slate-400">{formatEur(p.amountEur)}</span>
                </span>
                <StatusBadge confirmed={p.confirmations > 0} />
                <ChevronDown size={18} className={`shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
              </button>

              {open && (
                <dl className="space-y-3 border-t border-slate-800 p-5 text-sm">
                  <Row label={sent ? "Has pagado a" : "Has recibido de"}>
                    {(sent ? p.to : p.from).map((a) => <span key={a} className="block font-mono">{a}</span>)}
                  </Row>
                  <Row label={sent ? "Desde tu dirección" : "En tu dirección"}>
                    <span className="font-mono">{(sent ? p.from : p.to)[0]}</span>
                  </Row>
                  <Row label="Importe en LTC">{formatLtc(p.amountLtc)}</Row>
                  <Row label="Importe en EUR (precio de ese día)">{formatEur(p.amountEur)}</Row>
                  <Row label="Fecha">{new Date(p.timestamp).toLocaleString("es-ES")}</Row>
                  <Row label="Estado"><StatusBadge confirmed={p.confirmations > 0} /></Row>
                  <Row label="ID de la transacción"><span className="font-mono">{p.hash}</span></Row>
                  <a
                    href={`https://live.blockcypher.com/ltc/tx/${p.hash}/`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 text-indigo-400 hover:text-indigo-300"
                  >
                    Ver en la blockchain <ExternalLink size={14} />
                  </a>
                </dl>
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div className="aurora-bg min-h-screen p-6 md:p-10">
      <div className="mx-auto max-w-4xl">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-3xl font-bold text-white">Pagos y recibimientos realizados</h1>
          {uid && (
            <button
              type="button"
              onClick={load}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 px-4 py-2 text-sm text-white transition hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw size={16} /> Actualizar
            </button>
          )}
        </div>
        {content}
      </div>
    </div>
  );
}
