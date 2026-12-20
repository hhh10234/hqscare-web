import { CoordinationDocumentResponse as CoordinationDocumentDto } from '@api/models/coordination-document-response';

/**
 * Checks a server or browser filename without accepting paths or control characters.
 * @param name - Untrusted filename.
 * @returns {boolean} Whether the name can be used as a local download filename.
 */
export function validCoordinationFileName(name: string): boolean {
  return (
    name.trim().length > 0 &&
    name.length <= 255 &&
    name !== '.' &&
    name !== '..' &&
    !name.includes('/') &&
    !name.includes('\\') &&
    !Array.from(name).some(
      (character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    )
  );
}

/**
 * Validates the original file before encoding its bytes for JSON upload.
 * @param file - Selected browser file.
 * @returns {string | null} An English translation key, or null for an admissible file.
 */
export function coordinationFileError(file: File): string | null {
  if (!validCoordinationFileName(file.name))
    return 'Choose a file with a valid name of at most 255 characters.';
  if (file.size === 0 || file.size > 10_485_760)
    return 'Choose a non-empty file no larger than 10 MiB.';
  if (!/\.(pdf|png|jpe?g)$/i.test(file.name)) return 'Choose a PDF, PNG or JPEG file.';
  return null;
}

/**
 * Selects a safe Content-Disposition filename, preferring its UTF-8 extended parameter.
 * @param header - Optional response header.
 * @param fallback - Known-safe application filename.
 * @returns {string} A filename without a filesystem path or control characters.
 */
export function coordinationDownloadName(header: string | null, fallback: string): string {
  const extended = /(?:^|;)\s*filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header ?? '')?.[1];
  if (extended) {
    try {
      const name = decodeURIComponent(extended.trim());
      if (validCoordinationFileName(name)) return name;
    } catch {
      /* A malformed extended filename may still have a valid plain alternative. */
    }
  }
  const quoted = /(?:^|;)\s*filename\s*=\s*"((?:[^"\\]|\\.)*)"/i.exec(header ?? '')?.[1];
  const plain =
    quoted?.replace(/\\(["\\])/g, '$1') ??
    /(?:^|;)\s*filename\s*=\s*([^;]+)/i.exec(header ?? '')?.[1]?.trim();
  return plain && validCoordinationFileName(plain) ? plain : fallback;
}

/**
 * Checks the narrow document target set published by the coordination contract.
 * @param type - Generated string-valued target type.
 * @returns {boolean} Whether the target is supported by this feature.
 */
export function validCoordinationTarget(type: CoordinationDocumentDto['targetType']): boolean {
  return type === 'InputCampaign' || type === 'SupplierDelivery' || type === 'InputHandover';
}

/**
 * Returns the normalized MIME type without response parameters.
 * @param value - Header or Blob MIME type.
 * @returns {string} Lowercase MIME type without charset parameters.
 */
export function coordinationMime(value: string | null): string {
  return value?.split(';')[0]?.trim().toLowerCase() ?? '';
}
