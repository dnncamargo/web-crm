import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { Tag } from "../tagTypes";
import { TagForm } from "./TagForm";

const productCategories: Tag[] = [
  { id: "sweet", label: "Doces", slug: "doces", entity: "product", group: "Categoria", active: true },
  { id: "savory", label: "Salgados", slug: "salgados", entity: "product", group: "Categoria", active: true },
  { id: "inactive", label: "Desativada", slug: "desativada", entity: "product", group: "Categoria", active: false },
];

describe("TagForm product variations", () => {
  it("shows the category selector and the all-categories option for existing variations", () => {
    const tag: Tag = {
      id: "variation-1",
      label: "Nutella",
      slug: "nutella",
      entity: "product",
      group: "Variações",
      active: true,
    };

    const markup = renderToStaticMarkup(
      <TagForm
        tag={tag}
        productCategories={productCategories}
        onCancel={() => undefined}
        onSave={async () => undefined}
      />,
    );

    expect(markup).toContain("Categoria da variação");
    expect(markup).toContain("Selecione uma categoria");
    expect(markup).toContain("Todas as categorias");
    expect(markup).toContain('<option value="sweet">Doces</option>');
    expect(markup).toContain('<option value="savory">Salgados</option>');
    expect(markup).not.toContain('<option value="inactive">Desativada</option>');
  });
});
