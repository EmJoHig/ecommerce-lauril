export function storeWhatsAppHref(whatsapp: string | null, message?: string): string | null {
  const number = whatsapp?.replace(/\D/g, "");
  if (!number) return null;
  const href = "https://wa.me/" + number;
  return message ? href + "?text=" + encodeURIComponent(message) : href;
}
