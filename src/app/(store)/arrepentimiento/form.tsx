"use client";

import { useActionState } from "react";
import { submitWithdrawalRequest, type WithdrawalActionState } from "./action";
import { PrintPageButton } from "../legal-information";

const initialState: WithdrawalActionState = { status: "idle", message: "" };

export function WithdrawalForm({ requestKey }: Readonly<{ requestKey: string }>) {
  const [state, action, pending] = useActionState(submitWithdrawalRequest, initialState, "/arrepentimiento");
  if (state.status === "success") {
    return <div className="withdrawal-receipt">
      <p className="form-success" role="status">{state.message}</p>
      <p>Código de solicitud: <strong>{state.code}</strong></p>
      <PrintPageButton />
    </div>;
  }
  return <form action={action} className="legal-form">
    <input name="requestKey" type="hidden" value={requestKey} />
    <label>Número de pedido (si lo conocés)<input autoComplete="off" inputMode="numeric" maxLength={18} name="orderNumber" /></label>
    <label>Nombre completo<input autoComplete="name" maxLength={100} name="name" required /></label>
    <label>Email de contacto<input autoComplete="email" maxLength={160} name="email" required type="email" /></label>
    <input aria-hidden="true" autoComplete="off" className="contact-dialog__honeypot" name="website" tabIndex={-1} />
    {state.message ? <p className="form-error" role="alert">{state.message}</p> : null}
    <button className="button button--primary" disabled={pending} type="submit">{pending ? "Registrando…" : "Enviar solicitud"}</button>
  </form>;
}
