// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Product } from "../productTypes";
import { ProductForm } from "./ProductForm";

afterEach(cleanup);

const salesUnits = ["bandeja", "cento", "kg", "unidade"];

function renderProductForm({
  product,
  productUnitOptions = salesUnits,
  productUnitsLoading = false,
  onSave = vi.fn(async () => undefined),
}: {
  product?: Product;
  productUnitOptions?: string[];
  productUnitsLoading?: boolean;
  onSave?: (data: Omit<Product, "id" | "createdAt" | "updatedAt">) => Promise<void>;
} = {}) {
  const view = render(
    <ProductForm
      product={product}
      productCategories={[]}
      productUnitOptions={productUnitOptions}
      productUnitsLoading={productUnitsLoading}
      availableTags={[]}
      onCancel={() => undefined}
      onSave={onSave}
    />,
  );
  return { onSave, rerender: view.rerender };
}

function legacyProduct(unit: string): Product {
  return { id: "product-1", name: "Bolo", unit, active: true, tagIds: [] };
}

describe("ProductForm sales units", () => {
  it("shows the active units and defaults to unidade only when it is active", async () => {
    renderProductForm();

    const unitSelect = screen.getByLabelText("Unidade de venda") as HTMLSelectElement;
    expect([...unitSelect.options].map((option) => option.value)).toEqual(salesUnits);
    await waitFor(() => expect(unitSelect.value).toBe("unidade"));
  });

  it("saves a selected active label as Product.unit", async () => {
    const user = userEvent.setup();
    const { onSave } = renderProductForm();

    await user.type(screen.getByLabelText("Nome"), "Torta");
    await user.selectOptions(screen.getByLabelText("Unidade de venda"), "bandeja");
    await user.click(screen.getByRole("button", { name: "Salvar produto" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ name: "Torta", unit: "bandeja" })));
  });

  it("preserves a legacy unit when another product field changes", async () => {
    const user = userEvent.setup();
    const { onSave } = renderProductForm({ product: legacyProduct("saca") });
    const unitSelect = screen.getByLabelText("Unidade de venda") as HTMLSelectElement;

    expect(unitSelect.value).toBe("saca");
    expect(screen.getByRole("option", { name: "saca antiga" })).toBeTruthy();
    await user.clear(screen.getByLabelText("Nome"));
    await user.type(screen.getByLabelText("Nome"), "Bolo atualizado");
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ name: "Bolo atualizado", unit: "saca" })));
  });

  it("replaces a legacy unit only after an active option is selected", async () => {
    const user = userEvent.setup();
    const { onSave } = renderProductForm({ product: legacyProduct("saca") });

    await user.selectOptions(screen.getByLabelText("Unidade de venda"), "kg");
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ unit: "kg" })));
  });

  it("requires an active unit when none is available as the default", async () => {
    renderProductForm({ productUnitOptions: ["kg", "cento"] });

    const unitSelect = screen.getByLabelText("Unidade de venda") as HTMLSelectElement;
    expect(unitSelect.value).toBe("");
    expect(screen.getByRole("button", { name: "Salvar produto" })).toHaveProperty("disabled", true);
  });

  it("does not add a fallback when there are no active units", () => {
    renderProductForm({ productUnitOptions: [] });

    const unitSelect = screen.getByLabelText("Unidade de venda") as HTMLSelectElement;
    expect([...unitSelect.options].map((option) => option.value)).toEqual([""]);
    expect(screen.getByText(/Nenhuma unidade ativa cadastrada/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Salvar produto" })).toHaveProperty("disabled", true);
  });

  it("waits for tags before selecting a default and keeps a user choice", async () => {
    const user = userEvent.setup();
    const view = renderProductForm({ productUnitsLoading: true, productUnitOptions: [] });
    const unitSelect = screen.getByLabelText("Unidade de venda") as HTMLSelectElement;
    expect(unitSelect.disabled).toBe(true);

    view.rerender(
      <ProductForm
        productCategories={[]}
        productUnitOptions={salesUnits}
        productUnitsLoading={false}
        availableTags={[]}
        onCancel={() => undefined}
        onSave={view.onSave}
      />,
    );
    await waitFor(() => expect(unitSelect.value).toBe("unidade"));
    await user.selectOptions(unitSelect, "bandeja");

    view.rerender(
      <ProductForm
        productCategories={[]}
        productUnitOptions={["kg", "unidade"]}
        productUnitsLoading={false}
        availableTags={[]}
        onCancel={() => undefined}
        onSave={view.onSave}
      />,
    );

    expect(unitSelect.value).toBe("bandeja");
  });
});
