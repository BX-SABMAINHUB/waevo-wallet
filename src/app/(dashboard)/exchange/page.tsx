// src/app/(dashboard)/exchange/page.tsx
"use client";

import { useState, useMemo } from "react";
import { useWallets, useSwap, usePrivy } from "@privy-io/react-auth";

// ---------------------------------------------------------------------------
// 1. CONFIGURACIÓN DE TOKENS Y CADENAS SOPORTADAS
// ---------------------------------------------------------------------------
const TOKEN_MAP: Record<string, { chainId: string; address: string; decimals: number }> = {
  ETH:   { chainId: "eip155:1",    address: "native",                                     decimals: 18 },
  USDC:  { chainId: "eip155:1",    address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", decimals: 6  },
  USDT:  { chainId: "eip155:1",    address: "0xdAC17F958D2ee523a2206206994597C13D831ec7", decimals: 6  },
  DAI:   { chainId: "eip155:1",    address: "0x6B175474E89094C44Da98b954EedeAC495271d0F", decimals: 18 },
  MATIC: { chainId: "eip155:137",  address: "native",                                     decimals: 18 },
  // Añade aquí más tokens según los necesites
};

// ---------------------------------------------------------------------------
// 2. COMPONENTE PRINCIPAL
// ---------------------------------------------------------------------------
export default function ExchangePage() {
  const { wallets } = useWallets();
  const { swap } = useSwap(); // Solo necesitamos el método swap
  const { user } = usePrivy();

  const [fromSymbol, setFromSymbol] = useState<string>("ETH");
  const [toSymbol, setToSymbol]     = useState<string>("USDC");
  const [amount, setAmount]         = useState<string>("0.01");
  const [isSwapping, setIsSwapping] = useState(false);
  const [error, setError]           = useState<string | null>(null);
  const [swapResult, setSwapResult] = useState<any>(null);

  // Wallet embebida de Privy
  const embeddedWallet = useMemo(
    () => wallets.find((w) => w.walletClientType === "privy"),
    [wallets]
  );
  const walletId = embeddedWallet?.id;

  // -------------------------------------------------------------------------
  // 3. EJECUTAR EL SWAP DIRECTAMENTE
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

    // Convertir a la unidad más pequeña del token (wei, etc.)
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
          // Si es cross-chain, añade destination.caip2 y destination_address
          ...(fromToken.chainId !== toToken.chainId
            ? {
                caip2: toToken.chainId,
                destination_address: embeddedWallet?.address,
              }
            : {}),
        },
        base_amount: baseAmount,
        amount_type: "exact_input",
        slippage_bps: 50, // 0.5% de tolerancia
      });

      setSwapResult(action);
    } catch (err: any) {
      console.error("Error al ejecutar el swap:", err);
      setError(
        err?.message || "El intercambio falló. Revisa tu saldo o inténtalo más tarde."
      );
    } finally {
      setIsSwapping(false);
    }
  };

  // -------------------------------------------------------------------------
  // 4. RENDERIZADO
  // -------------------------------------------------------------------------
  return (
    <div className="max-w-2xl mx-auto p-6 space-y-6">
      <h1 className="text-2xl font-bold">Exchange y Cambios</h1>
      <p className="text-gray-600">
        Intercambia tus criptoactivos directamente desde tu wallet. Los fondos
        permanecen bajo tu control.
      </p>

      {!walletId ? (
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 text-yellow-800">
          No se ha detectado una wallet embebida. Inicia sesión con tu cuenta de
          Waevo para crear o conectar una.
        </div>
      ) : (
        <>
          {/* Selectores de token y cantidad */}
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">Vender</label>
              <div className="flex gap-2">
                <select
                  value={fromSymbol}
                  onChange={(e) => setFromSymbol(e.target.value)}
                  className="border rounded-lg p-2 flex-1"
                >
                  {Object.keys(TOKEN_MAP).map((sym) => (
                    <option key={sym} value={sym}>
                      {sym}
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
                  className="border rounded-lg p-2 w-32"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">Recibir</label>
              <select
                value={toSymbol}
                onChange={(e) => setToSymbol(e.target.value)}
                className="border rounded-lg p-2 w-full"
              >
                {Object.keys(TOKEN_MAP)
                  .filter((sym) => sym !== fromSymbol)
                  .map((sym) => (
                    <option key={sym} value={sym}>
                      {sym}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {/* Botón de ejecución */}
          <button
            onClick={handleExecuteSwap}
            disabled={isSwapping || !walletId}
            className="w-full bg-blue-600 text-white py-3 rounded-lg font-semibold hover:bg-blue-700 disabled:opacity-50"
          >
            {isSwapping ? "Intercambiando..." : "Intercambiar ahora"}
          </button>

          {/* Mensaje de error */}
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-lg text-sm">
              {error}
            </div>
          )}

          {/* Resultado del swap */}
          {swapResult && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
              <p className="font-semibold text-blue-800">
                Intercambio en proceso
              </p>
              <p className="text-sm text-blue-700 mt-1">
                ID de acción:{" "}
                <code className="bg-blue-100 px-1 rounded">
                  {swapResult.id}
                </code>
              </p>
              <p className="text-xs text-blue-600 mt-2">
                El estado se actualizará automáticamente cuando la transacción se
                confirme on-chain. Puedes consultarlo más tarde.
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
