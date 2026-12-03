"use client";

import { useFormStatus } from "react-dom";

export function PendingButton({ children, className = "button button--dark", disabled = false, name, value }: Readonly<{
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
  name?: string;
  value?: string;
}>) {
  const { pending } = useFormStatus();
  return <button className={className} disabled={pending || disabled} name={name} type="submit" value={value}>{pending ? "Guardando…" : children}</button>;
}
