// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { shareOrDownloadOrderReceiptPdf } from "./orderReceiptPdfSharing";

const originalCreateObjectURL = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
const originalRevokeObjectURL = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();

  if (originalCreateObjectURL) {
    Object.defineProperty(URL, "createObjectURL", originalCreateObjectURL);
  } else {
    Reflect.deleteProperty(URL, "createObjectURL");
  }

  if (originalRevokeObjectURL) {
    Object.defineProperty(URL, "revokeObjectURL", originalRevokeObjectURL);
  } else {
    Reflect.deleteProperty(URL, "revokeObjectURL");
  }
});

function mockDownload() {
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  const createObjectURL = vi.fn().mockReturnValue("blob:receipt");
  const revokeObjectURL = vi.fn();
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectURL });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
  return { click, createObjectURL, revokeObjectURL };
}

describe("shareOrDownloadOrderReceiptPdf", () => {
  it("falls back to a download when the native file share rejects", async () => {
    const share = vi.fn().mockRejectedValue(new TypeError("File sharing is not supported"));
    Object.defineProperty(navigator, "share", { configurable: true, value: share });
    Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
    const download = mockDownload();

    const result = await shareOrDownloadOrderReceiptPdf(
      new Blob(["pdf"], { type: "application/pdf" }),
      "pedido-123.pdf",
      "Pedido 123",
    );

    expect(result).toBe("downloaded");
    expect(share).toHaveBeenCalledWith(expect.objectContaining({
      title: "Pedido 123",
      files: [expect.objectContaining({ name: "pedido-123.pdf", type: "application/pdf" })],
    }));
    expect(download.createObjectURL).toHaveBeenCalled();
    expect(download.click).toHaveBeenCalledOnce();
  });

  it("downloads directly when file sharing is unavailable", async () => {
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
    Object.defineProperty(navigator, "canShare", { configurable: true, value: undefined });
    const download = mockDownload();

    const result = await shareOrDownloadOrderReceiptPdf(
      new Blob(["pdf"], { type: "application/pdf" }),
      "pedido-456.pdf",
      "Pedido 456",
    );

    expect(result).toBe("downloaded");
    expect(download.click).toHaveBeenCalledOnce();
  });

  it("does not download when the user cancels the native share sheet", async () => {
    const share = vi.fn().mockRejectedValue(new DOMException("Share dismissed", "AbortError"));
    Object.defineProperty(navigator, "share", { configurable: true, value: share });
    Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
    const download = mockDownload();

    const result = await shareOrDownloadOrderReceiptPdf(
      new Blob(["pdf"], { type: "application/pdf" }),
      "pedido-789.pdf",
      "Pedido 789",
    );

    expect(result).toBe("cancelled");
    expect(download.click).not.toHaveBeenCalled();
  });
});
