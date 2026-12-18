import { useState } from "react";
import { Button } from "@anew/ui/button";
import type { ShopCopy } from "../i18n";
import { publicShopOrigin, type Panel } from "../lib/catalogue";

const pageSize = 6;

export function PatternPicker({ options, label, onSelect }: { options: Panel[]; label: ShopCopy; onSelect: (product: Panel) => void }) {
  const [page, setPage] = useState(0);
  const [illuminated, setIlluminated] = useState(true);
  if (!options.length) return <p role="status">{label.noMatches}</p>;
  const pageCount = Math.ceil(options.length / pageSize);

  return <>
    <div className="pattern-tools">
      <Button size="sm" variant="ghost" aria-pressed={illuminated} onPress={() => setIlluminated((value) => !value)}>
        {illuminated ? label.lightOn : label.lightOff}
      </Button>
      {pageCount > 1 ? <div className="pattern-pagination">
        <Button size="sm" variant="ghost" isDisabled={page <= 0} onPress={() => setPage((value) => value - 1)}>{label.prev}</Button>
        <span aria-live="polite">{label.page} {page + 1} / {pageCount}</span>
        <Button size="sm" variant="ghost" isDisabled={page >= pageCount - 1} onPress={() => setPage((value) => value + 1)}>{label.next}</Button>
      </div> : null}
    </div>
    <div className="pattern-grid">
      {options.slice(page * pageSize, (page + 1) * pageSize).map((product) => (
        <button type="button" className="pattern-card" key={product.id} onClick={() => onSelect(product)}>
          <img
            alt=""
            loading="lazy"
            decoding="async"
            src={new URL(illuminated ? product.on : product.off, publicShopOrigin).href}
            width="320"
            height="260"
          />
          <span>{label.pattern} {product.pattern.toUpperCase()}</span>
        </button>
      ))}
    </div>
  </>;
}
