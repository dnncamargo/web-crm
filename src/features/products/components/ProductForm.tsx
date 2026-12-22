import { useState } from "react";
import type { FormEvent } from "react";

import { Button } from "../../../components/ui/Button";
import { Switch } from "../../../components/ui/Switch";
import { parseCurrencyInput } from "../../../utils/money";
import type { Tag } from "../../tags/tagTypes";
import type { NewProductData, Product } from "../productTypes";
import { getDefaultSalesUnitLabel } from "../../tags/salesUnitOptions";
import { getProductVariationTagsForCategory, isProductVariationTag } from "../../tags/tagConfig";

interface ProductFormProps {
  product?: Product;
  productCategories: Tag[];
  productUnitOptions: string[];
  productUnitsLoading: boolean;
  availableTags: Tag[];
  onCancel: () => void;
  onSave: (data: NewProductData) => Promise<void>;
}

function formatPriceInput(value?: number | null) {
  return value ? String(value).replace(".", ",") : "";
}

export function ProductForm({ product, productCategories, productUnitOptions, productUnitsLoading, availableTags, onCancel, onSave }: ProductFormProps) {
  const [name, setName] = useState(product?.name ?? "");
  const [categoryId, setCategoryId] = useState(product?.categoryId ?? "");
  const [unit, setUnit] = useState(product?.unit ?? "");
  const [unitTouched, setUnitTouched] = useState(false);
  const [suggestedPrice, setSuggestedPrice] = useState(formatPriceInput(product?.suggestedPrice));
  const [notes, setNotes] = useState(product?.notes ?? "");
  const [active, setActive] = useState(product?.active ?? true);
  const [saving, setSaving] = useState(false);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(product?.tagIds ?? []);

  const variationTags = getProductVariationTagsForCategory(availableTags, categoryId);
  const classificationTags = availableTags.filter((tag) => !isProductVariationTag(tag));

  const selectedCategory = productCategories.find((category) => category.id === categoryId);

  const unitOptions = productUnitOptions;
  const selectedUnit = unit || (!product && !productUnitsLoading && !unitTouched ? getDefaultSalesUnitLabel(unitOptions) : "");
  const hasLegacyUnit = Boolean(selectedUnit.trim()) && !unitOptions.includes(selectedUnit);
  const canSaveUnit = unitOptions.includes(selectedUnit) || Boolean(product?.unit?.trim() && product.unit === selectedUnit);

  function toggleTag(tagId: string) {
    setSelectedTagIds((currentTagIds) => (currentTagIds.includes(tagId) ? currentTagIds.filter((currentTagId) => currentTagId !== tagId) : [...currentTagIds, tagId]));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();

    const trimmedName = name.trim();

    if (!trimmedName || productUnitsLoading || !canSaveUnit) {
      return;
    }

    setSaving(true);

    await onSave({
      name: trimmedName,
      categoryId: selectedCategory?.id ?? null,
      categoryLabel: selectedCategory?.label ?? null,
      unit: selectedUnit.trim(),
      suggestedPrice: suggestedPrice.trim() ? parseCurrencyInput(suggestedPrice) : null,
      active,
      tagIds: selectedTagIds,
      notes: notes.trim(),
    });

    setSaving(false);
    onCancel();
  }

  return (
    <form className="panel-form" onSubmit={handleSubmit}>
      <div className="panel-columns panel-columns-2">
        <section className="panel-column panel-column-scroll">
          <section className="panel-section">
            <div className="panel-section-title">
              <span>Dados do produto</span>
              <small>Informações usadas na criação dos pedidos.</small>
            </div>

            <div className="input-group single-column">
              <label>
                Nome
                <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex: Bolo de chocolate" />
              </label>

              <label>
                Categoria
                <select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
                  <option value="">Sem categoria</option>

                  {productCategories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.label}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Unidade de venda
                <select
                  value={selectedUnit}
                  required
                  disabled={productUnitsLoading}
                  onChange={(event) => {
                    setUnitTouched(true);
                    setUnit(event.target.value);
                  }}
                >
                  {!selectedUnit && <option value="">Selecione uma unidade</option>}
                  {hasLegacyUnit && <option value={unit}>{unit} antiga</option>}

                  {unitOptions.map((unitOption) => (
                    <option key={unitOption} value={unitOption}>
                      {unitOption}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Preço sugerido
                <input value={suggestedPrice} onChange={(event) => setSuggestedPrice(event.target.value)} placeholder="Ex: 80,00" />
              </label>
            </div>

            {productCategories.length === 0 && <p className="panel-muted">Nenhuma categoria cadastrada. Crie etiquetas em Produto → Categoria.</p>}

            {productUnitsLoading && <p className="panel-muted">Carregando unidades de venda...</p>}
            {!productUnitsLoading && unitOptions.length === 0 && (
              <p className="panel-muted">Nenhuma unidade ativa cadastrada. Crie uma etiqueta em Produto → Unidade de venda antes de cadastrar um Produto.</p>
            )}
          </section>
        </section>

        <section className="panel-column panel-column-scroll">
          <section className="panel-section">
            <div className="panel-section-title">
              <span>Variações do produto</span>
              <small>Sabores, recheios e coberturas que diferenciam este produto sem criar outro cadastro.</small>
            </div>

            {variationTags.length ? (
              <div className="panel-chip-grid compact-chips">
                {variationTags.map((tag) => {
                  const selected = selectedTagIds.includes(tag.id);

                  return (
                    <button key={tag.id} type="button" className={selected ? "panel-chip selected" : "panel-chip"} aria-pressed={selected} onClick={() => toggleTag(tag.id)}>
                      {tag.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="panel-muted">Nenhuma variação cadastrada. Crie etiquetas em Produto → Variações.</p>
            )}
          </section>

          <section className="panel-section">
            <div className="panel-section-title">
              <span>Rotulagem e características</span>
              <small>Avisos, restrições e cuidados, como Vegano, Congelado ou Sem lactose.</small>
            </div>

            {classificationTags.length ? (
              <div className="panel-chip-grid compact-chips">
                {classificationTags.map((tag) => {
                  const selected = selectedTagIds.includes(tag.id);

                  return (
                    <button key={tag.id} type="button" className={selected ? "panel-chip selected" : "panel-chip"} aria-pressed={selected} onClick={() => toggleTag(tag.id)}>
                      #{tag.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="panel-muted">Nenhuma etiqueta de rotulagem ou característica cadastrada.</p>
            )}
          </section>

          <section className="panel-section">
            <div className="panel-section-title">
              <span>Observações</span>
              <small>Detalhes internos sobre preparo, variações ou tamanhos.</small>
            </div>

            <label className="panel-field compact-textarea">
              <textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Detalhes sobre preparo, variações, tamanhos ou observações internas..." rows={4} />
            </label>
          </section>
        </section>
      </div>

      <div className="panel-mobile-switch">
        <Switch label="Produto ativo" checked={active} onChange={setActive} />
      </div>

      <div className="panel-footer inline-footer">
        <div className="panel-switches panel-desktop-switch">
          <Switch label="Produto ativo" checked={active} onChange={setActive} />
        </div>

        <div className="panel-actions">
          <Button type="submit" disabled={saving || !name.trim() || productUnitsLoading || !canSaveUnit}>
            {saving ? "Salvando..." : product ? "Salvar alterações" : "Salvar produto"}
          </Button>
        </div>
      </div>
    </form>
  );
}
