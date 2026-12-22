import type { Product } from "../products/productTypes";

export interface ProductOptionGroup {
  key: string;
  label: string;
  products: Product[];
}

function comparePortugueseText(first: string, second: string) {
  return first.localeCompare(second, "pt-BR", {
    sensitivity: "base",
    numeric: true,
  });
}

export function groupProductsByCategory(products: readonly Product[]): ProductOptionGroup[] {
  const groups = new Map<string, ProductOptionGroup>();

  for (const product of products) {
    const categoryLabel = product.categoryLabel?.trim()
      || (product.categoryId ? "Categoria não localizada" : "Sem categoria");
    const key = product.categoryId?.trim()
      ? `category:${product.categoryId.trim()}`
      : `label:${categoryLabel.toLocaleLowerCase("pt-BR")}`;

    const group = groups.get(key) ?? {
      key,
      label: categoryLabel,
      products: [],
    };

    group.products.push(product);
    groups.set(key, group);
  }

  return [...groups.values()]
    .map((group) => ({
      ...group,
      products: [...group.products].sort(
        (first, second) =>
          comparePortugueseText(first.name, second.name)
          || first.id.localeCompare(second.id),
      ),
    }))
    .sort(
      (first, second) =>
        comparePortugueseText(first.label, second.label)
        || first.key.localeCompare(second.key),
    );
}
