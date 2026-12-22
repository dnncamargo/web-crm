import { jsPDF } from "jspdf";

import { formatCurrencyBR } from "../../utils/money";
import type { OrderReceiptDocument } from "./orderReceiptDocument";

const RECEIPT_WIDTH_MM = 80;
const RECEIPT_MARGIN_MM = 4;
const RECEIPT_CONTENT_WIDTH_MM = RECEIPT_WIDTH_MM - RECEIPT_MARGIN_MM * 2;
const POINT_TO_MM = 25.4 / 72;
const LINE_HEIGHT_FACTOR = 1.24;

type TextAlignment = "left" | "center" | "right";

interface TextOptions {
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  align?: TextAlignment;
  indentMm?: number;
  maxWidthMm?: number;
  spaceAfterMm?: number;
}

type PdfOperation =
  | {
      type: "text";
      text: string;
      x: number;
      y: number;
      fontSize: number;
      bold: boolean;
      italic: boolean;
      align: TextAlignment;
    }
  | {
      type: "key-value";
      label: string;
      value: string;
      y: number;
      fontSize: number;
      bold: boolean;
    }
  | {
      type: "image";
      dataUrl: string;
      x: number;
      y: number;
      width: number;
      height: number;
    }
  | { type: "rule"; y: number };

export interface OrderReceiptPdfOptions {
  storeDisplayName?: string;
  logoDataUrl?: string | null;
  pixQrDataUrl?: string | null;
  pixAmount?: number | null;
}

export function createOrderReceiptPdf(
  receipt: OrderReceiptDocument,
  options: OrderReceiptPdfOptions = {},
): jsPDF {
  const measureDocument = new jsPDF({
    unit: "mm",
    format: [RECEIPT_WIDTH_MM, 100],
  });
  const operations: PdfOperation[] = [];
  let cursorY = RECEIPT_MARGIN_MM;

  function addSpace(heightMm: number) {
    cursorY += heightMm;
  }

  function addText(text: string, textOptions: TextOptions = {}) {
    if (!text.trim()) return;

    const fontSize = textOptions.fontSize ?? 8;
    const bold = textOptions.bold ?? false;
    const italic = textOptions.italic ?? false;
    const fontStyle = bold ? (italic ? "bolditalic" : "bold") : (italic ? "italic" : "normal");
    const align = textOptions.align ?? "left";
    const indentMm = textOptions.indentMm ?? 0;
    const maxWidthMm = textOptions.maxWidthMm ?? RECEIPT_CONTENT_WIDTH_MM - indentMm;
    const lineHeightMm = fontSize * POINT_TO_MM * LINE_HEIGHT_FACTOR;

    measureDocument.setFont("helvetica", fontStyle);
    measureDocument.setFontSize(fontSize);
    const lines = measureDocument.splitTextToSize(text, maxWidthMm) as string[];

    for (const line of lines) {
      cursorY += lineHeightMm;
      const x = align === "center"
        ? RECEIPT_WIDTH_MM / 2
        : align === "right"
          ? RECEIPT_WIDTH_MM - RECEIPT_MARGIN_MM
          : RECEIPT_MARGIN_MM + indentMm;

      operations.push({
        type: "text",
        text: line,
        x,
        y: cursorY,
        fontSize,
        bold,
        italic,
        align,
      });
    }

    cursorY += textOptions.spaceAfterMm ?? 0.6;
  }

  function addKeyValue(label: string, value: string, fontSize = 7.6, bold = false) {
    measureDocument.setFont("helvetica", bold ? "bold" : "normal");
    measureDocument.setFontSize(fontSize);
    const availableWidth = RECEIPT_CONTENT_WIDTH_MM;
    const combinedWidth = measureDocument.getTextWidth(label) + measureDocument.getTextWidth(value) + 4;

    if (combinedWidth > availableWidth) {
      addText(`${label}: ${value}`, { fontSize, bold });
      return;
    }

    cursorY += fontSize * POINT_TO_MM * LINE_HEIGHT_FACTOR;
    operations.push({ type: "key-value", label, value, y: cursorY, fontSize, bold });
    cursorY += 0.6;
  }

  function addRule() {
    cursorY += 1.2;
    operations.push({ type: "rule", y: cursorY });
    cursorY += 2.4;
  }

  function addImage(dataUrl: string, maxWidthMm: number, maxHeightMm: number, spaceAfterMm: number) {
    try {
      const dimensions = measureDocument.getImageProperties(dataUrl);
      if (!dimensions.width || !dimensions.height) return;

      const aspectRatio = dimensions.width / dimensions.height;
      const width = Math.min(maxWidthMm, maxHeightMm * aspectRatio);
      const height = width / aspectRatio;
      const x = (RECEIPT_WIDTH_MM - width) / 2;

      operations.push({
        type: "image",
        dataUrl,
        x,
        y: cursorY,
        width,
        height,
      });
      cursorY += height + spaceAfterMm;
    } catch {
      // An unavailable/invalid image must not prevent the text receipt from being generated.
    }
  }

  function addItemHeader(name: string, total: string) {
    const fontSize = 8;
    const lineHeightMm = fontSize * POINT_TO_MM * LINE_HEIGHT_FACTOR;
    measureDocument.setFont("helvetica", "bold");
    measureDocument.setFontSize(fontSize);
    const totalWidth = measureDocument.getTextWidth(total);
    const nameWidth = Math.max(24, RECEIPT_CONTENT_WIDTH_MM - totalWidth - 3);
    const nameLines = measureDocument.splitTextToSize(name, nameWidth) as string[];

    for (let index = 0; index < nameLines.length; index += 1) {
      cursorY += lineHeightMm;
      operations.push({
        type: "text",
        text: nameLines[index],
        x: RECEIPT_MARGIN_MM,
        y: cursorY,
        fontSize,
        bold: true,
        italic: false,
        align: "left",
      });

      if (index === 0) {
        operations.push({
          type: "text",
          text: total,
          x: RECEIPT_WIDTH_MM - RECEIPT_MARGIN_MM,
          y: cursorY,
          fontSize,
          bold: true,
          italic: false,
          align: "right",
        });
      }
    }

    cursorY += 0.4;
  }

  if (options.logoDataUrl) {
    addImage(options.logoDataUrl, 22, 12, 1.4);
  } else if (options.storeDisplayName) {
    addText(options.storeDisplayName, { fontSize: 9, bold: true, align: "center", spaceAfterMm: 1.4 });
  }

  addText(receipt.title, { fontSize: 10.5, bold: true, align: "center", spaceAfterMm: 0.8 });

  if (receipt.storeTaxId) {
    addText(receipt.storeTaxId, { fontSize: 7.8, bold: true, align: "center", spaceAfterMm: 0.5 });
  }

  addText(`Entrega: ${receipt.deliveryDateTime}`, { fontSize: 7.2, align: "center", spaceAfterMm: 1.4 });
  addRule();

  addText(`Cliente: ${receipt.customerName}`, { fontSize: 7.8, spaceAfterMm: 1 });
  addText("Entrega", { fontSize: 8, bold: true, spaceAfterMm: 0.4 });

  if (receipt.fulfillment.type === "delivery") {
    for (const line of receipt.fulfillment.lines) {
      addText(line, { fontSize: 7.2, spaceAfterMm: 0.25 });
    }
  } else {
    addText(receipt.fulfillment.label, { fontSize: 7.2, spaceAfterMm: 0.25 });
  }

  addRule();
  addText("ITENS", { fontSize: 8.4, bold: true, spaceAfterMm: 1 });

  for (const item of receipt.items) {
    addItemHeader(item.name, item.total);
    addText(item.details, { fontSize: 7.2, spaceAfterMm: 0.4 });

    for (const variation of item.variationLabels ?? []) {
      addText(variation, { fontSize: 7.2, indentMm: 2, spaceAfterMm: 0.25 });
    }

    if (item.tagLabels?.length) {
      addText(item.tagLabels.map((label) => `#${label}`).join(" "), { fontSize: 7.2, indentMm: 2, spaceAfterMm: 0.4 });
    }

    if (item.notes) {
      addText(item.notes, { fontSize: 7.2, italic: true, indentMm: 2, spaceAfterMm: 0.8 });
    } else {
      addSpace(0.5);
    }
  }

  addRule();
  addText("RESUMO", { fontSize: 8.4, bold: true, spaceAfterMm: 1 });

  for (const row of receipt.summary.rows) {
    addKeyValue(row.label, row.value, 7.4);
  }

  if (receipt.summary.settled) {
    addText("Quitado", { fontSize: 7.6, bold: true, spaceAfterMm: 0.7 });
  }

  if (receipt.summary.creditGenerated) {
    addKeyValue(
      receipt.summary.creditGenerated.label,
      receipt.summary.creditGenerated.value,
      7.4,
    );
  }

  addRule();
  addKeyValue("TOTAL", receipt.summary.total, 9, true);

  if (options.pixQrDataUrl && options.pixAmount !== null && options.pixAmount !== undefined) {
    addRule();
    addText("PIX", { fontSize: 8.4, bold: true, spaceAfterMm: 0.8 });
    addKeyValue("Valor Pix:", formatCurrencyBR(options.pixAmount), 7.8, true);
    addImage(options.pixQrDataUrl, 36, 36, 1.5);
  }

  const pageHeightMm = Math.max(55, Math.ceil(cursorY + RECEIPT_MARGIN_MM));
  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: [RECEIPT_WIDTH_MM, pageHeightMm],
    compress: true,
    putOnlyUsedFonts: true,
  });

  pdf.setProperties({
    title: `Pedido - ${receipt.customerName}`,
    subject: "Cupom do pedido",
    creator: "web-crm",
  });
  pdf.setTextColor(0, 0, 0);
  pdf.setDrawColor(0, 0, 0);

  for (const operation of operations) {
    if (operation.type === "text") {
      const fontStyle = operation.bold ? (operation.italic ? "bolditalic" : "bold") : (operation.italic ? "italic" : "normal");
      pdf.setFont("helvetica", fontStyle);
      pdf.setFontSize(operation.fontSize);
      pdf.text(operation.text, operation.x, operation.y, { align: operation.align });
    } else if (operation.type === "key-value") {
      pdf.setFont("helvetica", operation.bold ? "bold" : "normal");
      pdf.setFontSize(operation.fontSize);
      pdf.text(operation.label, RECEIPT_MARGIN_MM, operation.y);
      pdf.text(operation.value, RECEIPT_WIDTH_MM - RECEIPT_MARGIN_MM, operation.y, { align: "right" });
    } else if (operation.type === "image") {
      pdf.addImage(operation.dataUrl, "PNG", operation.x, operation.y, operation.width, operation.height);
    } else {
      pdf.setLineWidth(0.15);
      pdf.line(RECEIPT_MARGIN_MM, operation.y, RECEIPT_WIDTH_MM - RECEIPT_MARGIN_MM, operation.y);
    }
  }

  return pdf;
}

export function loadReceiptImageAsPng(source: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image();

    image.addEventListener("load", () => {
      if (!image.naturalWidth || !image.naturalHeight) {
        reject(new Error("A imagem do recibo não possui dimensões válidas."));
        return;
      }

      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d");

      if (!context) {
        reject(new Error("Não foi possível preparar a imagem do recibo."));
        return;
      }

      context.drawImage(image, 0, 0);
      resolve(canvas.toDataURL("image/png"));
    }, { once: true });

    image.addEventListener("error", () => reject(new Error("Não foi possível carregar a imagem do recibo.")), { once: true });
    image.src = source;
  });
}
