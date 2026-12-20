import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/api';

export interface GnDivisionOption {
  id: string;
  code: string;
  name: string;
  nameSi?: string | null;
  pollingDivision?: { id: string; code: string; name: string } | null;
}

let cachedGnDivisions: GnDivisionOption[] | null = null;
let inflightPromise: Promise<GnDivisionOption[]> | null = null;

export function clearGnDivisionCache() {
  cachedGnDivisions = null;
  inflightPromise = null;
}

export function useGnDivisions() {
  const [items, setItems] = useState<GnDivisionOption[]>(cachedGnDivisions || []);
  const [loading, setLoading] = useState(!cachedGnDivisions);

  useEffect(() => {
    if (cachedGnDivisions) {
      setItems(cachedGnDivisions);
      setLoading(false);
      return;
    }
    if (!inflightPromise) {
      inflightPromise = apiFetch<{ items: GnDivisionOption[] }>('/api/admin-areas/gn-divisions?status=ACTIVE')
        .then((res) => {
          const sorted = [...res.items].sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
          cachedGnDivisions = sorted;
          return sorted;
        })
        .catch(() => [])
        .finally(() => {
          inflightPromise = null;
        });
    }
    inflightPromise.then((list) => {
      setItems(list);
      setLoading(false);
    });
  }, []);

  return { items, loading };
}

export function formatGnLabel(gn: { code: string; name: string }) {
  return `${gn.code} - ${gn.name}`;
}

export function GnDivisionSelect({
  value,
  onChange,
  includeAll = false,
  allLabel = 'All GN Divisions',
  searchable = false,
  required = false,
  ariaLabel = 'GN Division',
  className = '',
}: {
  value: string;
  onChange: (formattedValue: string, gnId: string | null) => void;
  includeAll?: boolean;
  allLabel?: string;
  searchable?: boolean;
  required?: boolean;
  ariaLabel?: string;
  className?: string;
}) {
  const { items, loading } = useGnDivisions();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (g) =>
        g.code.toLowerCase().includes(q) ||
        g.name.toLowerCase().includes(q) ||
        (g.nameSi && g.nameSi.toLowerCase().includes(q))
    );
  }, [items, query]);

  const hasCurrentValue = useMemo(() => {
    if (!value || value === 'ALL') return true;
    return items.some((g) => formatGnLabel(g) === value || g.code === value || g.name === value);
  }, [items, value]);

  const selectedOption = useMemo(
    () => items.find((g) => formatGnLabel(g) === value || g.code === value || g.name === value) || null,
    [items, value]
  );

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      {searchable && (
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter GN by number or name (e.g. 229 or Palugolla)..."
          className="w-full rounded border border-light-outline-variant bg-white px-3 py-1.5 text-body-sm"
        />
      )}
      <select
        aria-label={ariaLabel}
        required={required}
        value={value}
        onChange={(e) => {
          const val = e.target.value;
          if (!val || val === 'ALL') {
            onChange(val, null);
            return;
          }
          const matched = items.find((g) => formatGnLabel(g) === val);
          onChange(val, matched?.id || null);
        }}
        className="w-full rounded border border-light-outline-variant bg-white px-3 py-2 text-body-md"
      >
        {includeAll && <option value="ALL">{allLabel}</option>}
        {!includeAll && <option value="">{loading ? 'Loading GN Divisions...' : 'Select GN Division...'}</option>}
        {!hasCurrentValue && value && <option value={value}>{value} (Legacy / Custom)</option>}
        {filtered.map((gn) => {
          const label = formatGnLabel(gn);
          return (
            <option key={gn.id} value={label}>
              GN {label}
            </option>
          );
        })}
      </select>
      {searchable && selectedOption && (
        <span className="text-xs text-light-on-surface-variant">
          Polling Division: <strong className="text-light-primary">{selectedOption.pollingDivision?.name || 'Unassigned'}</strong>
        </span>
      )}
    </div>
  );
}
