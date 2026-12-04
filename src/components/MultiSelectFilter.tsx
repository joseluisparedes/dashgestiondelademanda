import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Search, X, Check } from 'lucide-react';

interface MultiSelectFilterProps {
  label: string;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  labelFn?: (v: string) => string;
  compact?: boolean;
}

export function MultiSelectFilter({
  label,
  options,
  selected,
  onChange,
  labelFn,
  compact = false,
}: MultiSelectFilterProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  // No mostrar filtros que no tengan información discriminante (<= 1 opción)
  if (options.length <= 1) {
    return null;
  }

  const getLabel = (v: string) => (labelFn ? labelFn(v) : v);

  const filteredOpts = search.trim()
    ? options.filter(o => getLabel(o).toLowerCase().includes(search.trim().toLowerCase()))
    : options;

  const toggle = (val: string) => {
    if (selected.includes(val)) {
      onChange(selected.filter(s => s !== val));
    } else {
      onChange([...selected, val]);
    }
  };

  const hasSelection = selected.length > 0;
  const buttonText = hasSelection
    ? selected.length === 1
      ? `${label}: ${getLabel(selected[0])}`
      : `${label}: ${selected.length} selec.`
    : `${label}: Todos`;

  return (
    <div ref={ref} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        type="button"
        onClick={() => setOpen(prev => !prev)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          padding: compact ? '5px 10px' : '6px 11px',
          fontSize: 11.5,
          fontWeight: hasSelection ? 700 : 600,
          borderRadius: 7,
          border: hasSelection ? '1px solid #3b82f6' : '1px solid #cbd5e1',
          background: hasSelection ? '#eff6ff' : '#ffffff',
          color: hasSelection ? '#1d4ed8' : '#1e293b',
          cursor: 'pointer',
          maxWidth: 230,
          whiteSpace: 'nowrap',
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{buttonText}</span>
        {hasSelection && (
          <span
            onClick={e => {
              e.stopPropagation();
              onChange([]);
            }}
            title={`Limpiar ${label}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              color: '#3b82f6',
              cursor: 'pointer',
            }}
          >
            <X size={11} />
          </span>
        )}
        <ChevronDown
          size={12}
          style={{
            color: hasSelection ? '#1d4ed8' : '#64748b',
            transform: open ? 'rotate(180deg)' : 'none',
            transition: 'transform 0.15s',
          }}
        />
      </button>

      {open && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            minWidth: 230,
            maxWidth: 320,
            background: '#ffffff',
            border: '1px solid #cbd5e1',
            borderRadius: 10,
            boxShadow: '0 12px 28px rgba(15, 23, 42, 0.16)',
            zIndex: 10050,
            overflow: 'hidden',
          }}
        >
          {options.length > 6 && (
            <div style={{ padding: '8px 8px 4px', borderBottom: '1px solid #f1f5f9' }}>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <Search size={12} style={{ position: 'absolute', left: 8, color: '#94a3b8', pointerEvents: 'none' }} />
                <input
                  type="text"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Filtrar opciones..."
                  style={{
                    width: '100%',
                    padding: '5px 8px 5px 25px',
                    fontSize: 11,
                    border: '1px solid #e2e8f0',
                    borderRadius: 6,
                    outline: 'none',
                    color: '#0f172a',
                  }}
                />
              </div>
            </div>
          )}

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              padding: '5px 10px',
              borderBottom: '1px solid #f1f5f9',
              background: '#f8fafc',
              fontSize: 10.5,
            }}
          >
            <button
              type="button"
              onClick={() => onChange(options)}
              style={{ background: 'none', border: 'none', color: '#2563eb', fontWeight: 700, cursor: 'pointer', padding: 0 }}
            >
              Todos ({options.length})
            </button>
            <button
              type="button"
              onClick={() => onChange([])}
              style={{ background: 'none', border: 'none', color: '#64748b', fontWeight: 600, cursor: 'pointer', padding: 0 }}
            >
              Limpiar
            </button>
          </div>

          <div style={{ maxHeight: 220, overflowY: 'auto', padding: '4px 0' }}>
            {filteredOpts.length === 0 ? (
              <div style={{ padding: '10px 12px', fontSize: 11, color: '#94a3b8', textAlign: 'center' }}>
                Sin coincidencias
              </div>
            ) : (
              filteredOpts.map(opt => {
                const checked = selected.includes(opt);
                return (
                  <div
                    key={opt}
                    onClick={() => toggle(opt)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '6px 10px',
                      cursor: 'pointer',
                      fontSize: 11.5,
                      color: checked ? '#1d4ed8' : '#1e293b',
                      fontWeight: checked ? 700 : 500,
                      background: checked ? '#eff6ff' : 'transparent',
                    }}
                    onMouseOver={e => {
                      if (!checked) e.currentTarget.style.background = '#f8fafc';
                    }}
                    onMouseOut={e => {
                      if (!checked) e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    <span
                      style={{
                        width: 15,
                        height: 15,
                        borderRadius: 4,
                        border: checked ? '1px solid #2563eb' : '1px solid #cbd5e1',
                        background: checked ? '#2563eb' : '#ffffff',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {checked && <Check size={10} style={{ color: '#ffffff' }} />}
                    </span>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {getLabel(opt)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
