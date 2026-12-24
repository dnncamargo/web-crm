function isShareCancelled(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}

function downloadPdfBlob(blob: Blob, fileName: string) {
  const objectUrl = URL.createObjectURL(blob);
  const downloadLink = window.document.createElement("a");
  downloadLink.href = objectUrl;
  downloadLink.download = fileName;
  downloadLink.style.display = "none";
  window.document.body.appendChild(downloadLink);

  try {
    downloadLink.click();
  } finally {
    downloadLink.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
  }
}

/**
 * Shares the generated PDF when the browser supports file sharing.
 * If the browser advertises sharing but rejects the file, falls back to a
 * regular download so browsers such as Samsung Internet can still save it.
 */
export async function shareOrDownloadOrderReceiptPdf(
  blob: Blob,
  fileName: string,
  title: string,
): Promise<"shared" | "downloaded" | "cancelled"> {
  const file = new File([blob], fileName, { type: "application/pdf" });

  try {
    if (
      typeof navigator.share === "function"
      && typeof navigator.canShare === "function"
      && navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({ files: [file], title });
        return "shared";
      } catch (error: unknown) {
        if (isShareCancelled(error)) return "cancelled";
        // A rejected native share should not prevent the user from saving the PDF.
      }
    }
  } catch {
    // Some browsers expose canShare but throw while inspecting file support.
  }

  downloadPdfBlob(blob, fileName);
  return "downloaded";
}
