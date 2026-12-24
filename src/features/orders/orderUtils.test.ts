import { describe, expect, it } from "vitest";

import {
  getOrderBalanceInfo,
  getOrderCashPaid,
  getOrderGeneratedCreditAmount,
  getPaymentStatus,
  isOrderPaymentCorrectable,
  parseOrderQuantity,
} from "./orderUtils";
import type { Order, OrderPayment } from "./orderTypes";

function financial(overrides: Partial<{
  id: string;
  total: number;
  amountPaid: number;
  payments?: Array<{ id: string; amount: number; receivedAt: string | null }>;
  creditApplied?: number | null;
}> = {}) {
  return {
    id: "order-1",
    total: 100,
    amountPaid: 0,
    ...overrides,
  };
}

describe("order quantity parsing", () => {
  it("preserves fractional quantities with comma or decimal point", () => {
    expect(parseOrderQuantity("0,125")).toBe(0.125);
    expect(parseOrderQuantity("0.125")).toBe(0.125);
    expect(parseOrderQuantity("1,250")).toBe(1.25);
    expect(parseOrderQuantity("")).toBe(0);
  });
});

describe("order payment calculations", () => {
  it("uses legacy amountPaid when payments are absent", () => {
    expect(getOrderCashPaid(financial({ amountPaid: 30 }))).toBe(30);
  });

  it("uses an empty payment history for a new unpaid order", () => {
    expect(getOrderCashPaid(financial({ amountPaid: 0, payments: [] }))).toBe(0);
  });

  it("sums installments", () => {
    expect(getOrderCashPaid(financial({
      payments: [
        { id: "p1", amount: 30, receivedAt: "2026-10-07T10:00:00.000Z" },
        { id: "p2", amount: 20, receivedAt: "2026-10-07T11:00:00.000Z" },
      ],
    }))).toBe(50);
  });

  it.each([
    [30, 70, "remaining"],
    [50, 50, "remaining"],
    [100, 0, "settled"],
  ] as const)("calculates %s cash as %s %s", (cash, amount, type) => {
    const info = getOrderBalanceInfo(financial({ amountPaid: cash }));

    expect(info.amount).toBe(amount);
    expect(info.type).toBe(type);
  });

  it("derives overpayment credit from effective paid", () => {
    const order = financial({ amountPaid: 130 });

    expect(getOrderGeneratedCreditAmount(order)).toBe(30);
    expect(getPaymentStatus(order)).toBe("paid");
  });

  it("allows applied and generated credit to coexist", () => {
    expect(getOrderGeneratedCreditAmount(financial({ amountPaid: 90, creditApplied: 20 }))).toBe(10);
  });

  it("settles a fully credit-funded order without generating credit", () => {
    const order = financial({ total: 30, amountPaid: 0, payments: [], creditApplied: 30 });

    expect(getPaymentStatus(order)).toBe("paid");
    expect(getOrderGeneratedCreditAmount(order)).toBe(0);
  });

  it("keeps payment status independent from operational order status", () => {
    const completedUnpaidOrder = {
      total: 100,
      amountPaid: 0,
      payments: [],
      creditApplied: 0,
      orderStatus: "completed" as const,
    };

    expect(getPaymentStatus(completedUnpaidOrder)).toBe("unpaid");
  });

  it("gives payments precedence over stale amountPaid", () => {
    const order = financial({
      amountPaid: 999,
      payments: [{ id: "p1", amount: 50, receivedAt: null }],
    });

    expect(getOrderCashPaid(order)).toBe(50);
    expect(getOrderBalanceInfo(order).amount).toBe(50);
    expect(getPaymentStatus(order)).toBe("partial");
  });

  it("uses cents for an exact settlement despite floating-point representations", () => {
    const order = financial({
      total: 0.1 + 0.2,
      amountPaid: 0.3,
      payments: [{ id: "payment", amount: 0.3, receivedAt: null }],
    });

    expect(getOrderBalanceInfo(order)).toMatchObject({ type: "settled", amount: 0, rawBalance: 0 });
    expect(getPaymentStatus(order)).toBe("paid");
  });

  it("sums installments in cents before calculating an exact settlement", () => {
    const order = financial({
      total: 300.3,
      amountPaid: 300.3,
      payments: [
        { id: "first", amount: 100.1, receivedAt: null },
        { id: "second", amount: 200.2, receivedAt: null },
      ],
    });

    expect(getPaymentStatus(order)).toBe("paid");
    expect(getOrderBalanceInfo(order)).toMatchObject({ type: "settled", amount: 0, rawBalance: 0 });
    expect(getOrderGeneratedCreditAmount(order)).toBe(0);
  });

  it("keeps real partial and excess installment payments distinct", () => {
    const partial = financial({
      total: 300.3,
      amountPaid: 300.29,
      payments: [
        { id: "first", amount: 100.1, receivedAt: null },
        { id: "second", amount: 200.19, receivedAt: null },
      ],
    });
    const excess = financial({
      total: 300.3,
      amountPaid: 300.31,
      payments: [
        { id: "first", amount: 100.1, receivedAt: null },
        { id: "second", amount: 200.21, receivedAt: null },
      ],
    });

    expect(getPaymentStatus(partial)).toBe("partial");
    expect(getOrderBalanceInfo(partial)).toMatchObject({ type: "remaining", amount: 0.01, rawBalance: 0.01 });
    expect(getPaymentStatus(excess)).toBe("paid");
    expect(getOrderBalanceInfo(excess)).toMatchObject({ type: "credit", amount: 0.01, rawBalance: -0.01 });
    expect(getOrderGeneratedCreditAmount(excess)).toBe(0.01);
  });

  it("keeps amountPaid as the legacy fallback when payments are absent", () => {
    const order = financial({ total: 300.3, amountPaid: 300.3, payments: undefined });

    expect(getPaymentStatus(order)).toBe("paid");
    expect(getOrderBalanceInfo(order)).toMatchObject({ type: "settled", amount: 0, rawBalance: 0 });
  });
});

describe("payment correction eligibility", () => {
  const payment: OrderPayment = { id: "payment-123", amount: 25, receivedAt: null };
  const order: Order = {
    id: "order-123",
    clientId: "client-123",
    clientName: "Cliente",
    deliveryDateTime: "2026-10-20T12:00:00.000Z",
    items: [],
    subtotal: 25,
    deliveryFee: 0,
    total: 25,
    amountPaid: 25,
    payments: [payment],
    orderStatus: "active",
    tagIds: [],
  };

  it("allows a persisted identified payment with an unknown historical date", () => {
    expect(isOrderPaymentCorrectable(order, payment)).toBe(true);
  });

  it("hides cancelled, legacy and malformed payment records", () => {
    expect(isOrderPaymentCorrectable({ ...order, orderStatus: "cancelled" }, payment)).toBe(false);
    expect(isOrderPaymentCorrectable({ ...order, payments: undefined }, payment)).toBe(false);
    expect(isOrderPaymentCorrectable(order, { ...payment, id: "legacy-order-123" })).toBe(false);
    expect(isOrderPaymentCorrectable(order, { ...payment, amount: 0 })).toBe(false);
  });
});
