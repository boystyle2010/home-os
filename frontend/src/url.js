// Addresses of apps come from forms, container labels and backup files. Only a full http(s)
// address may become a link: javascript: would run inside Home OS. '' for anything else.
export function webUrl(u) {
  const s = String(u || '').trim();
  return /^https?:\/\/[^\s/\\]/i.test(s) ? s : '';
}

// A form field: empty, or the bare "https://" the form starts with, is fine.
export const webUrlOk = (u) => /^(https?:\/\/)?$/i.test(String(u || '').trim()) || webUrl(u) !== '';
