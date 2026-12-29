// src/app/(dashboard)/exchange/page.tsx
"use client";

import { useState, useEffect, useMemo } from "react";
import { useWallets, useSwap, usePrivy } from "@privy-io/react-auth";

// ---------------------------------------------------------------------------
// 1. CONFIGURACIÓN DE TOKENS Y CADENAS SOPORTADAS
// ---------------------------------------------------------------------------
// Mapea los símbolos que muestra tu UI a los parámetros que espera Privy.
// Añade o modifica según los activos que quieras ofrecer en Waevo Wallet.
// ---------------------------------------------------------------------------
const TOKEN_MAP: Record<string, { chainId: string; address: string; decimals: number }> = {
  ETH:   { chainId: "eip155:1",    address: "native",                                     decimals: 18 },
  USDC:  { chainId: "eip155:1",    address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", decimals: 6  },
  USDT:  { chainId: "eip155:1",    address: "0xdAC17F958D2ee523a2206206994597C13D831ec7", decimals: 6  },
  DAI:   { chainId: "eip155:1",    address: "0x6B175474E89094C44Da98b954EedeAC495271d0F", decimals: 18 },
  MATIC: { chainId: "eip155:137",  address: "native",                                     decimals: 18 },
  // Ejemplo en Base (muy recomendado por sus bajas comisiones):
  // ETH_BASE: { chainId: "eip155:8453", address: "native", decimals: 18 },
  // USDC_BASE: { chainId: "eip155:8453", address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", decimals: 6 },
};

// ---------------------------------------------------------------------------
// 2. COMPONENTE PRINCIPAL
// ---------------------------------------------------------------------------
export default function ExchangePage() {
  const { wallets } = useWallets();
  const { swap, quote } = useSwap();
  const { user } = usePrivy();

  // --- Estado de la UI ---
  const [fromSymbol, setFromSymbol] = useState<string>("ETH");
  const [toSymbol, setToSymbol]     = useState<string>("USDC");
  const [amount, setAmount]         = useState<string>("0.01");
  const [quoteData, setQuoteData]   = useState<any>(null);
  const [isLoading, setIsLoading]   = useState(false);
  const [error, setError]           = useState<string | null>(null);
  const [swapResult, setSwapResult] = useState<any>(null);
  const [isSwapping, setIsSwapping] = useState(false);

  // --- 3. OBTENER LA WALLET EMBEBIDA DE PRIVY ---
  // El método swap() requiere el ID de la wallet (no la dirección).
  const embeddedWallet = useMemo(
    () => wallets.find((w) => w.walletClientType === "privy"),
    [wallets]
  );
  const walletId = embeddedWallet?.id;

  // --- 4. LIMPIAR ESTADO AL CAMBIAR DE TOKEN ---
  useEffect(() => {
    setQuoteData(null);
    setSwapResult(null);
    setError(null);
  }, [fromSymbol, toSymbol]);

  // --- 5. OBTENER COTIZACIÓN ---
  const handleGetQuote = async () => {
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
    const baseAmount = BigInt(Math.floor(parsedAmount * 10 ** fromToken.decimals)).toString();

    setIsLoading(true);
    setError(null);
    setQuoteData(null);

    try {
      const quoteResponse = await quote(walletId, {
        source: {
          caip2: fromToken.chainId,
          asset_address: fromToken.address,
        },
        destination: {
          asset_address: toToken.address,
          // Si es cross-chain, añade destination.caip2 y destination_address
          ...(fromToken.chainId !== toToken.chainId
            ? { caip2: toToken.chainId, destination_address: embeddedWallet?.address }
            : {}),
        },
        base_amount: baseAmount,
        amount_type: "exact_input",
        slippage_bps: 50, // 0.5% de tolerancia
      });

      setQuoteData(quoteResponse);
    } catch (err: any) {
      console.error("Error al obtener la cotización:", err);
      setError(err?.message || "No se pudo obtener la cotización. Inténtalo de nuevo.");
    } finally {
      setIsLoading(false);
    }
  };

  // --- 6. EJECUTAR EL SWAP ---
  const handleExecuteSwap = async () => {
    if (!walletId || !quoteData) return;

    const fromToken = TOKEN_MAP[fromSymbol];
    const toToken   = TOKEN_MAP[toSymbol];
    const parsedAmount = parseFloat(amount);
    const baseAmount = BigInt(Math.floor(parsedAmount * 10 ** fromToken.decimals)).toString();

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
            ? { caip2: toToken.chainId, destination_address: embeddedWallet?.address }
            : {}),
        },
        base_amount: baseAmount,
        amount_type: "exact_input",
        slippage_bps: 50,
      });

      setSwapResult(action);
      // El swap se procesa de forma asíncrona. Usa action.id para rastrear el estado
      // con useWalletActions o mediante webhooks en tu backend.
    } catch (err: any) {
      console.error("Error al ejecutar el swap:", err);
      setError(err?.message || "El intercambio falló. Revisa tu saldo o inténtalo más tarde.");
    } finally {
      setIsSwapping(false);
    }
  };

  // --- 7. RENDERIZADO ---
  return (
    <div className="max-w-2xl mx-auto p-6 space-y-6">
      <h1 className="text-2xl font-bold">Exchange y Cambios</h1>
      <p className="text-gray-600">
        Intercambia tus criptoactivos directamente desde tu wallet. Los fondos permanecen bajo tu control.
      </p>

      {!walletId ? (
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 text-yellow-800">
          No se ha detectado una wallet embebida. Inicia sesión con tu cuenta de Waevo para crear o conectar una.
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
                    <option key={sym} value={sym}>{sym}</option>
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
                    <option key={sym} value={sym}>{sym}</option>
                  ))}
              </select>
            </div>
          </div>

          {/* Botón para cotizar */}
          <button
            onClick={handleGetQuote}
            disabled={isLoading || !walletId}
            className="w-full bg-blue-600 text-white py-3 rounded-lg font-semibold hover:bg-blue-700 disabled:opacity-50"
          >
            {isLoading ? "Obteniendo cotización..." : "Obtener cotización"}
          </button>

          {/* Mensaje de error */}
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-lg text-sm">
              {error}
            </div>
          )}

          {/* Panel de cotización y confirmación */}
          {quoteData && (
            <div className="bg-gray-50 border rounded-lg p-4 space-y-2">
              <p className="text-sm">
                <span className="font-semibold">Recibirás aproximadamente:</span>{" "}
                {quoteData.estimated_output} {toSymbol}
              </p>
              <p className="text-xs text-gray-500">
                Gas estimado: {quoteData.gas_estimate ?? "No disponible"}
              </p>
              <button
                onClick={handleExecuteSwap}
                disabled={isSwapping}
                className="w-full bg-green-600 text-white py-2 rounded-lg font-semibold hover:bg-green-700 disabled:opacity-50 mt-2"
              >
                {isSwapping ? "Intercambiando..." : "Confirmar intercambio"}
              </button>
            </div>
          )}

          {/* Resultado del swap (acción en curso) */}
          {swapResult && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
              <p className="font-semibold text-blue-800">Intercambio en proceso</p>
              <p className="text-sm text-blue-700 mt-1">
                ID de acción: <code className="bg-blue-100 px-1 rounded">{swapResult.id}</code>
              </p>
              <p className="text-xs text-blue-600 mt-2">
                El estado se actualizará automáticamente cuando la transacción se confirme on-chain.
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
