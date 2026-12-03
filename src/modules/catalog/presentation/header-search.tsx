"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { searchWords } from "../domain/product-search";
import { ProductImage } from "@/shared/presentation/product-image";

export type HeaderSearchItem = Readonly<{
  name: string;
  slug: string;
  imageUrl: string | null;
  imageAlt: string;
}>;

export function HeaderSearch() {
  const [query, setQuery] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [mobileOpen, setMobileOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const formId = useId();
  const resultsId = useId();
  useEffect(() => { if (mobileOpen) inputRef.current?.focus(); }, [mobileOpen]);
  const normalizedQuery = searchWords(query).join(" ");
  const [suggestions, setSuggestions] = useState<{ query: string; results: HeaderSearchItem[] } | null>(null);
  useEffect(() => {
    if (!showSuggestions || normalizedQuery.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/catalogo/buscar?${new URLSearchParams({ q: normalizedQuery })}`, { signal: controller.signal });
        if (!response.ok) throw new Error("Consulta no disponible.");
        const results: HeaderSearchItem[] = await response.json();
        if (!controller.signal.aborted) setSuggestions({ query: normalizedQuery, results });
      } catch {
        if (!controller.signal.aborted) setSuggestions({ query: normalizedQuery, results: [] });
      }
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [normalizedQuery, showSuggestions]);
  const results = suggestions?.query === normalizedQuery ? suggestions.results : [];
  const showResults = showSuggestions && suggestions?.query === normalizedQuery;
  const expanded = showResults && results.length > 0;
  const activeOptionId = expanded && activeIndex >= 0 ? `${resultsId}-${activeIndex}` : undefined;

  useEffect(() => {
    if (activeOptionId) document.getElementById(activeOptionId)?.scrollIntoView({ block: "nearest" });
  }, [activeOptionId]);

  function closeSearch(restoreFocus = false) {
    setShowSuggestions(false);
    setActiveIndex(-1);
    setMobileOpen(false);
    if (restoreFocus && mobileOpen) toggleRef.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && (mobileOpen || showResults)) {
      event.preventDefault();
      closeSearch(true);
      return;
    }
    if (event.target !== inputRef.current) return;
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && results.length > 0) {
      event.preventDefault();
      setShowSuggestions(true);
      setActiveIndex((index) => event.key === "ArrowDown"
        ? (index + 1) % results.length
        : index <= 0 ? results.length - 1 : index - 1);
    }
    const selected = results[activeIndex];
    if (event.key === "Enter" && !event.nativeEvent.isComposing && expanded && selected) {
      event.preventDefault();
      closeSearch(true);
      router.push(`/producto/${selected.slug}`);
    }
  }

  return <div className="header-search-wrap" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) closeSearch();
  }} onKeyDown={handleKeyDown}>
    <button aria-controls={formId} aria-expanded={mobileOpen} aria-label={mobileOpen ? "Cerrar búsqueda" : "Abrir búsqueda"} className="header-search__toggle" onClick={() => {
      if (mobileOpen) closeSearch(true);
      else setMobileOpen(true);
    }} ref={toggleRef} type="button"><SearchIcon /></button>
    <div className={mobileOpen ? "header-search-panel header-search-panel--open" : "header-search-panel"} id={formId}>
    <form action="/productos" className="header-search" onSubmit={() => closeSearch()} role="search">
      <label className="sr-only" htmlFor="header-search">Buscar productos</label>
      <input
        aria-activedescendant={activeOptionId}
        aria-autocomplete="list"
        aria-controls={expanded ? resultsId : undefined}
        aria-expanded={expanded}
        autoComplete="off"
        id="header-search"
        name="buscar"
        onChange={(event) => {
          setQuery(event.target.value);
          setActiveIndex(-1);
          setShowSuggestions(true);
        }}
        onFocus={() => setShowSuggestions(true)}
        placeholder="Buscar productos"
        ref={inputRef}
        role="combobox"
        type="search"
        value={query}
      />
      <button aria-label="Buscar" type="submit"><SearchIcon /></button>
    </form>
    {expanded ? <div aria-label="Sugerencias de búsqueda" className="header-search-results" id={resultsId} role="listbox">
      {results.map((product, index) => <Link aria-selected={activeIndex === index} href={`/producto/${product.slug}`} id={`${resultsId}-${index}`} key={product.slug} onClick={() => closeSearch(true)} onPointerDown={(event) => event.preventDefault()} role="option" tabIndex={-1}>
        <span className="header-search-results__image"><ProductImage alt="" sizes="52px" src={product.imageUrl} /></span>
        <strong>{product.name}</strong>
        <span aria-hidden="true">→</span>
      </Link>)}
    </div> : null}
    <p className={showResults && !expanded ? "header-search-results header-search-results--empty" : "sr-only"} role="status">
      {showResults ? expanded ? `${results.length} sugerencias disponibles` : "No encontramos sugerencias. Presioná Buscar para ver todos los resultados." : ""}
    </p>
    </div>
  </div>;
}

function SearchIcon() {
  return <svg aria-hidden="true" fill="none" height="19" viewBox="0 0 24 24" width="19"><circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.8"/><path d="m16 16 4 4" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8"/></svg>;
}
