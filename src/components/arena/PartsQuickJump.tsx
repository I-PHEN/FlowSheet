'use client';

import { useMemo, useState } from 'react';
import { Crosshair, Search, X } from 'lucide-react';
import { C } from '@/lib/design/tokens';
import { resolveSpatialAlias, type SpatialTarget } from '@/lib/three/spatialRegistry';

export interface PartsQuickJumpProps {
  targets: SpatialTarget[];
  selectedPartId: string | null;
  onSelectPart: (partId: string) => void;
  onClose: () => void;
  hintMessage?: string | null;
  compact?: boolean;
}

export function PartsQuickJump({
  targets,
  selectedPartId,
  onSelectPart,
  onClose,
  hintMessage,
  compact = false,
}: PartsQuickJumpProps) {
  const [query, setQuery] = useState('');

  const { vessels, valvesInstruments, trays } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const tokens = q.split(/\s+/).filter(Boolean);
    const aliasHit = q ? resolveSpatialAlias(q, targets) : null;

    const matches = (t: SpatialTarget) => {
      if (tokens.length === 0) return true;
      if (aliasHit && aliasHit.id === t.id) return true;
      const hay = `${t.id} ${t.tag} ${t.title} ${t.aliases.join(' ')}`.toLowerCase();
      return tokens.every((tok) => hay.includes(tok));
    };

    const filtered = targets.filter(matches);
    const sortWithAliasFirst = (list: SpatialTarget[]) => {
      if (!aliasHit) return list;
      return [...list].sort((a, b) => (a.id === aliasHit.id ? -1 : b.id === aliasHit.id ? 1 : 0));
    };

    return {
      vessels: sortWithAliasFirst(filtered.filter((t) => t.category === 'vessel')),
      valvesInstruments: sortWithAliasFirst(
        filtered.filter((t) => t.category === 'valve_instrument'),
      ),
      trays: filtered.filter((t) => t.category === 'internal'),
    };
  }, [query, targets]);

  const totalCount = vessels.length + valvesInstruments.length + trays.length;

  const pick = (id: string) => {
    onSelectPart(id);
    onClose();
  };

  return (
    <div
      className={
        compact
          ? 'flex w-full flex-col gap-2 rounded-xl border p-2.5'
          : 'glass-strong pointer-events-auto flex w-[min(320px,calc(100vw-24px))] flex-col gap-2.5 rounded-[16px] p-3'
      }
      style={compact ? { borderColor: C.glassBorder, backgroundColor: C.bgBase } : undefined}
      role="region"
      aria-label="Equipment parts quick-jump"
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="inline-flex items-center gap-1.5 font-mono text-[10px] font-extrabold tracking-[0.12em]"
          style={{ color: C.textSecondary }}
        >
          <Crosshair className="h-3 w-3" style={{ color: C.accentPrimary }} aria-hidden="true" />
          PARTS JUMP ({targets.length})
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close parts menu"
          className="focus-ring hover-band rounded-md border p-1"
          style={{ borderColor: C.glassBorder, color: C.textSecondary }}
        >
          <X className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>

      {hintMessage && (
        <div
          className="rounded-lg border px-2.5 py-1.5 text-[11px] font-medium"
          style={{
            borderColor: C.chipBorder,
            backgroundColor: C.chipBg,
            color: C.chipText,
          }}
        >
          {hintMessage}
        </div>
      )}

      <div
        className="flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5"
        style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}
      >
        <Search className="h-3.5 w-3.5 shrink-0" style={{ color: C.textMuted }} aria-hidden="true" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find valve, gauge, tray (e.g. FV-101)..."
          aria-label="Search P&ID parts"
          className="w-full bg-transparent text-[11.5px] outline-none placeholder:opacity-65"
          style={{ color: C.textPrimary }}
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="focus-ring rounded p-0.5"
            style={{ color: C.textMuted }}
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        )}
      </div>

      <div
        className={`${compact ? 'max-h-[200px]' : 'max-h-[290px]'} space-y-2.5 overflow-y-auto pr-0.5`}
      >
        {totalCount === 0 && (
          <p className="py-3 text-center text-[11.5px]" style={{ color: C.textMuted }}>
            No matching P&amp;ID tags or parts.
          </p>
        )}

        {vessels.length > 0 && (
          <div>
            <div
              className="mb-1 font-mono text-[9px] font-extrabold tracking-[0.12em]"
              style={{ color: C.textMuted }}
            >
              VESSELS &amp; UNITS ({vessels.length})
            </div>
            <div className="space-y-1">
              {vessels.map((t) => {
                const active = selectedPartId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => pick(t.id)}
                    className="focus-ring hover-band flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors"
                    style={{
                      borderColor: active ? C.accentPrimary : C.glassBorder,
                      backgroundColor: active ? C.chipBg : C.bgBase,
                    }}
                  >
                    <span className="truncate text-[11.5px] font-semibold" style={{ color: C.textPrimary }}>
                      {t.title}
                    </span>
                    <span
                      className="shrink-0 font-mono text-[9.5px] font-extrabold"
                      style={{ color: active ? C.accentPrimary : C.textSecondary }}
                    >
                      {t.tag}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {valvesInstruments.length > 0 && (
          <div>
            <div
              className="mb-1 font-mono text-[9px] font-extrabold tracking-[0.12em]"
              style={{ color: C.textMuted }}
            >
              VALVES, PUMPS &amp; INSTRUMENTS ({valvesInstruments.length})
            </div>
            <div className="space-y-1">
              {valvesInstruments.map((t) => {
                const active = selectedPartId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => pick(t.id)}
                    className="focus-ring hover-band flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors"
                    style={{
                      borderColor: active ? C.accentPrimary : C.glassBorder,
                      backgroundColor: active ? C.chipBg : C.bgBase,
                    }}
                  >
                    <span className="truncate text-[11.5px] font-semibold" style={{ color: C.textPrimary }}>
                      {t.title}
                    </span>
                    <span
                      className="shrink-0 font-mono text-[9.5px] font-extrabold"
                      style={{ color: active ? C.accentPrimary : C.accentPrimary }}
                    >
                      {t.tag}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {trays.length > 0 && (
          <div>
            <div
              className="mb-1 font-mono text-[9px] font-extrabold tracking-[0.12em]"
              style={{ color: C.textMuted }}
            >
              {trays.some((t) => t.id.startsWith('tray_'))
                ? `TRAY INTERNALS (${trays.length})`
                : `INTERNALS & SUB-ASSEMBLIES (${trays.length})`}
            </div>
            {trays.some((t) => t.id.startsWith('tray_')) ? (
              <div className="grid grid-cols-4 gap-1">
                {trays.map((t) => {
                  const active = selectedPartId === t.id;
                  const num = t.id.replace('tray_', '').replace(/^0/, '');
                  const isFeed = t.tag.includes('(FEED)');
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => pick(t.id)}
                      title={`${t.tag} · ${t.title}`}
                      className="focus-ring hover-band rounded-lg border py-1 font-mono text-[9.5px] font-bold transition-colors"
                      style={{
                        borderColor: active
                          ? C.accentPrimary
                          : isFeed
                            ? C.chipBorder
                            : C.glassBorder,
                        backgroundColor: active ? C.chipBg : C.bgBase,
                        color: active ? C.accentPrimary : isFeed ? C.chipText : C.textPrimary,
                      }}
                    >
                      T{num}
                      {isFeed ? '·F' : ''}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-1">
                {trays.map((t) => {
                  const active = selectedPartId === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => pick(t.id)}
                      className="focus-ring hover-band flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors"
                      style={{
                        borderColor: active ? C.accentPrimary : C.glassBorder,
                        backgroundColor: active ? C.chipBg : C.bgBase,
                      }}
                    >
                      <span className="truncate text-[11.5px] font-semibold" style={{ color: C.textPrimary }}>
                        {t.title}
                      </span>
                      <span
                        className="shrink-0 font-mono text-[9.5px] font-extrabold"
                        style={{ color: C.accentPrimary }}
                      >
                        {t.tag}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
