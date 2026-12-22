import type { Product } from "../../products/productTypes";
import type { Tag } from "../../tags/tagTypes";
import type { StoreProfile } from "../../store-profile/storeProfileTypes";
import { PixQrCode } from "../../pix/components/PixQrCode";
import { formatCurrencyBR } from "../../../utils/money";
import type { Order } from "../orderTypes";
import { ORDER_RECEIPT_LOGO_SRC } from "../orderReceiptBrand";
import { createOrderReceiptDocument } from "../orderReceiptDocument";

interface OrderReceiptProps {
  order: Order;
  products: Product[];
  storeDisplayName: string;
  tags?: Tag[];
  storeProfile?: StoreProfile;
  pixPayload?: string;
  pixAmount?: number;
}

export function OrderReceipt({ order, products, storeDisplayName, tags, storeProfile, pixPayload, pixAmount }: OrderReceiptProps) {
  const document = createOrderReceiptDocument(order, products, { tags: tags ?? [], storeProfile });

  return (
    <article className="receipt-paper" aria-label="Prévia do recibo do pedido">
      <header className="receipt-header">
        <img className="receipt-logo" src={ORDER_RECEIPT_LOGO_SRC} alt={storeDisplayName} />
        <h1>{document.title}</h1>
        {document.storeTaxId && <p className="receipt-store-tax-id">{document.storeTaxId}</p>}
        <p>Entrega: {document.deliveryDateTime}</p>
      </header>

      <section className="receipt-section receipt-customer">
        <p>
          Cliente: <strong>{document.customerName}</strong>
        </p>
        <div className="receipt-address">
          <strong>Entrega</strong>
          {document.fulfillment.type === "delivery" ? (
            document.fulfillment.lines.map((line) => <p key={line}>{line}</p>)
          ) : (
            <p>{document.fulfillment.label}</p>
          )}
        </div>
      </section>

      <section className="receipt-section">
        <h2>Itens</h2>
        <div className="receipt-items">
          {document.items.map((item) => (
            <article className="receipt-item" key={item.id}>
              <div className="receipt-item-header">
                <h3>{item.name}</h3>
                <strong>{item.total}</strong>
              </div>
              <p className="receipt-item-meta">{item.details}</p>
              {item.variationLabels?.map((label, index) => <p className="receipt-item-variation" key={`${item.id}-variation-${index}`}>{label}</p>)}
              {item.tagLabels?.length ? <p className="receipt-item-tag">{item.tagLabels.map((label) => `#${label}`).join(" ")}</p> : null}
              {item.notes && <p className="receipt-item-notes">{item.notes}</p>}
            </article>
          ))}
        </div>
      </section>

      <section className="receipt-section receipt-summary">
        <h2>Resumo</h2>
        {document.summary.rows.map((row) => (
          <div className="receipt-summary-row" key={row.label}>
            <span>{row.label}</span>
            <strong>{row.value}</strong>
          </div>
        ))}
        {document.summary.settled && <p className="receipt-settled">Quitado</p>}
        {document.summary.creditGenerated && (
          <div className="receipt-summary-row">
            <span>{document.summary.creditGenerated.label}</span>
            <strong>{document.summary.creditGenerated.value}</strong>
          </div>
        )}
        <div className="receipt-total">
          <span>TOTAL</span>
          <strong>{document.summary.total}</strong>
        </div>
      </section>

      {pixPayload && pixAmount !== undefined && (
        <section className="receipt-section receipt-pix" aria-label="Pagamento Pix">
          <h2>Pix</h2>
          <p>Valor Pix: <strong>{formatCurrencyBR(pixAmount)}</strong></p>
          <PixQrCode payload={pixPayload} />
        </section>
      )}
    </article>
  );
}
