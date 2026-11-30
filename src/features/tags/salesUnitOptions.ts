import type { Tag } from "./tagTypes";

const SALES_UNIT_GROUP = "Unidade de venda";

export function getActiveSalesUnitLabels(tags: Tag[]) {
  const labelsByNormalizedValue = new Map<string, string>();

  for (const tag of tags) {
    if (!tag.active || tag.entity !== "product" || tag.group !== SALES_UNIT_GROUP) {
      continue;
    }

    const label = tag.label.trim();
    const normalizedLabel = label.toLowerCase();

    if (label && !labelsByNormalizedValue.has(normalizedLabel)) {
      labelsByNormalizedValue.set(normalizedLabel, label);
    }
  }

  return [...labelsByNormalizedValue.values()];
}

export function findActiveSalesUnitLabel(value: string | undefined, options: string[]) {
  const normalizedValue = value?.trim().toLowerCase();
  if (!normalizedValue) return undefined;

  return options.find((option) => option.toLowerCase() === normalizedValue);
}

export function getDefaultSalesUnitLabel(options: string[]) {
  return findActiveSalesUnitLabel("unidade", options) ?? "";
}
