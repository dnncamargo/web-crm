import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { Product } from "../../products/productTypes";
import type { Tag } from "../../tags/tagTypes";
import { createStaticPixPayload } from "../../pix/pixBrCode";
import type { Order } from "../orderTypes";
import { OrderReceipt } from "./OrderReceipt";

const order: Order = {
  id: "order-1",
  clientId: "client-1",
  clientName: "Cliente Teste",
  deliveryDateTime: "data inválida para o teste",
  items: [],
  subtotal: 0,
  deliveryFee: 0,
  total: 0,
  amountPaid: 0,
  orderStatus: "active",
  tagIds: [],
};

const products: Product[] = [];

describe("OrderReceipt", () => {
  it("uses the supplied store display name for the static logo alt text", () => {
    const markup = renderToStaticMarkup(
      <OrderReceipt
        order={order}
        products={products}
        storeDisplayName="Loja Central"
      />,
    );

    expect(markup).toContain('alt="Loja Central"');
    expect(markup).toContain('src="/brand/brand-mark-print.bmp"');
  });

  it("renders product variations, hashtags and italic notes in the requested order", () => {
    const itemOrder: Order = {
      ...order,
      items: [{ id: "item-1", productId: "product-1", productName: "Brigadeiro gourmet", quantity: 1, unitPrice: 250, total: 250, tagIds: ["maracuja", "coco", "vegano", "sem-lactose"], notes: "Em formas de acetato" }],
    };
    const product: Product = { id: "product-1", name: "Brigadeiro gourmet", active: true, tagIds: ["maracuja", "coco", "vegano", "sem-lactose"] };
    const tags: Tag[] = [
      { id: "maracuja", label: "Maracujá", slug: "maracuja", entity: "product", group: "Variações", active: true },
      { id: "coco", label: "Coco", slug: "coco", entity: "product", group: "Variações", active: true },
      { id: "vegano", label: "Vegano", slug: "vegano", entity: "product", group: "Rotulagem", active: true },
      { id: "sem-lactose", label: "Sem lactose", slug: "sem-lactose", entity: "product", group: "Rotulagem", active: true },
    ];
    const markup = renderToStaticMarkup(
      <OrderReceipt order={itemOrder} products={[product]} tags={tags} storeProfile={{ displayName: "Loja", taxId: "12345678000199", printTaxIdOnReceipt: true }} storeDisplayName="Loja" />,
    );

    expect(markup).toContain("CNPJ: 12.345.678/0001-99");
    expect(markup).toContain("Maracujá");
    expect(markup).toContain("Coco");
    expect(markup).toContain("#Vegano #Sem lactose");
    expect(markup).not.toContain("Observação:");
    expect(markup).toContain('<p class="receipt-item-notes">Em formas de acetato</p>');
    expect(markup.indexOf("Maracujá")).toBeLessThan(markup.indexOf("Coco"));
    expect(markup.indexOf("Coco")).toBeLessThan(markup.indexOf("#Vegano #Sem lactose"));
    expect(markup.indexOf("#Vegano #Sem lactose")).toBeLessThan(markup.indexOf("Em formas de acetato"));
  });

  it("keeps the default receipt free of Pix presentation", () => {
    const markup = renderToStaticMarkup(
      <OrderReceipt order={order} products={products} storeDisplayName="Loja Central" />,
    );

    expect(markup).not.toContain("pix-qr-code");
    expect(markup).not.toContain("Copia e Cola");
  });

  it("renders the canonical Pix amount with the QR presentation", () => {
    const payload = createStaticPixPayload({
      key: "123e4567-e12b-12d1-a456-426655440000",
      merchantName: "Loja Central",
      merchantCity: "Campos",
      amount: 70,
    });
    const markup = renderToStaticMarkup(
      <OrderReceipt
        order={order}
        products={products}
        storeDisplayName="Loja Central"
        pixPayload={payload}
        pixAmount={70}
      />,
    );

    expect(markup).toContain('aria-label="Pagamento Pix"');
    expect(markup).toContain("Valor Pix:");
    expect(markup).toContain("R$ 70,00");
    expect(markup).toContain("<title>QR Code Pix</title>");
    expect(markup).toContain('width="256"');
    expect(markup).not.toContain(payload);
    expect(markup).not.toContain("123e4567-e12b-12d1-a456-426655440000");
    expect(markup).not.toContain("Copia e Cola");
  });

  it("does not render the Pix amount when the QR presentation is not supplied", () => {
    const markup = renderToStaticMarkup(
      <OrderReceipt
        order={order}
        products={products}
        storeDisplayName="Loja Central"
        pixAmount={70}
      />,
    );

    expect(markup).not.toContain("Valor Pix");
  });
});
