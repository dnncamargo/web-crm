import { describe, expect, it } from "vitest";

import type { Product } from "../products/productTypes";
import type { Tag } from "../tags/tagTypes";
import { encodePrintJob } from "../printers/escposEncoder";
import type { PrintJob, PrintJobRaster } from "../printers/printJobTypes";
import type { Order } from "./orderTypes";
import { createOrderReceiptDocument } from "./orderReceiptDocument";
import { getOrderReceiptPixAmount } from "./orderReceiptPix";
import { createOrderReceiptPrintJob } from "./orderReceiptPrintJob";

function checksum(bytes: Uint8Array) {
  let hash = 0x811c9dc5;

  for (const byte of bytes) {
    hash = Math.imul(hash ^ byte, 0x01000193);
  }

  return (hash >>> 0).toString(16).padStart(8, "0");
}

const products: Product[] = [
  { id: "live", name: "Nome atual", active: true, tagIds: ["product-tag", "variation-maracuja"] },
];
const tags: Tag[] = [
  { id: "product-tag", label: "Congelado", slug: "congelado", entity: "product", group: "Rotulagem", active: true },
  { id: "snapshot-tag", label: "Sem lactose", slug: "sem-lactose", entity: "product", group: "Rotulagem", active: true },
  { id: "variation-maracuja", label: "Maracujá", slug: "maracuja", entity: "product", group: "Variações", active: true },
  { id: "variation-coco", label: "Coco", slug: "coco", entity: "product", group: "Variações", active: true },
];

const storeDisplayName = "Loja Teste";

function createOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: "order-1",
    clientId: "client-1",
    clientName: "Cliente Teste",
    deliveryDateTime: "data inválida para o teste",
    items: [
      { id: "item-live", productId: "live", productName: "Nome antigo", quantity: 2, unit: "kg", unitPrice: 10, total: 20 },
      { id: "item-fallback", productId: "missing", productName: "Produto salvo", quantity: 1, unitPrice: 5, total: 5 },
    ],
    subtotal: 25,
    deliveryFee: 5,
    total: 30,
    amountPaid: 10,
    orderStatus: "active",
    tagIds: [],
    ...overrides,
  };
}

describe("OrderReceiptDocument", () => {
  const logo: PrintJobRaster = {
    widthDots: 8,
    heightDots: 1,
    data: new Uint8Array([0xaa]),
  };

  it("preserves delivery address semantics without Address.label", () => {
    const document = createOrderReceiptDocument(createOrder({
      addressSnapshot: {
        label: "Casa",
        street: "Rua A",
        number: "10",
        complement: "Apto 2",
        neighborhood: "Centro",
        city: "Porto",
        state: "SP",
        reference: "Portão azul",
      },
    }), products);

    expect(document.fulfillment).toEqual({
      type: "delivery",
      lines: ["Rua A, 10", "Apto 2 · Centro", "Porto/SP", "Referência: Portão azul"],
    });
  });

  it("represents missing address as pickup", () => {
    expect(createOrderReceiptDocument(createOrder(), products).fulfillment).toEqual({
      type: "pickup",
      label: "Retirada pelo cliente",
    });
  });

  it("uses the live product name and stored fallback", () => {
    const document = createOrderReceiptDocument(createOrder(), products);

    expect(document.items.map((item) => item.name)).toEqual(["Nome atual", "Produto salvo"]);
  });

  it("separates item variations from rotulagem and keeps notes after both", () => {
    const document = createOrderReceiptDocument(createOrder({ items: [{ id: "item-1", productId: "live", productName: "Nome antigo", quantity: 2, unit: "kg", unitPrice: 10, total: 20, tagIds: ["variation-maracuja", "variation-coco", "snapshot-tag"], notes: "Em formas de acetato" }] }), products, { tags });
    expect(document.items[0]).toMatchObject({
      name: "Nome atual",
      variationLabels: ["Maracujá", "Coco"],
      tagLabels: ["Sem lactose"],
      notes: "Em formas de acetato",
    });
  });

  it("falls back to product tag references only when the order item has no tag snapshot", () => {
    const document = createOrderReceiptDocument(createOrder({ items: [{ id: "item-1", productId: "live", productName: "Nome antigo", quantity: 1, unitPrice: 10, total: 10 }] }), products, { tags });
    expect(document.items[0].variationLabels).toEqual(["Maracujá"]);
    expect(document.items[0].tagLabels).toEqual(["Congelado"]);
  });

  it("does not invent a label when no item or product tag reference exists", () => {
    const document = createOrderReceiptDocument(createOrder({ items: [{ id: "item-1", productId: "missing", productName: "Produto salvo", quantity: 1, unitPrice: 5, total: 5, tagIds: [] }] }), products, { tags });
    expect(document.items[0].tagLabels).toBeUndefined();
  });

  it("includes label, observation and enabled tax document in the ESC/POS job", () => {
    const document = createOrderReceiptDocument(createOrder({ items: [{
      id: "item-1", productId: "live", productName: "Nome antigo", quantity: 1, unitPrice: 10, total: 10, notes: "Manter refrigerado",
    }] }), products, {
      tags,
      storeProfile: { taxId: "12345678000199", printTaxIdOnReceipt: true },
    });
    const job = createOrderReceiptPrintJob(document, { columns: 48, brandName: storeDisplayName });
    const text = job.commands.filter((command) => command.type === "text").map((command) => command.text).join("\n");
    expect(text).toContain("CNPJ: 12.345.678/0001-99");
    expect(text).toContain("#Congelado");
    expect(text).toContain("Maracujá");
    expect(text).not.toContain("Rótulo:");
    expect(text).not.toContain("Observação:");
    expect(text).toContain("Manter refrigerado");
    expect(job.commands).toContainEqual({ type: "italic", enabled: true });
    expect(job.commands).toContainEqual({ type: "italic", enabled: false });
  });

  it("wraps long label and observation text in thermal print columns", () => {
    const longLabel = "Produto artesanal com informação complementar extensa para quebra de linha";
    const document = createOrderReceiptDocument(createOrder({ items: [{
      id: "item-1", productId: "live", productName: "Nome antigo", quantity: 1, unitPrice: 10, total: 10,
      notes: "Observação bastante extensa que também precisa quebrar corretamente na largura disponível do cupom térmico",
    }] }), products, { tags: [{ ...tags[0], label: longLabel }] });
    const job = createOrderReceiptPrintJob(document, { columns: 32, brandName: storeDisplayName });
    const textLines = job.commands.filter((command) => command.type === "text");
    expect(textLines.some((command) => command.text.includes("Produto artesanal"))).toBe(true);
    expect(textLines.some((command) => command.text.startsWith("Rótulo:"))).toBe(false);
    expect(textLines.some((command) => command.text.startsWith("Observação:"))).toBe(false);
    expect(textLines.some((command) => command.text.startsWith("Observação bastante extensa"))).toBe(true);
    expect(textLines.every((command) => command.text.length <= 32)).toBe(true);
  });

  it("formats CPF and CNPJ only when printing is enabled", () => {
    expect(createOrderReceiptDocument(createOrder(), products, { storeProfile: { taxId: "12345678901", printTaxIdOnReceipt: true } }).storeTaxId).toBe("CPF: 123.456.789-01");
    expect(createOrderReceiptDocument(createOrder(), products, { storeProfile: { taxId: "12345678000199", printTaxIdOnReceipt: true } }).storeTaxId).toBe("CNPJ: 12.345.678/0001-99");
    expect(createOrderReceiptDocument(createOrder(), products, { storeProfile: { taxId: "12345678000199", printTaxIdOnReceipt: false } }).storeTaxId).toBeUndefined();
    expect(createOrderReceiptDocument(createOrder(), products, { storeProfile: { printTaxIdOnReceipt: true } }).storeTaxId).toBeUndefined();
  });

  it("derives generated credit from canonical cash and applied credit", () => {
    const document = createOrderReceiptDocument(createOrder({
      amountPaid: 10,
      creditApplied: 5,
      creditGenerated: 2,
    }), products);

    expect(document.summary.rows).toEqual([
      { label: "Subtotal", value: "R$\u00a025,00" },
      { label: "Entrega", value: "R$\u00a05,00" },
      { label: "Pago", value: "R$\u00a010,00" },
      { label: "Crédito usado", value: "R$\u00a05,00" },
      { label: "Restante", value: "R$\u00a015,00" },
    ]);
    expect(document.summary.creditGenerated).toBeUndefined();
    expect(document.summary.settled).toBe(false);
  });

  it("marks the receipt settled when effective paid amount covers the total", () => {
    const document = createOrderReceiptDocument(createOrder({ amountPaid: 25, creditApplied: 5 }), products);

    expect(document.summary.rows).toEqual([
      { label: "Subtotal", value: "R$\u00a025,00" },
      { label: "Entrega", value: "R$\u00a05,00" },
      { label: "Pago", value: "R$\u00a025,00" },
      { label: "Crédito usado", value: "R$\u00a05,00" },
    ]);
    expect(document.summary.settled).toBe(true);
  });

  it("maps a complete order receipt to deterministic ESC/POS bytes", () => {
    const document = createOrderReceiptDocument(createOrder({
      addressSnapshot: {
        label: "Casa",
        street: "Rua A",
        number: "10",
        city: "Porto",
        state: "SP",
      },
      amountPaid: 30,
      items: [{
        id: "item-1",
        productId: "live",
        productName: "Nome antigo",
        quantity: 2,
        unit: "kg",
        unitPrice: 10,
        total: 20,
        notes: "Sem açúcar",
      }],
      subtotal: 20,
      deliveryFee: 10,
      total: 30,
    }), products);
    const job = createOrderReceiptPrintJob(document, {
      columns: 48,
      brandName: storeDisplayName,
    });
    const bytes = encodePrintJob(job);

    expect(job.commands.filter((command) => command.type === "text").every((command) => command.text.length <= 48)).toBe(true);
    expect(checksum(bytes)).toBe("bcaf34d3");
    expect(Array.from(bytes.slice(-4))).toEqual([0x1d, 0x56, 0x42, 0x01]);
  });

  it("places the raster logo before the receipt without duplicating the brand text", () => {
    const document = createOrderReceiptDocument(createOrder(), products);
    const job = createOrderReceiptPrintJob(document, {
      columns: 48,
      brandName: storeDisplayName,
      logo,
    });
    const rasterIndex = job.commands.findIndex((command) => command.type === "raster");
    const titleIndex = job.commands.findIndex(
      (command) => command.type === "text" && command.text === "Pedido",
    );

    expect(job.commands.slice(0, 6)).toEqual([
      { type: "alignment", alignment: "center" },
      { type: "raster", raster: logo },
      { type: "feed", lines: 1 },
      { type: "bold", enabled: true },
      { type: "text", text: "Pedido" },
      { type: "bold", enabled: false },
    ]);
    expect(rasterIndex).toBeGreaterThanOrEqual(0);
    expect(rasterIndex).toBeLessThan(titleIndex);
    expect(job.commands.filter((command) => command.type === "text" && command.text === storeDisplayName)).toHaveLength(0);
    expect(job.commands.filter((command) => command.type === "cut")).toHaveLength(1);
    const bytes = encodePrintJob(job);

    expect(Array.from(bytes.slice(5, 17))).toEqual([
      0x1b, 0x61, 0x01,
      0x1d, 0x76, 0x30, 0x00, 0x01, 0x00, 0x01, 0x00, 0xaa,
    ]);
    expect(Array.from(bytes.slice(-4))).toEqual([0x1d, 0x56, 0x42, 0x01]);
  });

  it("uses a centered bold textual brand fallback when the logo is unavailable", () => {
    const document = createOrderReceiptDocument(createOrder(), products);
    const job = createOrderReceiptPrintJob(document, {
      columns: 48,
      brandName: storeDisplayName,
    });

    expect(job.commands.slice(0, 8)).toEqual([
      { type: "alignment", alignment: "center" },
      { type: "bold", enabled: true },
      { type: "text", text: storeDisplayName },
      { type: "bold", enabled: false },
      { type: "bold", enabled: true },
      { type: "text", text: "Pedido" },
      { type: "bold", enabled: false },
      { type: "text", text: "Entrega: data inválida para o teste" },
    ]);
    expect(job.commands.filter((command) => command.type === "cut")).toHaveLength(1);
    expect(Array.from(encodePrintJob(job)).slice(-4)).toEqual([0x1d, 0x56, 0x42, 0x01]);
  });

  it("places the optional Pix raster centered before the final feed and cut", () => {
    const pixQr: PrintJobRaster = {
      widthDots: 8,
      heightDots: 1,
      data: new Uint8Array([0x55]),
    };
    const pixOrder = createOrder({ total: 100, amountPaid: 30, creditApplied: 20 });
    const pixAmount = getOrderReceiptPixAmount(pixOrder);
    const document = createOrderReceiptDocument(pixOrder, products);
    const job = createOrderReceiptPrintJob(document, {
      columns: 48,
      brandName: storeDisplayName,
      pixQr,
      pixAmount: pixAmount ?? undefined,
    });
    const rasterIndex = job.commands.findIndex(
      (command) => command.type === "raster" && command.raster === pixQr,
    );
    const cutIndex = job.commands.findIndex((command) => command.type === "cut");

    expect(job.commands[rasterIndex - 1]).toEqual({ type: "alignment", alignment: "center" });
    const amountIndex = job.commands.findIndex(
      (command) => command.type === "keyValue" && command.label === "Valor Pix:",
    );
    expect(amountIndex).toBeGreaterThan(-1);
    expect(amountIndex).toBeLessThan(rasterIndex);
    expect(job.commands[amountIndex]).toEqual({
      type: "keyValue",
      label: "Valor Pix:",
      value: "R$ 50,00",
      valueBold: true,
    });
    expect(job.commands.some((command) => command.type === "text" && command.text === "540550.00")).toBe(false);
    expect(rasterIndex).toBeGreaterThan(-1);
    expect(rasterIndex).toBeLessThan(cutIndex);
    expect(job.commands.slice(rasterIndex + 1)).toEqual([
      { type: "feed", lines: 3 },
      { type: "cut", mode: "partial" },
    ]);
    expect(job.commands.filter((command) => command.type === "text").some((command) => command.text.includes("540"))).toBe(false);

    const bytes = encodePrintJob(job);
    expect(Array.from(bytes)).toContain(0x55);
    expect(Array.from(bytes.slice(-4))).toEqual([0x1d, 0x56, 0x42, 0x01]);
  });

  it("bolds requested headings, the customer label, and currency values", () => {
    const document = createOrderReceiptDocument(createOrder({ creditApplied: 5, creditGenerated: 2 }), products);
    const job = createOrderReceiptPrintJob(document, {
      columns: 48,
      brandName: storeDisplayName,
    });
    type KeyValueCommand = Extract<PrintJob["commands"][number], { type: "keyValue" }>;
    const keyValueCommands = job.commands.filter(
      (command): command is KeyValueCommand => command.type === "keyValue",
    );

    for (const text of ["Pedido", "Entrega", "Itens", "Resumo"]) {
      const index = job.commands.findIndex(
        (command) => command.type === "text" && command.text === text,
      );

      expect(job.commands[index - 1]).toEqual({ type: "bold", enabled: true });
      expect(job.commands[index + 1]).toEqual({ type: "bold", enabled: false });
    }

    expect(keyValueCommands.find((command) => command.label === "Cliente:")).toMatchObject({
      labelBold: true,
    });

    const currencyRows = keyValueCommands.filter(
      (command) => command.label !== "TOTAL" && command.value.startsWith("R$"),
    );
    expect(currencyRows.length).toBeGreaterThan(0);
    expect(currencyRows.every((command) => command.valueBold)).toBe(true);

    const totalIndex = job.commands.findIndex(
      (command) => command.type === "keyValue" && command.label === "TOTAL",
    );
    expect(job.commands[totalIndex - 1]).toEqual({ type: "bold", enabled: true });
    expect(job.commands[totalIndex + 1]).toEqual({ type: "bold", enabled: false });
  });
});
