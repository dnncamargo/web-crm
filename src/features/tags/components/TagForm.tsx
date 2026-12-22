import { useState } from "react";
import type { FormEvent } from "react";

import { Button } from "../../../components/ui/Button";
import { Switch } from "../../../components/ui/Switch";
import type { NewTagData, Tag, TagEntity } from "../tagTypes";
import { createSlug } from "../useTags";
import { PRODUCT_VARIATION_TAG_GROUP, entityLabels, getDefaultTagGroup, getTagGroupOptions } from "../tagConfig";

const UNASSIGNED_CATEGORY_VALUE = "__unassigned_category__";

interface TagFormProps {
  tag?: Tag;
  productCategories: Tag[];
  onCancel: () => void;
  onSave: (data: NewTagData) => Promise<void>;
}

export function TagForm({ tag, productCategories, onCancel, onSave }: TagFormProps) {
  const [label, setLabel] = useState(tag?.label ?? "");
  const [entity, setEntity] = useState<TagEntity>(tag?.entity ?? "product");
  const [group, setGroup] = useState(tag?.group || getDefaultTagGroup(tag?.entity ?? "product"));
  const [categoryId, setCategoryId] = useState(tag ? (tag.categoryId === undefined ? UNASSIGNED_CATEGORY_VALUE : tag.categoryId ?? "") : UNASSIGNED_CATEGORY_VALUE);
  const [active, setActive] = useState(tag?.active ?? true);
  const [saving, setSaving] = useState(false);
  const isProductVariation = entity === "product" && group === PRODUCT_VARIATION_TAG_GROUP;
  const selectableProductCategories = productCategories.filter((category) => category.active || category.id === categoryId);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();

    const trimmedLabel = label.trim();
    const finalGroup = group.trim();

    if (!trimmedLabel || (isProductVariation && categoryId === UNASSIGNED_CATEGORY_VALUE)) {
      return;
    }

    setSaving(true);

    await onSave({
      label: trimmedLabel,
      slug: createSlug(trimmedLabel),
      entity,
      group: finalGroup || undefined,
      categoryId: isProductVariation ? (categoryId === "" ? null : categoryId) : undefined,
      active,
    });

    setSaving(false);
    onCancel();
  }

  return (
    <form className="panel-form" onSubmit={handleSubmit}>
      <div className="panel-columns panel-columns-1">
        <section className="panel-column">
          <div className="panel-column-scroll">
            <section className="panel-section">
              <div className="panel-section-title">
                <span>Informações principais</span>
                <small>Use etiquetas para categorizar, pesquisar e personalizar informações.</small>
              </div>

              <div className="panel-field-group">
                <label>
                  Nome da etiqueta
                  <input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Ex: Doce, Salgado, Sem lactose..." />
                </label>

                <label>
                  Entidade
                  <select
                    value={entity}
                    onChange={(event) => {
                      const nextEntity = event.target.value as TagEntity;
                      setEntity(nextEntity);
                      setGroup(getDefaultTagGroup(nextEntity));
                      setCategoryId("");
                    }}
                  >
                    {Object.entries(entityLabels).map(([value, text]) => (
                      <option key={value} value={value}>
                        {text}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Grupo
                  <select value={group} onChange={(event) => {
                    const nextGroup = event.target.value;
                    setGroup(nextGroup);
                    if (nextGroup !== PRODUCT_VARIATION_TAG_GROUP) setCategoryId("");
                    else if (!categoryId) setCategoryId(UNASSIGNED_CATEGORY_VALUE);
                  }}>
                    {!getTagGroupOptions(entity).includes(group) && group && (
                      <option value={group}>{group}</option>
                    )}

                    {getTagGroupOptions(entity).map((groupOption) => (
                      <option key={groupOption} value={groupOption}>
                        {groupOption}
                      </option>
                    ))}
                  </select>
                </label>

                {isProductVariation && (
                  <label>
                    Categoria da variação
                    <select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
                      {categoryId === UNASSIGNED_CATEGORY_VALUE && <option value={UNASSIGNED_CATEGORY_VALUE} disabled>Selecione uma categoria</option>}
                      <option value="">Todas as categorias</option>
                      {tag?.categoryId && !selectableProductCategories.some((category) => category.id === tag.categoryId) && (
                        <option value={tag.categoryId}>Categoria não localizada</option>
                      )}
                      {selectableProductCategories.map((category) => (
                        <option key={category.id} value={category.id}>{category.label}</option>
                      ))}
                    </select>
                    <small className="panel-muted">A variação será oferecida apenas para produtos desta categoria. Use “Todas as categorias” para disponibilizá-la em qualquer produto.</small>
                  </label>
                )}
              </div>
            </section>

            <section className="panel-section">
              <div className="panel-section-title">
                <span>Informações de status</span>
              </div>

              <div className="panel-block-grid">
                <div className="panel-block">
                  <span>Slug gerado</span>
                  <strong>{label.trim() ? createSlug(label.trim()) : "Será gerado ao salvar"}</strong>
                </div>
              </div>
            </section>
          </div>
        </section>
      </div>

      <div className="panel-mobile-switch">
        <Switch label="Etiqueta ativa" checked={active} onChange={setActive} />
      </div>

      <div className="panel-footer inline-footer">
        <div className="panel-switches panel-desktop-switch">
          <Switch label="Etiqueta ativa" checked={active} onChange={setActive} />
        </div>

        <div className="panel-actions">
          <Button type="submit" disabled={saving || !label.trim() || (isProductVariation && categoryId === UNASSIGNED_CATEGORY_VALUE)}>
            {saving ? "Salvando..." : "Salvar etiqueta"}
          </Button>
        </div>
      </div>
    </form>
  );
}
