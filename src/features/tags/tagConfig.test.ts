import { describe, expect, it } from "vitest";

import {
  PRODUCT_VARIATION_TAG_GROUP,
  getTagGroupOptions,
  isProductStructuralGroup,
  isProductVariationTag,
  getProductVariationTagsForCategory,
} from "./tagConfig";
import type { Tag } from "./tagTypes";

describe("product tag groups", () => {
  it("offers variations as a non-structural product tag group", () => {
    expect(getTagGroupOptions("product")).toContain(PRODUCT_VARIATION_TAG_GROUP);
    expect(isProductStructuralGroup(PRODUCT_VARIATION_TAG_GROUP)).toBe(false);
  });

  it("identifies only product tags in the variations group", () => {
    expect(isProductVariationTag({ entity: "product", group: PRODUCT_VARIATION_TAG_GROUP })).toBe(true);
    expect(isProductVariationTag({ entity: "product", group: "Rotulagem" })).toBe(false);
    expect(isProductVariationTag({ entity: "global", group: PRODUCT_VARIATION_TAG_GROUP })).toBe(false);
  });
});

describe("product variation category filtering", () => {
  const tags: Tag[] = [
    { id: "sweet", label: "Nutella", slug: "nutella", entity: "product", group: "Variações", categoryId: "doces", active: true },
    { id: "savory", label: "Bacon com abacaxi", slug: "bacon-abacaxi", entity: "product", group: "Variações", categoryId: "salgados", active: true },
    { id: "all", label: "Chocolate", slug: "chocolate", entity: "product", group: "Variações", categoryId: null, active: true },
    { id: "legacy", label: "Baunilha", slug: "baunilha", entity: "product", group: "Variações", active: true },
    { id: "label", label: "Vegano", slug: "vegano", entity: "product", group: "Rotulagem", active: true },
  ];

  it("returns category-specific and all-category variations for the selected product category", () => {
    expect(getProductVariationTagsForCategory(tags, "doces").map((tag) => tag.id)).toEqual(["sweet", "all", "legacy"]);
    expect(getProductVariationTagsForCategory(tags, "salgados").map((tag) => tag.id)).toEqual(["savory", "all", "legacy"]);
  });

  it("does not show category-specific variations for products without a category", () => {
    expect(getProductVariationTagsForCategory(tags, null).map((tag) => tag.id)).toEqual(["all", "legacy"]);
  });
});
