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

/** Types the browser can show itself, by the file extension the server checked on upload. */
const VIEWABLE_TYPES: ReadonlyMap<string, string> = new Map([
  ['pdf', 'application/pdf'],
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['png', 'image/png'],
]);

/** How long a viewed file stays readable for the browser's own viewer. */
const VIEW_URL_LIFETIME_MS = 60_000;

/** Shown when the browser refuses to open the tab of a viewed file. */
export const VIEW_BLOCKED_KEY =
  'The browser blocked the new tab. Allow pop-ups for this site, or download the file.';

/**
 * Finds the type a file is shown with.
 * @param fileName - Original file name.
 * @returns {string | undefined} MIME type, or undefined when the browser cannot show the file.
 */
function viewableType(fileName: string): string | undefined {
  return VIEWABLE_TYPES.get(/\.([a-z]+)$/i.exec(fileName)?.[1]?.toLowerCase() ?? '');
}

/**
 * Tells whether a file can be viewed in the browser; Word and Excel files can only be downloaded.
 * @param fileName - Original file name.
 * @returns {boolean} True for PDF, JPG and PNG files.
 */
export function isViewable(fileName: string | null): boolean {
  return !!fileName && viewableType(fileName) !== undefined;
}

/**
 * Shows a file in a new tab. The tab opens before the file loads, otherwise the browser blocks it.
 * @param fileName - Original file name; its extension decides the type, never the response.
 * @param loadingText - Translated text shown while the file loads.
 * @param load - Reads the file.
 * @returns {Promise<boolean>} False when the browser blocked the tab; the file is then not read.
 */
export async function viewFile(
  fileName: string,
  loadingText: string,
  load: () => Promise<Blob>,
): Promise<boolean> {
  const type = viewableType(fileName);
  const tab = type ? window.open('', '_blank') : null;
  if (!tab) return false;
  tab.opener = null;
  tab.document.title = fileName;
  tab.document.body.textContent = loadingText;
  try {
    const url = URL.createObjectURL(new Blob([await load()], { type }));
    tab.location.replace(url);
    setTimeout(() => URL.revokeObjectURL(url), VIEW_URL_LIFETIME_MS);
    return true;
  } catch (error: unknown) {
    tab.close();
    throw error;
  }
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
