"use client";

export function PrintPageButton() {
  return (
    <button className="button button--secondary print-page-button" onClick={() => window.print()} type="button">
      Imprimir o guardar en PDF
    </button>
  );
}
