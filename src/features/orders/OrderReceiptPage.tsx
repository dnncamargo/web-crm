import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { APP_ROUTES, getDiagnosticRoute } from "../../appRoutes";
import { Button } from "../../components/ui/Button";
import {
  clearPendingPrintCompanionWakeIfMatches,
  loadFreshPendingPrintCompanionWake,
  loadPrintCompanionConfig,
  loadPendingPrintCompanionWake,
} from "../printers/printCompanionStorage";
import {
  createPrintJobId,
  type PrintCompanionWakeIntent,
} from "../printers/printCompanionClient";
import { createPrintCompanionResumeOwner } from "../printers/printCompanionResumeOwner";
import { useProducts } from "../products/useProducts";
import { useTags } from "../tags/useTags";
import type { Tag } from "../tags/tagTypes";
import { PixQrCodeCanvas } from "../pix/components/PixQrCode";
import { subscribeToPixSettings } from "../pix/pixService";
import type { PixSettings } from "../pix/pixTypes";
import { encodePrintJob } from "../printers/escposEncoder";
import { getPrintColumnsForPaperWidth } from "../printers/printJobLayout";
import type { PrintJobRaster } from "../printers/printJobTypes";
import { createPrintRasterFromCanvas, loadPrintRaster } from "../printers/printRaster";
import { resolveDefaultPrinter } from "../printers/printerUtils";
import { usePrinters } from "../printers/usePrinters";
import { OrderReceipt } from "./components/OrderReceipt";
import { ORDER_RECEIPT_LOGO_SRC } from "./orderReceiptBrand";
import { createOrderReceiptDocument } from "./orderReceiptDocument";
import { createOrderReceiptPixProjection, getOrderReceiptPixAmount } from "./orderReceiptPix";
import {
  isOrderReceiptPixOptionDisabled,
  isPreparedReceiptCurrent,
  type PreparedReceiptIdentity,
} from "./orderReceiptPreparation";
import { createOrderReceiptPrintJob } from "./orderReceiptPrintJob";
import { subscribeToStoreProfile } from "../store-profile/storeProfileService";
import type { StoreProfile } from "../store-profile/storeProfileTypes";
import {
  ORDER_RECEIPT_PRINT_BUSY_LABEL,
  ORDER_RECEIPT_PRINT_LABEL,
  printReceiptAutomatically,
  resumeFrozenOrderPrint,
} from "./orderPrintFlow";
import {
  clearOrderPrintAttemptIfMatches,
  createOrderPrintAttempt,
  loadFreshOrderPrintAttempt,
  saveOrderPrintAttempt,
  type OrderPrintAttempt,
} from "./orderPrintAttempt";
import type { Order } from "./orderTypes";
import {
  getOrderPrintActionMode,
  getShortOrderPrintError,
  type CompanionReadiness,
} from "./orderPrintStatus";
import type { Product } from "../products/productTypes";
import type { PrinterConfiguration } from "../printers/printerTypes";
import { printCompanionClient } from "../printers/usePrinters";
import { useOrders } from "./useOrders";

function getErrorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Não foi possível enviar o recibo para a impressora térmica.";
}

interface PreparedReceipt extends PreparedReceiptIdentity {
  bytes: Uint8Array;
}

type OrderReceiptPdfModule = typeof import("./orderReceiptPdf");

export function OrderReceiptPage() {
  const navigate = useNavigate();
  const { orderId } = useParams<{ orderId: string }>();
  const { products, loadingProducts, productsError } = useProducts();
  const { tags, loadingTags, tagsError } = useTags();
  const { orders, loadingOrders, ordersError } = useOrders(products);
  const [storeProfile, setStoreProfile] = useState<StoreProfile | null>(null);
  const [loadingStoreProfile, setLoadingStoreProfile] = useState(true);
  const [storeProfileError, setStoreProfileError] = useState("");
  const [pixSettings, setPixSettings] = useState<PixSettings | null>(null);
  const [loadingPixSettings, setLoadingPixSettings] = useState(true);
  const [pixSettingsError, setPixSettingsError] = useState("");
  const [includePix, setIncludePix] = useState(false);
  const [pixRasterState, setPixRasterState] = useState<{ payload: string; raster: PrintJobRaster; pngDataUrl: string | null } | null>(null);
  const [receiptLogoDataUrl, setReceiptLogoDataUrl] = useState<string | null>(null);
  const [pdfModule, setPdfModule] = useState<OrderReceiptPdfModule | null>(null);
  const [pdfError, setPdfError] = useState("");
  const [pixRasterErrorState, setPixRasterErrorState] = useState<{ payload: string; message: string } | null>(null);
  const {
    printers,
    defaultPrinterId,
    loading: loadingPrinters,
    printersError,
    testPrinterConnection,
    printToPrinter,
  } = usePrinters();
  const [thermalPrintBusy, setThermalPrintBusy] = useState(false);
  const [thermalPrintError, setThermalPrintError] = useState("");
  const [initialPendingPrintAttempt] = useState(() => {
    const attempt = loadFreshOrderPrintAttempt();
    return attempt?.orderId === orderId ? attempt : null;
  });
  const [companionReadiness, setCompanionReadiness] = useState<CompanionReadiness>(
    initialPendingPrintAttempt ? "wake-required" : "unknown",
  );
  const [printStatus, setPrintStatus] = useState(
    initialPendingPrintAttempt ? "Aguardando serviço de impressão…" : "Verificando serviço de impressão…",
  );
  const [preparedReceipt, setPreparedReceipt] = useState<PreparedReceipt | null>(null);
  const [lastAttemptPrinter, setLastAttemptPrinter] = useState<PrinterConfiguration | null>(null);
  const [pendingPrintAttempt, setPendingPrintAttempt] = useState<OrderPrintAttempt | null>(initialPendingPrintAttempt);
  const [wakeIntent, setWakeIntent] = useState<PrintCompanionWakeIntent | null>(() =>
    printCompanionClient.prepareWakeIntent("print", initialPendingPrintAttempt?.attemptId),
  );
  const currentAttemptIdRef = useRef<string | null>(initialPendingPrintAttempt?.attemptId ?? null);
  const resumeOwnerRef = useRef(createPrintCompanionResumeOwner());
  const printStatusOwnerRef = useRef(initialPendingPrintAttempt ? 1 : 0);

  const order = orders.find((candidate) => candidate.id === orderId);
  const loading = loadingOrders || loadingProducts || loadingStoreProfile || loadingTags;
  const defaultPrinter = resolveDefaultPrinter(printers, defaultPrinterId);
  const pixAmount = order ? getOrderReceiptPixAmount(order) : null;
  const pixEligible = pixAmount !== null;
  const isPixIncluded = includePix && pixEligible;
  let pixPayload: string | null = null;
  let pixPresentationAmount: number | null = null;
  let pixPayloadError = "";

  if (isPixIncluded) {
    if (loadingPixSettings) {
      pixPayloadError = "Carregando a configuração Pix…";
    } else if (pixSettingsError) {
      pixPayloadError = pixSettingsError;
    } else if (!pixSettings) {
      pixPayloadError = "Configure o Pix para incluir o QR Code neste recibo.";
    } else if (!order || !storeProfile) {
      pixPayloadError = "Aguardando o Perfil da loja para gerar o QR Code Pix…";
    } else {
      try {
        const pixProjection = createOrderReceiptPixProjection(order, pixSettings, storeProfile);
        pixPayload = pixProjection?.payload ?? null;
        pixPresentationAmount = pixProjection?.amount ?? null;
      } catch (error: unknown) {
        pixPayloadError = error instanceof Error
          ? error.message
          : "Não foi possível gerar o QR Code Pix.";
      }
    }
  }

  const pixRasterError = pixPayload && pixRasterErrorState?.payload === pixPayload
    ? pixRasterErrorState.message
    : "";
  const pixQr = pixPayload && pixRasterState?.payload === pixPayload ? pixRasterState.raster : null;
  const pixQrPngDataUrl = pixPayload && pixRasterState?.payload === pixPayload ? pixRasterState.pngDataUrl : null;
  const pixPrintError = isPixIncluded
    ? pixPayloadError || pixRasterError || (pixPayload && !pixQr ? "Preparando o QR Code Pix para impressão…" : "")
    : "";
  const pixPrintBlocked = isPixIncluded && (!pixPayload || !pixQr || Boolean(pixPayloadError) || Boolean(pixRasterError));

  const prepareReceiptBytes = useCallback(async (
    receiptOrder: Order,
    receiptProducts: Product[],
    receiptTags: Tag[],
    printer: PrinterConfiguration,
    receiptStoreProfile: StoreProfile,
    receiptPixQr: PrintJobRaster | null,
    receiptPixAmount: number | null,
  ) => {
    const document = createOrderReceiptDocument(receiptOrder, receiptProducts, { tags: receiptTags, storeProfile: receiptStoreProfile });
    let logo: PrintJobRaster | undefined;

    try {
      logo = await loadPrintRaster(ORDER_RECEIPT_LOGO_SRC);
    } catch {
      logo = undefined;
    }

    const job = createOrderReceiptPrintJob(document, {
      columns: getPrintColumnsForPaperWidth(printer.paperWidthMm),
      brandName: receiptStoreProfile.displayName,
      logo,
      ...(receiptPixQr ? { pixQr: receiptPixQr, pixAmount: receiptPixAmount ?? undefined } : {}),
    });
    return encodePrintJob(job);
  }, []);

  const handlePixCanvasReady = useCallback((canvas: HTMLCanvasElement) => {
    const payload = pixPayload;

    if (!payload) {
      return;
    }

    try {
      setPixRasterErrorState(null);
      const raster = createPrintRasterFromCanvas(canvas);
      let pngDataUrl: string | null = null;
      try {
        pngDataUrl = canvas.toDataURL("image/png");
      } catch {
        // PDF export can omit the optional QR image if the browser blocks canvas serialization.
      }
      setPixRasterState({ payload, raster, pngDataUrl });
    } catch (error: unknown) {
      setPixRasterState(null);
      setPixRasterErrorState({
        payload,
        message: error instanceof Error ? error.message : "Não foi possível preparar o QR Code Pix.",
      });
    }
  }, [pixPayload]);

  useEffect(() => {
    let cancelled = false;

    void import("./orderReceiptPdf")
      .then(async (module) => {
        let logoDataUrl: string | null = null;
        try {
          logoDataUrl = await module.loadReceiptImageAsPng(ORDER_RECEIPT_LOGO_SRC);
        } catch {
          // The receipt generator can use the store name when the logo is unavailable.
        }

        if (!cancelled) {
          setReceiptLogoDataUrl(logoDataUrl);
          setPdfModule(module);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPdfError("Não foi possível carregar o gerador de PDF. Recarregue a página e tente novamente.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return subscribeToStoreProfile(
      (profile) => {
        setStoreProfile(profile);
        setStoreProfileError("");
        setLoadingStoreProfile(false);
      },
      (error: Error) => {
        setStoreProfile(null);
        setStoreProfileError(getErrorMessage(error));
        setLoadingStoreProfile(false);
      },
    );
  }, []);

  useEffect(() => {
    return subscribeToPixSettings(
      (settings) => {
        setPixSettings(settings);
        setPixSettingsError("");
        setLoadingPixSettings(false);
      },
      (error: Error) => {
        setPixSettings(null);
        setPixSettingsError(getErrorMessage(error));
        setLoadingPixSettings(false);
      },
    );
  }, []);

  useEffect(() => {
    if (!pixEligible && includePix) {
      const resetTimer = window.setTimeout(() => {
        setIncludePix(false);
      }, 0);

      return () => {
        window.clearTimeout(resetTimer);
      };
    }

    return undefined;
  }, [includePix, pixEligible]);

  useEffect(() => {
    let cancelled = false;

    if (!order || loading || loadingPrinters || printersError || !defaultPrinter || !storeProfile || pixPrintBlocked || tagsError) {
      return undefined;
    }

    const preparedIncludePix = isPixIncluded;
    const preparedPixPayload = isPixIncluded ? pixPayload : null;
    const preparedPixQr = isPixIncluded ? pixQr : null;
    const preparedPixAmount = isPixIncluded ? pixPresentationAmount : null;

    void prepareReceiptBytes(order, products, tags, defaultPrinter, storeProfile, preparedPixQr, preparedPixAmount).then((bytes) => {
      if (cancelled) {
        return;
      }

      setPreparedReceipt({
        order,
        products,
        tags,
        storeProfile,
        printer: defaultPrinter,
        bytes,
        includePix: preparedIncludePix,
        pixPayload: preparedPixPayload,
        pixQr: preparedPixQr,
      });
      if (printStatusOwnerRef.current === 0) {
        setPrintStatus("Pronto para imprimir.");
      }
    });

    return () => {
      cancelled = true;
    };
  }, [defaultPrinter, isPixIncluded, loading, loadingPrinters, order, pixPayload, pixPrintBlocked, pixPresentationAmount, pixQr, prepareReceiptBytes, printersError, products, storeProfile, tags, tagsError]);

  const refreshCompanionReadiness = useCallback(async () => {
    try {
      await printCompanionClient.ensureCompanionReady({ requiredCapabilities: ["config", "print"] });
      if (printStatusOwnerRef.current !== 0) {
        return;
      }
      setCompanionReadiness("ready");
      if (printStatusOwnerRef.current === 0) {
        setPrintStatus("Pronto para imprimir.");
      }
    } catch {
      if (printStatusOwnerRef.current !== 0) {
        return;
      }
      setCompanionReadiness("wake-required");
      if (printStatusOwnerRef.current === 0) {
        setPrintStatus("Pronto para imprimir.");
      }
    }
  }, []);

  useEffect(() => {
    const initialReadinessTimer = window.setTimeout(() => {
      void refreshCompanionReadiness();
    }, 0);
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible" && printStatusOwnerRef.current === 0) {
        void refreshCompanionReadiness();
      }
    };
    const readinessHeartbeat = window.setInterval(() => {
      if (printStatusOwnerRef.current === 0) {
        void refreshCompanionReadiness();
      }
    }, 5_000);

    window.addEventListener("focus", refreshWhenVisible);
    window.addEventListener("pageshow", refreshWhenVisible);
    return () => {
      window.clearTimeout(initialReadinessTimer);
      window.clearInterval(readinessHeartbeat);
      window.removeEventListener("focus", refreshWhenVisible);
      window.removeEventListener("pageshow", refreshWhenVisible);
    };
  }, [refreshCompanionReadiness]);

  const resumePendingPrint = useCallback(async () => {
    const attempt = loadFreshOrderPrintAttempt();
    const pendingWake = loadFreshPendingPrintCompanionWake();

    if (!attempt || !pendingWake || pendingWake.intent !== "print") {
      if (!attempt && pendingWake?.intent === "print") {
        clearPendingPrintCompanionWakeIfMatches(pendingWake.attemptId);
      }
      return;
    }

    if (attempt.orderId !== orderId) {
      return;
    }

    if (attempt.attemptId !== pendingWake.attemptId) {
      clearPendingPrintCompanionWakeIfMatches(pendingWake.attemptId);
      return;
    }

    if (resumeOwnerRef.current.getActiveAttemptId() === attempt.attemptId) {
      return;
    }

    currentAttemptIdRef.current = attempt.attemptId;
    setPendingPrintAttempt(attempt);
    setCompanionReadiness("wake-required");
    setPrintStatus("Aguardando serviço de impressão…");
    setThermalPrintError("");
    setThermalPrintBusy(true);

    try {
      const result = await resumeFrozenOrderPrint({
        attempt,
        owner: resumeOwnerRef.current,
        isCurrentAttempt: () => currentAttemptIdRef.current === attempt.attemptId,
        resumeCompanion: async () => {
          await printCompanionClient.resumePendingWake({
            requiredCapabilities: ["config", "print"],
            config: loadPrintCompanionConfig(),
            onStageChange: (stage) => {
              if (currentAttemptIdRef.current !== attempt.attemptId) {
                return;
              }
              setPrintStatus(
                stage === "health"
                  ? "Aguardando serviço de impressão…"
                  : stage === "pair"
                    ? "Ativando serviço de impressão…"
                    : "Configurando serviço de impressão…",
              );
            },
          });
        },
        preflight: async (printer) => {
          if (currentAttemptIdRef.current === attempt.attemptId) {
            setPrintStatus("Conectando à impressora…");
          }
          await testPrinterConnection(printer);
        },
        print: async (printer, bytes, jobId) => {
          if (currentAttemptIdRef.current === attempt.attemptId) {
            setPrintStatus("Enviando cupom…");
          }
          await printToPrinter(printer, bytes, jobId);
        },
        onSuccess: () => {
          clearOrderPrintAttemptIfMatches(attempt.attemptId);
          clearPendingPrintCompanionWakeIfMatches(attempt.attemptId);
          setPendingPrintAttempt(null);
          setWakeIntent(printCompanionClient.prepareWakeIntent("print"));
          printStatusOwnerRef.current = 0;
          setCompanionReadiness("ready");
          setPrintStatus("Cupom enviado.");
        },
      });

      if (result === "ignored" || currentAttemptIdRef.current !== attempt.attemptId) {
        return;
      }
    } catch (error) {
      if (currentAttemptIdRef.current !== attempt.attemptId) {
        return;
      }

      setThermalPrintError(getErrorMessage(error));
      setPrintStatus(`Não foi possível imprimir: ${getShortOrderPrintError(error)}`);
      setCompanionReadiness("wake-required");
      setWakeIntent(printCompanionClient.prepareWakeIntent("print", attempt.attemptId));
    } finally {
      if (currentAttemptIdRef.current === attempt.attemptId) {
        setThermalPrintBusy(false);
      }
    }
  }, [orderId, printToPrinter, testPrinterConnection]);

  useEffect(() => {
    const resumeIfPending = () => {
      const pendingWake = loadFreshPendingPrintCompanionWake();
      const pendingAttempt = loadFreshOrderPrintAttempt();
      if (pendingWake?.intent === "print" && pendingAttempt && pendingAttempt.orderId === orderId && pendingWake.attemptId === pendingAttempt.attemptId) {
        void resumePendingPrint();
      }
    };
    const resumeWhenVisible = () => {
      if (document.visibilityState === "visible") {
        resumeIfPending();
      }
    };

    resumeIfPending();
    window.addEventListener("pageshow", resumeIfPending);
    window.addEventListener("focus", resumeIfPending);
    document.addEventListener("visibilitychange", resumeWhenVisible);

    return () => {
      window.removeEventListener("pageshow", resumeIfPending);
      window.removeEventListener("focus", resumeIfPending);
      document.removeEventListener("visibilitychange", resumeWhenVisible);
    };
  }, [orderId, resumePendingPrint]);

  const invalidatePendingPrint = useCallback(() => {
    printCompanionClient.invalidatePendingWakeResume();
    const previousAttempt = loadFreshOrderPrintAttempt();
    if (previousAttempt) {
      clearOrderPrintAttemptIfMatches(previousAttempt.attemptId);
    }
    const previousWake = loadPendingPrintCompanionWake();
    if (previousWake) {
      clearPendingPrintCompanionWakeIfMatches(previousWake.attemptId);
    }
    currentAttemptIdRef.current = null;
    setPendingPrintAttempt(null);
    setWakeIntent(null);
  }, []);

  function handleSavePdf() {
    if (!order || !storeProfile || !pdfModule) return;

    if (isPixIncluded && (!pixQrPngDataUrl || pixPresentationAmount === null)) {
      setPdfError("Aguarde a preparação do QR Code Pix antes de gerar o PDF.");
      return;
    }

    try {
      const receipt = createOrderReceiptDocument(order, products, { tags, storeProfile });
      const pdf = pdfModule.createOrderReceiptPdf(receipt, {
        storeDisplayName: storeProfile.displayName,
        logoDataUrl: receiptLogoDataUrl,
        ...(isPixIncluded && pixQrPngDataUrl
          ? { pixQrDataUrl: pixQrPngDataUrl, pixAmount: pixPresentationAmount }
          : {}),
      });
      const blob = pdf.output("blob");
      const safeOrderId = order.id.replace(/[^a-zA-Z0-9_-]/g, "") || "recibo";
      const fileName = `pedido-${safeOrderId}.pdf`;
      const file = new File([blob], fileName, { type: "application/pdf" });

      setPdfError("");

      if (
        typeof navigator.share === "function"
        && typeof navigator.canShare === "function"
        && navigator.canShare({ files: [file] })
      ) {
        void navigator.share({ files: [file], title: `Pedido ${order.id}` }).catch((error: unknown) => {
          if (error instanceof DOMException && error.name === "AbortError") return;
          setPdfError("Não foi possível compartilhar o PDF. Tente novamente ou use outro navegador.");
        });
        return;
      }

      const objectUrl = URL.createObjectURL(blob);
      const downloadLink = window.document.createElement("a");
      downloadLink.href = objectUrl;
      downloadLink.download = fileName;
      downloadLink.style.display = "none";
      window.document.body.appendChild(downloadLink);
      downloadLink.click();
      downloadLink.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
    } catch (error: unknown) {
      setPdfError(error instanceof Error ? error.message : "Não foi possível gerar o PDF do pedido.");
    }
  }

  async function handlePrint() {
    if (!order || thermalPrintBusy) {
      return;
    }

    if (pixPrintBlocked) {
      setThermalPrintError(pixPrintError || "Desative o QR Code Pix ou corrija sua configuração antes de imprimir.");
      return;
    }

    const statusOwner = printStatusOwnerRef.current + 1;
    printStatusOwnerRef.current = statusOwner;
    invalidatePendingPrint();
    setThermalPrintError("");
    setPrintStatus("Preparando impressão…");
    setThermalPrintBusy(true);

    try {
      const printer = loadingPrinters || printersError ? null : defaultPrinter;
      const requestedPixQr = isPixIncluded ? pixQr : null;
      const requestedPixAmount = isPixIncluded ? pixPresentationAmount : null;
      setLastAttemptPrinter(printer);
      const result = await printReceiptAutomatically({
        orderId: orderId ?? "",
        printer,
        createJobId: createPrintJobId,
        preflight: async (attemptPrinter) => {
          if (printStatusOwnerRef.current === statusOwner) {
            setPrintStatus("Conectando à impressora…");
          }
          await testPrinterConnection(attemptPrinter);
        },
        fallbackToBrowserOnPrepareError: !isPixIncluded,
        prepareBytes: async () => {
          if (!printer || !storeProfile) {
            throw new Error("Nenhuma impressora térmica ativa foi selecionada.");
          }
          return prepareReceiptBytes(order, products, tags, printer, storeProfile, requestedPixQr, requestedPixAmount);
        },
        print: async (attemptPrinter, bytes, jobId) => {
          if (printStatusOwnerRef.current === statusOwner) {
            setPrintStatus("Enviando cupom…");
          }
          await printToPrinter(attemptPrinter, bytes, jobId);
        },
        browserPrint: () => window.print(),
        onRecoverableCompanion: (attempt) => {
          saveOrderPrintAttempt(attempt);
          currentAttemptIdRef.current = attempt.attemptId;
          setPendingPrintAttempt(attempt);
          setWakeIntent(printCompanionClient.prepareWakeIntent("print", attempt.attemptId));
          setCompanionReadiness("wake-required");
          if (printStatusOwnerRef.current === statusOwner) {
            setPrintStatus("Aguardando serviço de impressão…");
          }
        },
      });

      if (result.route === "thermal") {
        setLastAttemptPrinter(null);
        printStatusOwnerRef.current = 0;
        setWakeIntent(printCompanionClient.prepareWakeIntent("print"));
        setPrintStatus("Cupom enviado.");
      } else if (result.route === "wake") {
        setPrintStatus("Aguardando serviço de impressão…");
      } else {
        printStatusOwnerRef.current = 0;
        setWakeIntent(printCompanionClient.prepareWakeIntent("print"));
        setPrintStatus("Impressão do navegador aberta.");
      }
    } catch (error) {
      setThermalPrintError(getErrorMessage(error));
      setPrintStatus(`Não foi possível imprimir: ${getShortOrderPrintError(error)}`);
    } finally {
      setThermalPrintBusy(false);
    }
  }

  function handleWakePrint(event: MouseEvent<HTMLAnchorElement>) {
    if (thermalPrintBusy || pixPrintBlocked || !wakeIntent || !order || !orderId) {
      event.preventDefault();
      return;
    }

    const currentPreparedReceipt = isPreparedReceiptCurrent(
      preparedReceipt,
      order,
      products,
      tags,
      storeProfile,
      defaultPrinter,
      isPixIncluded,
      pixPayload,
      pixQr,
    ) ? preparedReceipt : null;
    const attempt = pendingPrintAttempt?.attemptId === wakeIntent.attemptId
      ? pendingPrintAttempt
      : currentPreparedReceipt
        ? createOrderPrintAttempt({
          attemptId: wakeIntent.attemptId,
          orderId,
          jobId: createPrintJobId(),
          printer: currentPreparedReceipt.printer,
          bytes: currentPreparedReceipt.bytes,
        })
        : null;

    if (!attempt) {
      event.preventDefault();
      setPrintStatus("Preparando impressão…");
      return;
    }

    saveOrderPrintAttempt(attempt);
    currentAttemptIdRef.current = attempt.attemptId;
    setPendingPrintAttempt(attempt);
    setLastAttemptPrinter(attempt.printer);
    setCompanionReadiness("wake-required");
    setThermalPrintError("");
    setPrintStatus("Ativando serviço de impressão…");
    setThermalPrintBusy(true);
    printCompanionClient.activatePreparedWake(wakeIntent);
  }

  const thermalPrintStatus = thermalPrintError
    ? { message: thermalPrintError, error: true }
    : null;

  const currentPreparedReceipt = isPreparedReceiptCurrent(
    preparedReceipt,
    order,
    products,
    tags,
    storeProfile,
    defaultPrinter,
    isPixIncluded,
    pixPayload,
    pixQr,
  ) ? preparedReceipt : null;
  const printActionMode = !pixPrintBlocked && !tagsError && storeProfile && !storeProfileError && !loadingStoreProfile
    ? getOrderPrintActionMode({
      readiness: companionReadiness,
      busy: thermalPrintBusy,
      canWake: Boolean(wakeIntent && (pendingPrintAttempt || currentPreparedReceipt)),
      canUseDirectFallback: !loadingPrinters && Boolean(printersError || !defaultPrinter),
    })
    : "disabled";

  return (
    <main className="receipt-page">
      {order && (
        <div className="receipt-toolbar" aria-label="Ações do recibo">
          <div className="receipt-toolbar-actions">
            <Button type="button" variant="secondary" onClick={() => navigate("/pedidos")}>
              Voltar
            </Button>
            {printActionMode === "wake" && wakeIntent ? (
              <a className="button button-primary" href={wakeIntent.intentUrl} onClick={handleWakePrint}>
                {thermalPrintBusy ? ORDER_RECEIPT_PRINT_BUSY_LABEL : ORDER_RECEIPT_PRINT_LABEL}
              </a>
            ) : (
              <Button
                type="button"
                onClick={() => void handlePrint()}
                disabled={printActionMode === "disabled"}
              >
                {thermalPrintBusy ? ORDER_RECEIPT_PRINT_BUSY_LABEL : ORDER_RECEIPT_PRINT_LABEL}
              </Button>
            )}
            <Button type="button" variant="secondary" onClick={handleSavePdf} disabled={loading || Boolean(tagsError) || !storeProfile || !pdfModule || (isPixIncluded && (!pixQrPngDataUrl || pixPrintBlocked))}>
              Salvar PDF
            </Button>
          </div>
          {pixEligible && (
            <div className="receipt-pix-option">
              <label htmlFor="include-pix-qr">
                <input
                  id="include-pix-qr"
                  type="checkbox"
                  checked={isPixIncluded}
                  disabled={isOrderReceiptPixOptionDisabled(thermalPrintBusy, Boolean(pendingPrintAttempt))}
                  onChange={(event) => {
                    setIncludePix(event.target.checked);
                    setThermalPrintError("");
                  }}
                />
                Incluir QR Code Pix
              </label>
              {isPixIncluded && pixPrintError && (
                <p className="receipt-pix-error" role="alert">
                  {pixPrintError}
                  {pixPayloadError && !loadingPixSettings && (
                    <> <Link to={APP_ROUTES.pix}>Configurar Pix</Link></>
                  )}
                </p>
              )}
            </div>
          )}
          <span
            className="receipt-print-log"
            role="status"
            aria-live="polite"
            title={printStatus}
          >
            {printStatus}
          </span>
          {thermalPrintError && lastAttemptPrinter && (
            <a className="text-link compact-link" href={getDiagnosticRoute(lastAttemptPrinter.id)}>
              Diagnóstico
            </a>
          )}
        </div>
      )}

      {pdfError && <p className="receipt-state receipt-state-error" role="alert">{pdfError}</p>}

      {order && thermalPrintStatus && (
        <p className={`receipt-state${thermalPrintStatus.error ? " receipt-state-error" : ""}`} aria-live="polite">
          {thermalPrintStatus.message}
        </p>
      )}

      {loading && <p className="receipt-state">Carregando pedido...</p>}
      {!loading && ordersError && <p className="receipt-state receipt-state-error">{ordersError}</p>}
      {!loading && productsError && <p className="receipt-state receipt-state-error">{productsError}</p>}
      {!loading && storeProfileError && <p className="receipt-state receipt-state-error">{storeProfileError}</p>}
      {!loading && tagsError && <p className="receipt-state receipt-state-error">{tagsError}</p>}
      {!loading && !ordersError && !productsError && !storeProfileError && !order && (
        <section className="receipt-state">
          <h1>Pedido não encontrado</h1>
          <p>Não foi possível localizar este pedido.</p>
          <Button type="button" variant="secondary" onClick={() => navigate("/pedidos")}>
            Voltar para pedidos
          </Button>
        </section>
      )}

      {order && storeProfile && !storeProfileError && (
        <>
          {pixPayload && <PixQrCodeCanvas payload={pixPayload} onReady={handlePixCanvasReady} />}
          <OrderReceipt
            order={order}
            products={products}
            storeDisplayName={storeProfile.displayName}
            tags={tags}
            storeProfile={storeProfile}
            pixPayload={pixPayload ?? undefined}
            pixAmount={pixPresentationAmount ?? undefined}
          />
        </>
      )}
    </main>
  );
}
