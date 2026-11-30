const argentinaDateTime = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Buenos_Aires",
  dateStyle: "short",
  timeStyle: "medium",
  hourCycle: "h23",
});

export function formatArgentinaDateTime(value: Date): string {
  return argentinaDateTime.format(value);
}
