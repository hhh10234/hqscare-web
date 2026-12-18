/**
 * Saves downloaded bytes as a file through a temporary object URL.
 * @param blob - File content.
 * @param fileName - Name offered to the browser.
 * @returns {void}
 */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * Formats a byte count for display.
 * @param bytes - Size in bytes.
 * @returns {string} Size in B, KB or MB.
 */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Labels the API document kind of a contract attachment.
 * @param kind - `Commercial`, `FinalDeliveryReceipt` or `Amendment`.
 * @returns {string} English translation key.
 */
export function attachmentKindLabel(kind: string): string {
  if (kind === 'Commercial') return 'Commercial contract';
  if (kind === 'FinalDeliveryReceipt') return 'Final delivery receipt';
  if (kind === 'Amendment') return 'Contract appendix';
  return kind;
}
