import { describe, expect, it } from "vitest";

import {
  PRODUCT_VARIATION_TAG_GROUP,
  getTagGroupOptions,
  isProductStructuralGroup,
  isProductVariationTag,
} from "./tagConfig";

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
