"use client";

import { useState } from "react";

export function useAdminRowSelection(visibleIds: readonly string[]) {
  const [ids, setIds] = useState<string[]>([]);
  const allVisible = visibleIds.length > 0 && visibleIds.every((id) => ids.includes(id));
  function toggle(targets: readonly string[], checked: boolean) {
    setIds((current) => checked ? [...new Set([...current, ...targets])] : current.filter((id) => !targets.includes(id)));
  }
  return {
    ids, setIds,
    header: <input aria-label="Seleccionar todas las variantes visibles" checked={allVisible} onChange={(event) => toggle(visibleIds, event.target.checked)} type="checkbox" />,
    cell: (id: string, label: string) => <input aria-label={`Seleccionar ${label}`} checked={ids.includes(id)} onChange={(event) => toggle([id], event.target.checked)} type="checkbox" />,
  };
}
