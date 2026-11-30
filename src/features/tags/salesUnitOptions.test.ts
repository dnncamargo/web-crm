import { describe, expect, it } from "vitest";

import type { Tag } from "./tagTypes";
import { findActiveSalesUnitLabel, getActiveSalesUnitLabels, getDefaultSalesUnitLabel } from "./salesUnitOptions";

const tags: Tag[] = [
  { id: "tray", label: " bandeja ", slug: "bandeja", entity: "product", group: "Unidade de venda", active: true },
  { id: "hundred", label: "cento", slug: "cento", entity: "product", group: "Unidade de venda", active: true },
  { id: "kg", label: "kg", slug: "kg", entity: "product", group: "Unidade de venda", active: true },
  { id: "unit", label: "unidade", slug: "unidade", entity: "product", group: "Unidade de venda", active: true },
  { id: "inactive", label: "caixa", slug: "caixa", entity: "product", group: "Unidade de venda", active: false },
  { id: "category", label: "Categoria", slug: "categoria", entity: "product", group: "Categoria", active: true },
  { id: "client", label: "kg", slug: "kg-cliente", entity: "client", group: "Unidade de venda", active: true },
  { id: "order", label: "bandeja", slug: "bandeja-pedido", entity: "order", group: "Unidade de venda", active: true },
  { id: "blank", label: "   ", slug: "vazio", entity: "product", group: "Unidade de venda", active: true },
  { id: "duplicate", label: "BANDEJA", slug: "bandeja-duplicada", entity: "product", group: "Unidade de venda", active: true },
];

describe("sales unit options", () => {
  it("returns only active product sales units with trimmed, deduplicated labels", () => {
    expect(getActiveSalesUnitLabels(tags)).toEqual(["bandeja", "cento", "kg", "unidade"]);
  });

  it("matches active values without case differences and uses unidade only when active", () => {
    const options = getActiveSalesUnitLabels(tags);

    expect(findActiveSalesUnitLabel(" KG ", options)).toBe("kg");
    expect(getDefaultSalesUnitLabel(options)).toBe("unidade");
    expect(getDefaultSalesUnitLabel(["kg", "cento"])).toBe("");
  });
});
