import { describe, expect, it } from "vitest";

import type { OrderReceiptDocument } from "./orderReceiptDocument";
import { createOrderReceiptPdf } from "./orderReceiptPdf";

const receipt: OrderReceiptDocument = {
  title: "Pedido",
  deliveryDateTime: "21/12/2026 às 21:30",
  customerName: "Cliente de Teste",
  fulfillment: {
    type: "delivery",
    lines: ["Rua de Exemplo, 10", "Centro", "Saquarema/RJ"],
  },
  storeTaxId: "CNPJ: 12.345.678/0001-99",
  items: [
    {
      id: "item-1",
      name: "Produto de Teste",
      total: "R$ 20,00",
      details: "2 un × R$ 10,00",
      tagLabels: ["Congelado", "Sem lactose"],
      notes: "Manter refrigerado",
    },
  ],
  summary: {
    rows: [
      { label: "Subtotal", value: "R$ 20,00" },
      { label: "Pago", value: "R$ 10,00" },
      { label: "Restante", value: "R$ 10,00" },
    ],
    settled: false,
    total: "R$ 20,00",
  },
};

describe("createOrderReceiptPdf", () => {
  it("generates a real PDF with the thermal receipt width of 80 mm", () => {
    const pdf = createOrderReceiptPdf(receipt, { storeDisplayName: "Loja Teste" });
    const blob = pdf.output("blob");

    expect(pdf.internal.pageSize.getWidth()).toBeCloseTo(80, 2);
    expect(pdf.internal.pageSize.getHeight()).toBeGreaterThan(55);
    expect(blob.type).toBe("application/pdf");
    expect(blob.size).toBeGreaterThan(500);
  });

  it("grows the custom page height when the receipt has more content", () => {
    const shortPdf = createOrderReceiptPdf(receipt);
    const longPdf = createOrderReceiptPdf({
      ...receipt,
      items: receipt.items.map((item) => ({
        ...item,
        notes: "Observação extensa. ".repeat(45),
        tagLabels: ["Rótulo de produto com descrição detalhada. ".repeat(4)],
      })),
    });

    expect(longPdf.internal.pageSize.getWidth()).toBeCloseTo(80, 2);
    expect(longPdf.internal.pageSize.getHeight()).toBeGreaterThan(shortPdf.internal.pageSize.getHeight());
  });

  it("includes the optional Pix QR code when supplied", () => {
    const qrCanvas = document.createElement("canvas");
    qrCanvas.width = 8;
    qrCanvas.height = 8;
    const context = qrCanvas.getContext("2d");
    expect(context).not.toBeNull();
    context!.fillStyle = "#000";
    context!.fillRect(0, 0, 8, 8);

    const withoutQr = createOrderReceiptPdf(receipt).output("blob");
    const withQr = createOrderReceiptPdf(receipt, {
      pixQrDataUrl: qrCanvas.toDataURL("image/png"),
      pixAmount: 10,
    }).output("blob");

    expect(withQr.size).toBeGreaterThan(withoutQr.size);
  });
});
