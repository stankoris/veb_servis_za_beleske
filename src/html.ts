const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

// Enkodiranje izlaza: znakovi sa posebnim značenjem u HTML-u postaju bezopasni entiteti,
// pa se korisnički unos prikazuje kao tekst i nikad se ne tumači kao HTML ili skripta
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}