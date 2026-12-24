// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";

import type { Address } from "../../addresses/addressTypes";
import type { Client } from "../../clients/clientTypes";
import type { Product } from "../../products/productTypes";
import type { NewOrderData, Order } from "../orderTypes";
import { OrderForm } from "./OrderForm";

afterEach(cleanup);

const salesUnits = ["bandeja", "cento", "kg", "unidade"];
const clients: Client[] = [
  { id: "client-1", name: "Ana Souza", active: true, favorite: false, contactFrequency: "none", contacts: [], tagIds: [] },
];
const addresses: Address[] = [];
const products: Product[] = [
  { id: "cake", name: "Bolo", active: true, suggestedPrice: 10, unit: "cento", tagIds: [] },
];

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: "order-1",
    clientId: "client-1",
    clientName: "Ana Souza",
    deliveryDateTime: "2026-11-20T12:00",
    items: [{ id: "item-1", productId: "cake", productName: "Bolo", quantity: 1, unit: "cento", unitPrice: 10, total: 10 }],
    subtotal: 10,
    deliveryFee: 0,
    total: 10,
    amountPaid: 0,
    payments: [],
    orderStatus: "active",
    tagIds: [],
    ...overrides,
  };
}

function renderForm({
  order = makeOrder(),
  availableUnits = salesUnits,
  salesUnitsLoading = false,
  availableProducts = products,
  onSave = vi.fn(async (data: NewOrderData) => {
    void data;
  }),
}: {
  order?: Order;
  availableUnits?: string[];
  salesUnitsLoading?: boolean;
  availableProducts?: Product[];
  onSave?: Mock<(data: NewOrderData) => Promise<void>>;
} = {}) {
  const view = render(
    <OrderForm
      order={order}
      orders={[order]}
      clients={clients}
      addresses={addresses}
      products={availableProducts}
      salesUnitOptions={availableUnits}
      salesUnitsLoading={salesUnitsLoading}
      onCancel={() => undefined}
      onSave={onSave}
    />,
  );
  return { onSave, rerender: view.rerender };
}

async function openItemEditor(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /Bolo/ }));
}

describe("OrderForm sales units", () => {
  it("offers active units even when active products use only cento", async () => {
    const user = userEvent.setup();
    renderForm();
    await openItemEditor(user);

    const unitSelect = screen.getByLabelText("Unidade") as HTMLSelectElement;
    expect([...unitSelect.options].map((option) => option.value)).toEqual(salesUnits);
  });

  it("preserves a historical unit while another item field changes", async () => {
    const user = userEvent.setup();
    const order = makeOrder({
      items: [{ id: "item-1", productId: "cake", productName: "Bolo", quantity: 1, unit: "kg", unitPrice: 10, total: 10 }],
    });
    const { onSave } = renderForm({ order, availableUnits: ["bandeja", "cento", "unidade"] });
    await openItemEditor(user);

    expect(screen.getByRole("option", { name: "kg (histórica)" })).toBeTruthy();
    await user.clear(screen.getByLabelText("Quantidade"));
    await user.type(screen.getByLabelText("Quantidade"), "2");
    await user.click(screen.getByRole("button", { name: "Salvar pedido" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      items: [expect.objectContaining({ id: "item-1", quantity: 2, unit: "kg", unitPrice: 10, total: 20 })],
      subtotal: 20,
      total: 20,
    })));
  });

  it("preserves an absent historical unit and settled credit when only notes change", async () => {
    const user = userEvent.setup();
    const order = makeOrder({
      items: [{ id: "item-1", productId: "cake", productName: "Bolo", quantity: 1, unitPrice: 50, total: 50 }],
      subtotal: 50,
      total: 50,
      creditApplied: 50,
    });
    const { onSave } = renderForm({ order });
    await user.type(screen.getByLabelText("Observações do pedido"), "Entregar pela manhã");
    await user.click(screen.getByRole("button", { name: "Salvar pedido" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      items: [expect.objectContaining({ id: "item-1", quantity: 1, unitPrice: 50, total: 50 })],
      subtotal: 50,
      total: 50,
      amountPaid: 0,
      creditApplied: 50,
      notes: "Entregar pela manhã",
    })));
    const savedItem = onSave.mock.calls[0]?.[0].items[0];
    expect(savedItem).not.toHaveProperty("unit");
    expect(products[0]?.unit).toBe("cento");
  });

  it("preserves an empty historical unit when only notes change", async () => {
    const user = userEvent.setup();
    const order = makeOrder({
      items: [{ id: "item-1", productId: "cake", productName: "Bolo", quantity: 1, unit: "", unitPrice: 10, total: 10 }],
    });
    const { onSave } = renderForm({ order });
    await openItemEditor(user);
    expect((screen.getByLabelText("Unidade") as HTMLSelectElement).value).toBe("");
    await user.type(screen.getByLabelText("Observações do pedido"), "Sem unidade antiga");
    await user.click(screen.getByRole("button", { name: "Salvar pedido" }));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0]?.[0].items[0]?.unit).toBe("");
  });

  it("re-evaluates settled credit after explicitly assigning a unit to a historical item", async () => {
    const user = userEvent.setup();
    const order = makeOrder({
      items: [{ id: "item-1", productId: "cake", productName: "Bolo", quantity: 1, unitPrice: 50, total: 50 }],
      subtotal: 50,
      total: 50,
      creditApplied: 50,
    });
    const { onSave } = renderForm({ order });
    await openItemEditor(user);
    await user.selectOptions(screen.getByLabelText("Unidade"), "kg");
    await user.click(screen.getByRole("button", { name: "Salvar pedido" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      items: [expect.objectContaining({ unit: "kg", quantity: 1, unitPrice: 50, total: 50 })],
      subtotal: 50,
      total: 50,
      creditApplied: null,
      creditGenerated: null,
    })));
  });

  it("keeps a missing historical unit empty when tags load asynchronously", async () => {
    const user = userEvent.setup();
    const order = makeOrder({
      items: [{ id: "item-1", productId: "cake", productName: "Bolo", quantity: 1, unitPrice: 10, total: 10 }],
    });
    const view = renderForm({ order, availableUnits: [], salesUnitsLoading: true });
    await openItemEditor(user);
    const unitSelect = screen.getByLabelText("Unidade") as HTMLSelectElement;
    expect(unitSelect.value).toBe("");

    view.rerender(
      <OrderForm
        order={order}
        orders={[order]}
        clients={clients}
        addresses={addresses}
        products={products}
        salesUnitOptions={["unidade", "kg"]}
        salesUnitsLoading={false}
        onCancel={() => undefined}
        onSave={view.onSave}
      />,
    );

    expect(unitSelect.value).toBe("");
    expect(screen.getByRole("option", { name: "Selecione uma unidade" })).toBeTruthy();
  });

  it("changes only OrderItem.unit when selecting another active unit", async () => {
    const user = userEvent.setup();
    const order = makeOrder({
      items: [{ id: "item-1", productId: "cake", productName: "Bolo", quantity: 2, unit: "cento", unitPrice: 10, total: 20 }],
      subtotal: 20,
      total: 20,
      amountPaid: 20,
      payments: [{ id: "payment-1", amount: 20, receivedAt: "2026-11-20T12:00:00.000Z" }],
    });
    const { onSave } = renderForm({ order });
    await openItemEditor(user);
    await user.selectOptions(screen.getByLabelText("Unidade"), "bandeja");
    await user.click(screen.getByRole("button", { name: "Salvar pedido" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      items: [expect.objectContaining({ id: "item-1", productId: "cake", quantity: 2, unit: "bandeja", unitPrice: 10, total: 20 })],
      subtotal: 20,
      total: 20,
      amountPaid: 20,
      payments: [{ id: "payment-1", amount: 20, receivedAt: "2026-11-20T12:00:00.000Z" }],
    })));
    expect(products[0]?.unit).toBe("cento");
  });

  it("keeps the existing credit re-evaluation when a paid order unit changes", async () => {
    const user = userEvent.setup();
    const order = makeOrder({
      items: [{ id: "item-1", productId: "cake", productName: "Bolo", quantity: 1, unit: "cento", unitPrice: 50, total: 50 }],
      subtotal: 50,
      total: 50,
      creditApplied: 50,
    });
    const { onSave } = renderForm({ order });
    await openItemEditor(user);
    await user.selectOptions(screen.getByLabelText("Unidade"), "bandeja");
    await user.click(screen.getByRole("button", { name: "Salvar pedido" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      items: [expect.objectContaining({ unit: "bandeja", quantity: 1, unitPrice: 50, total: 50 })],
      subtotal: 50,
      total: 50,
      amountPaid: 0,
      payments: [],
      creditApplied: null,
      creditGenerated: null,
    })));
  });

  it("uses an active product unit and falls back only to an active unidade option", async () => {
    const user = userEvent.setup();
    render(
      <OrderForm
        orders={[]}
        clients={clients}
        addresses={addresses}
        products={products}
        salesUnitOptions={["kg", "unidade", "cento"]}
        onCancel={() => undefined}
        onSave={vi.fn(async () => undefined)}
      />,
    );
    const unitSelect = screen.getByLabelText("Unidade") as HTMLSelectElement;
    expect(unitSelect.value).toBe("unidade");

    await user.selectOptions(screen.getByLabelText("Produto"), "cake");
    expect(unitSelect.value).toBe("cento");
  });

  it("does not inherit an inactive product unit and requires an active selection", async () => {
    const user = userEvent.setup();
    render(
      <OrderForm
        orders={[]}
        clients={clients}
        addresses={addresses}
        products={[{ ...products[0]!, unit: "retired-unit" }]}
        salesUnitOptions={["kg", "cento"]}
        onCancel={() => undefined}
        onSave={vi.fn(async () => undefined)}
      />,
    );

    const unitSelect = screen.getByLabelText("Unidade") as HTMLSelectElement;
    await user.selectOptions(screen.getByLabelText("Produto"), "cake");
    expect(unitSelect.value).toBe("");
    await user.selectOptions(unitSelect, "kg");
    expect(unitSelect.value).toBe("kg");
  });

  it("persists the chosen active unit for a newly created order item", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn(async () => undefined);
    render(
      <OrderForm
        orders={[]}
        clients={clients}
        addresses={addresses}
        products={[{ ...products[0]!, unit: "retired-unit" }]}
        salesUnitOptions={["kg", "cento"]}
        onCancel={() => undefined}
        onSave={onSave}
      />,
    );

    const clientInput = screen.getByRole("combobox", { name: "Cliente" });
    await user.type(clientInput, "Ana");
    await user.click(screen.getByRole("option", { name: /Ana Souza/ }));
    await user.type(screen.getByLabelText("Data e hora da entrega"), "2026-11-20T12:00");
    await user.selectOptions(screen.getByLabelText("Produto"), "cake");
    await user.selectOptions(screen.getByLabelText("Unidade"), "kg");
    await user.click(screen.getByRole("button", { name: "Salvar pedido" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      items: [expect.objectContaining({ productId: "cake", unit: "kg", quantity: 1, unitPrice: 10, total: 10 })],
      subtotal: 10,
      total: 10,
    })));
    expect(products[0]?.unit).toBe("cento");
  });

  it("creates an order with a fractional quantity in kilograms", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn(async () => undefined);
    render(
      <OrderForm
        orders={[]}
        clients={clients}
        addresses={addresses}
        products={[{ ...products[0]!, unit: "kg", suggestedPrice: 80 }]}
        salesUnitOptions={["kg"]}
        onCancel={() => undefined}
        onSave={onSave}
      />,
    );

    const clientInput = screen.getByRole("combobox", { name: "Cliente" });
    await user.type(clientInput, "Ana");
    await user.click(screen.getByRole("option", { name: /Ana Souza/ }));
    await user.type(screen.getByLabelText("Data e hora da entrega"), "2026-11-20T12:00");
    await user.selectOptions(screen.getByLabelText("Produto"), "cake");
    await user.clear(screen.getByLabelText("Quantidade"));
    await user.type(screen.getByLabelText("Quantidade"), "0,125");
    await user.click(screen.getByRole("button", { name: "Salvar pedido" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      items: [expect.objectContaining({
        productId: "cake",
        quantity: 0.125,
        unit: "kg",
        unitPrice: 80,
        total: 10,
      })],
      subtotal: 10,
      total: 10,
    })));
  });

  it("selects the active default after asynchronous unit loading", async () => {
    const view = render(
      <OrderForm
        orders={[]}
        clients={clients}
        addresses={addresses}
        products={products}
        salesUnitOptions={[]}
        salesUnitsLoading
        onCancel={() => undefined}
        onSave={vi.fn(async () => undefined)}
      />,
    );
    const unitSelect = screen.getByLabelText("Unidade") as HTMLSelectElement;
    expect(unitSelect.disabled).toBe(true);
    expect(unitSelect.value).toBe("");
    expect((screen.getByLabelText("Produto") as HTMLSelectElement).disabled).toBe(true);

    view.rerender(
      <OrderForm
        orders={[]}
        clients={clients}
        addresses={addresses}
        products={products}
        salesUnitOptions={["unidade", "kg"]}
        salesUnitsLoading={false}
        onCancel={() => undefined}
        onSave={vi.fn(async () => undefined)}
      />,
    );

    await waitFor(() => expect(unitSelect.value).toBe("unidade"));
  });

  it("requires an active choice for a new item when no active unidade default exists", async () => {
    const user = userEvent.setup();
    const order = makeOrder({ items: [], subtotal: 0, total: 0 });
    render(
      <OrderForm
        order={order}
        orders={[order]}
        clients={clients}
        addresses={addresses}
        products={products}
        salesUnitOptions={["kg"]}
        onCancel={() => undefined}
        onSave={vi.fn(async () => undefined)}
      />,
    );
    const unitSelect = screen.getByLabelText("Unidade") as HTMLSelectElement;
    await user.selectOptions(screen.getByLabelText("Produto"), "cake");
    expect(unitSelect.value).toBe("");
    expect((screen.getByRole("button", { name: "Salvar pedido" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("requires an active choice when no active units exist", async () => {
    const user = userEvent.setup();
    const order = makeOrder({ items: [], subtotal: 0, total: 0 });
    render(
      <OrderForm
        order={order}
        orders={[order]}
        clients={clients}
        addresses={addresses}
        products={products}
        salesUnitOptions={[]}
        onCancel={() => undefined}
        onSave={vi.fn(async () => undefined)}
      />,
    );

    await user.selectOptions(screen.getByLabelText("Produto"), "cake");
    expect((screen.getByLabelText("Unidade") as HTMLSelectElement).value).toBe("");
    expect((screen.getByRole("button", { name: "Salvar pedido" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
