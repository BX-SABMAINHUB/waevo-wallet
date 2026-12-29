// src/app/(dashboard)/exchange/page.tsx
"use client";

import { useState } from "react";
import { useWallets, useSwap, usePrivy } from "@privy-io/react-auth";

// ---------------------------------------------------------------------------
// 1. TOKENS SOPORTADOS (BTC y LTC)
// ---------------------------------------------------------------------------
// Nota: Privy useSwap no soporta cadenas UTXO. Estos valores son
// placeholder para la UI; consulta las alternativas al final del mensaje.
const TOKEN_MAP: Record<string, { chainId: string; address: string; decimals: number; name: string }> = {
  BTC: { chainId: "bip122:000000000019d6689c085ae165831e93", address: "native", decimals: 8, name: "Bitcoin" },
  LTC: { chainId: "bip122:12a765e31ffd4059bada1e25190f6e98", address: "native", decimals: 8, name: "Litecoin" },
};

// ---------------------------------------------------------------------------
// 2. COMPONENTE PRINCIPAL
// ---------------------------------------------------------------------------
export default function ExchangePage() {
  const { wallets } = useWallets();
  const { swap } = useSwap();
  const { user } = usePrivy();

  const [fromSymbol, setFromSymbol] = useState<string>("BTC");
  const [toSymbol, setToSymbol]     = useState<string>("LTC");
  const [amount, setAmount]         = useState<string>("0.001");
  const [isSwapping, setIsSwapping] = useState(false);
  const [error, setError]           = useState<string | null>(null);
  const [swapResult, setSwapResult] = useState<any>(null);

  const walletId = user?.wallet?.id;
  const embeddedWallet = wallets.find((w) => w.walletClientType === "privy");
  const walletAddress = embeddedWallet?.address;

  // -------------------------------------------------------------------------
  // 3. EJECUTAR EL SWAP
  // -------------------------------------------------------------------------
  const handleExecuteSwap = async () => {
    if (!walletId) {
      setError("No se encontró una wallet embebida. Inicia sesión para continuar.");
      return;
    }

    const fromToken = TOKEN_MAP[fromSymbol];
    const toToken   = TOKEN_MAP[toSymbol];
    if (!fromToken || !toToken) {
      setError("Token no soportado. Selecciona otro par.");
      return;
    }

    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      setError("Introduce una cantidad válida.");
      return;
    }

    const baseAmount = BigInt(
      Math.floor(parsedAmount * 10 ** fromToken.decimals)
    ).toString();

    setIsSwapping(true);
    setError(null);
    setSwapResult(null);

    try {
      const action = await swap(walletId, {
        source: {
          caip2: fromToken.chainId,
          asset_address: fromToken.address,
        },
        destination: {
          asset_address: toToken.address,
          ...(fromToken.chainId !== toToken.chainId
            ? { caip2: toToken.chainId, destination_address: walletAddress }
            : {}),
        },
        base_amount: baseAmount,
        amount_type: "exact_input",
        slippage_bps: 100, // 1% para activos volátiles como BTC/LTC
      });

      setSwapResult(action);
    } catch (err: any) {
      console.error("Error al ejecutar el swap:", err);
      setError(
        err?.message ||
          "El intercambio falló. Esta operación no está soportada por Privy para BTC/LTC."
      );
    } finally {
      setIsSwapping(false);
    }
  };

  // -------------------------------------------------------------------------
  // 4. RENDERIZADO
  // -------------------------------------------------------------------------
  return (
    <div className="max-w-2xl mx-auto p-6 space-y-6 text-gray-900">
      <h1 className="text-3xl font-bold text-gray-900">Exchange y Cambios</h1>
      <p className="text-base text-gray-700">
        Intercambia tus criptoactivos directamente desde tu wallet. Los fondos
        permanecen bajo tu control.
      </p>

      {!walletId ? (
        <div className="bg-yellow-50 border border-yellow-300 rounded-lg p-4 text-yellow-900 text-base">
          No se ha detectado una wallet embebida. Inicia sesión con tu cuenta de
          Waevo para crear o conectar una.
        </div>
      ) : (
        <>
          {/* Selector de cantidad y token origen */}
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
                  min="0"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Cantidad"
                  className="border-2 border-gray-300 rounded-lg p-3 w-40 text-lg font-medium text-gray-900 bg-white placeholder-gray-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Selector de token destino */}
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

          {/* Botón principal */}
          <button
            onClick={handleExecuteSwap}
            disabled={isSwapping || !walletId}
            className="w-full bg-blue-600 text-white py-4 rounded-lg text-lg font-bold hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {isSwapping ? "Intercambiando..." : "Intercambiar ahora"}
          </button>

          {/* Mensaje de error */}
          {error && (
            <div className="bg-red-50 border-2 border-red-300 text-red-900 p-4 rounded-lg text-base font-medium">
              {error}
            </div>
          )}

          {/* Resultado del swap */}
          {swapResult && (
            <div className="bg-blue-50 border-2 border-blue-300 rounded-lg p-4">
              <p className="font-bold text-blue-900 text-lg">
                Intercambio en proceso
              </p>
              <p className="text-base text-blue-800 mt-2">
                ID de acción:{" "}
                <code className="bg-blue-100 px-2 py-0.5 rounded text-blue-900 font-mono">
                  {swapResult.id}
                </code>
              </p>
              <p className="text-sm text-blue-700 mt-2">
                El estado se actualizará automáticamente cuando la transacción se
                confirme on-chain.
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
