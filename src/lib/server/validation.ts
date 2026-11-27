export async function readJsonWithLimit(
  req: Request,
  maxBytes: number,
): Promise<{ ok: true; data: unknown } | { ok: false; status: 400 | 413; error: string }> {
  const lenRaw = req.headers.get('content-length');
  if (lenRaw) {
    const len = Number.parseInt(lenRaw, 10);
    if (Number.isFinite(len) && len > maxBytes) {
      return { ok: false, status: 413, error: `Request payload exceeds ${maxBytes} bytes limit` };
    }
  }

  let text = '';
  try {
    text = await req.text();
  } catch {
    return { ok: false, status: 400, error: 'Failed to read request body' };
  }

  if (Buffer.byteLength(text, 'utf8') > maxBytes) {
    return { ok: false, status: 413, error: `Request payload exceeds ${maxBytes} bytes limit` };
  }
  if (!text.trim()) {
    return { ok: false, status: 400, error: 'Empty JSON request body' };
  }

  try {
    return { ok: true, data: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON request body' };
  }
}
