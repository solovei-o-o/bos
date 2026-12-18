import { z } from 'zod';

// CRM clients may omit seconds or use a basic UTC offset. Validate an equivalent
// RFC 3339 spelling but keep the original string for receipts and idempotency.
function dateTime(offset: boolean) {
  const iso = z.iso.datetime({ offset });
  return z.string().refine(value => {
    const normalized = value.replace(/(T\d{2}:\d{2})(?=Z|[+-])/, '$1:00')
      .replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
    return iso.safeParse(normalized).success;
  }, 'Invalid date and time');
}

export const utcDateTime = dateTime(false);
export const offsetDateTime = dateTime(true);
