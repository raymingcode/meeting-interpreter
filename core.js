/** Small pure helpers, tested independently of live API calls. */
export function joinSegments(existing, addition) {
  const left = String(existing || '').trim();
  const right = String(addition || '').trim();
  if (!right) return left;
  if (!left) return right;
  // Exact retransmissions occasionally occur after reconnects.
  if (left === right || left.endsWith(right)) return left;
  if (/^[，。！？、；：,.!?;:]/.test(right)) return left + right;
  return `${left} ${right}`;
}

export function extractOutputText(response) {
  if (typeof response?.output_text === 'string' && response.output_text.trim()) {
    return response.output_text.trim();
  }
  const parts = [];
  for (const item of response?.output || []) {
    for (const content of item?.content || []) {
      if (typeof content?.text === 'string') parts.push(content.text);
    }
  }
  return parts.join('').trim();
}

export function parseDecision(raw) {
  const cleaned = String(raw).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const obj = JSON.parse(cleaned);
  if (typeof obj.complete !== 'boolean' || typeof obj.translation !== 'string' ||
      !['zh','en','mixed','unknown'].includes(obj.source_language)) {
    throw new Error('語意判斷模型回傳的格式不正確');
  }
  if (obj.complete && !obj.translation.trim()) {
    throw new Error('模型判斷已完整，但沒有提供譯文');
  }
  return {
    complete: obj.complete,
    source_language: obj.source_language,
    translation: obj.translation.trim(),
    reason: typeof obj.reason === 'string' ? obj.reason : ''
  };
}

export function remainingAfterTranslation(current, translatedSnapshot) {
  // Protect text arriving concurrently while an API request is running.
  if (current === translatedSnapshot) return '';
  if (current.startsWith(translatedSnapshot)) return current.slice(translatedSnapshot.length).trim();
  // Unexpected concurrent text edit: preserve it instead of discarding a sentence.
  return current;
}

export function safeGlossary(value) {
  return String(value || '').slice(0, 4000).replace(/\r/g, '');
}
