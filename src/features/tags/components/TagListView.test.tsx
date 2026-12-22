import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { Tag } from "../tagTypes";
import { TagListView } from "./TagListView";

describe("TagListView product variation categories", () => {
  it("shows the assigned category and distinguishes all from unclassified variations", () => {
    const tags: Tag[] = [
      { id: "sweet", label: "Nutella", slug: "nutella", entity: "product", group: "Variações", categoryId: "doces", active: true },
      { id: "doces", label: "Doces", slug: "doces", entity: "product", group: "Categoria", active: true },
      { id: "all", label: "Chocolate", slug: "chocolate", entity: "product", group: "Variações", categoryId: null, active: true },
      { id: "legacy", label: "Baunilha", slug: "baunilha", entity: "product", group: "Variações", active: true },
    ];

    const markup = renderToStaticMarkup(
      <TagListView
        tags={tags}
        onRequestViewTag={() => undefined}
        onActiveChange={async () => undefined}
      />,
    );

    expect(markup).toContain("Nutella");
    expect(markup).toContain("Doces");
    expect(markup).toContain("Todas as categorias");
    expect(markup).toContain("Categoria não definida");
  });
});
