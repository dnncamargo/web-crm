import { describe, expect, it } from "vitest";

import type { Product } from "../products/productTypes";
import { groupProductsByCategory } from "./productOptionGroups";

const products: Product[] = [
  { id: "salty-pastel", name: "Pastel", categoryId: "salty", categoryLabel: "Salgados", active: true, tagIds: [] },
  { id: "sweet-bolo-10", name: "Bolo 10", categoryId: "sweet", categoryLabel: "Doces", active: true, tagIds: [] },
  { id: "no-category", name: "Açaí", active: true, tagIds: [] },
  { id: "sweet-bolo-2", name: "Bolo 2", categoryId: "sweet", categoryLabel: "Doces", active: true, tagIds: [] },
  { id: "cakes-torta", name: "Torta", categoryId: "cakes", categoryLabel: "Bolos", active: true, tagIds: [] },
];

describe("groupProductsByCategory", () => {
  it("sorts category groups and product names alphabetically in Brazilian Portuguese", () => {
    const groups = groupProductsByCategory(products);

    expect(groups.map((group) => group.label)).toEqual([
      "Bolos",
      "Doces",
      "Salgados",
      "Sem categoria",
    ]);
    expect(groups.find((group) => group.label === "Doces")?.products.map((product) => product.name)).toEqual([
      "Bolo 2",
      "Bolo 10",
    ]);
  });

  it("keeps products with no category available in a dedicated group", () => {
    const groups = groupProductsByCategory(products);
    const noCategoryGroup = groups.find((group) => group.label === "Sem categoria");

    expect(noCategoryGroup?.products.map((product) => product.id)).toEqual(["no-category"]);
  });

  it("does not mutate the original products array", () => {
    const originalOrder = products.map((product) => product.id);

    groupProductsByCategory(products);

    expect(products.map((product) => product.id)).toEqual(originalOrder);
  });
});
