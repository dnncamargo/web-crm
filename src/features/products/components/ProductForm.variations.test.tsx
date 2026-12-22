// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import type { Tag } from "../../tags/tagTypes";
import { ProductForm } from "./ProductForm";

afterEach(cleanup);

const categories: Tag[] = [
  { id: "sweet", label: "Doces", slug: "doces", entity: "product", group: "Categoria", active: true },
  { id: "savory", label: "Salgados", slug: "salgados", entity: "product", group: "Categoria", active: true },
];

const variations: Tag[] = [
  { id: "nutella", label: "Nutella", slug: "nutella", entity: "product", group: "Variações", categoryId: "sweet", active: true },
  { id: "carne", label: "Carne", slug: "carne", entity: "product", group: "Variações", categoryId: "savory", active: true },
  { id: "chocolate", label: "Chocolate", slug: "chocolate", entity: "product", group: "Variações", categoryId: null, active: true },
  { id: "legacy", label: "Baunilha antiga", slug: "baunilha-antiga", entity: "product", group: "Variações", active: true },
];

describe("ProductForm variation category filtering", () => {
  it("shows no variations before category selection and updates options when category changes", async () => {
    const user = userEvent.setup();

    render(
      <ProductForm
        productCategories={categories}
        productUnitOptions={["cento"]}
        productUnitsLoading={false}
        availableTags={variations}
        onCancel={() => undefined}
        onSave={async () => undefined}
      />,
    );

    expect(screen.queryByRole("button", { name: "Nutella" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Carne" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Chocolate" })).toBeNull();

    const categorySelect = screen.getByLabelText("Categoria");
    await user.selectOptions(categorySelect, "sweet");

    expect(screen.getByRole("button", { name: "Nutella" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Chocolate" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Carne" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Baunilha antiga" })).toBeNull();

    await user.selectOptions(categorySelect, "savory");

    expect(screen.getByRole("button", { name: "Carne" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Chocolate" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Nutella" })).toBeNull();
  });
});
