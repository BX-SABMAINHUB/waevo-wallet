"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import Link from "next/link";
import { usePrivy } from "@privy-io/react-auth";
import { QRCodeSVG } from "qrcode.react";
import { motion, AnimatePresence } from "@/components/motion-client";
import { collection, onSnapshot, doc, runTransaction, getDocs } from "firebase/firestore";
import { db, auth } from "@/lib/firebase";
import { 
  Search, ArrowDownLeft, ArrowUpRight, X, Copy, CheckCircle2, 
  Wallet, Loader2, TrendingUp, TrendingDown, Coins, 
  AlertCircle, Send, ExternalLink, Bell, ReceiptText
} from "lucide-react";

interface Coin { id: string; symbol: string; name: string; image: string; current_price: number; price_change_percentage_24h: number; }
interface DetectedDeposit {
  symbol: string;
  amount: string;
  hash: string;
  confirmations: number;
}

export default function WalletPage() {
  const { ready, authenticated, login } = usePrivy();
  
  const [coins, setCoins] = useState<Coin[]>([]);
  const [search, setSearch] = useState("");
  const [selectedCoin, setSelectedCoin] = useState<Coin | null>(null);
  const [modalType, setModalType] = useState<"receive" | "send" | null>(null);
  
  const [coinBalances, setCoinBalances] = useState<Record<string, number>>({});
  const [depositAddresses, setDepositAddresses] = useState<Record<string, string>>({});
  const [isGeneratingAddress, setIsGeneratingAddress] = useState(false);

  // Precios en tiempo real
  const [livePrices, setLivePrices] = useState<Record<string, number>>({});
  const [priceTrends, setPriceTrends] = useState<Record<string, "up" | "down" | "same">>({});

  // Estados para Enviar
  const [sendAddress, setSendAddress] = useState("");
  const [sendAmount, setSendAmount] = useState(""); 
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sendSuccess, setSendSuccess] = useState<string | null>(null);
  const [explorerUrl, setExplorerUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Pestañita de depósitos
  const [incomingDeposit, setIncomingDeposit] = useState<DetectedDeposit | null>(null);
  
  // 🔥 ESCUDO ANTI-DUPLICADOS: Guarda en memoria los hashes que ya se mostraron
  const seenHashesRef = useRef<Set<string>>(new Set());

  const uid = auth.currentUser?.uid || "";

  // 1. Cargar precios
  useEffect(() => {
    async function fetchCoins() {
      try {
        const res = await fetch("https://api.coingecko.com/api/v3/coins/markets?vs_currency=eur&order=market_cap_desc&per_page=100&page=1&sparkline=false");
        const data = await res.json();
        setCoins(data);
        
        setLivePrices(prev => {
          const next = { ...prev };
          data.forEach((coin: Coin) => { next[coin.symbol.toUpperCase()] = coin.current_price; });
          return next;
        });
      } catch (error) { console.error("Error fetching coins:", error); }
    }
    fetchCoins();
    const interval = setInterval(fetchCoins, 60000);
    return () => clearInterval(interval);
  }, []);

  // 2. Ticker visual
  useEffect(() => {
    const ticker = setInterval(() => {
      setLivePrices((prev) => {
        const next = { ...prev };
        const trends: Record<string, "up" | "down" | "same"> = {};

        Object.keys(next).forEach((symbol) => {
          const fluctuation = (Math.random() - 0.5) * 0.001; 
          const oldPrice = next[symbol];
          const newPrice = oldPrice * (1 + fluctuation);
          next[symbol] = Math.round(newPrice * 1000000) / 1000000;

          if (newPrice > oldPrice) trends[symbol] = "up";
          else if (newPrice < oldPrice) trends[symbol] = "down";
          else trends[symbol] = "same";
        });

        setPriceTrends(trends);
        return next;
      });
    }, 1000);
    return () => clearInterval(ticker);
  }, []);

  // 3. Escuchar saldos
  useEffect(() => {
    if (!uid) return;
    const unsubscribe = onSnapshot(collection(db, "users", uid, "balances"), (snapshot) => {
      const newBalances: Record<string, number> = {};
      snapshot.forEach((doc) => { if (doc.data().amount) newBalances[doc.id] = doc.data().amount; });
      setCoinBalances(newBalances);
    });
    return () => unsubscribe();
  }, [uid]);

  // 🔥 4. MOTOR DE DETECCIÓN CON ESCUDO ANTI-DUPLICADOS
  const checkIncomingTransactions = useCallback(async () => {
    if (!uid) return;

    try {
      const walletsSnap = await getDocs(collection(db, "users", uid, "wallets"));
      
      for (const walletDoc of walletsSnap.docs) {
        const symbol = walletDoc.id; 
        const address = walletDoc.data().address;

        const res = await fetch('/api/check-deposits', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ symbol, address }),
        });

        if (!res.ok) continue;
        const data = await res.json();

        if (data.deposits && data.deposits.length > 0) {
          // Iteramos sobre TODOS los depósitos, no solo el primero
          for (const tx of data.deposits) {
            
            // 🔥 EL ESCUDO: Si ya vimos esta transacción en esta sesión, la saltamos
            if (seenHashesRef.current.has(tx.hash)) continue;
            
            // La marcamos como vista para que no vuelva a salir en el próximo ciclo
            seenHashesRef.current.add(tx.hash);

            if (tx.confirmations >= 1) {
              // TIENE CONFIRMACIÓN: Procesar en Firebase
              let isAlreadyProcessed = false;
              
              await runTransaction(db, async (transaction) => {
                const processedRef = doc(db, "users", uid, "processed_transactions", tx.hash);
                const processedDoc = await transaction.get(processedRef);
                
                if (processedDoc.exists()) {
                  isAlreadyProcessed = true;
                  return;
                }

                const balanceRef = doc(db, "users", uid, "balances", symbol.toUpperCase());
                const balanceDoc = await transaction.get(balanceRef);
                const currentBalance = balanceDoc.exists() ? balanceDoc.data().amount || 0 : 0;

                transaction.set(balanceRef, { amount: currentBalance + parseFloat(tx.amount) }, { merge: true });
                transaction.set(processedRef, { amount: tx.amount, symbol, timestamp: Date.now() });
              });

              // Solo mostramos la pestaña verde si es la primera vez que se procesa
              if (!isAlreadyProcessed) {
                setIncomingDeposit({
                  symbol,
                  amount: tx.amount,
                  hash: tx.hash,
                  confirmations: tx.confirmations
                });
                setTimeout(() => setIncomingDeposit(null), 5000);
              }

            } else {
              // ESTÁ PENDIENTE: Mostrar pestaña azul
              setIncomingDeposit({
                symbol,
                amount: tx.amount,
                hash: tx.hash,
                confirmations: tx.confirmations
              });
              setTimeout(() => setIncomingDeposit(null), 5000);
            }
          }
        }
      }
    } catch (error) {
      console.error("Error verificando depósitos:", error);
    }
  }, [uid]);

  // Ejecutar el motor cada 15 segundos
  useEffect(() => {
    if (!uid || !authenticated) return;
    
    checkIncomingTransactions(); 
    const interval = setInterval(checkIncomingTransactions, 15000);
    return () => clearInterval(interval);
  }, [uid, authenticated, checkIncomingTransactions]);

  const handleOpenReceive = async (coin: Coin) => {
    if (!uid) return;
    if (depositAddresses[coin.symbol]) {
      setSelectedCoin(coin);
      setModalType("receive");
      return;
    }
    setIsGeneratingAddress(true);
    try {
      const res = await fetch('/api/generate-address', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol: coin.symbol, userId: uid }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setDepositAddresses(prev => ({ ...prev, [coin.symbol]: data.address }));
      setSelectedCoin(coin);
      setModalType("receive");
    } catch (error: any) { alert(`❌ Error: ${error.message}`); } 
    finally { setIsGeneratingAddress(false); }
  };

  const handleOpenSend = (coin: Coin) => {
    if ((coinBalances[coin.symbol.toUpperCase()] || 0) <= 0) {
      alert(`No tienes saldo de ${coin.symbol} para enviar.`);
      return;
    }
    setSelectedCoin(coin);
    setModalType("send");
    setSendError(null); setSendSuccess(null); setExplorerUrl(null);
    setSendAddress(""); setSendAmount("");
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCoin || !uid) return;
    setIsSending(true); setSendError(null); setSendSuccess(null); setExplorerUrl(null);

    const livePrice = livePrices[selectedCoin.symbol.toUpperCase()] || 0;
    const amountEur = parseFloat(sendAmount) || 0;
    const cryptoAmountToSend = amountEur / livePrice; 

    try {
      const res = await fetch('/api/send-blockcypher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: selectedCoin.symbol,
          userId: uid,
          toAddress: sendAddress,
          amount: cryptoAmountToSend, 
        }),
      });

      const text = await res.text();
      let data;
      try { data = JSON.parse(text); } 
      catch (err) { throw new Error("Error interno en el servidor."); }

      if (!res.ok) throw new Error(data.error || 'Error al enviar');

      setSendSuccess(`✅ Transacción enviada con éxito.`);
      setExplorerUrl(data.explorerUrl);
      setSendAmount(""); setSendAddress("");
    } catch (error: any) {
      setSendError(error.message);
    } finally { setIsSending(false); }
  };

  const filteredCoins = coins.filter(c => c.name.toLowerCase().includes(search.toLowerCase()) || c.symbol.toLowerCase().includes(search.toLowerCase()));
  
  const totalEur = useMemo(() => Object.entries(coinBalances).reduce((acc, [sym, amt]) => {
    return acc + (amt * (livePrices[sym] || 0));
  }, 0), [coinBalances, livePrices]);

  if (!ready) return <div className="p-10 text-white">Cargando...</div>;
  if (!authenticated) return <div className="p-10 text-center text-white">Inicia sesión para ver tu billetera. <button onClick={login} className="text-indigo-400">Entrar</button></div>;

  const livePrice = selectedCoin ? (livePrices[selectedCoin.symbol.toUpperCase()] || 0) : 0;
  const amountEur = parseFloat(sendAmount) || 0;
  const cryptoAmount = amountEur / (livePrice || 1); 
  const isValidAmount = amountEur >= 0.03 && amountEur <= 50;
  const calculatedFeeEur = amountEur <= 5 ? 0.01 : amountEur * 0.025;
  
  const currentBalanceCrypto = selectedCoin ? (coinBalances[selectedCoin.symbol.toUpperCase()] || 0) : 0;
  const currentBalanceEur = currentBalanceCrypto * livePrice; 
  
  const totalNeededEur = amountEur + calculatedFeeEur;
  const hasEnoughBalance = totalNeededEur <= currentBalanceEur;
  const maxSendableEur = Math.max(0, currentBalanceEur - 0.01);

  return (
    <div className="aurora-bg min-h-screen p-6 md:p-10">
      <div className="mx-auto max-w-6xl">
        
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="mb-10 rounded-3xl border border-indigo-500/20 bg-gradient-to-br from-indigo-900/40 to-slate-900/80 p-8 shadow-xl relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-500 rounded-full blur-[100px] opacity-20 pointer-events-none" />
          
          <div className="relative z-10 flex flex-col md:flex-row md:items-start justify-between gap-6">
            <div>
              <p className="text-sm font-medium text-indigo-300 mb-1 flex items-center gap-2">
                <Coins size={16} /> Balance Total (En Vivo)
              </p>
              <h1 className="text-4xl md:text-5xl font-bold text-white tracking-tight flex items-center gap-4">
                €{totalEur.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                <span className="flex h-3 w-3 relative">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
                </span>
              </h1>
            </div>

            {!incomingDeposit && (
              <p className="text-sm font-semibold text-red-500 md:max-w-[300px] md:text-right">
                Aquí aparecerá un aviso cuando recibas un pago.
              </p>
            )}

            <AnimatePresence>
              {incomingDeposit && (
                <motion.div 
                  initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }}
                  className={`border p-4 rounded-xl flex items-start gap-3 min-w-[300px] ${incomingDeposit.confirmations > 0 ? 'bg-emerald-500/20 border-emerald-500/50' : 'bg-indigo-500/20 border-indigo-500/50'}`}
                >
                  <div className={`p-2 rounded-lg text-white ${incomingDeposit.confirmations > 0 ? 'bg-emerald-500' : 'bg-indigo-500'}`}>
                    <Bell size={20} className={incomingDeposit.confirmations === 0 ? "animate-bounce" : ""} />
                  </div>
                  <div>
                    <h4 className="text-white font-bold text-sm">
                      {incomingDeposit.confirmations > 0 ? "¡Pago Confirmado!" : "¡Pago Detectado!"}
                    </h4>
                    <p className="text-slate-200 text-xs mt-1">
                      Recibiendo <strong>{incomingDeposit.amount} {incomingDeposit.symbol}</strong>
                    </p>
                    <p className={`text-[10px] mt-1 ${incomingDeposit.confirmations > 0 ? 'text-emerald-300' : 'text-indigo-300'}`}>
                      {incomingDeposit.confirmations === 0 
                        ? "Esperando confirmaciones de la red..." 
                        : `Confirmado (${incomingDeposit.confirmations} confirmaciones). Añadido al saldo.`}
                    </p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>

        <Link href="/payments" className="mb-8 flex items-center gap-3 rounded-2xl glass p-5 font-semibold text-white transition hover:border-indigo-500/40">
          <ReceiptText size={20} className="shrink-0 text-indigo-400" />
          Pagos y recibimientos realizados
        </Link>

        <div className="mb-8 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <h2 className="text-2xl font-bold text-white">Tus Activos</h2>
          <input type="text" placeholder="Buscar..." value={search} onChange={(e) => setSearch(e.target.value)} className="rounded-xl border border-slate-700 bg-slate-900/60 p-2 text-white w-full md:w-64" />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredCoins.map((coin) => {
            const balance = coinBalances[coin.symbol.toUpperCase()] || 0;
            const price = livePrices[coin.symbol.toUpperCase()] || 0;
            const trend = priceTrends[coin.symbol.toUpperCase()] || "same";
            
            return (
              <motion.div key={coin.id} whileHover={{ y: -4 }} onClick={() => setSelectedCoin(coin)} className={`rounded-2xl glass p-5 cursor-pointer transition ${balance > 0 ? 'border-indigo-500/40 shadow-[0_0_15px_rgba(99,102,241,0.1)]' : ''}`}>
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-3"><img src={coin.image} className="h-10 w-10 rounded-full" /><div><h3 className="font-semibold text-white">{coin.name}</h3><span className="text-xs text-slate-400">{coin.symbol}</span></div></div>
                  <div className="text-right">
                    <motion.div key={price} initial={{ color: trend === "up" ? "#34d399" : trend === "down" ? "#f87171" : "#ffffff" }} animate={{ color: "#ffffff" }} transition={{ duration: 0.5 }} className="text-white font-medium">
                      €{price.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 6 })}
                    </motion.div>
                  </div>
                </div>
                <div className="flex justify-between border-t border-slate-800 pt-3 text-sm"><span className="text-slate-400">Tu saldo</span><span className={balance > 0 ? 'text-indigo-400 font-semibold' : 'text-white'}>{balance.toFixed(4)} {coin.symbol}</span></div>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* MODAL SELECCIÓN */}
      <AnimatePresence>
        {selectedCoin && !modalType && (
          <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setSelectedCoin(null)}>
            <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-3xl border border-slate-700 bg-slate-900 p-6">
              <h3 className="text-xl font-bold text-white mb-6">{selectedCoin.name}</h3>
              <div className="grid grid-cols-2 gap-4">
                <button onClick={() => handleOpenReceive(selectedCoin)} className="bg-slate-800 p-4 rounded-xl text-white flex flex-col items-center gap-2">{isGeneratingAddress ? <Loader2 className="animate-spin" /> : <ArrowDownLeft className="text-emerald-400" />}Recibir</button>
                <button onClick={() => handleOpenSend(selectedCoin)} disabled={(coinBalances[selectedCoin.symbol.toUpperCase()] || 0) <= 0} className={`p-4 rounded-xl flex flex-col items-center gap-2 ${(coinBalances[selectedCoin.symbol.toUpperCase()] || 0) > 0 ? 'bg-slate-800 text-white' : 'bg-slate-800/50 text-slate-500'}`}><ArrowUpRight />Enviar</button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL RECIBIR */}
      <AnimatePresence>
        {modalType === "receive" && selectedCoin && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setModalType(null)}>
            <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} onClick={(e) => e.stopPropagation()} className="w-full max-w-md bg-slate-900 p-8 rounded-3xl text-center relative">
              <button onClick={() => setModalType(null)} className="absolute top-4 right-4 text-white"><X /></button>
              <h3 className="text-2xl font-bold text-white mb-4">Recibir {selectedCoin.name}</h3>
              <div className="bg-white p-4 inline-block rounded-xl mb-4"><QRCodeSVG value={depositAddresses[selectedCoin.symbol] || ""} size={200} /></div>
              <div className="bg-slate-800 p-4 rounded-xl flex justify-between items-center">
                <span className="text-sm font-mono text-slate-300 truncate">{depositAddresses[selectedCoin.symbol]}</span>
                <button onClick={() => { navigator.clipboard.writeText(depositAddresses[selectedCoin.symbol]); setCopied(true); setTimeout(() => setCopied(false), 2000); }} className="text-indigo-400">{copied ? <CheckCircle2 className="text-emerald-400" /> : <Copy />}</button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL ENVIAR */}
      <AnimatePresence>
        {modalType === "send" && selectedCoin && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setModalType(null)}>
            <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} onClick={(e) => e.stopPropagation()} className="w-full max-w-md bg-slate-900 p-8 rounded-3xl relative">
              <button onClick={() => setModalType(null)} className="absolute top-4 right-4 text-white"><X /></button>
              <h3 className="text-2xl font-bold text-white mb-4">Enviar {selectedCoin.symbol}</h3>
              
              <form onSubmit={handleSend} className="space-y-4">
                <input type="text" placeholder="Dirección de destino" value={sendAddress} onChange={e => setSendAddress(e.target.value)} required className="w-full p-3 rounded-xl bg-slate-800 text-white border border-slate-700" />
                
                <div>
                  <div className="flex justify-between text-xs text-slate-400 mb-1">
                    <span>Cantidad a enviar</span>
                    <span>Disponible: €{currentBalanceEur.toFixed(3)}</span> 
                  </div>
                  <div className="relative">
                    <input type="number" step="any" placeholder="0.00" value={sendAmount} onChange={e => setSendAmount(e.target.value)} required className="w-full p-3 rounded-xl bg-slate-800 text-white border border-slate-700 pr-12" />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold">€</span>
                  </div>
                  
                  {sendAmount && (
                    <p className="text-xs text-slate-400 mt-2 text-right">
                      ≈ {cryptoAmount.toFixed(6)} {selectedCoin.symbol.toUpperCase()}
                    </p>
                  )}
                </div>

                <div className="bg-slate-800/50 p-3 rounded-xl border border-slate-700 text-xs space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-slate-400">Límites permitidos:</span>
                    <span className={!isValidAmount && sendAmount ? "text-red-400 font-bold" : "text-emerald-400"}>
                      0.03€ - 50€
                    </span>
                  </div>
                  {sendAmount && (
                    <div className="flex justify-between items-center">
                      <span className="text-slate-400">Comisión de envío:</span>
                      <span className="text-white">€{calculatedFeeEur.toFixed(3)}</span>
                    </div>
                  )}
                  
                  {!hasEnoughBalance && sendAmount && (
                    <div className="flex flex-col text-red-400 gap-1 mt-2 pt-2 border-t border-red-500/20">
                      <span className="font-semibold">Saldo insuficiente.</span>
                      <span className="text-[10px]">
                        Necesitas €{totalNeededEur.toFixed(3)} (envío + comisión) pero solo tienes €{currentBalanceEur.toFixed(3)}.
                        <br/>El máximo que puedes enviar ahora es <strong>€{maxSendableEur > 0 ? maxSendableEur.toFixed(2) : "0.00"}</strong>.
                      </span>
                    </div>
                  )}
                </div>
                
                {sendError && <div className="p-3 bg-red-500/10 text-red-400 text-xs rounded-lg flex items-center gap-2"><AlertCircle size={14} className="flex-shrink-0" />{sendError}</div>}
                {sendSuccess && <div className="p-3 bg-emerald-500/10 text-emerald-400 text-xs rounded-lg flex flex-col gap-2"><div className="flex items-center gap-2"><CheckCircle2 size={14} />{sendSuccess}</div>{explorerUrl && <a href={explorerUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 underline">Ver en Blockchair <ExternalLink size={12} /></a>}</div>}

                <button 
                  type="submit" 
                  disabled={isSending || !isValidAmount || !hasEnoughBalance} 
                  className="w-full bg-indigo-500 p-3 rounded-xl text-white font-bold disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isSending ? <Loader2 className="animate-spin" /> : <Send />} 
                  Confirmar Envío
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
