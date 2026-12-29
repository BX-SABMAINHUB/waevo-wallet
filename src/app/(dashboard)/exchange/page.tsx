// src/app/(dashboard)/exchange/page.tsx
"use client";

import { useState } from "react";
import { useWallets } from "@privy-io/react-auth";

const TOKEN_MAP: Record<string, { ticker: string; name: string }> = {
  BTC: { ticker: "btc", name: "Bitcoin" },
  LTC: { ticker: "ltc", name: "Litecoin" },
};

const MIN_AMOUNT = 0.10; // Mínimo personalizado de Waevo

export default function ExchangePage() {
  const { wallets } = useWallets();

  const [fromSymbol, setFromSymbol] = useState<string>("BTC");
  const [toSymbol, setToSymbol] = useState<string>("LTC");
  const [amount, setAmount] = useState<string>("0.10");
  const [isSwapping, setIsSwapping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [swapResult, setSwapResult] = useState<any>(null);

  const embeddedWallet = wallets.find((w) => w.walletClientType === "privy");
  const walletAddress = embeddedWallet?.address;

  const handleExecuteSwap = async () => {
    if (!walletAddress) {
      setError("No se encontró una wallet embebida. Inicia sesión para continuar.");
      return;
    }

    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount < MIN_AMOUNT) {
      setError(`El monto mínimo para intercambiar es ${MIN_AMOUNT} ${fromSymbol}.`);
      return;
    }

    setIsSwapping(true);
    setError(null);
    setSwapResult(null);

    try {
      const response = await fetch("/api/changenow/swap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromCurrency: TOKEN_MAP[fromSymbol].ticker,
          toCurrency: TOKEN_MAP[toSymbol].ticker,
          amount: amount,
          toAddress: walletAddress,
          refundAddress: walletAddress,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Error al crear la transacción.");
      } else {
        setSwapResult(data);
      }
    } catch (err: any) {
      setError(err?.message || "Error de conexión. Inténtalo de nuevo.");
    } finally {
      setIsSwapping(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-6 text-gray-900">
      <h1 className="text-3xl font-bold text-gray-900">Exchange y Cambios</h1>
      <p className="text-base text-gray-700">
        Intercambia tus criptoactivos a través de ChangeNOW. Los fondos permanecen
        bajo tu control hasta que tú envías la transacción.
      </p>

      {!walletAddress ? (
        <div className="bg-yellow-50 border border-yellow-300 rounded-lg p-4 text-yellow-900 text-base">
          No se ha detectado una wallet embebida. Inicia sesión con tu cuenta de
          Waevo para crear o conectar una.
        </div>
      ) : (
        <>
          <div className="space-y-5">
            <div>
              <label className="block text-base font-semibold text-gray-900 mb-2">
                Vender
              </label>
              <div className="flex gap-2">
                <select
                  value={fromSymbol}
                  onChange={(e) => setFromSymbol(e.target.value)}
                  className="border-2 border-gray-300 rounded-lg p-3 flex-1 text-lg font-medium text-gray-900 bg-white focus:border-blue-500 focus:outline-none"
                >
                  {Object.entries(TOKEN_MAP).map(([sym, info]) => (
                    <option key={sym} value={sym}>
                      {sym} — {info.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="any"
                  min={MIN_AMOUNT}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder={`Mín. ${MIN_AMOUNT}`}
                  className="border-2 border-gray-300 rounded-lg p-3 w-40 text-lg font-medium text-gray-900 bg-white placeholder-gray-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <p className="mt-2 text-sm text-gray-600">
                Monto mínimo: {MIN_AMOUNT} {fromSymbol}
              </p>
            </div>

            <div>
              <label className="block text-base font-semibold text-gray-900 mb-2">
                Recibir
              </label>
              <select
                value={toSymbol}
                onChange={(e) => setToSymbol(e.target.value)}
                className="border-2 border-gray-300 rounded-lg p-3 w-full text-lg font-medium text-gray-900 bg-white focus:border-blue-500 focus:outline-none"
              >
                {Object.entries(TOKEN_MAP)
                  .filter(([sym]) => sym !== fromSymbol)
                  .map(([sym, info]) => (
                    <option key={sym} value={sym}>
                      {sym} — {info.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <button
            onClick={handleExecuteSwap}
            disabled={isSwapping || !walletAddress}
            className="w-full bg-blue-600 text-white py-4 rounded-lg text-lg font-bold hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {isSwapping ? "Creando transacción..." : "Intercambiar ahora"}
          </button>

          {error && (
            <div className="bg-red-50 border-2 border-red-300 text-red-900 p-4 rounded-lg text-base font-medium">
              {error}
            </div>
          )}

          {swapResult && (
            <div className="bg-blue-50 border-2 border-blue-300 rounded-lg p-4 space-y-3">
              <p className="font-bold text-blue-900 text-lg">
                Transacción creada — envía tus fondos
              </p>
              <p className="text-base text-blue-800">
                Envía exactamente{" "}
                <strong>
                  {swapResult.amountToSend} {fromSymbol}
                </strong>{" "}
                a esta dirección de depósito:
              </p>
              <code className="block bg-blue-100 p-3 rounded text-blue-900 font-mono text-sm break-all">
                {swapResult.depositAddress}
              </code>
              <p className="text-sm text-blue-700">
                ID de transacción:{" "}
                <code className="bg-blue-100 px-1 rounded">
                  {swapResult.transactionId}
                </code>
              </p>
              <p className="text-xs text-blue-600">
                El intercambio se completará automáticamente una vez que ChangeNOW
                reciba tus fondos. Puedes rastrear el estado con el ID de
                transacción.
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
