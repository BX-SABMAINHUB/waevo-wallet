// src/app/api/changenow/swap/route.ts
import { NextRequest, NextResponse } from "next/server";

const CHANGENOW_API_KEY = process.env.CHANGENOW_API_KEY!;
const BASE_URL = "https://api.changenow.io/v2";

export async function POST(req: NextRequest) {
  try {
    if (!CHANGENOW_API_KEY) {
      return NextResponse.json(
        { error: "API key de ChangeNOW no configurada en el servidor." },
        { status: 500 }
      );
    }

    const { fromCurrency, toCurrency, amount, toAddress, refundAddress } =
      await req.json();

    if (!fromCurrency || !toCurrency || !amount || !toAddress) {
      return NextResponse.json(
        { error: "Faltan parámetros obligatorios." },
        { status: 400 }
      );
    }

    // 1. Consultar el mínimo real de ChangeNOW para este par
    const minUrl = `${BASE_URL}/exchange/min-amount?fromCurrency=${fromCurrency}&toCurrency=${toCurrency}&fromNetwork=${fromCurrency}&toNetwork=${toCurrency}&api_key=${CHANGENOW_API_KEY}`;
    const minRes = await fetch(minUrl, { cache: "no-store" });
    const minData = await minRes.json();

    if (minData.minAmount && parseFloat(amount) < parseFloat(minData.minAmount)) {
      return NextResponse.json(
        {
          error: `El mínimo para este par es ${minData.minAmount} ${fromCurrency.toUpperCase()}.`,
        },
        { status: 400 }
      );
    }

    // 2. Crear la transacción con el campo "address" (no "toAddress")
    const createUrl = `${BASE_URL}/exchange`;
    const payload = {
      fromCurrency,
      toCurrency,
      fromAmount: amount,
      address: toAddress,           // ⬅️ CAMBIO CLAVE: ChangeNOW espera "address"
      refundAddress: refundAddress || toAddress,
      flow: "standard",
      type: "direct",
    };

    const createRes = await fetch(createUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-changenow-api-key": CHANGENOW_API_KEY,
      },
      body: JSON.stringify(payload),
    });

    const orderData = await createRes.json();

    if (!createRes.ok) {
      return NextResponse.json(
        { error: orderData.message || "Error al crear la transacción." },
        { status: createRes.status }
      );
    }

    // 3. Devolver los datos al frontend
    return NextResponse.json({
      transactionId: orderData.id,
      depositAddress: orderData.payinAddress,
      amountToSend: orderData.fromAmount,
      status: orderData.status,
    });
  } catch (error: any) {
    console.error("Error en ChangeNOW swap:", error);
    return NextResponse.json(
      { error: error?.message || "Error interno del servidor." },
      { status: 500 }
    );
  }
}
