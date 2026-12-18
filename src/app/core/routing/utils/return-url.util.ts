/**
 * Scans a string for ASCII control characters (0-31 and 127 DEL).
 *
 * @param str - The raw string to scan.
 * @returns True if any ASCII control character is present, otherwise false.
 */
export function hasControlChar(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if ((code >= 0 && code <= 31) || code === 127) {
      return true;
    }
  }
  return false;
}

/**
 * Validates and sanitizes a raw return URL string to prevent open redirect vulnerabilities.
 * Strips nested percent-encoding, checks for control characters, scheme injections, and restricted routes.
 *
 * @param rawUrl - The untrusted raw return URL string from navigation query parameters or state.
 * @returns The validated safe internal URL string, or '/' fallback if invalid.
 */
export function validateReturnUrl(rawUrl: string | null | undefined): string {
  const DEFAULT_URL = '/';
  if (!rawUrl || typeof rawUrl !== 'string') {
    return DEFAULT_URL;
  }

  const trimmed = rawUrl.trim();
  // 1. Kiểm tra ký tự điều khiển ASCII thô ngay từ đầu
  if (hasControlChar(trimmed)) {
    return DEFAULT_URL;
  }

  // Phải bắt đầu bằng đúng một '/' và không bắt đầu bằng '//' hoặc '/\'
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return DEFAULT_URL;
  }

  // Tách pathname và phần còn lại (query ? và hash #)
  const qIdx = trimmed.indexOf('?');
  const hIdx = trimmed.indexOf('#');
  let pEnd = trimmed.length;
  if (qIdx !== -1 && hIdx !== -1) {
    pEnd = Math.min(qIdx, hIdx);
  } else if (qIdx !== -1) {
    pEnd = qIdx;
  } else if (hIdx !== -1) {
    pEnd = hIdx;
  }

  const rawPath = trimmed.slice(0, pEnd);
  const rest = trimmed.slice(pEnd);

  // Path không được chứa scheme (:)
  if (rawPath.includes(':')) {
    return DEFAULT_URL;
  }

  // 2. Vòng lặp giải mã lặp RIÊNG cho pathname để bóc tách nested percent-encoding
  let currentPath = rawPath;
  let iterations = 0;
  while (iterations < 3) {
    // Kiểm tra ký tự điều khiển (kể cả sau giải mã)
    if (hasControlChar(currentPath)) {
      return DEFAULT_URL;
    }
    if (
      !currentPath.startsWith('/') ||
      currentPath.includes('//') ||
      currentPath.includes('\\') ||
      currentPath.includes(';')
    ) {
      return DEFAULT_URL;
    }
    try {
      const decoded = decodeURIComponent(currentPath);
      if (decoded === currentPath) {
        break;
      }
      currentPath = decoded;
      iterations++;
    } catch {
      return DEFAULT_URL; // Malformed URI sequence -> Reject ngay
    }
  }

  // Nếu đã đạt tối đa 3 vòng giải mã mà path vẫn còn encoded -> deep encoding vượt ngưỡng -> reject
  if (iterations >= 3) {
    try {
      if (decodeURIComponent(currentPath) !== currentPath) {
        return DEFAULT_URL;
      }
    } catch {
      return DEFAULT_URL;
    }
  }

  // Kiểm tra cấu trúc sau vòng lặp giải mã
  if (hasControlChar(currentPath)) {
    return DEFAULT_URL;
  }
  if (
    !currentPath.startsWith('/') ||
    currentPath.includes('//') ||
    currentPath.includes('\\') ||
    currentPath.includes(';')
  ) {
    return DEFAULT_URL;
  }
  if (currentPath.includes(':')) {
    return DEFAULT_URL;
  }

  // Từ chối cấu trúc router không được hỗ trợ trong returnUrl:
  // Cú pháp secondary outlets hoặc segment grouping chứa ngoặc đơn ( )
  if (currentPath.includes('(') || currentPath.includes(')')) {
    return DEFAULT_URL;
  }

  // Kiểm tra danh tính route trên primary segment (kể cả khi có matrix parameters như /login;source=header)
  const segments = currentPath.split('/').filter(Boolean);
  if (segments.length > 0) {
    const primarySegment = segments[0].split(';')[0].toLowerCase();
    if (['auth', 'login', 'register', '403', '404'].includes(primarySegment)) {
      return DEFAULT_URL;
    }
  }

  // 3. Kiểm tra phần query và hash (rest)
  if (rest.length > 0) {
    if (hasControlChar(rest)) {
      return DEFAULT_URL;
    }
    if (/javascript:|data:|vbscript:/i.test(rest)) {
      return DEFAULT_URL;
    }
    // Kiểm tra malformed percent-encoding trong query/fragment (tránh URIError cho Router Serializer)
    try {
      decodeURIComponent(rest);
    } catch {
      return DEFAULT_URL;
    }
  }

  // 4. Trả về pathname gốc (rawPath) kết hợp với rest để BẢO TOÀN NGUYÊN VẸN query & hash
  return rawPath + rest;
}

/**
 * Convenience wrapper returning null when validateReturnUrl resolves to the root path '/'.
 *
 * @param url - The untrusted return URL string.
 * @returns The sanitized internal URL or null if empty, root, or invalid.
 */
export function sanitizeReturnUrl(url: string | null | undefined): string | null {
  const validated = validateReturnUrl(url);
  return validated === '/' ? null : validated;
}
