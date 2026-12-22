import { formatCurrencyBR } from "../../utils/money";
import type { Product } from "../products/productTypes";
import type { Tag } from "../tags/tagTypes";
import { isProductVariationTag } from "../tags/tagConfig";
import type { StoreProfile } from "../store-profile/storeProfileTypes";
import type { Order } from "./orderTypes";
import {
  formatDateTimeBR,
  getOrderCashPaid,
  getOrderBalanceInfo,
  getOrderGeneratedCreditAmount,
  getOrderItemProductName,
} from "./orderUtils";

export interface OrderReceiptSummaryRow {
  label: string;
  value: string;
}

export interface OrderReceiptDocument {
  title: "Pedido";
  deliveryDateTime: string;
  customerName: string;
  fulfillment:
    | {
        type: "delivery";
        lines: string[];
      }
    | {
        type: "pickup";
        label: "Retirada pelo cliente";
      };
  storeTaxId?: string;
  items: Array<{
    id: string;
    name: string;
    total: string;
    details: string;
    variationLabels?: string[];
    tagLabels?: string[];
    notes?: string;
  }>;
  summary: {
    rows: OrderReceiptSummaryRow[];
    settled: boolean;
    creditGenerated?: OrderReceiptSummaryRow;
    total: string;
  };
}

function getAddressLines(address: NonNullable<Order["addressSnapshot"]>) {
  const street = `${address.street}${address.number ? `, ${address.number}` : ""}`;
  const neighborhood = [address.complement, address.neighborhood].filter(Boolean).join(" · ");
  const city = [address.city, address.state].filter(Boolean).join("/");

  return [street, neighborhood, city, address.reference ? `Referência: ${address.reference}` : null].filter(
    (line): line is string => Boolean(line),
  );
}

export interface OrderReceiptDocumentOptions {
  tags?: Tag[];
  storeProfile?: Pick<StoreProfile, "taxId" | "printTaxIdOnReceipt">;
}

function getStoreTaxId(profile?: OrderReceiptDocumentOptions["storeProfile"]) {
  if (!profile?.printTaxIdOnReceipt || !profile.taxId) return undefined;
  const digits = profile.taxId.replace(/\D/g, "");
  if (digits.length === 11) return `CPF: ${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  if (digits.length === 14) return `CNPJ: ${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
  return undefined;
}

export function createOrderReceiptDocument(
  order: Order,
  products: Product[],
  options: OrderReceiptDocumentOptions = {},
): OrderReceiptDocument {
  const tagsById = new Map((options.tags ?? []).map((tag) => [tag.id, tag]));
  const balanceInfo = getOrderBalanceInfo(order);
  const creditApplied = order.creditApplied ?? 0;
  const creditGenerated = getOrderGeneratedCreditAmount(order);
  const rows: OrderReceiptSummaryRow[] = [
    { label: "Subtotal", value: formatCurrencyBR(order.subtotal) },
  ];

  if (order.deliveryFee > 0) {
    rows.push({ label: "Entrega", value: formatCurrencyBR(order.deliveryFee) });
  }

  rows.push({ label: "Pago", value: formatCurrencyBR(getOrderCashPaid(order)) });

  if (creditApplied > 0) {
    rows.push({ label: "Crédito usado", value: formatCurrencyBR(creditApplied) });
  }

  if (balanceInfo.type === "remaining") {
    rows.push({ label: "Restante", value: formatCurrencyBR(balanceInfo.amount) });
  }

  return {
    title: "Pedido",
    deliveryDateTime: formatDateTimeBR(order.deliveryDateTime),
    customerName: order.clientName,
    fulfillment: order.addressSnapshot
      ? { type: "delivery", lines: getAddressLines(order.addressSnapshot) }
      : { type: "pickup", label: "Retirada pelo cliente" },
    ...(getStoreTaxId(options.storeProfile) ? { storeTaxId: getStoreTaxId(options.storeProfile) } : {}),
    items: order.items.map((item) => {
      const product = products.find((candidate) => candidate.id === item.productId);
      const tagIds = item.tagIds ?? product?.tagIds ?? [];
      const resolvedTags = tagIds.map((tagId) => tagsById.get(tagId)).filter((tag): tag is Tag => Boolean(tag));
      const variationLabels = resolvedTags.filter(isProductVariationTag).map((tag) => tag.label);
      const tagLabels = resolvedTags.filter((tag) => !isProductVariationTag(tag)).map((tag) => tag.label);
      return {
        id: item.id,
        name: getOrderItemProductName(item, products),
        total: formatCurrencyBR(item.total),
        details: `${item.quantity}${item.unit ? ` ${item.unit}` : ""} × ${formatCurrencyBR(item.unitPrice)}`,
        ...(variationLabels.length ? { variationLabels } : {}),
        ...(tagLabels.length ? { tagLabels } : {}),
        ...(item.notes?.trim() ? { notes: item.notes } : {}),
      };
    }),
    summary: {
      rows,
      settled: balanceInfo.type !== "remaining",
      ...(creditGenerated > 0
        ? { creditGenerated: { label: "Crédito gerado", value: formatCurrencyBR(creditGenerated) } }
        : {}),
      total: formatCurrencyBR(order.total),
    },
  };
}
