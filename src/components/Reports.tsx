/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useRef, useEffect, startTransition } from 'react';
import { Iniciativa, EtapaPipeline, FilterState, DateFilterRule } from '../types';
import { ETAPAS_CONFIG, ETAPAS_MAP, ETAPAS_PLANIFICADAS_CONFIG, ETAPAS_PLANIFICADAS_MAP, EMPTY_SENTINEL, EMPTY_LABEL } from '../constants';
import { format, parseISO, differenceInCalendarDays, startOfDay, addDays } from 'date-fns';
import { es } from 'date-fns/locale';
import {
  exportFueraFechaToHTML,
  exportPendientesBPToHTML,
  exportEstadosToHTML,
  exportITBPToHTML,
  exportEjecutivoVPToHTML,
} from '../lib/reportHtmlExport';
import { ReporteEjecutivoVP, EjecutivoDrilldownRequest } from './ReporteEjecutivoVP';
import { MultiSelectFilter } from './MultiSelectFilter';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LabelList,
  Cell,
  Legend,
} from 'recharts';
import {
  BarChart2,
  Users,
  Layers,
  Filter,
  X,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Building2,
  ExternalLink,
  UserCheck,
  GitBranch,
  UserCog,
  AlertTriangle,
  AlertCircle,
  Clock,
  CalendarX,
  RotateCcw,
  LayoutGrid,
  Eye,
  ArrowLeft,
  Columns3,
  ArrowUpDown,
  Search,
  GripVertical,
  Calendar,
  Flag,
  CheckCircle2,
  Download,
  Check,
  Plus,
  Trash2,
  Zap,
  Award,
} from 'lucide-react';
import { IniciativaDetailModal } from './DataTable';

export const DATE_FILTER_FIELDS: { key: string; label: string }[] = [
  { key: 'fecha_inicio_planificada', label: 'Fecha Inicio Planificada' },
  { key: 'fecha_fin_planificada', label: 'Fecha Fin Planificada' },
  { key: 'fecha_pase_produccion', label: 'Fecha Pase a Producción' },
  { key: 'fecha_conformidad', label: 'Fecha de Conformidad' },
  { key: 'fecha_registro', label: 'Fecha de Registro' },
  { key: 'fecha_entrega_requerida', label: 'Fecha Entrega Requerida' },
  { key: 'fecha_asignacion', label: 'Fecha Asignación LD' },
  { key: 'fecha_inicio_estimacion', label: 'Fecha Inicio Estimación' },
  { key: 'fecha_fin_estimacion', label: 'Fecha Fin Estimación' },
  { key: 'fecha_inicio_reestimacion', label: 'Fecha Inicio Re-estimación' },
  { key: 'fecha_fin_reestimacion', label: 'Fecha Fin Re-estimación' },
  { key: 'fecha_eliminacion', label: 'Fecha de Eliminación' },
  { key: 'fecha_inicio_real', label: 'Fecha Inicio Real' },
  { key: 'fecha_fin_real', label: 'Fecha Fin Real' },
];

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

type NavigateFn = (partialFilters: Partial<FilterState>) => void;

export type OutOfDateCategory = 'consolidado' | 'estimacion' | 'reestimacion' | 'planificacion';

export interface OutOfDateItem {
  iniciativa: Iniciativa;
  category: 'estimacion' | 'reestimacion' | 'planificacion';
  reason: string;
  delayDays: number;
}

export interface PopupCustomData {
  title: string;
  subtitle: string;
  category: 'standard' | 'estimacion' | 'reestimacion' | 'planificacion' | 'consolidado';
  items: OutOfDateItem[];
}

interface ReportsProps {
  iniciativas: Iniciativa[];
  onNavigate: NavigateFn;
  mode?: 'demanda' | 'planificadas';
}

interface MacroFilters {
  instituciones: string[];
  proyecto_spo: string[];
  it_bps: string[];
  vp_solicitantes: string[];
  direcciones_solicitantes: string[];
  etapas: string[];
  lideres_dominio: string[];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isMeaningfulValue(v: string | null | undefined): boolean {
  if (v === null || v === undefined) return false;
  const s = String(v).trim();
  if (
    s === '' ||
    s === EMPTY_SENTINEL ||
    s === '0' ||
    s === '0.0' ||
    s === '.' ||
    s === '-' ||
    s === '--' ||
    s === '—' ||
    s.toLowerCase() === 'null' ||
    s.toLowerCase() === 'undefined' ||
    s.toLowerCase() === 'n/a'
  ) {
    return false;
  }
  return true;
}

function normalize(v: string | null | undefined): string {
  if (!isMeaningfulValue(v)) return EMPTY_SENTINEL;
  return String(v).trim();
}

function optLabel(v: string, labelFn?: (v: string) => string): string {
  if (v === EMPTY_SENTINEL) return EMPTY_LABEL;
  return labelFn ? labelFn(v) : v;
}

function buildMacroOptions(
  items: Iniciativa[],
  getter: (i: Iniciativa) => string | null | undefined
): string[] {
  const set = new Set<string>();
  let hasEmpty = false;

  items.forEach(i => {
    const raw = getter(i);
    if (isMeaningfulValue(raw)) {
      set.add(String(raw).trim());
    } else {
      hasEmpty = true;
    }
  });

  const sorted = Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  if (hasEmpty) {
    sorted.push(EMPTY_SENTINEL);
  }
  return sorted;
}

function fmtDatePopup(d: string | Date | null | undefined): string {
  if (!d) return '—';
  try {
    if (d instanceof Date) {
      if (isNaN(d.getTime())) return '—';
      return format(d, 'dd MMM yyyy', { locale: es });
    }
    const str = String(d).trim();
    if (!str || str === 'null' || str === 'undefined' || str === '—') return '—';
    const ts = Date.parse(str);
    if (!isNaN(ts)) {
      return format(new Date(ts), 'dd MMM yyyy', { locale: es });
    }
    const parsed = parseISO(str);
    if (!isNaN(parsed.getTime())) {
      return format(parsed, 'dd MMM yyyy', { locale: es });
    }
    return '—';
  } catch {
    return '—';
  }
}

function fmtDateShort(d: string | Date | null | undefined): string {
  if (!d) return '—';
  try {
    if (d instanceof Date) {
      if (isNaN(d.getTime())) return '—';
      return format(d, 'dd/MM/yyyy');
    }
    const str = String(d).trim();
    if (!str || str === 'null' || str === 'undefined' || str === '—') return '—';
    const ts = Date.parse(str);
    if (!isNaN(ts)) {
      return format(new Date(ts), 'dd/MM/yyyy');
    }
    const parsed = parseISO(str);
    if (!isNaN(parsed.getTime())) {
      return format(parsed, 'dd/MM/yyyy');
    }
    return '—';
  } catch {
    return '—';
  }
}

// ---------------------------------------------------------------------------
// Evaluadores de Fuera de Fechas
// ---------------------------------------------------------------------------

function normalizeRawColKey(k: string): string {
  return k.toLowerCase().replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function getRawColValue(ini: Iniciativa, candidateKeys: string[]): unknown {
  if (!ini.raw_fields) return undefined;
  const normalizedTargets = candidateKeys.map(normalizeRawColKey);
  for (const [k, v] of Object.entries(ini.raw_fields)) {
    if (normalizedTargets.includes(normalizeRawColKey(k))) {
      return v;
    }
  }
  return undefined;
}

function isFilledVal(v: unknown): boolean {
  if (v === null || v === undefined) return false;
  const s = String(v).trim();
  return s !== '' && s !== '—';
}

function getMoverEtapaAction(i: Iniciativa): string | null {
  if (i.etapa_actual === 'por_estimar') {
    const colAJ = i.tiempo_estimado ?? i.duracion_meses ?? getRawColValue(i, ['Tiempo estimado (meses)', 'Tiempo estimado']);
    if (isFilledVal(colAJ)) {
      return 'Mover a "Por aprobar estimación"';
    }
  }
  if (i.etapa_actual === 'por_reestimar') {
    const colAW = getRawColValue(i, ['Tiempo estimado (meses)_1', 'Tiempo estimado_1']);
    if (isFilledVal(colAW)) {
      return 'Mover a "Por aprobar estimación"';
    }
  }
  if (i.etapa_actual === 'por_planificar') {
    if (isFilledVal(i.fecha_inicio_planificada) && isFilledVal(i.fecha_fin_planificada)) {
      return 'Mover a "Aprobar planificación"';
    }
  }
  return null;
}

function getTiempoEstimadoMover(i: Iniciativa): string {
  let raw: unknown = null;
  if (i.etapa_actual === 'por_estimar') {
    raw = i.tiempo_estimado ?? i.duracion_meses ?? getRawColValue(i, ['Tiempo estimado (meses)', 'Tiempo estimado']);
  } else if (i.etapa_actual === 'por_reestimar') {
    raw = getRawColValue(i, ['Tiempo estimado (meses)_1', 'Tiempo estimado_1']);
  }
  if (!isFilledVal(raw)) return '—';
  const num = Number(raw);
  if (!Number.isNaN(num)) {
    return `${num} ${num === 1 ? 'mes' : 'meses'}`;
  }
  return String(raw).trim();
}

function checkFueraFechaEstimacion(
  i: Iniciativa,
  refDate: Date = new Date()
): { isOutOfDate: boolean; reason: string; delayDays: number } {
  // REGLA: Solo considerar iniciativas estrictamente en etapa "Por Estimar" que aún NO tienen estimación (Col AJ)
  if (i.etapa_actual !== 'por_estimar' || getMoverEtapaAction(i)) {
    return { isOutOfDate: false, reason: '', delayDays: 0 };
  }

  const hasAsig = Boolean(i.fecha_asignacion);
  const hasFin = Boolean(i.fecha_fin_estimacion);

  // Caso 1: Sin fecha de asignación al LD ni fecha fin de estimación
  if (!hasAsig && !hasFin) {
    return {
      isOutOfDate: true,
      reason: 'Pendiente de estimar: Sin fecha de asignación al LD ni fecha fin',
      delayDays: 0,
    };
  }

  // Caso 2: Sin fecha de asignación de Líder de Dominio (pero con fecha fin)
  if (!hasAsig && hasFin) {
    try {
      const finDate = parseISO(i.fecha_fin_estimacion!);
      if (finDate < refDate) {
        return {
          isOutOfDate: true,
          reason: 'Fecha Fin de Estimación vencida respecto a hoy (sin asignación LD)',
          delayDays: Math.max(1, differenceInCalendarDays(refDate, finDate)),
        };
      }
    } catch {
      // ignore
    }
    return {
      isOutOfDate: true,
      reason: 'Pendiente de estimar: Sin fecha de asignación al Líder de Dominio',
      delayDays: 0,
    };
  }

  // Caso 3: Tiene fecha de asignación de Líder de Dominio pero NO tiene fecha fin de estimación
  if (hasAsig && !hasFin) {
    try {
      const asigDate = parseISO(i.fecha_asignacion!);
      const daysSinceAsig = differenceInCalendarDays(refDate, asigDate);
      if (daysSinceAsig <= 5) {
        return {
          isOutOfDate: true,
          reason: `Pendiente de estimar: En plazo SLA (asignado hace ${Math.max(0, daysSinceAsig)} d, sin fecha fin)`,
          delayDays: 0,
        };
      } else {
        return {
          isOutOfDate: true,
          reason: `Pendiente de estimar: Fuera de SLA (> 5 días de asignado al LD, sin fecha fin)`,
          delayDays: Math.max(1, daysSinceAsig - 5),
        };
      }
    } catch {
      return {
        isOutOfDate: true,
        reason: 'Pendiente de estimar: Sin fecha fin de estimación programada',
        delayDays: 0,
      };
    }
  }

  // Caso 4: Tiene ambas fechas (asignación y fecha fin)
  if (hasAsig && hasFin) {
    try {
      const finDate = parseISO(i.fecha_fin_estimacion!);
      if (finDate < refDate) {
        return {
          isOutOfDate: true,
          reason: 'Fecha Fin de Estimación vencida respecto a hoy',
          delayDays: Math.max(1, differenceInCalendarDays(refDate, finDate)),
        };
      }

      // Si la fecha fin no ha vencido, pero se asignó recientemente dentro de los 5 días de SLA
      const asigDate = parseISO(i.fecha_asignacion!);
      const daysSinceAsig = differenceInCalendarDays(refDate, asigDate);
      if (daysSinceAsig <= 5 && daysSinceAsig >= 0) {
        return {
          isOutOfDate: true,
          reason: `Pendiente de estimar: En plazo SLA (asignado hace ${daysSinceAsig} d)`,
          delayDays: 0,
        };
      }
    } catch {
      // ignore
    }
  }

  return { isOutOfDate: false, reason: '', delayDays: 0 };
}

function checkFueraFechaReestimacion(
  i: Iniciativa,
  refDate: Date = new Date()
): { isOutOfDate: boolean; reason: string; delayDays: number } {
  // REGLA: Solo considerar iniciativas en estado "Por Reestimar" que aún NO tienen tiempo reestimado (Col AW)
  if (i.etapa_actual !== 'por_reestimar' || getMoverEtapaAction(i)) {
    return { isOutOfDate: false, reason: '', delayDays: 0 };
  }

  // Comparar ÚNICAMENTE Fecha Fin de Re-estimación vs HOY
  if (i.fecha_fin_reestimacion) {
    try {
      const finDate = parseISO(i.fecha_fin_reestimacion);
      if (finDate < refDate) {
        return {
          isOutOfDate: true,
          reason: 'Fecha Fin de Re-estimación vencida respecto a hoy',
          delayDays: Math.max(1, differenceInCalendarDays(refDate, finDate)),
        };
      }
    } catch {
      // ignore
    }
  }

  // Si está en estado Por Reestimar sin fecha fin programada
  return {
    isOutOfDate: true,
    reason: 'En etapa Por Reestimar (sin fecha fin programada)',
    delayDays: i.fecha_asignacion ? Math.max(1, differenceInCalendarDays(refDate, parseISO(i.fecha_asignacion))) : 0,
  };
}

function checkFueraFechaPlanificacion(
  i: Iniciativa,
  refDate: Date = new Date()
): { isOutOfDate: boolean; reason: string; delayDays: number } {
  // REGLA: Solo considerar iniciativas en estado "Por Planificar" que tienen fechas de inicio y/o fin vacías
  if (i.etapa_actual !== 'por_planificar') {
    return { isOutOfDate: false, reason: '', delayDays: 0 };
  }

  const sinInicio = !i.fecha_inicio_planificada;
  const sinFin = !i.fecha_fin_planificada;

  // Si tiene ambas fechas de inicio y fin de planificación vacías
  if (sinInicio && sinFin) {
    return {
      isOutOfDate: true,
      reason: 'Por Planificar: Sin fecha de inicio ni fin de planificación',
      delayDays: 0,
    };
  }

  // Si tiene fecha fin de planificación vacía
  if (sinFin) {
    return {
      isOutOfDate: true,
      reason: 'Por Planificar: Sin fecha fin de planificación',
      delayDays: 0,
    };
  }

  // Si tiene fecha inicio de planificación vacía
  if (sinInicio) {
    return {
      isOutOfDate: true,
      reason: 'Por Planificar: Sin fecha inicio de planificación',
      delayDays: 0,
    };
  }

  return { isOutOfDate: false, reason: '', delayDays: 0 };
}

// ---------------------------------------------------------------------------
// Configuración Centralizada de Colores y Estilos para Motivos / Diagnósticos
// ---------------------------------------------------------------------------
export interface MotivoStyleConfig {
  bg: string;
  border: string;
  color: string;
  dotColor: string;
  badgeLabel?: string;
}

export function getMotivoStyle(reason: string = '', category?: OutOfDateCategory): MotivoStyleConfig {
  const r = (reason || '').toLowerCase();

  // 1. En plazo SLA (<= 5 días de asignación al LD)
  if (r.includes('en plazo sla')) {
    return {
      bg: '#dcfce7',
      border: '#86efac',
      color: '#007E7A',
      dotColor: '#00B8B2',
      badgeLabel: 'En plazo SLA',
    };
  }

  // 2. Fuera de SLA (> 5 días de asignación al LD)
  if (r.includes('fuera de sla')) {
    return {
      bg: '#ffedd5',
      border: '#fed7aa',
      color: '#9a3412',
      dotColor: '#FC6246',
      badgeLabel: 'Fuera de SLA',
    };
  }

  // 3. Planificación (Sin fechas, sin fin, sin inicio)
  if (category === 'planificacion' || r.includes('planificar')) {
    return {
      bg: '#ffe4e6',
      border: '#fda4af',
      color: '#9f1239',
      dotColor: '#f43f5e',
      badgeLabel: 'Planificación sin fechas',
    };
  }

  // 4. Re-estimación
  if (category === 'reestimacion' || r.includes('reestimación') || r.includes('re-estimación')) {
    if (r.includes('vencida')) {
      return {
        bg: '#FFEAE6',
        border: '#fca5a5',
        color: '#991b1b',
        dotColor: '#FC6246',
        badgeLabel: 'Re-estimación vencida',
      };
    }
    return {
      bg: '#E8F0F6',
      border: '#c4b5fd',
      color: '#5b21b6',
      dotColor: '#0B4670',
      badgeLabel: 'Re-estimación sin fin',
    };
  }

  // 5. Fecha Fin Vencida respecto a hoy
  if (r.includes('vencida')) {
    return {
      bg: '#FFEAE6',
      border: '#fca5a5',
      color: '#991b1b',
      dotColor: '#FC6246',
      badgeLabel: 'Fecha fin vencida',
    };
  }

  // 6. Sin fechas de asignación o fin
  if (r.includes('sin fecha') || r.includes('sin asignación')) {
    return {
      bg: '#fef9c3',
      border: '#fde047',
      color: '#854d0e',
      dotColor: '#eab308',
      badgeLabel: 'Sin fechas',
    };
  }

  // Fallback por defecto
  return {
    bg: '#F3F7FA',
    border: '#C2D4E2',
    color: '#334155',
    dotColor: '#7893A8',
    badgeLabel: 'Pendiente',
  };
}

export function MotivoBadgeChip({
  reason,
  category,
  fullText = true,
  style,
}: {
  reason: string;
  category?: OutOfDateCategory;
  fullText?: boolean;
  style?: React.CSSProperties;
}) {
  const conf = getMotivoStyle(reason, category);
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        fontSize: 10.5,
        fontWeight: 700,
        padding: '2.5px 8px',
        borderRadius: 6,
        backgroundColor: conf.bg,
        border: `1px solid ${conf.border}`,
        color: conf.color,
        lineHeight: 1.3,
        boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
        whiteSpace: fullText ? 'normal' : 'nowrap',
        textAlign: 'left',
        ...style,
      }}
    >
      <span
        style={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          backgroundColor: conf.dotColor,
          flexShrink: 0,
        }}
      />
      <span>{fullText ? reason : conf.badgeLabel || reason}</span>
    </span>
  );
}

// ---------------------------------------------------------------------------
// MacroMultiSelect — dropdown multi-selección compacto
// ---------------------------------------------------------------------------
interface MacroMultiSelectProps {
  label: string;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  icon?: React.ReactNode;
  labelFn?: (v: string) => string;
  isMotivoSelect?: boolean;
  placeholder?: string;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}

function MacroMultiSelect({
  label,
  options,
  selected,
  onChange,
  icon,
  labelFn,
  isMotivoSelect = false,
  placeholder,
  isOpen,
  onOpenChange,
}: MacroMultiSelectProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = isOpen !== undefined ? isOpen : internalOpen;
  const setOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const val = typeof next === 'function' ? next(open) : next;
    if (onOpenChange) onOpenChange(val);
    else setInternalOpen(val);
  };

  const [search, setSearch] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onOut(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setSearch('');
      }
    }
    document.addEventListener('mousedown', onOut);
    return () => document.removeEventListener('mousedown', onOut);
  }, []);

  const toggle = (v: string) =>
    onChange(selected.includes(v) ? selected.filter(x => x !== v) : [...selected, v]);

  const hasSelection = selected.length > 0;
  const displayLabel = (v: string) => optLabel(v, labelFn);

  const filteredOptions = useMemo(() => {
    if (!search.trim()) return options;
    const q = search.toLowerCase().trim();
    return options.filter(opt => displayLabel(opt).toLowerCase().includes(q));
  }, [options, search, labelFn]);

  return (
    <div ref={ref} style={{ position: 'relative', zIndex: open ? 9000 : 1 }}>
      {/* Label */}
      <label
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 5,
          fontSize: 10,
          fontWeight: 700,
          letterSpacing: '0.04em',
          textTransform: 'uppercase',
          color: '#3B5B75',
          marginBottom: 5,
        }}
      >
        <span style={{ color: '#FC6246' }}>{icon}</span>
        <span>{label}</span>
        {options.length > 0 && (
          <span style={{ color: '#7893A8', fontWeight: 500, fontSize: 9 }}>({options.length})</span>
        )}
      </label>

      {/* Trigger button */}
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        disabled={options.length === 0}
        style={{
          width: '100%',
          textAlign: 'left',
          fontSize: 11,
          borderRadius: 8,
          border: hasSelection ? '1.5px solid #07698E' : '1.5px solid #C2D4E2',
          background: hasSelection ? '#FFF1EE' : '#ffffff',
          color: hasSelection ? '#0B4670' : '#334155',
          fontWeight: hasSelection ? 700 : 500,
          padding: '6px 10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 4,
          cursor: options.length === 0 ? 'not-allowed' : 'pointer',
          boxShadow: hasSelection ? '0 1px 3px rgba(59, 130, 246, 0.15)' : '0 1px 2px rgba(0,0,0,0.03)',
          transition: 'all 0.15s',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>
          {options.length === 0
            ? 'Sin opciones'
            : hasSelection
            ? selected.length === 1
              ? displayLabel(selected[0]).slice(0, 22) + (displayLabel(selected[0]).length > 22 ? '…' : '')
              : `${selected.length} seleccionados`
            : placeholder || 'Todos'}
        </span>
        <ChevronDown
          size={12}
          style={{
            flexShrink: 0,
            transform: open ? 'rotate(180deg)' : 'none',
            color: hasSelection ? '#FC6246' : '#7893A8',
            transition: 'transform 0.15s',
          }}
        />
      </button>

      {/* Chips de selección compactos / visualmente ordenados */}
      {hasSelection && (
        <div style={{ marginTop: 5 }}>
          {selected.length <= 3 ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {selected.map(v => {
                if (isMotivoSelect) {
                  const conf = getMotivoStyle(v);
                  return (
                    <span
                      key={v}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 9.5,
                        padding: '2px 7px',
                        borderRadius: 6,
                        background: conf.bg,
                        color: conf.color,
                        fontWeight: 700,
                        border: `1px solid ${conf.border}`,
                        boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                      }}
                    >
                      <span
                        style={{
                          width: 5,
                          height: 5,
                          borderRadius: '50%',
                          backgroundColor: conf.dotColor,
                          flexShrink: 0,
                        }}
                      />
                      <span style={{ maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {displayLabel(v)}
                      </span>
                      <button
                        type="button"
                        onClick={e => { e.stopPropagation(); toggle(v); }}
                        style={{ display: 'flex', alignItems: 'center', background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: conf.color }}
                      >
                        <X size={10} />
                      </button>
                    </span>
                  );
                }
                return (
                  <span
                    key={v}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: 9,
                      padding: '2px 7px',
                      borderRadius: 20,
                      background: '#E6F3F7',
                      color: '#0B4670',
                      fontWeight: 700,
                      border: '1px solid #C2D4E2',
                    }}
                  >
                    <span style={{ maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {displayLabel(v)}
                    </span>
                    <button
                      type="button"
                      onClick={e => { e.stopPropagation(); toggle(v); }}
                      style={{ display: 'flex', alignItems: 'center', background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: '#FC6246' }}
                    >
                      <X size={9} />
                    </button>
                  </span>
                );
              })}
            </div>
          ) : (
            /* Cuando hay más de 3 seleccionados, mostrar resumen limpio sin desbordar el grid */
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, padding: '3px 6px', background: '#F3F7FA', borderRadius: 6, border: '1px solid #DCE6EE' }}>
              <span style={{ fontSize: 10, color: '#3B5B75', fontWeight: 600 }}>
                {selected.length === options.length
                  ? `Todas (${options.length}) activas`
                  : `${selected.length} de ${options.length} seleccionadas`}
              </span>
              <button
                type="button"
                onClick={e => { e.stopPropagation(); onChange([]); }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                  background: '#FFEAE6',
                  border: '1px solid #fca5a5',
                  color: '#991b1b',
                  fontSize: 9,
                  fontWeight: 700,
                  borderRadius: 4,
                  padding: '1px 5px',
                  cursor: 'pointer',
                }}
              >
                <X size={8} /> Limpiar
              </button>
            </div>
          )}
        </div>
      )}

      {/* Dropdown */}
      {open && options.length > 0 && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            background: '#ffffff',
            border: '1px solid #C2D4E2',
            borderRadius: 10,
            boxShadow: '0 16px 36px -4px rgba(0,0,0,0.18), 0 6px 16px rgba(0,0,0,0.08)',
            minWidth: 260,
            width: 'max-content',
            maxWidth: 340,
            maxHeight: 340,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            zIndex: 999999,
          }}
        >
          {/* Cabecera de acciones rápidas */}
          <div
            style={{
              display: 'flex',
              borderBottom: '1px solid #F3F7FA',
              background: '#F3F7FA',
            }}
          >
            <button
              type="button"
              onClick={() => onChange([...options])}
              style={{
                flex: 1,
                textAlign: 'center',
                padding: '6px 8px',
                fontSize: 10.5,
                color: '#FC6246',
                background: 'transparent',
                border: 'none',
                borderRight: hasSelection ? '1px solid #DCE6EE' : 'none',
                cursor: 'pointer',
                fontWeight: 700,
              }}
            >
              Seleccionar todas
            </button>
            {hasSelection && (
              <button
                type="button"
                onClick={() => onChange([])}
                style={{
                  flex: 1,
                  textAlign: 'center',
                  padding: '6px 8px',
                  fontSize: 10.5,
                  color: '#FC6246',
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  fontWeight: 700,
                }}
              >
                Limpiar selección
              </button>
            )}
          </div>

          {/* Buscador interno si hay más de 6 opciones */}
          {options.length > 6 && (
            <div style={{ padding: '6px 8px', borderBottom: '1px solid #F3F7FA' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  background: '#F3F7FA',
                  padding: '4px 8px',
                  borderRadius: 6,
                  border: '1px solid #DCE6EE',
                }}
              >
                <Search size={11} style={{ color: '#7893A8' }} />
                <input
                  type="text"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Buscar..."
                  style={{ border: 'none', background: 'transparent', fontSize: 11, outline: 'none', width: '100%', color: '#0B4670' }}
                  onClick={e => e.stopPropagation()}
                />
                {search && (
                  <button type="button" onClick={() => setSearch('')} style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', color: '#7893A8' }}>
                    <X size={10} />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Lista de opciones scrolleable */}
          <div style={{ overflowY: 'auto', maxHeight: 230 }}>
            {filteredOptions.length === 0 ? (
              <div style={{ padding: '12px 14px', fontSize: 11, color: '#7893A8', textAlign: 'center' }}>
                No hay coincidencias
              </div>
            ) : (
              filteredOptions.map(opt => {
                const isSelected = selected.includes(opt);
                if (isMotivoSelect) {
                  const conf = getMotivoStyle(opt);
                  return (
                    <label
                      key={opt}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '6px 10px',
                        cursor: 'pointer',
                        background: isSelected ? '#F3F7FA' : 'transparent',
                        borderBottom: '1px solid #F3F7FA',
                        transition: 'background 0.1s',
                      }}
                      onMouseEnter={e => { if (!isSelected) e.currentTarget.style.backgroundColor = '#F3F7FA'; }}
                      onMouseLeave={e => { if (!isSelected) e.currentTarget.style.backgroundColor = isSelected ? '#F3F7FA' : 'transparent'; }}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggle(opt)}
                        style={{ width: 13, height: 13, accentColor: conf.dotColor, flexShrink: 0 }}
                      />
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          fontSize: 10.5,
                          fontWeight: isSelected ? 800 : 600,
                          padding: '3px 8px',
                          borderRadius: 6,
                          backgroundColor: conf.bg,
                          border: `1px solid ${conf.border}`,
                          color: conf.color,
                          lineHeight: 1.25,
                          textAlign: 'left',
                        }}
                      >
                        <span
                          style={{
                            width: 5.5,
                            height: 5.5,
                            borderRadius: '50%',
                            backgroundColor: conf.dotColor,
                            flexShrink: 0,
                          }}
                        />
                        {displayLabel(opt)}
                      </span>
                    </label>
                  );
                }
                return (
                  <label
                    key={opt}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '7px 12px',
                      fontSize: 11,
                      color: opt === EMPTY_SENTINEL ? '#b45309' : isSelected ? '#0B4670' : '#334155',
                      cursor: 'pointer',
                      fontWeight: isSelected ? 700 : 400,
                      fontStyle: opt === EMPTY_SENTINEL ? 'italic' : 'normal',
                      background: isSelected ? '#E6F3F7' : 'transparent',
                      transition: 'background 0.1s',
                    }}
                    onMouseEnter={e => { if (!isSelected) e.currentTarget.style.backgroundColor = '#F3F7FA'; }}
                    onMouseLeave={e => { if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent'; }}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggle(opt)}
                      style={{ width: 13, height: 13, accentColor: '#07698E', flexShrink: 0 }}
                    />
                    <span>{displayLabel(opt)}</span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Toggle SPO
// ---------------------------------------------------------------------------
function SpoToggle({
  selected,
  onChange,
}: {
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const OPTIONS = [
    { val: 'SI', label: 'SI', activeBg: '#E5F8F7', activeBorder: '#00B8B2', activeColor: '#007E7A' },
    { val: 'NO', label: 'NO', activeBg: '#F3F7FA', activeBorder: '#7893A8', activeColor: '#334155' },
    { val: EMPTY_SENTINEL, label: '—', activeBg: '#fffbeb', activeBorder: '#f59e0b', activeColor: '#b45309' },
  ];
  const toggle = (v: string) =>
    onChange(selected.includes(v) ? selected.filter(x => x !== v) : [...selected, v]);

  return (
    <div>
      <label
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 5,
          fontSize: 10,
          fontWeight: 700,
          letterSpacing: '0.04em',
          textTransform: 'uppercase',
          color: '#3B5B75',
          marginBottom: 5,
        }}
      >
        <span>Proyecto SPO</span>
      </label>
      <div style={{ display: 'flex', gap: 5 }}>
        {OPTIONS.map(o => {
          const active = selected.includes(o.val);
          return (
            <button
              key={o.val}
              type="button"
              onClick={() => toggle(o.val)}
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: '6px 12px',
                borderRadius: 8,
                border: `1.5px solid ${active ? o.activeBorder : '#C2D4E2'}`,
                background: active ? o.activeBg : '#ffffff',
                color: active ? o.activeColor : '#7893A8',
                cursor: 'pointer',
                boxShadow: active ? '0 1px 3px rgba(0,0,0,0.06)' : 'none',
                transition: 'all 0.15s',
              }}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tooltip recharts
// ---------------------------------------------------------------------------
function ReportTooltip({
  active, payload, label,
}: {
  active?: boolean;
  payload?: { value: number; name: string; fill?: string }[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: '#fff', border: '1px solid #DCE6EE', borderRadius: 8, padding: '8px 12px', boxShadow: '0 4px 12px rgba(0,0,0,0.08)', fontSize: 12 }}>
      {label && <div style={{ fontWeight: 700, color: '#0B4670', marginBottom: 4 }}>{label}</div>}
      {payload.map((p, i) => (
        <div key={i} style={{ color: '#7893A8', display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: p.fill || '#7893A8', flexShrink: 0 }} />
          {p.name}: <span style={{ fontWeight: 700, color: '#0B4670' }}>{p.value}</span>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// ReportCard
// ---------------------------------------------------------------------------
function ReportCard({
  title,
  icon,
  badge,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  badge?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div style={{ background: '#fff', borderRadius: 16, border: '1px solid #DCE6EE', boxShadow: '0 2px 12px rgba(0,0,0,0.05)', overflow: 'hidden' }}>
      <div style={{ padding: '14px 20px', borderBottom: '1px solid #F3F7FA', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#F3F7FA' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ color: '#FC6246', display: 'flex' }}>{icon}</span>
          <h3 style={{ fontSize: 13, fontWeight: 700, color: '#0B4670', letterSpacing: '-0.01em', margin: 0 }}>{title}</h3>
          {badge}
        </div>
        <span style={{ fontSize: 10, color: '#7893A8', display: 'flex', alignItems: 'center', gap: 3 }}>
          <ExternalLink size={10} /> Haz clic en filas o gráficos para ver detalle
        </span>
      </div>
      <div style={{ padding: 20 }}>{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Leyenda etapas
// ---------------------------------------------------------------------------
function EtapasLegend({ etapas }: { etapas: any[] }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
      {etapas.map(e => (
        <span key={e.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10, color: '#3B5B75', padding: '2px 8px', borderRadius: 20, background: e.bgColor, border: `1px solid ${e.color}22` }}>
          <span style={{ display: 'inline-block', width: 7, height: 7, borderRadius: 2, background: e.color }} />
          {e.label}
        </span>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// EtapaBadge clickeable
// ---------------------------------------------------------------------------
function EtapaBadge({
  etapaId, count, navFilters, onNavigate,
}: {
  key?: React.Key;
  etapaId: EtapaPipeline;
  count: number;
  navFilters: Partial<FilterState>;
  onNavigate: NavigateFn;
}) {
  const cfg = ETAPAS_CONFIG.find(e => e.id === etapaId) || ETAPAS_PLANIFICADAS_CONFIG.find(e => e.id === etapaId);
  const [hov, setHov] = useState(false);
  if (!cfg || count === 0) return null;
  return (
    <span
      onClick={() => onNavigate({ ...navFilters, etapas: [etapaId] })}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      title={`Ver: ${cfg.label}`}
      style={{
        fontSize: 10, padding: '2px 8px', borderRadius: 20,
        background: cfg.bgColor, color: cfg.textColor, fontWeight: 600,
        border: `1.5px solid ${hov ? cfg.color : cfg.color + '44'}`,
        boxShadow: hov ? `0 0 0 3px ${cfg.color}22` : 'none',
        cursor: 'pointer', whiteSpace: 'nowrap',
        transition: 'all 0.12s', display: 'inline-flex', alignItems: 'center', gap: 3,
      }}
    >
      {cfg.label}: {count}
    </span>
  );
}

// ---------------------------------------------------------------------------
// ClickableCell
// ---------------------------------------------------------------------------
function ClickableCell({ label, onClick, title }: { label: string; onClick: () => void; title?: string }) {
  const [hov, setHov] = useState(false);
  return (
    <button
      type="button" onClick={onClick} title={title}
      onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{
        background: 'none', border: 'none', padding: 0, cursor: 'pointer',
        display: 'flex', alignItems: 'center', gap: 5,
        color: hov ? '#0B4670' : '#07698E', fontWeight: 600, fontSize: 12,
        textDecoration: hov ? 'underline' : 'none', transition: 'color 0.12s',
      }}
    >
      {label}
      <ExternalLink size={11} style={{ flexShrink: 0, opacity: hov ? 1 : 0.35, transition: 'opacity 0.12s' }} />
    </button>
  );
}

// ---------------------------------------------------------------------------
// ClickableCard (Estado)
// ---------------------------------------------------------------------------
function ClickableCard({
  children, onClick, title, borderColor, bg,
}: {
  key?: React.Key;
  children: React.ReactNode;
  onClick: () => void;
  title?: string;
  borderColor: string;
  bg: string;
}) {
  const [hov, setHov] = useState(false);
  return (
    <div
      onClick={onClick} title={title}
      onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{
        borderRadius: 12, border: `1.5px solid ${hov ? borderColor : borderColor + '44'}`,
        background: bg, padding: '14px 16px',
        display: 'flex', flexDirection: 'column', gap: 6,
        cursor: 'pointer',
        boxShadow: hov ? `0 4px 16px ${borderColor}22` : 'none',
        transform: hov ? 'translateY(-1px)' : 'none',
        transition: 'all 0.15s ease',
      }}
    >
      {children}
    </div>
  );
}

// Interfaz y Helpers para insignias estructuradas y coloridas de motivos
interface MotivoBadgeItem {
  key: string;
  count: number;
  label: string;
  bg: string;
  border: string;
  color: string;
  dotColor?: string;
}

function getEstimacionBadgeItems(items: OutOfDateItem[]): MotivoBadgeItem[] {
  let vencidas = 0;
  let enSLA = 0;
  let fueraSLA = 0;
  let sinAsignacion = 0;
  let sinFin = 0;

  items.forEach(it => {
    const r = (it.reason || '').toLowerCase();
    if (r.includes('en plazo sla')) {
      enSLA++;
    } else if (r.includes('fuera de sla')) {
      fueraSLA++;
    } else if (r.includes('vencida')) {
      vencidas++;
    } else if (r.includes('sin fecha de asignación') && r.includes('ni fecha fin')) {
      sinAsignacion++;
      sinFin++;
    } else if (r.includes('sin fecha de asignación') || r.includes('sin asignación')) {
      sinAsignacion++;
    } else if (r.includes('sin fecha fin')) {
      sinFin++;
    } else {
      vencidas++;
    }
  });

  const badges: MotivoBadgeItem[] = [];

  if (vencidas > 0) {
    badges.push({
      key: 'vencidas',
      count: vencidas,
      label: `${vencidas} vencida${vencidas > 1 ? 's' : ''}`,
      bg: '#FFEAE6',
      border: '#fca5a5',
      color: '#991b1b',
      dotColor: '#FC6246',
    });
  }

  if (enSLA > 0) {
    badges.push({
      key: 'enSLA',
      count: enSLA,
      label: `${enSLA} en SLA`,
      bg: '#dcfce7',
      border: '#86efac',
      color: '#007E7A',
      dotColor: '#00B8B2',
    });
  }

  if (fueraSLA > 0) {
    badges.push({
      key: 'fueraSLA',
      count: fueraSLA,
      label: `${fueraSLA} fuera SLA`,
      bg: '#ffedd5',
      border: '#fed7aa',
      color: '#9a3412',
      dotColor: '#FC6246',
    });
  }

  if (sinAsignacion > 0 && sinFin > 0 && vencidas === 0 && enSLA === 0 && fueraSLA === 0) {
    badges.push({
      key: 'sinFechas',
      count: items.length,
      label: `${items.length} sin fechas`,
      bg: '#fef9c3',
      border: '#fde047',
      color: '#854d0e',
      dotColor: '#eab308',
    });
  } else {
    if (sinAsignacion > 0 && !badges.some(b => b.key === 'sinFechas')) {
      badges.push({
        key: 'sinAsig',
        count: sinAsignacion,
        label: `${sinAsignacion} sin asig.`,
        bg: '#fef9c3',
        border: '#fde047',
        color: '#854d0e',
        dotColor: '#eab308',
      });
    }
    if (sinFin > 0 && !badges.some(b => b.key === 'sinFechas')) {
      badges.push({
        key: 'sinFin',
        count: sinFin,
        label: `${sinFin} sin fin`,
        bg: '#fef9c3',
        border: '#fde047',
        color: '#854d0e',
        dotColor: '#eab308',
      });
    }
  }

  return badges;
}

function getReestimacionBadgeItems(items: OutOfDateItem[]): MotivoBadgeItem[] {
  let vencidas = 0;
  let sinFin = 0;

  items.forEach(it => {
    if ((it.reason || '').toLowerCase().includes('vencida')) vencidas++;
    else sinFin++;
  });

  const badges: MotivoBadgeItem[] = [];
  if (vencidas > 0) {
    badges.push({
      key: 'reestVencidas',
      count: vencidas,
      label: `${vencidas} vencida${vencidas > 1 ? 's' : ''}`,
      bg: '#E8F0F6',
      border: '#c4b5fd',
      color: '#5b21b6',
      dotColor: '#0B4670',
    });
  }
  if (sinFin > 0) {
    badges.push({
      key: 'reestSinFin',
      count: sinFin,
      label: `${sinFin} sin fin`,
      bg: '#E8F0F6',
      border: '#C2D4E2',
      color: '#0B4670',
      dotColor: '#a78bfa',
    });
  }
  return badges;
}

function getPlanificacionBadgeItems(items: OutOfDateItem[]): MotivoBadgeItem[] {
  let sinAmbas = 0;
  let sinFin = 0;
  let sinInicio = 0;

  items.forEach(it => {
    const r = (it.reason || '').toLowerCase();
    if (r.includes('ni fin')) sinAmbas++;
    else if (r.includes('fin')) sinFin++;
    else if (r.includes('inicio')) sinInicio++;
    else sinAmbas++;
  });

  const badges: MotivoBadgeItem[] = [];
  if (sinAmbas > 0) {
    badges.push({
      key: 'planSinFechas',
      count: sinAmbas,
      label: `${sinAmbas} sin fechas`,
      bg: '#ffe4e6',
      border: '#fda4af',
      color: '#9f1239',
      dotColor: '#f43f5e',
    });
  }
  if (sinFin > 0) {
    badges.push({
      key: 'planSinFin',
      count: sinFin,
      label: `${sinFin} sin fin`,
      bg: '#fff1f2',
      border: '#fecdd3',
      color: '#be123c',
      dotColor: '#fb7185',
    });
  }
  if (sinInicio > 0) {
    badges.push({
      key: 'planSinInicio',
      count: sinInicio,
      label: `${sinInicio} sin inicio`,
      bg: '#fff1f2',
      border: '#fecdd3',
      color: '#be123c',
      dotColor: '#fb7185',
    });
  }
  return badges;
}

function MotivosBadgesList({ badges }: { badges: MotivoBadgeItem[] }) {
  if (badges.length === 0) return null;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'center', marginTop: 4 }}>
      {badges.map(b => (
        <span
          key={b.key}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            fontSize: 10,
            fontWeight: 700,
            padding: '2px 7px',
            borderRadius: 6,
            backgroundColor: b.bg,
            border: `1px solid ${b.border}`,
            color: b.color,
            whiteSpace: 'nowrap',
            lineHeight: 1.2,
            boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
          }}
        >
          {b.dotColor && (
            <span
              style={{
                width: 5,
                height: 5,
                borderRadius: '50%',
                backgroundColor: b.dotColor,
                flexShrink: 0,
              }}
            />
          )}
          {b.label}
        </span>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// NUEVO COMPONENTE: Control y Seguimiento de Tiempos por Líder de Dominio
// ---------------------------------------------------------------------------

interface ReporteLideresFueraFechaProps {
  iniciativas: Iniciativa[];
  onOpenCustomPopup: (data: PopupCustomData) => void;
}

export function ReporteLideresFueraFecha({ iniciativas, onOpenCustomPopup }: ReporteLideresFueraFechaProps) {
  const [activeTab, setActiveTab] = useState<OutOfDateCategory>('consolidado');
  const [sortField, setSortField] = useState<'total' | 'lider' | 'delay'>('total');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [hiddenConsolidatedCols, setHiddenConsolidatedCols] = useState<Set<string>>(new Set());
  const [showConsolidatedColPicker, setShowConsolidatedColPicker] = useState(false);

  const CONSOLIDATED_COLUMNS = [
    { id: 'lider', label: 'Líder de Dominio' },
    { id: 'estimacion', label: 'Estimaciones' },
    { id: 'reestimacion', label: 'Re-estimaciones' },
    { id: 'planificacion', label: 'Planificación' },
    { id: 'total', label: 'Total' },
    { id: 'accion', label: 'Acción' },
  ];

  const toggleConsolidatedCol = (id: string) => {
    setHiddenConsolidatedCols(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        if (CONSOLIDATED_COLUMNS.length - next.size > 1) {
          next.add(id);
        }
      }
      return next;
    });
  };

  const showAllConsolidatedCols = () => {
    setHiddenConsolidatedCols(new Set());
  };

  const refDate = useMemo(() => new Date(), []);

  // Calcular ítems fuera de fecha para cada etapa (alimentado por las iniciativas ya filtradas)
  const {
    itemsEstimacion,
    itemsReestimacion,
    itemsPlanificacion,
    allOutOfDateItems,
  } = useMemo(() => {
    const est: OutOfDateItem[] = [];
    const reest: OutOfDateItem[] = [];
    const plan: OutOfDateItem[] = [];

    iniciativas.forEach(i => {
      const resEst = checkFueraFechaEstimacion(i, refDate);
      if (resEst.isOutOfDate) {
        est.push({ iniciativa: i, category: 'estimacion', reason: resEst.reason, delayDays: resEst.delayDays });
      }

      const resReest = checkFueraFechaReestimacion(i, refDate);
      if (resReest.isOutOfDate) {
        reest.push({ iniciativa: i, category: 'reestimacion', reason: resReest.reason, delayDays: resReest.delayDays });
      }

      const resPlan = checkFueraFechaPlanificacion(i, refDate);
      if (resPlan.isOutOfDate) {
        plan.push({ iniciativa: i, category: 'planificacion', reason: resPlan.reason, delayDays: resPlan.delayDays });
      }
    });

    return {
      itemsEstimacion: est,
      itemsReestimacion: reest,
      itemsPlanificacion: plan,
      allOutOfDateItems: [...est, ...reest, ...plan],
    };
  }, [iniciativas, refDate]);

  // Agrupación por Líder de Dominio
  const summaryByLider = useMemo(() => {
    const map: Record<
      string,
      {
        lider: string;
        estimacionCount: number;
        reestimacionCount: number;
        planificacionCount: number;
        totalCount: number;
        maxDelay: number;
        avgDelay: number;
        itemsEst: OutOfDateItem[];
        itemsReest: OutOfDateItem[];
        itemsPlan: OutOfDateItem[];
        itemsAll: OutOfDateItem[];
      }
    > = {};

    const add = (item: OutOfDateItem) => {
      const lid = normalize(item.iniciativa.lider_dominio);
      if (!map[lid]) {
        map[lid] = {
          lider: lid,
          estimacionCount: 0,
          reestimacionCount: 0,
          planificacionCount: 0,
          totalCount: 0,
          maxDelay: 0,
          avgDelay: 0,
          itemsEst: [],
          itemsReest: [],
          itemsPlan: [],
          itemsAll: [],
        };
      }
      const entry = map[lid];
      entry.itemsAll.push(item);
      entry.totalCount++;
      if (item.delayDays > entry.maxDelay) entry.maxDelay = item.delayDays;

      if (item.category === 'estimacion') {
        entry.estimacionCount++;
        entry.itemsEst.push(item);
      } else if (item.category === 'reestimacion') {
        entry.reestimacionCount++;
        entry.itemsReest.push(item);
      } else if (item.category === 'planificacion') {
        entry.planificacionCount++;
        entry.itemsPlan.push(item);
      }
    };

    allOutOfDateItems.forEach(add);

    // Calcular promedios
    Object.values(map).forEach(e => {
      const sum = e.itemsAll.reduce((acc, x) => acc + x.delayDays, 0);
      e.avgDelay = e.itemsAll.length > 0 ? Math.round(sum / e.itemsAll.length) : 0;
    });

    return Object.values(map);
  }, [allOutOfDateItems]);

  // Helper para calcular métricas visibles de una fila según columnas no ocultadas
  const getRowVisibleMetrics = (row: {
    estimacionCount: number;
    reestimacionCount: number;
    planificacionCount: number;
    totalCount: number;
  }) => {
    const est = !hiddenConsolidatedCols.has('estimacion') ? row.estimacionCount : 0;
    const reest = !hiddenConsolidatedCols.has('reestimacion') ? row.reestimacionCount : 0;
    const plan = !hiddenConsolidatedCols.has('planificacion') ? row.planificacionCount : 0;
    const hasAnyMetricVisible =
      !hiddenConsolidatedCols.has('estimacion') ||
      !hiddenConsolidatedCols.has('reestimacion') ||
      !hiddenConsolidatedCols.has('planificacion');

    const visibleTotal = hasAnyMetricVisible ? (est + reest + plan) : row.totalCount;
    return { est, reest, plan, visibleTotal, hasAnyMetricVisible };
  };

  // Ordenamiento
  const sortedSummary = useMemo(() => {
    return [...summaryByLider].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'total') {
        if (activeTab === 'estimacion') cmp = a.estimacionCount - b.estimacionCount;
        else if (activeTab === 'reestimacion') cmp = a.reestimacionCount - b.reestimacionCount;
        else if (activeTab === 'planificacion') cmp = a.planificacionCount - b.planificacionCount;
        else {
          const visA = getRowVisibleMetrics(a).visibleTotal;
          const visB = getRowVisibleMetrics(b).visibleTotal;
          cmp = visA - visB;
        }
      } else if (sortField === 'delay') {
        cmp = a.avgDelay - b.avgDelay;
      } else {
        cmp = optLabel(a.lider).localeCompare(optLabel(b.lider), 'es');
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [summaryByLider, sortField, sortDir, activeTab, hiddenConsolidatedCols]);

  // Filas visibles en la tabla consolidada (oculta automáticamente filas con 0 en las métricas visibles)
  const consolidatedRows = useMemo(() => {
    return sortedSummary.filter(row => {
      const { visibleTotal, hasAnyMetricVisible } = getRowVisibleMetrics(row);
      if (!hasAnyMetricVisible) {
        return row.totalCount > 0;
      }
      return visibleTotal > 0;
    });
  }, [sortedSummary, hiddenConsolidatedCols]);

  // Gran total dinámico para la fila TOTAL de la tabla consolidada
  const consolidatedGrandTotal = useMemo(() => {
    let count = 0;
    if (!hiddenConsolidatedCols.has('estimacion')) count += itemsEstimacion.length;
    if (!hiddenConsolidatedCols.has('reestimacion')) count += itemsReestimacion.length;
    if (!hiddenConsolidatedCols.has('planificacion')) count += itemsPlanificacion.length;
    return count;
  }, [itemsEstimacion, itemsReestimacion, itemsPlanificacion, hiddenConsolidatedCols]);

  // Datos para gráficos de Recharts
  const chartDataConsolidado = useMemo(() => {
    return consolidatedRows
      .slice(0, 15)
      .map(s => {
        const { visibleTotal } = getRowVisibleMetrics(s);
        return {
          name: optLabel(s.lider).length > 24 ? optLabel(s.lider).slice(0, 22) + '…' : optLabel(s.lider),
          fullName: optLabel(s.lider),
          Estimación: !hiddenConsolidatedCols.has('estimacion') ? s.estimacionCount : 0,
          'Re-estimación': !hiddenConsolidatedCols.has('reestimacion') ? s.reestimacionCount : 0,
          Planificación: !hiddenConsolidatedCols.has('planificacion') ? s.planificacionCount : 0,
          total: visibleTotal,
          itemsAll: s.itemsAll,
        };
      });
  }, [consolidatedRows, hiddenConsolidatedCols]);

  const chartDataEstimacion = useMemo(() => {
    return sortedSummary
      .filter(s => s.estimacionCount > 0)
      .slice(0, 15)
      .map(s => ({
        name: optLabel(s.lider).length > 24 ? optLabel(s.lider).slice(0, 22) + '…' : optLabel(s.lider),
        fullName: optLabel(s.lider),
        value: s.estimacionCount,
        avgDelay: s.itemsEst.length > 0 ? Math.round(s.itemsEst.reduce((a, b) => a + b.delayDays, 0) / s.itemsEst.length) : 0,
        items: s.itemsEst,
      }));
  }, [sortedSummary]);

  const chartDataReestimacion = useMemo(() => {
    return sortedSummary
      .filter(s => s.reestimacionCount > 0)
      .slice(0, 15)
      .map(s => ({
        name: optLabel(s.lider).length > 24 ? optLabel(s.lider).slice(0, 22) + '…' : optLabel(s.lider),
        fullName: optLabel(s.lider),
        value: s.reestimacionCount,
        items: s.itemsReest,
      }));
  }, [sortedSummary]);

  const chartDataPlanificacion = useMemo(() => {
    return sortedSummary
      .filter(s => s.planificacionCount > 0)
      .slice(0, 15)
      .map(s => ({
        name: optLabel(s.lider).length > 24 ? optLabel(s.lider).slice(0, 22) + '…' : optLabel(s.lider),
        fullName: optLabel(s.lider),
        value: s.planificacionCount,
        avgDelay: s.itemsPlan.length > 0 ? Math.round(s.itemsPlan.reduce((a, b) => a + b.delayDays, 0) / s.itemsPlan.length) : 0,
        items: s.itemsPlan,
      }));
  }, [sortedSummary]);

  const toggleSort = (f: typeof sortField) => {
    if (sortField === f) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(f); setSortDir('desc'); }
  };

  const SortIcon = ({ field }: { field: typeof sortField }) =>
    sortField !== field
      ? <ChevronRight size={12} style={{ opacity: 0.3, transform: 'rotate(90deg)' }} />
      : sortDir === 'asc' ? <ChevronUp size={12} /> : <ChevronDown size={12} />;

  // Handlers para abrir el popup con las iniciativas
  const handleOpenCategory = (cat: 'estimacion' | 'reestimacion' | 'planificacion' | 'consolidado', liderName?: string) => {
    let title = '';
    let subtitle = '';
    let items: OutOfDateItem[] = [];

    if (cat === 'consolidado') {
      title = liderName ? `Iniciativas Fuera de Fecha: ${optLabel(liderName)}` : 'Todas las Iniciativas Fuera de Fecha';
      subtitle = 'Consolidado de desfases en Estimación, Re-estimación y Planificación comparadas contra hoy';
      items = liderName
        ? summaryByLider.find(s => s.lider === liderName)?.itemsAll || []
        : allOutOfDateItems;
    } else if (cat === 'estimacion') {
      title = liderName ? `Auditoría de Estimación: ${optLabel(liderName)}` : 'Iniciativas en Estimación (Pendientes, SLA y Vencidas)';
      subtitle = 'Iniciativas en etapa Por Estimar sin fecha de asignación/fin, en plazo SLA (≤ 5 días) o con fecha fin vencida';
      items = liderName
        ? summaryByLider.find(s => s.lider === liderName)?.itemsEst || []
        : itemsEstimacion;
    } else if (cat === 'reestimacion') {
      title = liderName ? `Fuera de Fecha de Re-estimación: ${optLabel(liderName)}` : 'Iniciativas Fuera de Fecha de Re-estimación (Fecha Fin Re-estimación)';
      subtitle = 'Iniciativas en estado Por Reestimar con fecha fin de re-estimación vencida respecto a la fecha de hoy';
      items = liderName
        ? summaryByLider.find(s => s.lider === liderName)?.itemsReest || []
        : itemsReestimacion;
    } else if (cat === 'planificacion') {
      title = liderName ? `Iniciativas Por Planificar Sin Fechas: ${optLabel(liderName)}` : 'Iniciativas Por Planificar (Sin Fechas de Planificación)';
      subtitle = 'Iniciativas en estado "Por Planificar" que tienen fechas de inicio y/o fin de planificación vacías';
      items = liderName
        ? summaryByLider.find(s => s.lider === liderName)?.itemsPlan || []
        : itemsPlanificacion;
    }

    onOpenCustomPopup({
      title,
      subtitle,
      category: cat,
      items,
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* -------------------------------------------------------------
          1. HEADER Y BARRA DE PESTAÑAS (SEGMENTED CONTROL)
      ------------------------------------------------------------- */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '12px 16px',
          background: '#F3F7FA',
          borderRadius: 12,
          border: '1px solid #DCE6EE',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              background: 'linear-gradient(135deg, #FC6246 0%, #FC6246 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              boxShadow: '0 2px 8px rgba(239, 68, 68, 0.25)',
            }}
          >
            <AlertTriangle size={16} />
          </div>
          <div>
            <h4 style={{ fontSize: 13, fontWeight: 700, color: '#0B4670', margin: 0 }}>
              Control de Fechas por Líder de Dominio
            </h4>
            <p style={{ fontSize: 11, color: '#7893A8', margin: 0 }}>
              Detección de desfases en etapas de Estimación, Re-estimación y Planificación comparadas contra la fecha de hoy
            </p>
          </div>
        </div>

        {/* Botones de navegación por pestaña */}
        <div
          style={{
            display: 'inline-flex',
            background: '#DCE6EE',
            padding: 3,
            borderRadius: 10,
            gap: 2,
          }}
        >
          <button
            type="button"
            onClick={() => setActiveTab('consolidado')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 11,
              fontWeight: activeTab === 'consolidado' ? 700 : 500,
              padding: '6px 12px',
              borderRadius: 8,
              border: 'none',
              cursor: 'pointer',
              background: activeTab === 'consolidado' ? '#ffffff' : 'transparent',
              color: activeTab === 'consolidado' ? '#0B4670' : '#7893A8',
              boxShadow: activeTab === 'consolidado' ? '0 2px 4px rgba(0,0,0,0.06)' : 'none',
              transition: 'all 0.15s ease',
            }}
          >
            <LayoutGrid size={13} />
            <span>Consolidado</span>
            <span
              style={{
                fontSize: 9,
                fontWeight: 700,
                padding: '1px 6px',
                borderRadius: 12,
                background: activeTab === 'consolidado' ? '#0B4670' : '#C2D4E2',
                color: activeTab === 'consolidado' ? '#ffffff' : '#3B5B75',
              }}
            >
              {allOutOfDateItems.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('estimacion')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 11,
              fontWeight: activeTab === 'estimacion' ? 700 : 500,
              padding: '6px 12px',
              borderRadius: 8,
              border: 'none',
              cursor: 'pointer',
              background: activeTab === 'estimacion' ? '#ffffff' : 'transparent',
              color: activeTab === 'estimacion' ? '#d97706' : '#7893A8',
              boxShadow: activeTab === 'estimacion' ? '0 2px 4px rgba(0,0,0,0.06)' : 'none',
              transition: 'all 0.15s ease',
            }}
          >
            <Clock size={13} style={{ color: '#d97706' }} />
            <span>Estimaciones</span>
            <span
              style={{
                fontSize: 9,
                fontWeight: 700,
                padding: '1px 6px',
                borderRadius: 12,
                background: '#fef3c7',
                color: '#b45309',
                border: '1px solid #fde68a',
              }}
            >
              {itemsEstimacion.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('reestimacion')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 11,
              fontWeight: activeTab === 'reestimacion' ? 700 : 500,
              padding: '6px 12px',
              borderRadius: 8,
              border: 'none',
              cursor: 'pointer',
              background: activeTab === 'reestimacion' ? '#ffffff' : 'transparent',
              color: activeTab === 'reestimacion' ? '#0B4670' : '#7893A8',
              boxShadow: activeTab === 'reestimacion' ? '0 2px 4px rgba(0,0,0,0.06)' : 'none',
              transition: 'all 0.15s ease',
            }}
          >
            <RotateCcw size={13} style={{ color: '#0B4670' }} />
            <span>Re-estimaciones</span>
            <span
              style={{
                fontSize: 9,
                fontWeight: 700,
                padding: '1px 6px',
                borderRadius: 12,
                background: '#E8F0F6',
                color: '#0B4670',
                border: '1px solid #C2D4E2',
              }}
            >
              {itemsReestimacion.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('planificacion')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 11,
              fontWeight: activeTab === 'planificacion' ? 700 : 500,
              padding: '6px 12px',
              borderRadius: 8,
              border: 'none',
              cursor: 'pointer',
              background: activeTab === 'planificacion' ? '#ffffff' : 'transparent',
              color: activeTab === 'planificacion' ? '#e11d48' : '#7893A8',
              boxShadow: activeTab === 'planificacion' ? '0 2px 4px rgba(0,0,0,0.06)' : 'none',
              transition: 'all 0.15s ease',
            }}
          >
            <CalendarX size={13} style={{ color: '#e11d48' }} />
            <span>Planificación</span>
            <span
              style={{
                fontSize: 9,
                fontWeight: 700,
                padding: '1px 6px',
                borderRadius: 12,
                background: '#ffe4e6',
                color: '#be123c',
                border: '1px solid #fecdd3',
              }}
            >
              {itemsPlanificacion.length}
            </span>
          </button>
        </div>
      </div>

      {/* -------------------------------------------------------------
          2. KPI SUMMARY CARDS
      ------------------------------------------------------------- */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
        <div
          onClick={() => handleOpenCategory('consolidado')}
          style={{
            background: 'linear-gradient(135deg, #ffffff 0%, #F3F7FA 100%)',
            border: '1px solid #DCE6EE',
            borderRadius: 12,
            padding: '12px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            cursor: 'pointer',
            boxShadow: '0 2px 6px rgba(0,0,0,0.02)',
            transition: 'all 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.borderColor = '#7893A8')}
          onMouseLeave={e => (e.currentTarget.style.borderColor = '#DCE6EE')}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: '#7893A8' }}>Total Desfases Detectados</span>
            <AlertTriangle size={15} style={{ color: '#FC6246' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
            <span style={{ fontSize: 22, fontWeight: 800, color: '#0B4670' }}>{allOutOfDateItems.length}</span>
            <span style={{ fontSize: 11, color: '#7893A8' }}>iniciativas vs hoy</span>
          </div>
          <span style={{ fontSize: 10, color: '#FC6246', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 3 }}>
            <ExternalLink size={9} /> Ver todas
          </span>
        </div>

        <div
          onClick={() => handleOpenCategory('estimacion')}
          style={{
            background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)',
            border: '1px solid #fde68a',
            borderRadius: 12,
            padding: '12px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            cursor: 'pointer',
            transition: 'all 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.boxShadow = '0 4px 12px rgba(245, 158, 11, 0.15)')}
          onMouseLeave={e => (e.currentTarget.style.boxShadow = 'none')}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: '#92400e' }}>Estimación (SLA y Desfases)</span>
            <Clock size={15} style={{ color: '#d97706' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
            <span style={{ fontSize: 22, fontWeight: 800, color: '#b45309' }}>{itemsEstimacion.length}</span>
            <span style={{ fontSize: 11, color: '#92400e', opacity: 0.8 }}>en Por Estimar</span>
          </div>
          <span style={{ fontSize: 10, color: '#b45309', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 3 }}>
            <ExternalLink size={9} /> Ver detalle de Estimaciones
          </span>
        </div>

        <div
          onClick={() => handleOpenCategory('reestimacion')}
          style={{
            background: 'linear-gradient(135deg, #E8F0F6 0%, #E8F0F6 100%)',
            border: '1px solid #C2D4E2',
            borderRadius: 12,
            padding: '12px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            cursor: 'pointer',
            transition: 'all 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.boxShadow = '0 4px 12px rgba(139, 92, 246, 0.15)')}
          onMouseLeave={e => (e.currentTarget.style.boxShadow = 'none')}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: '#5b21b6' }}>Fecha Fin Re-estimación</span>
            <RotateCcw size={15} style={{ color: '#0B4670' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
            <span style={{ fontSize: 22, fontWeight: 800, color: '#0B4670' }}>{itemsReestimacion.length}</span>
            <span style={{ fontSize: 11, color: '#5b21b6', opacity: 0.8 }}>en Por Reestimar vs hoy</span>
          </div>
          <span style={{ fontSize: 10, color: '#0B4670', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 3 }}>
            <ExternalLink size={9} /> Ver detalle de Re-estimaciones
          </span>
        </div>

        <div
          onClick={() => handleOpenCategory('planificacion')}
          style={{
            background: 'linear-gradient(135deg, #fff1f2 0%, #ffe4e6 100%)',
            border: '1px solid #fecdd3',
            borderRadius: 12,
            padding: '12px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            cursor: 'pointer',
            transition: 'all 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.boxShadow = '0 4px 12px rgba(244, 63, 94, 0.15)')}
          onMouseLeave={e => (e.currentTarget.style.boxShadow = 'none')}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: '#9f1239' }}>Planificación (Sin Fechas)</span>
            <CalendarX size={15} style={{ color: '#e11d48' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
            <span style={{ fontSize: 22, fontWeight: 800, color: '#be123c' }}>{itemsPlanificacion.length}</span>
            <span style={{ fontSize: 11, color: '#9f1239', opacity: 0.8 }}>en Por Planificar</span>
          </div>
          <span style={{ fontSize: 10, color: '#be123c', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 3 }}>
            <ExternalLink size={9} /> Ver detalle de Planificaciones
          </span>
        </div>
      </div>

      {/* -------------------------------------------------------------
          3. CONTENIDO DINÁMICO SEGÚN LA PESTAÑA SELECCIONADA
      ------------------------------------------------------------- */}

      {/* VISTA 1: CONSOLIDADO */}
      {activeTab === 'consolidado' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <p style={{ fontSize: 10, color: '#7893A8', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', margin: 0 }}>
                Distribución Comparativa por Líder de Dominio (Top 15 con más retrasos vs Hoy)
              </p>
            </div>
            {chartDataConsolidado.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '30px 0', color: '#7893A8', fontSize: 12 }}>
                🎉 Excelente: No se registran líderes con iniciativas fuera de fecha con los filtros actuales.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(240, chartDataConsolidado.length * 36 + 40)}>
                <BarChart data={chartDataConsolidado} layout="vertical" margin={{ top: 0, right: 65, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f0f4f8" />
                  <XAxis type="number" style={{ fontSize: 10 }} allowDecimals={false} />
                  <YAxis dataKey="name" type="category" width={175} style={{ fontSize: 11 }} tick={{ fill: '#3B5B75' }} />
                  <Tooltip content={<ReportTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 11, paddingTop: 6 }} />
                  <Bar dataKey="Estimación" stackId="a" fill="#f59e0b" radius={[0, 0, 0, 0]}>
                    <LabelList
                      content={(props: any) => {
                        const { index, x, y, width, height } = props;
                        const row = chartDataConsolidado[index];
                        if (!row || !row.total || row.total <= 0) return null;
                        if ((row.Estimación || 0) > 0 && !(row['Re-estimación'] > 0) && !(row.Planificación > 0)) {
                          return (
                            <text
                              x={x + width + 8}
                              y={y + height / 2}
                              fill="#0B4670"
                              textAnchor="start"
                              dominantBaseline="central"
                              style={{ fontSize: 11, fontWeight: 700 }}
                            >
                              {row.total}
                            </text>
                          );
                        }
                        return null;
                      }}
                    />
                  </Bar>
                  <Bar dataKey="Re-estimación" stackId="a" fill="#0B4670" radius={[0, 0, 0, 0]}>
                    <LabelList
                      content={(props: any) => {
                        const { index, x, y, width, height } = props;
                        const row = chartDataConsolidado[index];
                        if (!row || !row.total || row.total <= 0) return null;
                        if ((row['Re-estimación'] || 0) > 0 && !(row.Planificación > 0)) {
                          return (
                            <text
                              x={x + width + 8}
                              y={y + height / 2}
                              fill="#0B4670"
                              textAnchor="start"
                              dominantBaseline="central"
                              style={{ fontSize: 11, fontWeight: 700 }}
                            >
                              {row.total}
                            </text>
                          );
                        }
                        return null;
                      }}
                    />
                  </Bar>
                  <Bar dataKey="Planificación" stackId="a" fill="#f43f5e" radius={[0, 3, 3, 0]}>
                    <LabelList
                      content={(props: any) => {
                        const { index, x, y, width, height } = props;
                        const row = chartDataConsolidado[index];
                        if (!row || !row.total || row.total <= 0) return null;
                        if ((row.Planificación || 0) > 0) {
                          return (
                            <text
                              x={x + width + 8}
                              y={y + height / 2}
                              fill="#0B4670"
                              textAnchor="start"
                              dominantBaseline="central"
                              style={{ fontSize: 11, fontWeight: 700 }}
                            >
                              {row.total}
                            </text>
                          );
                        }
                        return null;
                      }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Barra superior de la tabla con selector de columnas */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <p style={{ fontSize: 11, fontWeight: 700, color: '#334155', margin: 0 }}>
              Tabla Detallada por Líder de Dominio
            </p>
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => setShowConsolidatedColPicker(prev => !prev)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 11,
                  fontWeight: 600,
                  color: hiddenConsolidatedCols.size > 0 ? '#07698E' : '#3B5B75',
                  background: hiddenConsolidatedCols.size > 0 ? '#E6F3F7' : '#fff',
                  border: hiddenConsolidatedCols.size > 0 ? '1px solid #C2D4E2' : '1px solid #C2D4E2',
                  borderRadius: 6,
                  padding: '4px 10px',
                  cursor: 'pointer',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
                }}
                title="Ocultar / Mostrar columnas de la tabla"
              >
                <Columns3 size={13} style={{ color: hiddenConsolidatedCols.size > 0 ? '#07698E' : '#7893A8' }} />
                <span>Columnas ({CONSOLIDATED_COLUMNS.length - hiddenConsolidatedCols.size}/{CONSOLIDATED_COLUMNS.length})</span>
                <ChevronDown size={11} />
              </button>

              {showConsolidatedColPicker && (
                <>
                  <div
                    style={{ position: 'fixed', inset: 0, zIndex: 40 }}
                    onClick={() => setShowConsolidatedColPicker(false)}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      right: 0,
                      marginTop: 4,
                      width: 240,
                      background: '#fff',
                      border: '1px solid #DCE6EE',
                      borderRadius: 10,
                      boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1), 0 8px 10px -6px rgba(0,0,0,0.1)',
                      zIndex: 50,
                      padding: 10,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 6, marginBottom: 6, borderBottom: '1px solid #F3F7FA' }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: '#0B4670' }}>Columnas Visibles</span>
                      {hiddenConsolidatedCols.size > 0 && (
                        <button
                          type="button"
                          onClick={showAllConsolidatedCols}
                          style={{ fontSize: 10, color: '#FC6246', fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}
                        >
                          Mostrar todas
                        </button>
                      )}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {CONSOLIDATED_COLUMNS.map(col => {
                        const isVis = !hiddenConsolidatedCols.has(col.id);
                        return (
                          <label
                            key={col.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '5px 8px',
                              borderRadius: 6,
                              fontSize: 11,
                              cursor: 'pointer',
                              background: isVis ? 'transparent' : '#F3F7FA',
                              userSelect: 'none',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <input
                                type="checkbox"
                                checked={isVis}
                                onChange={() => toggleConsolidatedCol(col.id)}
                                style={{ cursor: 'pointer', accentColor: '#07698E' }}
                              />
                              <span style={{ color: isVis ? '#0B4670' : '#7893A8', textDecoration: isVis ? 'none' : 'line-through', fontWeight: isVis ? 500 : 400 }}>
                                {col.label}
                              </span>
                            </div>
                            {!isVis && (
                              <span style={{ fontSize: 9, fontWeight: 700, color: '#d97706', background: '#fef3c7', padding: '1px 4px', borderRadius: 4 }}>
                                Oculta
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                    <div style={{ paddingTop: 6, marginTop: 6, borderTop: '1px solid #F3F7FA', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10, color: '#7893A8' }}>
                      <span>{hiddenConsolidatedCols.size} columna(s) oculta(s)</span>
                      <button
                        type="button"
                        onClick={() => setShowConsolidatedColPicker(false)}
                        style={{ fontSize: 10, background: '#F3F7FA', border: 'none', borderRadius: 4, padding: '2px 8px', cursor: 'pointer', color: '#3B5B75', fontWeight: 600 }}
                      >
                        Cerrar
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Tabla Consolidada */}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ background: '#F3F7FA' }}>
                  {!hiddenConsolidatedCols.has('lider') && (
                    <th onClick={() => toggleSort('lider')} style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE', cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>Líder de Dominio <SortIcon field="lider" /></span>
                    </th>
                  )}
                  {!hiddenConsolidatedCols.has('estimacion') && (
                    <th style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 700, fontSize: 11, color: '#b45309', borderBottom: '2px solid #DCE6EE', whiteSpace: 'nowrap' }}>
                      Estimaciones
                    </th>
                  )}
                  {!hiddenConsolidatedCols.has('reestimacion') && (
                    <th style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 700, fontSize: 11, color: '#0B4670', borderBottom: '2px solid #DCE6EE', whiteSpace: 'nowrap' }}>
                      Re-estimaciones
                    </th>
                  )}
                  {!hiddenConsolidatedCols.has('planificacion') && (
                    <th style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 700, fontSize: 11, color: '#be123c', borderBottom: '2px solid #DCE6EE', whiteSpace: 'nowrap' }}>
                      Planificación
                    </th>
                  )}
                  {!hiddenConsolidatedCols.has('total') && (
                    <th onClick={() => toggleSort('total')} style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE', cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' }}>
                      <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>Total <SortIcon field="total" /></span>
                    </th>
                  )}
                  {!hiddenConsolidatedCols.has('accion') && (
                    <th style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE', whiteSpace: 'nowrap' }}>
                      Acción
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {consolidatedRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={CONSOLIDATED_COLUMNS.length - hiddenConsolidatedCols.size}
                      style={{ padding: '24px 12px', textAlign: 'center', color: '#7893A8', fontStyle: 'italic' }}
                    >
                      No hay líderes de dominio con desfases en las columnas visibles.
                    </td>
                  </tr>
                ) : (
                  consolidatedRows.map((row, idx) => {
                    const { visibleTotal } = getRowVisibleMetrics(row);
                    const estBadges = getEstimacionBadgeItems(row.itemsEst);
                    const reestBadges = getReestimacionBadgeItems(row.itemsReest);
                    const planBadges = getPlanificacionBadgeItems(row.itemsPlan);

                    return (
                      <tr key={row.lider} style={{ background: idx % 2 === 0 ? '#fff' : '#fafafa', borderBottom: '1px solid #F3F7FA' }}>
                        {!hiddenConsolidatedCols.has('lider') && (
                          <td style={{ padding: '10px 12px' }}>
                            <ClickableCell label={optLabel(row.lider)} onClick={() => handleOpenCategory('consolidado', row.lider)} title={`Ver detalle de iniciativas de: ${optLabel(row.lider)}`} />
                          </td>
                        )}
                        {!hiddenConsolidatedCols.has('estimacion') && (
                          <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                            {row.estimacionCount > 0 ? (
                              <div
                                onClick={() => handleOpenCategory('estimacion', row.lider)}
                                style={{
                                  display: 'inline-flex',
                                  flexDirection: 'column',
                                  alignItems: 'center',
                                  gap: 4,
                                  cursor: 'pointer',
                                  padding: '3px 8px',
                                  borderRadius: 8,
                                  transition: 'background 0.12s',
                                }}
                                onMouseEnter={e => (e.currentTarget.style.backgroundColor = '#fef3c744')}
                                onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                                title={`Ver estimaciones de ${optLabel(row.lider)}`}
                              >
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 3,
                                    fontSize: 12,
                                    fontWeight: 800,
                                    padding: '2px 9px',
                                    borderRadius: 20,
                                    background: '#fef3c7',
                                    color: '#b45309',
                                    border: '1px solid #fde68a',
                                  }}
                                >
                                  {row.estimacionCount}
                                </span>
                                <MotivosBadgesList badges={estBadges} />
                              </div>
                            ) : (
                              <span style={{ color: '#C2D4E2' }}>—</span>
                            )}
                          </td>
                        )}
                        {!hiddenConsolidatedCols.has('reestimacion') && (
                          <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                            {row.reestimacionCount > 0 ? (
                              <div
                                onClick={() => handleOpenCategory('reestimacion', row.lider)}
                                style={{
                                  display: 'inline-flex',
                                  flexDirection: 'column',
                                  alignItems: 'center',
                                  gap: 4,
                                  cursor: 'pointer',
                                  padding: '3px 8px',
                                  borderRadius: 8,
                                  transition: 'background 0.12s',
                                }}
                                onMouseEnter={e => (e.currentTarget.style.backgroundColor = '#E8F0F644')}
                                onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                                title={`Ver re-estimaciones de ${optLabel(row.lider)}`}
                              >
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 3,
                                    fontSize: 12,
                                    fontWeight: 800,
                                    padding: '2px 9px',
                                    borderRadius: 20,
                                    background: '#E8F0F6',
                                    color: '#0B4670',
                                    border: '1px solid #C2D4E2',
                                  }}
                                >
                                  {row.reestimacionCount}
                                </span>
                                <MotivosBadgesList badges={reestBadges} />
                              </div>
                            ) : (
                              <span style={{ color: '#C2D4E2' }}>—</span>
                            )}
                          </td>
                        )}
                        {!hiddenConsolidatedCols.has('planificacion') && (
                          <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                            {row.planificacionCount > 0 ? (
                              <div
                                onClick={() => handleOpenCategory('planificacion', row.lider)}
                                style={{
                                  display: 'inline-flex',
                                  flexDirection: 'column',
                                  alignItems: 'center',
                                  gap: 4,
                                  cursor: 'pointer',
                                  padding: '3px 8px',
                                  borderRadius: 8,
                                  transition: 'background 0.12s',
                                }}
                                onMouseEnter={e => (e.currentTarget.style.backgroundColor = '#fff1f244')}
                                onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                                title={`Ver planificaciones de ${optLabel(row.lider)}`}
                              >
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 3,
                                    fontSize: 12,
                                    fontWeight: 800,
                                    padding: '2px 9px',
                                    borderRadius: 20,
                                    background: '#ffe4e6',
                                    color: '#be123c',
                                    border: '1px solid #fecdd3',
                                  }}
                                >
                                  {row.planificacionCount}
                                </span>
                                <MotivosBadgesList badges={planBadges} />
                              </div>
                            ) : (
                              <span style={{ color: '#C2D4E2' }}>—</span>
                            )}
                          </td>
                        )}
                        {!hiddenConsolidatedCols.has('total') && (
                          <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
                              <span style={{ fontSize: 13, fontWeight: 800, color: '#0B4670' }}>
                                {visibleTotal}
                              </span>
                              <span
                                style={{
                                  fontSize: 10,
                                  fontWeight: 600,
                                  color: '#3B5B75',
                                  backgroundColor: '#F3F7FA',
                                  border: '1px solid #DCE6EE',
                                  padding: '2px 7px',
                                  borderRadius: 6,
                                }}
                              >
                                {visibleTotal === 1 ? '1 iniciativa' : `${visibleTotal} iniciativas`}
                              </span>
                            </div>
                          </td>
                        )}
                        {!hiddenConsolidatedCols.has('accion') && (
                          <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                            <button
                              onClick={() => handleOpenCategory('consolidado', row.lider)}
                              style={{
                                fontSize: 11,
                                fontWeight: 600,
                                color: '#FC6246',
                                background: '#E6F3F7',
                                border: '1px solid #C2D4E2',
                                borderRadius: 6,
                                padding: '4px 12px',
                                cursor: 'pointer',
                              }}
                            >
                              Ver Detalle
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
              <tfoot>
                <tr style={{ background: '#F3F7FA', borderTop: '2px solid #DCE6EE' }}>
                  {!hiddenConsolidatedCols.has('lider') && (
                    <td style={{ padding: '10px 12px', fontWeight: 700, fontSize: 12, color: '#334155' }}>TOTAL</td>
                  )}
                  {!hiddenConsolidatedCols.has('estimacion') && (
                    <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                        <span style={{ fontWeight: 800, color: '#b45309', fontSize: 13 }}>{itemsEstimacion.length}</span>
                        {itemsEstimacion.length > 0 && (
                          <MotivosBadgesList badges={getEstimacionBadgeItems(itemsEstimacion)} />
                        )}
                      </div>
                    </td>
                  )}
                  {!hiddenConsolidatedCols.has('reestimacion') && (
                    <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                        <span style={{ fontWeight: 800, color: '#0B4670', fontSize: 13 }}>{itemsReestimacion.length}</span>
                        {itemsReestimacion.length > 0 && (
                          <MotivosBadgesList badges={getReestimacionBadgeItems(itemsReestimacion)} />
                        )}
                      </div>
                    </td>
                  )}
                  {!hiddenConsolidatedCols.has('planificacion') && (
                    <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                        <span style={{ fontWeight: 800, color: '#be123c', fontSize: 13 }}>{itemsPlanificacion.length}</span>
                        {itemsPlanificacion.length > 0 && (
                          <MotivosBadgesList badges={getPlanificacionBadgeItems(itemsPlanificacion)} />
                        )}
                      </div>
                    </td>
                  )}
                  {!hiddenConsolidatedCols.has('total') && (
                    <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
                        <span style={{ fontWeight: 800, fontSize: 14, color: '#0B4670' }}>{consolidatedGrandTotal}</span>
                        <span style={{ fontSize: 10, fontWeight: 600, color: '#3B5B75', backgroundColor: '#DCE6EE', padding: '2px 7px', borderRadius: 6 }}>
                          Total general
                        </span>
                      </div>
                    </td>
                  )}
                  {!hiddenConsolidatedCols.has('accion') && <td />}
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* VISTA 2: ESTIMACIONES */}
      {activeTab === 'estimacion' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ background: '#fffbeb', border: '1px solid #fef3c7', borderRadius: 8, padding: '8px 14px', fontSize: 11, color: '#92400e', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Clock size={15} style={{ flexShrink: 0, color: '#d97706' }} />
            <span>
              <strong>Campos auditados:</strong> <code>Fecha de Asignación LD</code> y <code>Fecha Fin Estimación</code>.
              Evalúa iniciativas en etapa "Por Estimar" sin fecha de asignación/fin, dentro de plazo SLA (≤ 5 días de asignación) o con fecha fin de estimación vencida vs hoy.
            </span>
          </div>

          <div>
            <p style={{ fontSize: 10, color: '#7893A8', marginBottom: 8, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Iniciativas Por Estimar (Sin Fechas, en SLA o Vencidas) por Líder de Dominio
            </p>
            {chartDataEstimacion.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '30px 0', color: '#7893A8', fontSize: 12 }}>
                🎉 No hay iniciativas con estimaciones fuera de fecha o pendientes.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(220, chartDataEstimacion.length * 36 + 30)}>
                <BarChart data={chartDataEstimacion} layout="vertical" margin={{ top: 0, right: 65, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f0f4f8" />
                  <XAxis type="number" style={{ fontSize: 10 }} allowDecimals={false} />
                  <YAxis dataKey="name" type="category" width={175} style={{ fontSize: 11 }} tick={{ fill: '#3B5B75' }} />
                  <Tooltip content={<ReportTooltip />} />
                  <Bar dataKey="value" name="Por Estimar" fill="#f59e0b" radius={[0, 4, 4, 0]}>
                    <LabelList
                      content={(props: any) => {
                        const { x, y, width, height, value } = props;
                        if (value === undefined || value === null || value === 0) return null;
                        return (
                          <text
                            x={x + width + 8}
                            y={y + height / 2}
                            fill="#b45309"
                            textAnchor="start"
                            dominantBaseline="central"
                            style={{ fontSize: 11, fontWeight: 700 }}
                          >
                            {value}
                          </text>
                        );
                      }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ background: '#F3F7FA' }}>
                  <th onClick={() => toggleSort('lider')} style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE', cursor: 'pointer', userSelect: 'none' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>Líder de Dominio <SortIcon field="lider" /></span>
                  </th>
                  <th onClick={() => toggleSort('total')} style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE', cursor: 'pointer', userSelect: 'none' }}>
                    <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>Iniciativas Por Estimar <SortIcon field="total" /></span>
                  </th>
                  <th style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>% del Total</th>
                  <th style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>Acción</th>
                </tr>
              </thead>
              <tbody>
                {sortedSummary.filter(s => s.estimacionCount > 0).map((row, idx) => (
                  <tr key={row.lider} style={{ background: idx % 2 === 0 ? '#fff' : '#fafafa', borderBottom: '1px solid #F3F7FA' }}>
                    <td style={{ padding: '10px 12px' }}>
                      <ClickableCell label={optLabel(row.lider)} onClick={() => handleOpenCategory('estimacion', row.lider)} title={`Ver iniciativas de: ${optLabel(row.lider)}`} />
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
                        <span style={{ fontWeight: 800, color: '#b45309', fontSize: 13 }}>
                          {row.estimacionCount}
                        </span>
                        <MotivosBadgesList badges={getEstimacionBadgeItems(row.itemsEst)} />
                      </div>
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                      <span style={{ display: 'inline-block', fontSize: 11, fontWeight: 700, color: '#b45309', background: '#fef3c7', padding: '2px 8px', borderRadius: 20 }}>
                        {Math.round((row.estimacionCount / (itemsEstimacion.length || 1)) * 100)}%
                      </span>
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                      <button
                        onClick={() => handleOpenCategory('estimacion', row.lider)}
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          color: '#b45309',
                          background: '#fef3c7',
                          border: '1px solid #fde68a',
                          borderRadius: 6,
                          padding: '4px 12px',
                          cursor: 'pointer',
                        }}
                      >
                        Ver Iniciativas
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ background: '#F3F7FA', borderTop: '2px solid #DCE6EE' }}>
                  <td style={{ padding: '10px 12px', fontWeight: 700, fontSize: 12, color: '#334155' }}>TOTAL</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
                      <span style={{ fontWeight: 800, fontSize: 13, color: '#b45309' }}>{itemsEstimacion.length}</span>
                      {itemsEstimacion.length > 0 && (
                        <MotivosBadgesList badges={getEstimacionBadgeItems(itemsEstimacion)} />
                      )}
                    </div>
                  </td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700, color: '#b45309' }}>100%</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* VISTA 3: RE-ESTIMACIONES */}
      {activeTab === 'reestimacion' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ background: '#E8F0F6', border: '1px solid #E8F0F6', borderRadius: 8, padding: '8px 14px', fontSize: 11, color: '#5b21b6', display: 'flex', alignItems: 'center', gap: 8 }}>
            <RotateCcw size={15} style={{ flexShrink: 0, color: '#0B4670' }} />
            <span>
              <strong>Campos auditados:</strong> <code>Fecha Inicio Re-estimación</code> y <code>Fecha Fin Re-estimación</code>.
              Audita únicamente iniciativas en estado "Por Reestimar" con fechas vencidas respecto a la fecha de hoy.
            </span>
          </div>

          <div>
            <p style={{ fontSize: 10, color: '#7893A8', marginBottom: 8, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Iniciativas con Fecha Fin de Re-estimación Vencida por Líder de Dominio (Estado Por Reestimar)
            </p>
            {chartDataReestimacion.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '30px 0', color: '#7893A8', fontSize: 12, background: '#faf5ff', borderRadius: 8, border: '1px dashed #C2D4E2' }}>
                ✨ No se registran iniciativas con re-estimación fuera de fecha en este corte de datos.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(200, chartDataReestimacion.length * 36 + 30)}>
                <BarChart data={chartDataReestimacion} layout="vertical" margin={{ top: 0, right: 65, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f0f4f8" />
                  <XAxis type="number" style={{ fontSize: 10 }} allowDecimals={false} />
                  <YAxis dataKey="name" type="category" width={175} style={{ fontSize: 11 }} tick={{ fill: '#3B5B75' }} />
                  <Tooltip content={<ReportTooltip />} />
                  <Bar dataKey="value" name="Re-estimaciones Vencidas" fill="#0B4670" radius={[0, 4, 4, 0]}>
                    <LabelList
                      content={(props: any) => {
                        const { x, y, width, height, value } = props;
                        if (value === undefined || value === null || value === 0) return null;
                        return (
                          <text
                            x={x + width + 8}
                            y={y + height / 2}
                            fill="#0B4670"
                            textAnchor="start"
                            dominantBaseline="central"
                            style={{ fontSize: 11, fontWeight: 700 }}
                          >
                            {value}
                          </text>
                        );
                      }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ background: '#F3F7FA' }}>
                  <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>Líder de Dominio</th>
                  <th style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>Re-estimaciones Vencidas</th>
                  <th style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>% del Total</th>
                  <th style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>Acción</th>
                </tr>
              </thead>
              <tbody>
                {sortedSummary.filter(s => s.reestimacionCount > 0).length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ padding: '20px 12px', textAlign: 'center', color: '#7893A8' }}>
                      Sin re-estimaciones atrasadas.
                    </td>
                  </tr>
                ) : (
                  sortedSummary.filter(s => s.reestimacionCount > 0).map((row, idx) => (
                    <tr key={row.lider} style={{ background: idx % 2 === 0 ? '#fff' : '#fafafa', borderBottom: '1px solid #F3F7FA' }}>
                      <td style={{ padding: '10px 12px' }}>
                        <ClickableCell label={optLabel(row.lider)} onClick={() => handleOpenCategory('reestimacion', row.lider)} title={`Ver re-estimaciones atrasadas de: ${optLabel(row.lider)}`} />
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
                          <span style={{ fontWeight: 800, color: '#0B4670', fontSize: 13 }}>
                            {row.reestimacionCount}
                          </span>
                          <MotivosBadgesList badges={getReestimacionBadgeItems(row.itemsReest)} />
                        </div>
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                        <span style={{ display: 'inline-block', fontSize: 11, fontWeight: 700, color: '#0B4670', background: '#E8F0F6', padding: '2px 8px', borderRadius: 20 }}>
                          {Math.round((row.reestimacionCount / (itemsReestimacion.length || 1)) * 100)}%
                        </span>
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                        <button
                          onClick={() => handleOpenCategory('reestimacion', row.lider)}
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            color: '#0B4670',
                            background: '#E8F0F6',
                            border: '1px solid #C2D4E2',
                            borderRadius: 6,
                            padding: '4px 12px',
                            cursor: 'pointer',
                          }}
                        >
                          Ver Iniciativas
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr style={{ background: '#F3F7FA', borderTop: '2px solid #DCE6EE' }}>
                  <td style={{ padding: '10px 12px', fontWeight: 700, fontSize: 12, color: '#334155' }}>TOTAL</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
                      <span style={{ fontWeight: 800, fontSize: 13, color: '#0B4670' }}>{itemsReestimacion.length}</span>
                      {itemsReestimacion.length > 0 && (
                        <MotivosBadgesList badges={getReestimacionBadgeItems(itemsReestimacion)} />
                      )}
                    </div>
                  </td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700, color: '#0B4670' }}>100%</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* VISTA 4: PLANIFICACIÓN */}
      {activeTab === 'planificacion' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ background: '#fff1f2', border: '1px solid #ffe4e6', borderRadius: 8, padding: '8px 14px', fontSize: 11, color: '#9f1239', display: 'flex', alignItems: 'center', gap: 8 }}>
            <CalendarX size={15} style={{ flexShrink: 0, color: '#e11d48' }} />
            <span>
              <strong>Campos auditados:</strong> <code>Fecha Inicio Planificada</code> y <code>Fecha Fin Planificada</code>.
              Evalúa iniciativas en estado "Por Planificar" que tienen fechas de inicio y/o fin de planificación vacías.
            </span>
          </div>

          <div>
            <p style={{ fontSize: 10, color: '#7893A8', marginBottom: 8, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Iniciativas en estado Por Planificar sin Fechas por Líder de Dominio
            </p>
            {chartDataPlanificacion.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '30px 0', color: '#7893A8', fontSize: 12 }}>
                🎉 No hay iniciativas en Por Planificar sin fechas.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(220, chartDataPlanificacion.length * 36 + 30)}>
                <BarChart data={chartDataPlanificacion} layout="vertical" margin={{ top: 0, right: 65, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f0f4f8" />
                  <XAxis type="number" style={{ fontSize: 10 }} allowDecimals={false} />
                  <YAxis dataKey="name" type="category" width={175} style={{ fontSize: 11 }} tick={{ fill: '#3B5B75' }} />
                  <Tooltip content={<ReportTooltip />} />
                  <Bar dataKey="value" name="Por Planificar sin Fechas" fill="#f43f5e" radius={[0, 4, 4, 0]}>
                    <LabelList
                      content={(props: any) => {
                        const { x, y, width, height, value } = props;
                        if (value === undefined || value === null || value === 0) return null;
                        return (
                          <text
                            x={x + width + 8}
                            y={y + height / 2}
                            fill="#be123c"
                            textAnchor="start"
                            dominantBaseline="central"
                            style={{ fontSize: 11, fontWeight: 700 }}
                          >
                            {value}
                          </text>
                        );
                      }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ background: '#F3F7FA' }}>
                  <th onClick={() => toggleSort('lider')} style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE', cursor: 'pointer', userSelect: 'none' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>Líder de Dominio <SortIcon field="lider" /></span>
                  </th>
                  <th onClick={() => toggleSort('total')} style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE', cursor: 'pointer', userSelect: 'none' }}>
                    <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>Por Planificar sin Fechas <SortIcon field="total" /></span>
                  </th>
                  <th style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>% del Total</th>
                  <th style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>Acción</th>
                </tr>
              </thead>
              <tbody>
                {sortedSummary.filter(s => s.planificacionCount > 0).map((row, idx) => (
                  <tr key={row.lider} style={{ background: idx % 2 === 0 ? '#fff' : '#fafafa', borderBottom: '1px solid #F3F7FA' }}>
                    <td style={{ padding: '10px 12px' }}>
                      <ClickableCell label={optLabel(row.lider)} onClick={() => handleOpenCategory('planificacion', row.lider)} title={`Ver iniciativas de: ${optLabel(row.lider)}`} />
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
                        <span style={{ fontWeight: 800, color: '#be123c', fontSize: 13 }}>
                          {row.planificacionCount}
                        </span>
                        <MotivosBadgesList badges={getPlanificacionBadgeItems(row.itemsPlan)} />
                      </div>
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                      <span style={{ display: 'inline-block', fontSize: 11, fontWeight: 700, color: '#be123c', background: '#ffe4e6', padding: '2px 8px', borderRadius: 20 }}>
                        {Math.round((row.planificacionCount / (itemsPlanificacion.length || 1)) * 100)}%
                      </span>
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                      <button
                        onClick={() => handleOpenCategory('planificacion', row.lider)}
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          color: '#be123c',
                          background: '#ffe4e6',
                          border: '1px solid #fecdd3',
                          borderRadius: 6,
                          padding: '4px 12px',
                          cursor: 'pointer',
                        }}
                      >
                        Ver Iniciativas
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ background: '#F3F7FA', borderTop: '2px solid #DCE6EE' }}>
                  <td style={{ padding: '10px 12px', fontWeight: 700, fontSize: 12, color: '#334155' }}>TOTAL</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
                      <span style={{ fontWeight: 800, fontSize: 13, color: '#be123c' }}>{itemsPlanificacion.length}</span>
                      {itemsPlanificacion.length > 0 && (
                        <MotivosBadgesList badges={getPlanificacionBadgeItems(itemsPlanificacion)} />
                      )}
                    </div>
                  </td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700, color: '#be123c' }}>100%</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Helpers de navegación: construye el objeto de filtros para FilterState
// ---------------------------------------------------------------------------
function buildNavFilters(
  macro: MacroFilters,
  overrides: Partial<FilterState>
): Partial<FilterState> {
  return {
    instituciones:   macro.instituciones,
    proyecto_spo:    macro.proyecto_spo,
    it_bps:          macro.it_bps,
    vp_solicitantes: macro.vp_solicitantes,
    etapas:          macro.etapas as EtapaPipeline[],
    lideres_dominio: macro.lideres_dominio,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Helpers y Componente: Timeline de Iniciativas por Etapas Clave (con línea de HOY)
// ---------------------------------------------------------------------------

const timelineDateCache = new Map<string, Date | null>();

function parseTimelineDate(d: string | null | undefined): Date | null {
  if (!d || typeof d !== 'string') return null;
  const s = d.trim();
  if (!s || s === 'null' || s === 'undefined' || s === EMPTY_SENTINEL) return null;

  const cached = timelineDateCache.get(s);
  if (cached !== undefined) return cached;

  // 1. Fast path: Date.parse native C++ parser in V8 engine
  const ts = Date.parse(s);
  if (!isNaN(ts)) {
    const res = new Date(ts);
    timelineDateCache.set(s, res);
    return res;
  }

  // 2. Fallback para parseISO de date-fns
  try {
    const parsed = parseISO(s);
    if (!isNaN(parsed.getTime())) {
      timelineDateCache.set(s, parsed);
      return parsed;
    }
  } catch {}

  timelineDateCache.set(s, null);
  return null;
}

type TimelineStageKey = 'estimacion' | 'reestimacion' | 'planificada' | 'implementada' | 'eliminada';

interface TimelineSegment {
  id: string;
  stageKey: TimelineStageKey;
  stageName: string;
  start: Date;
  end: Date;
  isSingleDay: boolean;
  color: string;
  gradient: string;
  borderColor: string;
  textColor: string;
  details?: string;
  lane?: number;
}

type GrupoAMKey = string;

interface GrupoAMConfig {
  key: GrupoAMKey;
  title: string;
  tag: string;
  headerBg: string;
  headerBorder: string;
  headerText: string;
  badgeBg: string;
  badgeText: string;
  barColor: string;
  barGradient: string;
  barBorder: string;
}

const AM_PALETTES = [
  {
    headerBg: '#E6F3F7',
    headerBorder: '#C2D4E2',
    headerText: '#0B4670',
    badgeBg: '#E6F3F7',
    badgeText: '#07698E',
    barColor: '#07698E',
    barGradient: 'linear-gradient(135deg, #07698E 0%, #07698E 100%)',
    barBorder: '#0B4670',
  },
  {
    headerBg: '#F3F7FA',
    headerBorder: '#C2D4E2',
    headerText: '#334155',
    badgeBg: '#DCE6EE',
    badgeText: '#3B5B75',
    barColor: '#3B5B75',
    barGradient: 'linear-gradient(135deg, #7893A8 0%, #3B5B75 100%)',
    barBorder: '#334155',
  },
];

const PALETTE_SIN_CLASIFICAR = {
  headerBg: '#fffbeb',
  headerBorder: '#fde68a',
  headerText: '#b45309',
  badgeBg: '#fef3c7',
  badgeText: '#d97706',
  barColor: '#f59e0b',
  barGradient: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
  barBorder: '#b45309',
};

function getGrupoAMConfig(key: string, index = 0): GrupoAMConfig {
  if (key === 'Sin Clasificar') {
    return {
      key: 'Sin Clasificar',
      title: 'Sin Clasificar',
      tag: '⚠️ Sin Clasificar',
      ...PALETTE_SIN_CLASIFICAR,
    };
  }
  const palette = AM_PALETTES[index % AM_PALETTES.length];
  return {
    key,
    title: key,
    tag: key,
    ...palette,
  };
}

function classifyAM(i: Iniciativa): string {
  const rawVal = i.proyecto_o_req || (i.raw_fields && (
    i.raw_fields['Indicar si es Proyecto o Requerimiento No BAU'] ||
    i.raw_fields['Proyecto o Requerimiento No BAU'] ||
    i.raw_fields['Proyecto o Requerimiento'] ||
    i.raw_fields['Indicar si es Proyecto o Requerimiento no catalogado'] ||
    i.raw_fields['Proyecto o Req. No catalogado'] ||
    i.raw_fields['Proyecto o Req. no catalogado'] ||
    i.raw_fields['Proyecto o Req'] ||
    i.raw_fields['No BAU']
  )) as string | undefined;

  if (!rawVal) return 'Sin Clasificar';
  const s = String(rawVal).trim();
  const lower = s.toLowerCase();
  if (
    !s ||
    lower === 'null' ||
    lower === 'undefined' ||
    lower === EMPTY_SENTINEL.toLowerCase() ||
    lower === '(sin asignar)' ||
    lower === 'vacio' ||
    lower === '(vacio)' ||
    lower.startsWith('http://') ||
    lower.startsWith('https://')
  ) {
    return 'Sin Clasificar';
  }

  return s;
}

// ---------------------------------------------------------------------------
// Clasificación Ejecutiva de 4 Fases y Etiquetas Humanas (Reporte VP)
// ---------------------------------------------------------------------------
export type VpPipelinePhase = 1 | 2 | 3 | 'observaciones';

export function getVpPipelinePhase(etapa: string): VpPipelinePhase {
  const norm = (etapa || '').trim().toLowerCase();
  // Fase 1: Por estimar, Por aprobar estimación, Por reestimar
  if (
    norm === 'por_estimar' ||
    norm === 'por_aprobar_estimacion' ||
    norm === 'por_reestimar'
  ) {
    return 1;
  }
  // Fase 2: Por planificar, Por aprobar planificación, Habilitar presupuesto
  if (
    norm === 'por_planificar' ||
    norm === 'aprobar_planificacion' ||
    norm === 'por_aprobar_planificacion' ||
    norm === 'por_habilitar_presupuesto'
  ) {
    return 2;
  }
  // Con observaciones: Registro incompleto y Eliminadas
  if (
    norm === 'registro_incompleto' ||
    norm === 'eliminadas' ||
    norm === 'eliminada'
  ) {
    return 'observaciones';
  }
  // Fase 3: Planificadas, Implementadas y etapas de ejecución activa
  return 3;
}

export const PHASE_ETAPAS_MAP: Record<VpPipelinePhase, string[]> = {
  1: ['por_estimar', 'por_aprobar_estimacion', 'por_reestimar'],
  2: ['por_planificar', 'aprobar_planificacion', 'por_aprobar_planificacion', 'por_habilitar_presupuesto'],
  3: ['planificadas', 'planificada', 'implementadas', 'implementada', 'por_iniciar', 'en_ejecucion', 'terminado', 'detenido'],
  'observaciones': ['registro_incompleto', 'eliminadas', 'eliminada']
};

export function getEtapasForPhases(phases: VpPipelinePhase[], allIniciativas?: Iniciativa[]): string[] {
  const stagesSet = new Set<string>();
  phases.forEach(p => {
    (PHASE_ETAPAS_MAP[p] || []).forEach(st => stagesSet.add(st));
  });
  if (allIniciativas) {
    allIniciativas.forEach(i => {
      if (i.etapa_actual && phases.includes(getVpPipelinePhase(i.etapa_actual))) {
        stagesSet.add(i.etapa_actual);
      }
    });
  }
  return Array.from(stagesSet);
}

export function getEtapaHumanLabel(etapa: string): string {
  const norm = (etapa || '').trim().toLowerCase();
  switch (norm) {
    case 'por_estimar':
      return 'Por estimar';
    case 'por_aprobar_estimacion':
      return 'Por aprobar estimación';
    case 'por_reestimar':
      return 'Por reestimar';
    case 'por_planificar':
      return 'Por planificar';
    case 'aprobar_planificacion':
    case 'por_aprobar_planificacion':
      return 'Por aprobar planificación';
    case 'por_habilitar_presupuesto':
      return 'Habilitar presupuesto';
    case 'planificadas':
    case 'planificada':
      return 'Planificadas';
    case 'implementadas':
    case 'implementada':
      return 'Implementadas';
    case 'por_iniciar':
      return 'Por iniciar';
    case 'en_ejecucion':
      return 'En ejecución';
    case 'terminado':
      return 'Terminado';
    case 'detenido':
      return 'Detenido';
    case 'registro_incompleto':
      return 'Registro incompleto';
    case 'eliminadas':
    case 'eliminada':
      return 'Eliminadas';
    default: {
      const fromMap =
        ETAPAS_MAP.get(norm as EtapaPipeline)?.label ||
        ETAPAS_PLANIFICADAS_MAP.get(norm as EtapaPipeline)?.label;
      if (fromMap) return fromMap;
      return norm.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
    }
  }
}

export function normalizeEcosistemaName(rawName: string): string {
  const trimmed = (rawName || '').trim();
  if (!trimmed) return 'General / Otros';
  return trimmed
    .toLowerCase()
    .split(/\s+/)
    .map(word => {
      if (word.length <= 2 && !['ti', 'am', 'vp', 'sn'].includes(word)) return word;
      if (word === 'ti' || word === 'am' || word === 'vp' || word === 'sn') return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

interface TimelineRowItem {
  iniciativa: Iniciativa;
  segments: TimelineSegment[];
  hasDates: boolean;
  startDate: Date | null;
  endDate: Date | null;
  earliestDate: Date | null;
  latestDate: Date | null;
  grupoAM: GrupoAMKey;
  maxLane: number;
}

function buildTimelineSegments(i: Iniciativa): TimelineSegment[] {
  const segs: TimelineSegment[] = [];

  // Regla para eliminadas: Si está eliminada, SOLO mostrar su hito/segmento de eliminación
  const isEliminada = (i.etapa_actual as string) === 'eliminadas' || (i.etapa_actual as string) === 'eliminada';
  if (isEliminada) {
    const fechaElim = parseTimelineDate(i.fecha_eliminacion);
    if (fechaElim) {
      const parts: string[] = [];
      parts.push(`Eliminada: ${fmtDateShort(i.fecha_eliminacion)}`);
      if (i.motivo_eliminacion) parts.push(`Motivo: ${i.motivo_eliminacion}`);
      segs.push({
        id: `${i.id}-elim`,
        stageKey: 'eliminada',
        stageName: 'Eliminada',
        start: fechaElim,
        end: fechaElim,
        isSingleDay: true,
        color: '#FC6246',
        gradient: 'linear-gradient(135deg, #FC6246 0%, #C93B22 100%)',
        borderColor: '#991b1b',
        textColor: '#ffffff',
        details: parts.join(' | '),
      });
    }
    return segs;
  }

  // Regla 1: Si la iniciativa ya está planificada, NO mostrar su línea de estimación
  const isPlanificada =
    ['planificadas', 'implementadas', 'en_ejecucion', 'terminado'].includes(i.etapa_actual) ||
    Boolean(i.fecha_inicio_planificada || i.fecha_fin_planificada || i.fecha_inicio_real || i.fecha_fin_real);

  // 1. En Estimación (SOLO si la iniciativa NO está planificada)
  if (!isPlanificada) {
    const iniEst = parseTimelineDate(i.fecha_inicio_estimacion);
    const finEst = parseTimelineDate(i.fecha_fin_estimacion);
    if (iniEst || finEst) {
      const s = iniEst || finEst!;
      const e = finEst || iniEst!;
      const start = s <= e ? s : e;
      const end = s <= e ? e : s;
      segs.push({
        id: `${i.id}-est`,
        stageKey: 'estimacion',
        stageName: 'En Estimación',
        start,
        end,
        isSingleDay: start.getTime() === end.getTime(),
        color: '#f59e0b',
        gradient: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
        borderColor: '#b45309',
        textColor: '#ffffff',
        details: i.estatus_estimacion ? `Estatus: ${i.estatus_estimacion}` : undefined,
      });
    }
  }

  // 2. Re-estimación
  const iniReest = parseTimelineDate(i.fecha_inicio_reestimacion);
  const finReest = parseTimelineDate(i.fecha_fin_reestimacion);
  if (iniReest || finReest) {
    const s = iniReest || finReest!;
    const e = finReest || iniReest!;
    const start = s <= e ? s : e;
    const end = s <= e ? e : s;
    const parts: string[] = [];
    if (i.motivo_reestimacion) parts.push(`Motivo: ${i.motivo_reestimacion}`);
    if (i.estatus_reestimacion) parts.push(`Estatus: ${i.estatus_reestimacion}`);
    segs.push({
      id: `${i.id}-reest`,
      stageKey: 'reestimacion',
      stageName: 'Re-estimación',
      start,
      end,
      isSingleDay: start.getTime() === end.getTime(),
      color: '#E04D33',
      gradient: 'linear-gradient(135deg, #FC6246 0%, #E04D33 100%)',
      borderColor: '#C93B22',
      textColor: '#ffffff',
      details: parts.length > 0 ? parts.join(' | ') : undefined,
    });
  }

  // 3. Planificadas
  const iniPlan = parseTimelineDate(i.fecha_inicio_planificada || i.fecha_inicio_real);
  const finPlan = parseTimelineDate(i.fecha_fin_planificada || i.fecha_fin_real);
  if (iniPlan || finPlan) {
    const s = iniPlan || finPlan!;
    const e = finPlan || iniPlan!;
    const start = s <= e ? s : e;
    const end = s <= e ? e : s;
    segs.push({
      id: `${i.id}-plan`,
      stageKey: 'planificada',
      stageName: 'Planificada',
      start,
      end,
      isSingleDay: start.getTime() === end.getTime(),
      color: '#00B8B2',
      gradient: 'linear-gradient(135deg, #00B8B2 0%, #009994 100%)',
      borderColor: '#007E7A',
      textColor: '#ffffff',
      details: i.planificacion_aprobada ? `Planificación aprobada: ${i.planificacion_aprobada}` : undefined,
    });
  }

  // 4. Implementadas
  const fechaPase = parseTimelineDate(i.fecha_pase_produccion);
  const fechaConf = parseTimelineDate(i.fecha_conformidad);
  if (fechaPase || fechaConf) {
    const s = fechaPase || fechaConf!;
    const e = fechaConf || fechaPase!;
    const start = s <= e ? s : e;
    const end = s <= e ? e : s;
    const parts: string[] = [];
    if (fechaPase) parts.push(`Pase a producción: ${fmtDateShort(i.fecha_pase_produccion)}`);
    if (fechaConf) parts.push(`Conformidad: ${fmtDateShort(i.fecha_conformidad)}`);
    if (i.persona_conformidad) parts.push(`Por: ${i.persona_conformidad}`);
    segs.push({
      id: `${i.id}-imp`,
      stageKey: 'implementada',
      stageName: 'Implementada',
      start,
      end,
      isSingleDay: start.getTime() === end.getTime(),
      color: '#FC6246',
      gradient: 'linear-gradient(135deg, #07698E 0%, #0B4670 100%)',
      borderColor: '#075985',
      textColor: '#ffffff',
      details: parts.length > 0 ? parts.join(' | ') : undefined,
    });
  }

  // 5. Eliminadas (v86 - Muestra la fecha de eliminación en el Timeline)
  const fechaElim = parseTimelineDate(i.fecha_eliminacion);
  if (fechaElim) {
    const parts: string[] = [];
    parts.push(`Eliminada: ${fmtDateShort(i.fecha_eliminacion)}`);
    if (i.motivo_eliminacion) parts.push(`Motivo: ${i.motivo_eliminacion}`);
    segs.push({
      id: `${i.id}-elim`,
      stageKey: 'eliminada',
      stageName: 'Eliminada',
      start: fechaElim,
      end: fechaElim,
      isSingleDay: true,
      color: '#FC6246',
      gradient: 'linear-gradient(135deg, #FC6246 0%, #C93B22 100%)',
      borderColor: '#991b1b',
      textColor: '#ffffff',
      details: parts.join(' | '),
    });
  }

  return segs;
}

const DEFAULT_TIMELINE_PAGE_SIZE = 40;

interface TimelineAMMultiSelectProps {
  options: Array<[string, number]>;
  selected: string[];
  onChange: (next: string[]) => void;
  totalCount: number;
}

function TimelineAMMultiSelect({
  options,
  selected,
  onChange,
  totalCount,
}: TimelineAMMultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const formatOptionLabel = (grpName: string) =>
    grpName === 'Sin Clasificar' ? '⚠️ Sin Clasificar (Vacíos)' : grpName;

  const filteredOptions = useMemo(() => {
    if (!search.trim()) return options;
    const q = search.toLowerCase().trim();
    return options.filter(([name]) => formatOptionLabel(name).toLowerCase().includes(q));
  }, [options, search]);

  const toggleItem = (key: string) => {
    if (selected.includes(key)) {
      onChange(selected.filter(item => item !== key));
    } else {
      onChange([...selected, key]);
    }
  };

  const hasSelection = selected.length > 0;
  const triggerLabel = !hasSelection
    ? `Todos los grupos (${totalCount})`
    : selected.length === 1
    ? formatOptionLabel(selected[0])
    : `${selected.length} grupos seleccionados`;

  return (
    <div
      ref={containerRef}
      className="no-drag"
      style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 6, zIndex: open ? 9500 : 20 }}
    >
      <span style={{ fontSize: 11, fontWeight: 600, color: '#7893A8' }}>Clasificación de la iniciativa:</span>
      <div style={{ position: 'relative' }}>
        <button
          type="button"
          onClick={() => setOpen(prev => !prev)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 6,
            padding: '4px 10px',
            fontSize: 11,
            borderRadius: 8,
            border: hasSelection ? '1px solid #FC6246' : '1px solid #C2D4E2',
            backgroundColor: hasSelection ? '#E6F3F7' : '#ffffff',
            color: hasSelection ? '#0B4670' : '#0B4670',
            fontWeight: hasSelection ? 600 : 400,
            maxWidth: 230,
            minWidth: 165,
            cursor: 'pointer',
            textAlign: 'left',
          }}
          title={hasSelection ? selected.map(formatOptionLabel).join(', ') : 'Filtrar por una o más cabeceras de Clasificación de la iniciativa'}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {triggerLabel}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
            {hasSelection && (
              <span
                role="button"
                tabIndex={0}
                onClick={e => {
                  e.stopPropagation();
                  onChange([]);
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.stopPropagation();
                    onChange([]);
                  }
                }}
                title="Limpiar selección"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  color: '#FC6246',
                  padding: 1,
                  borderRadius: 4,
                }}
              >
                <X size={11} />
              </span>
            )}
            <ChevronDown
              size={12}
              style={{
                color: hasSelection ? '#FC6246' : '#7893A8',
                transform: open ? 'rotate(180deg)' : 'none',
                transition: 'transform 0.15s ease',
              }}
            />
          </span>
        </button>

        {open && (
          <div
            style={{
              position: 'absolute',
              top: 'calc(100% + 4px)',
              left: 0,
              minWidth: 270,
              maxWidth: 340,
              backgroundColor: '#ffffff',
              border: '1px solid #C2D4E2',
              borderRadius: 10,
              boxShadow: '0 12px 28px -4px rgba(15, 23, 42, 0.18), 0 4px 10px rgba(15, 23, 42, 0.08)',
              zIndex: 99999,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {/* Buscador interno */}
            <div style={{ padding: '8px 8px 6px 8px', borderBottom: '1px solid #F3F7FA', backgroundColor: '#F3F7FA' }}>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <Search size={12} style={{ position: 'absolute', left: 8, color: '#7893A8', pointerEvents: 'none' }} />
                <input
                  type="text"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Buscar cabecera..."
                  autoFocus
                  style={{
                    width: '100%',
                    padding: '4px 24px 4px 26px',
                    fontSize: 11,
                    border: '1px solid #C2D4E2',
                    borderRadius: 6,
                    outline: 'none',
                    backgroundColor: '#ffffff',
                  }}
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    style={{
                      position: 'absolute',
                      right: 6,
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: '#7893A8',
                      padding: 2,
                      display: 'flex',
                    }}
                  >
                    <X size={11} />
                  </button>
                )}
              </div>

              {/* Acciones rápidas */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, fontSize: 10 }}>
                <button
                  type="button"
                  onClick={() => onChange(options.map(([name]) => name))}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    color: '#FC6246',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Seleccionar todos ({options.length})
                </button>
                <button
                  type="button"
                  onClick={() => onChange([])}
                  disabled={!hasSelection}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    color: hasSelection ? '#FC6246' : '#7893A8',
                    fontWeight: 600,
                    cursor: hasSelection ? 'pointer' : 'default',
                  }}
                >
                  Limpiar ({selected.length})
                </button>
              </div>
            </div>

            {/* Lista de checkboxes */}
            <div style={{ maxHeight: 250, overflowY: 'auto', padding: '4px 0' }}>
              {filteredOptions.length === 0 ? (
                <div style={{ padding: '12px', textAlign: 'center', fontSize: 11, color: '#7893A8' }}>
                  Sin coincidencias
                </div>
              ) : (
                filteredOptions.map(([grpName, count]) => {
                  const isChecked = selected.includes(grpName);
                  return (
                    <label
                      key={grpName}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '6px 10px',
                        fontSize: 11,
                        color: isChecked ? '#0B4670' : '#0B4670',
                        backgroundColor: isChecked ? '#E6F3F7' : 'transparent',
                        fontWeight: isChecked ? 600 : 400,
                        cursor: 'pointer',
                        userSelect: 'none',
                      }}
                      onMouseEnter={e => {
                        if (!isChecked) (e.currentTarget as HTMLElement).style.backgroundColor = '#F3F7FA';
                      }}
                      onMouseLeave={e => {
                        if (!isChecked) (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent';
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleItem(grpName)}
                          style={{ cursor: 'pointer', accentColor: '#07698E', flexShrink: 0 }}
                        />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {formatOptionLabel(grpName)}
                        </span>
                      </span>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 600,
                          color: isChecked ? '#0B4670' : '#7893A8',
                          backgroundColor: isChecked ? '#E6F3F7' : '#F3F7FA',
                          padding: '1px 6px',
                          borderRadius: 10,
                          flexShrink: 0,
                        }}
                      >
                        {count}
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function TimelineIniciativasVP({
  iniciativas,
  onOpenDetailModal,
  phaseFilter,
  selectedPhases,
  onClearPhaseFilter,
}: {
  iniciativas: Iniciativa[];
  onOpenDetailModal?: (iniciativa: Iniciativa) => void;
  phaseFilter?: VpPipelinePhase | null;
  selectedPhases?: VpPipelinePhase[];
  onClearPhaseFilter?: () => void;
}) {
  const [isReady, setIsReady] = useState<boolean>(false);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [filterAM, setFilterAM] = useState<string[]>([]);
  const [tipoIniciativaFilter, setTipoIniciativaFilter] = useState<string>('ALL');
  const [spoFilter, setSpoFilter] = useState<'ALL' | 'SI' | 'NO'>('ALL');
  const [budgetFilter, setBudgetFilter] = useState<'ALL' | 'SI' | 'NO'>('ALL');
  const [direccionFilter, setDireccionFilter] = useState<string>('ALL');
  const [onlyWithDates, setOnlyWithDates] = useState<boolean>(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [collapsedSubgroups, setCollapsedSubgroups] = useState<Record<string, boolean>>({});
  const [displayLimits, setDisplayLimits] = useState<Record<string, number>>({});
  const showAllRows = false;

  // Tooltip flotante
  const [tooltipData, setTooltipData] = useState<{
    seg: TimelineSegment;
    iniciativa: Iniciativa;
    x: number;
    y: number;
  } | null>(null);

  // Inicialización diferida (1 frame) para permitir que el clic en "Abrir Reporte" sea 100% instantáneo
  useEffect(() => {
    const frameId = requestAnimationFrame(() => {
      setIsReady(true);
    });
    return () => cancelAnimationFrame(frameId);
  }, []);

  // Drag-to-scroll horizontal con clic izquierdo para desplazarse entre meses
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const dragInfoRef = useRef({
    isDown: false,
    startX: 0,
    scrollLeft: 0,
    hasMoved: false,
  });

  const handleMouseDown = (e: React.MouseEvent) => {
    // Solo botón izquierdo del ratón
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    // No iniciar drag si el clic es en un control interactivo (select, input, botón)
    if (target.closest('button, input, select, textarea, a, .no-drag')) return;

    if (!scrollContainerRef.current) return;
    dragInfoRef.current = {
      isDown: true,
      startX: e.clientX,
      scrollLeft: scrollContainerRef.current.scrollLeft,
      hasMoved: false,
    };
    setIsDragging(true);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!dragInfoRef.current.isDown || !scrollContainerRef.current) return;
    const dx = e.clientX - dragInfoRef.current.startX;
    if (Math.abs(dx) > 3) {
      dragInfoRef.current.hasMoved = true;
    }
    scrollContainerRef.current.scrollLeft = dragInfoRef.current.scrollLeft - dx;
  };

  useEffect(() => {
    const handleGlobalMouseUp = () => {
      if (dragInfoRef.current.isDown) {
        dragInfoRef.current.isDown = false;
        setIsDragging(false);
      }
    };
    window.addEventListener('mouseup', handleGlobalMouseUp);
    return () => window.removeEventListener('mouseup', handleGlobalMouseUp);
  }, []);

  const today = useMemo(() => new Date(), []);
  const todayMs = today.getTime();

  // Opciones de Tipo de iniciativa para el filtro
  const tipoIniciativaOptions = useMemo(() => {
    const canonical = ['Regulatoria', 'Seguridad TI', 'ITSM', 'Otro'];
    const seenLower = new Set(canonical.map(v => v.toLowerCase()));
    const extras: string[] = [];
    let hasEmpty = false;
    iniciativas.forEach(i => {
      const val = String(i.tipo_iniciativa || '').trim();
      if (!val) {
        hasEmpty = true;
      } else if (!seenLower.has(val.toLowerCase())) {
        seenLower.add(val.toLowerCase());
        extras.push(val);
      }
    });
    extras.sort((a, b) => a.localeCompare(b, 'es'));
    return hasEmpty ? [...canonical, ...extras, '__EMPTY__'] : [...canonical, ...extras];
  }, [iniciativas]);

  // Opciones de Dirección del área solicitante (Col AB) para el filtro
  const direccionOptions = useMemo(() => {
    const set = new Set<string>();
    let hasEmpty = false;
    iniciativas.forEach(i => {
      const val = String(i.direccion_solicitante || '').trim();
      if (!val) hasEmpty = true;
      else set.add(val);
    });
    const sorted = Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
    return hasEmpty ? [...sorted, '__EMPTY__'] : sorted;
  }, [iniciativas]);

  // Procesar todas las iniciativas con sus fechas, clasificación AM y segmentos
  const allRows = useMemo<TimelineRowItem[]>(() => {
    return iniciativas.map(i => {
      const segments = buildTimelineSegments(i);
      // Ordenar segmentos cronológicamente
      segments.sort((a, b) => a.start.getTime() - b.start.getTime());
      const hasDates = segments.length > 0;
      let earliestDate: Date | null = null;
      let latestDate: Date | null = null;
      if (hasDates) {
        earliestDate = new Date(Math.min(...segments.map(s => s.start.getTime())));
        latestDate = new Date(Math.max(...segments.map(s => s.end.getTime())));
      }

      const isPlan =
        ['planificadas', 'implementadas', 'en_ejecucion', 'terminado'].includes(i.etapa_actual) ||
        Boolean(i.fecha_inicio_planificada || i.fecha_fin_planificada || i.fecha_inicio_real || i.fecha_fin_real);

      const isElim = (i.etapa_actual as string) === 'eliminadas' || (i.etapa_actual as string) === 'eliminada';
      const fechaElim = parseTimelineDate(i.fecha_eliminacion);

      let startDate: Date | null = null;
      let endDate: Date | null = null;

      if (isElim && fechaElim) {
        startDate = fechaElim;
        endDate = fechaElim;
      } else if (isPlan) {
        startDate = parseTimelineDate(i.fecha_inicio_planificada || i.fecha_inicio_real) || earliestDate;
        endDate = parseTimelineDate(i.fecha_fin_planificada || i.fecha_fin_real) || latestDate;
      } else {
        startDate = parseTimelineDate(i.fecha_inicio_estimacion) || earliestDate;
        endDate = parseTimelineDate(i.fecha_fin_estimacion) || latestDate;
      }

      // Fallbacks seguros: garantizar que si la iniciativa tiene fechas o segmentos registrados,
      // las columnas F. Inicio y F. Fin siempre muestren la fecha real en vez de quedar vacías ('—')
      if (!startDate && earliestDate) startDate = earliestDate;
      if (!endDate && latestDate) endDate = latestDate;
      if (startDate && !endDate) endDate = startDate;
      if (endDate && !startDate) startDate = endDate;

      const grupoAM = classifyAM(i);

      return {
        iniciativa: i,
        segments,
        hasDates,
        startDate,
        endDate,
        earliestDate,
        latestDate,
        grupoAM,
        maxLane: 0,
      };
    });
  }, [iniciativas]);

  const effectivePhases = useMemo<VpPipelinePhase[]>(() => {
    if (selectedPhases && selectedPhases.length > 0) return selectedPhases;
    if (phaseFilter) return [phaseFilter];
    return [];
  }, [selectedPhases, phaseFilter]);

  // Filtrar iniciativas
  const filteredRows = useMemo(() => {
    return allRows.filter(row => {
      // Filtro dinámico por Fase(s) seleccionadas
      if (effectivePhases.length > 0) {
        if (!effectivePhases.includes(getVpPipelinePhase(row.iniciativa.etapa_actual))) {
          return false;
        }
      }

      if (filterAM.length > 0 && !filterAM.includes(row.grupoAM)) {
        return false;
      }
      if (tipoIniciativaFilter !== 'ALL') {
        const val = String(row.iniciativa.tipo_iniciativa || '').trim();
        if (tipoIniciativaFilter === '__EMPTY__') {
          if (val !== '') return false;
        } else if (val.toLowerCase() !== tipoIniciativaFilter.toLowerCase()) {
          return false;
        }
      }
      if (spoFilter !== 'ALL') {
        const isSpo = String(row.iniciativa.proyecto_spo || '').trim().toUpperCase() === 'SI';
        if (spoFilter === 'SI' && !isSpo) return false;
        if (spoFilter === 'NO' && isSpo) return false;
      }
      if (budgetFilter !== 'ALL') {
        const hasBudget =
          (row.iniciativa.costo_soles != null && row.iniciativa.costo_soles > 0) ||
          (row.iniciativa.costo_usd != null && row.iniciativa.costo_usd > 0);
        if (budgetFilter === 'SI' && !hasBudget) return false;
        if (budgetFilter === 'NO' && hasBudget) return false;
      }
      if (direccionFilter !== 'ALL') {
        const dirVal = String(row.iniciativa.direccion_solicitante || '').trim();
        if (direccionFilter === '__EMPTY__') {
          if (dirVal !== '') return false;
        } else if (dirVal.toLowerCase() !== direccionFilter.toLowerCase()) {
          return false;
        }
      }
      if (onlyWithDates && !row.hasDates) return false;

      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase().trim();
        const idMatch = String(row.iniciativa.id).includes(term);
        const titleMatch = (row.iniciativa.titulo || '').toLowerCase().includes(term);
        const vpMatch = (row.iniciativa.vp_solicitante || '').toLowerCase().includes(term);
        const dirMatch = (row.iniciativa.direccion_solicitante || '').toLowerCase().includes(term);
        const liderMatch = (row.iniciativa.lider_dominio || '').toLowerCase().includes(term);
        if (!idMatch && !titleMatch && !vpMatch && !dirMatch && !liderMatch) return false;
      }

      return true;
    });
  }, [allRows, effectivePhases, filterAM, tipoIniciativaFilter, spoFilter, budgetFilter, direccionFilter, onlyWithDates, searchTerm]);

  // Ordenar iniciativas por fecha más reciente
  const sortedRows = useMemo(() => {
    const list = [...filteredRows];
    list.sort((a, b) => {
      const timeA = a.latestDate ? a.latestDate.getTime() : 0;
      const timeB = b.latestDate ? b.latestDate.getTime() : 0;
      if (timeA !== timeB) return timeB - timeA;
      return b.iniciativa.id - a.iniciativa.id;
    });
    return list;
  }, [filteredRows]);

  // Agrupación dinámica y fiel por Columna AM (respetando texto exacto del campo y orden por frecuencia)
  const groupedData = useMemo(() => {
    // 1. Obtener todos los valores distintos presentes en las filas filtradas
    const countsMap = new Map<string, number>();
    sortedRows.forEach(r => {
      countsMap.set(r.grupoAM, (countsMap.get(r.grupoAM) || 0) + 1);
    });

    // 2. Ordenar grupos: por cantidad descendente, y 'Sin Clasificar' siempre al final
    const distinctKeys = Array.from(countsMap.keys()).sort((a, b) => {
      if (a === 'Sin Clasificar') return 1;
      if (b === 'Sin Clasificar') return -1;
      return (countsMap.get(b) || 0) - (countsMap.get(a) || 0);
    });

    return distinctKeys
      .filter(k => filterAM.length === 0 || filterAM.includes(k))
      .map((key, idx) => {
        const cfg = getGrupoAMConfig(key, idx);
        const rows = sortedRows.filter(r => r.grupoAM === key);
        return {
          ...cfg,
          rows,
        };
      })
      .filter(grp => grp.rows.length > 0);
  }, [sortedRows, filterAM]);

  // Contadores dinámicos por grupo sobre allRows para selector y badges
  const groupCountsAll = useMemo(() => {
    const map = new Map<string, number>();
    allRows.forEach(r => {
      map.set(r.grupoAM, (map.get(r.grupoAM) || 0) + 1);
    });
    return Array.from(map.entries()).sort((a, b) => {
      if (a[0] === 'Sin Clasificar') return 1;
      if (b[0] === 'Sin Clasificar') return -1;
      return b[1] - a[1];
    });
  }, [allRows]);

  const toggleGroup = (key: string) => {
    setCollapsedGroups(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleSubgroup = (subKey: string) => {
    setCollapsedSubgroups(prev => ({ ...prev, [subKey]: !prev[subKey] }));
  };

  const expandAll = () => {
    setCollapsedGroups({});
    setCollapsedSubgroups({});
  };
  const collapseAll = () => {
    const allCol: Record<string, boolean> = {};
    groupCountsAll.forEach(([k]) => { allCol[k] = true; });
    setCollapsedGroups(allCol);
  };

  // Dominio temporal global (incorporando siempre HOY)
  const { minDate, maxDate, totalDuration, todayPct } = useMemo(() => {
    let timestamps: number[] = [todayMs];
    filteredRows.forEach(row => {
      row.segments.forEach(seg => {
        timestamps.push(seg.start.getTime(), seg.end.getTime());
      });
    });

    const minTs = Math.min(...timestamps);
    const maxTs = Math.max(...timestamps);

    // Buffer de 10 días para asegurar que la primera barrita tenga espacio a su izquierda para su badge ID
    const padStart = new Date(minTs);
    padStart.setDate(padStart.getDate() - 10);
    const minD = new Date(padStart.getFullYear(), padStart.getMonth(), 1);

    const padEnd = new Date(maxTs);
    padEnd.setDate(padEnd.getDate() + 10);
    const maxD = new Date(padEnd.getFullYear(), padEnd.getMonth() + 1, 0, 23, 59, 59);

    const dur = Math.max(1, maxD.getTime() - minD.getTime());
    const tPct = Math.min(100, Math.max(0, ((todayMs - minD.getTime()) / dur) * 100));

    return { minDate: minD, maxDate: maxD, totalDuration: dur, todayPct: tPct };
  }, [filteredRows, todayMs]);

  // Estructura de lunes (hitos semanales) por mes
  interface TimelineMondayTick {
    date: Date;
    dayNumber: number;
    leftPct: number;
    widthPct: number;
  }

  interface TimelineMonthCol {
    date: Date;
    monthName: string;
    year: number;
    leftPct: number;
    widthPct: number;
    mondays: TimelineMondayTick[];
  }

  // Columnas mensuales con sus lunes / fechas clave (exacto como en el ejemplo)
  const monthColumns = useMemo<TimelineMonthCol[]>(() => {
    const cols: TimelineMonthCol[] = [];
    let curr = new Date(minDate.getFullYear(), minDate.getMonth(), 1);

    while (curr <= maxDate) {
      const nextMonth = new Date(curr.getFullYear(), curr.getMonth() + 1, 1);
      const startMs = curr.getTime();
      const endMs = Math.min(nextMonth.getTime(), maxDate.getTime());
      const leftPct = ((startMs - minDate.getTime()) / totalDuration) * 100;
      const widthPct = ((endMs - startMs) / totalDuration) * 100;

      // Calcular los lunes de este mes
      const mondays: TimelineMondayTick[] = [];
      const monthEnd = new Date(curr.getFullYear(), curr.getMonth() + 1, 0, 23, 59, 59);
      let d = new Date(curr);
      while (d.getDay() !== 1) {
        d.setDate(d.getDate() + 1);
      }
      while (d <= monthEnd) {
        const mDate = new Date(d);
        const mStartMs = mDate.getTime();
        const mEndMs = mStartMs + 7 * 24 * 60 * 60 * 1000;
        const mLeftPct = ((mStartMs - minDate.getTime()) / totalDuration) * 100;
        const mWidthPct = ((Math.min(mEndMs, maxDate.getTime()) - mStartMs) / totalDuration) * 100;
        mondays.push({
          date: mDate,
          dayNumber: mDate.getDate(),
          leftPct: mLeftPct,
          widthPct: mWidthPct,
        });
        d.setDate(d.getDate() + 7);
      }

      cols.push({
        date: new Date(curr),
        monthName: format(curr, 'MMMM', { locale: es }),
        year: curr.getFullYear(),
        leftPct,
        widthPct,
        mondays,
      });

      curr = nextMonth;
    }
    return cols;
  }, [minDate, maxDate, totalDuration]);

  // Años agrupados para el Tier 1 de la cabecera
  const yearColumns = useMemo(() => {
    const map = new Map<number, { year: number; minMs: number; maxMs: number }>();
    monthColumns.forEach(m => {
      const yr = m.year;
      const mStart = m.date.getTime();
      const mEnd = new Date(m.date.getFullYear(), m.date.getMonth() + 1, 0, 23, 59, 59).getTime();
      if (!map.has(yr)) {
        map.set(yr, { year: yr, minMs: mStart, maxMs: mEnd });
      } else {
        const cur = map.get(yr)!;
        cur.maxMs = Math.max(cur.maxMs, mEnd);
      }
    });

    return Array.from(map.values()).map(y => {
      const leftPct = ((Math.max(minDate.getTime(), y.minMs) - minDate.getTime()) / totalDuration) * 100;
      const rightPct = ((Math.min(maxDate.getTime(), y.maxMs) - minDate.getTime()) / totalDuration) * 100;
      return {
        year: y.year,
        leftPct,
        widthPct: Math.max(0, rightPct - leftPct),
      };
    });
  }, [monthColumns, minDate, maxDate, totalDuration]);

  // Lista plana de todos los lunes para la cuadrícula vertical global
  const allMondays = useMemo(() => {
    const list: TimelineMondayTick[] = [];
    monthColumns.forEach(m => {
      m.mondays.forEach(tick => list.push(tick));
    });
    return list;
  }, [monthColumns]);

  // Ancho mínimo del track para que cada mes y día respire con holgura (mínimo 135px por mes)
  const trackMinWidth = useMemo(() => {
    return Math.max(850, monthColumns.length * 135);
  }, [monthColumns.length]);

  const totalTableWidth = 530 + trackMinWidth;

  // Centrar horizontalmente el diagrama en la línea de "HOY" al iniciar y al filtrar
  useEffect(() => {
    if (!isReady || sortedRows.length === 0) return;
    const frameId = requestAnimationFrame(() => {
      const container = scrollContainerRef.current;
      if (!container) return;
      const stickyWidth = 530;
      const trackWidth = Math.max(trackMinWidth, container.scrollWidth - stickyWidth);
      const todayX = stickyWidth + (todayPct / 100) * trackWidth;
      const visibleTrackWidth = Math.max(0, container.clientWidth - stickyWidth);
      const visibleCenter = stickyWidth + visibleTrackWidth / 2;
      const targetScroll = todayX - visibleCenter;
      const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
      container.scrollLeft = Math.max(0, Math.min(maxScroll, targetScroll));
    });
    return () => cancelAnimationFrame(frameId);
  }, [isReady, filteredRows, todayPct, trackMinWidth, sortedRows.length]);

  if (!isReady) {
    return (
      <div
        style={{
          marginTop: 24,
          background: '#ffffff',
          border: '1px solid #DCE6EE',
          borderRadius: 14,
          padding: '36px 20px',
          textAlign: 'center',
          color: '#7893A8',
          boxShadow: '0 4px 16px rgba(15, 23, 42, 0.04)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
        }}
      >
        <Calendar size={28} style={{ color: '#FC6246', opacity: 0.7 }} />
        <span style={{ fontSize: 13, fontWeight: 700, color: '#0B4670' }}>
          Cargando cronograma interactivo...
        </span>
        <span style={{ fontSize: 11, color: '#7893A8' }}>
          Preparando visualización por Columna AM y línea de HOY
        </span>
      </div>
    );
  }

  return (
    <div
      id="cronograma-timeline-section"
      style={{
        marginTop: 24,
        background: '#ffffff',
        border: '1px solid #DCE6EE',
        borderRadius: 14,
        overflow: 'hidden',
        boxShadow: '0 4px 16px rgba(15, 23, 42, 0.04)',
      }}
    >
      {/* Encabezado de la Sección Timeline */}
      <div
        style={{
          padding: '14px 20px',
          background: 'linear-gradient(135deg, #F3F7FA 0%, #F3F7FA 100%)',
          borderBottom: '1px solid #DCE6EE',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background: 'linear-gradient(135deg, #E6F3F7 0%, #E6F3F7 100%)',
              border: '1px solid #C2D4E2',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#FC6246',
            }}
          >
            <Calendar size={18} />
          </div>
          <div>
            <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: '#0B4670' }}>
              Cronograma de Iniciativas por Columna AM (Requerimientos / Proyectos / Vacíos)
            </h4>
            <p style={{ margin: '2px 0 0 0', fontSize: 11, color: '#7893A8' }}>
              Agrupadas por tipo en columna AM con orientación hacia la fecha de HOY
            </p>
          </div>
        </div>

        {/* Badges dinámicos de Grupos de Columna AM y HOY */}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, fontSize: 11 }}>
          {groupCountsAll.slice(0, 6).map(([grpName, count], idx) => {
            const cfg = getGrupoAMConfig(grpName, idx);
            return (
              <span
                key={grpName}
                style={{
                  padding: '3px 8px',
                  borderRadius: 16,
                  background: cfg.headerBg,
                  color: cfg.headerText,
                  fontWeight: 600,
                  border: `1px solid ${cfg.headerBorder}`,
                }}
                title={grpName === 'Sin Clasificar' ? 'Iniciativas con celda vacía en la columna AM (pendientes de regularizar)' : `Iniciativas en "${grpName}"`}
              >
                {grpName === 'Sin Clasificar' ? '⚠️ Sin Clasificar' : grpName}: {count}
              </span>
            );
          })}
          {groupCountsAll.length > 6 && (
            <span style={{ fontSize: 10, color: '#7893A8', fontStyle: 'italic' }}>
              +{groupCountsAll.length - 6} más...
            </span>
          )}
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '3px 8px',
              borderRadius: 16,
              background: '#FFF1EE',
              color: '#C93B22',
              fontWeight: 700,
              border: '1px solid #FCA897',
            }}
          >
            <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: '#FC6246' }} />
            HOY: {format(today, 'dd/MM/yyyy')}
          </span>
        </div>
      </div>

      {/* Banner de Filtro Dinámico por Fase(s) (sincronizado con Dashboard Estadístico) */}
      {effectivePhases.length > 0 && (
        <div
          style={{
            padding: '9px 20px',
            background: 'linear-gradient(90deg, #E6F3F7 0%, #E5F8F7 100%)',
            borderBottom: '1px solid #C2D4E2',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                fontSize: 10,
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                padding: '3px 8px',
                borderRadius: 4,
                background: '#07698E',
                color: '#ffffff',
              }}
            >
              Filtro Activo
            </span>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#0B4670' }}>
              Mostrando iniciativas de:{' '}
              <strong style={{ color: '#FC6246' }}>
                {effectivePhases.map(p => {
                  if (p === 1) return 'Fase 1 (Estimación y Aprobación)';
                  if (p === 2) return 'Fase 2 (Planificación y Presupuesto)';
                  if (p === 3) return 'Fase 3 (Planificadas e Implementadas)';
                  return 'Con Observaciones (Registro Incompleto y Eliminadas)';
                }).join(' + ')}
              </strong>
            </span>
            <span style={{ fontSize: 11, color: '#7893A8' }}>
              ({filteredRows.length} iniciativas en el cronograma)
            </span>
          </div>

          {onClearPhaseFilter && (
            <button
              onClick={onClearPhaseFilter}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '4px 11px',
                borderRadius: 6,
                background: '#ffffff',
                border: '1px solid #C2D4E2',
                color: '#334155',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
                boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
                transition: 'all 0.15s ease',
              }}
              onMouseEnter={e => {
                (e.currentTarget as HTMLElement).style.borderColor = '#7893A8';
                (e.currentTarget as HTMLElement).style.color = '#0B4670';
              }}
              onMouseLeave={e => {
                (e.currentTarget as HTMLElement).style.borderColor = '#C2D4E2';
                (e.currentTarget as HTMLElement).style.color = '#334155';
              }}
            >
              <X size={12} />
              <span>Ver todas las fases</span>
            </button>
          )}
        </div>
      )}

      {/* Barra de Filtros y Controles del Timeline */}
      <div
        style={{
          padding: '10px 20px',
          background: '#ffffff',
          borderBottom: '1px solid #F3F7FA',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, flex: 1 }}>
          {/* Buscador */}
          <div
            style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              minWidth: 180,
              maxWidth: 240,
              flex: 1,
            }}
          >
            <Search
              size={13}
              style={{ position: 'absolute', left: 10, color: '#7893A8', pointerEvents: 'none' }}
            />
            <input
              type="text"
              placeholder="Buscar por ID, título..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              style={{
                width: '100%',
                padding: '5px 26px 5px 28px',
                fontSize: 11,
                border: '1px solid #C2D4E2',
                borderRadius: 8,
                outline: 'none',
                backgroundColor: '#F3F7FA',
              }}
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                style={{
                  position: 'absolute',
                  right: 8,
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: '#7893A8',
                  padding: 2,
                  display: 'flex',
                }}
              >
                <X size={12} />
              </button>
            )}
          </div>

          {/* Filtro por Columna AM dinámico (multiselección) */}
          <TimelineAMMultiSelect
            options={groupCountsAll}
            selected={filterAM}
            onChange={setFilterAM}
            totalCount={allRows.length}
          />

          {/* Selector de Tipo de iniciativa */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: '#7893A8' }}>Tipo de iniciativa:</span>
            <select
              value={tipoIniciativaFilter}
              onChange={e => setTipoIniciativaFilter(e.target.value)}
              style={{
                padding: '4px 8px',
                fontSize: 11,
                borderRadius: 8,
                border: tipoIniciativaFilter !== 'ALL' ? '1px solid #FC6246' : '1px solid #C2D4E2',
                backgroundColor: tipoIniciativaFilter !== 'ALL' ? '#E6F3F7' : '#ffffff',
                color: tipoIniciativaFilter !== 'ALL' ? '#0B4670' : '#0B4670',
                fontWeight: tipoIniciativaFilter !== 'ALL' ? 600 : 400,
                cursor: 'pointer',
              }}
            >
              <option value="ALL">Todos</option>
              {tipoIniciativaOptions.map(opt => (
                <option key={opt} value={opt}>
                  {opt === '__EMPTY__' ? 'Sin especificar' : opt}
                </option>
              ))}
            </select>
          </div>

          {/* Selector de Proyecto SPO */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: '#7893A8' }}>SPO:</span>
            <select
              value={spoFilter}
              onChange={e => setSpoFilter(e.target.value as 'ALL' | 'SI' | 'NO')}
              style={{
                padding: '4px 8px',
                fontSize: 11,
                borderRadius: 8,
                border: spoFilter !== 'ALL' ? '1px solid #FC6246' : '1px solid #C2D4E2',
                backgroundColor: spoFilter !== 'ALL' ? '#E6F3F7' : '#ffffff',
                color: spoFilter !== 'ALL' ? '#0B4670' : '#0B4670',
                fontWeight: spoFilter !== 'ALL' ? 600 : 400,
                cursor: 'pointer',
              }}
            >
              <option value="ALL">Todos</option>
              <option value="SI">Sí</option>
              <option value="NO">No</option>
            </select>
          </div>

          {/* Selector de Requiere Presupuesto */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: '#7893A8' }}>Requiere presupuesto:</span>
            <select
              value={budgetFilter}
              onChange={e => setBudgetFilter(e.target.value as 'ALL' | 'SI' | 'NO')}
              style={{
                padding: '4px 8px',
                fontSize: 11,
                borderRadius: 8,
                border: budgetFilter !== 'ALL' ? '1px solid #FC6246' : '1px solid #C2D4E2',
                backgroundColor: budgetFilter !== 'ALL' ? '#FFF1EE' : '#ffffff',
                color: '#0B4670',
                fontWeight: budgetFilter !== 'ALL' ? 600 : 400,
                cursor: 'pointer',
              }}
            >
              <option value="ALL">Todos</option>
              <option value="SI">Sí (con estimación S/ o $)</option>
              <option value="NO">No (sin estimación)</option>
            </select>
          </div>

          {/* Selector de Dirección del área solicitante */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: '#7893A8' }}>Dirección solicitante:</span>
            <select
              value={direccionFilter}
              onChange={e => setDireccionFilter(e.target.value)}
              style={{
                padding: '4px 8px',
                fontSize: 11,
                borderRadius: 8,
                border: direccionFilter !== 'ALL' ? '1px solid #FC6246' : '1px solid #C2D4E2',
                backgroundColor: direccionFilter !== 'ALL' ? '#FFF1EE' : '#ffffff',
                color: '#0B4670',
                fontWeight: direccionFilter !== 'ALL' ? 600 : 400,
                maxWidth: 210,
                cursor: 'pointer',
              }}
            >
              <option value="ALL">Todas</option>
              {direccionOptions.map(opt => (
                <option key={opt} value={opt}>
                  {opt === '__EMPTY__' ? '(Sin asignar)' : opt}
                </option>
              ))}
            </select>
          </div>

          {/* Toggle Solo con fechas */}
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 11,
              color: '#3B5B75',
              cursor: 'pointer',
              userSelect: 'none',
            }}
          >
            <input
              type="checkbox"
              checked={onlyWithDates}
              onChange={e => setOnlyWithDates(e.target.checked)}
              style={{ cursor: 'pointer', accentColor: '#FC6246' }}
            />
            Solo con fechas
          </label>
        </div>
      </div>

      {/* Área del Timeline Gantt */}
      {sortedRows.length === 0 ? (
        <div style={{ padding: '48px 20px', textAlign: 'center', color: '#7893A8' }}>
          <Calendar size={32} style={{ margin: '0 auto 10px', opacity: 0.4 }} />
          <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: '#3B5B75' }}>
            No se encontraron iniciativas con los filtros seleccionados
          </p>
          <p style={{ margin: '4px 0 0 0', fontSize: 11, color: '#7893A8' }}>
            Prueba ajustando el filtro de Clasificación de la iniciativa, Tipo de iniciativa, SPO, término de búsqueda, VP o desmarcando "Solo con fechas".
          </p>
        </div>
      ) : (
        <div
          ref={scrollContainerRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          style={{
            overflowX: 'auto',
            overflowY: 'visible',
            position: 'relative',
            cursor: isDragging ? 'grabbing' : 'grab',
            userSelect: isDragging ? 'none' : 'auto',
          }}
        >
          <div style={{ minWidth: totalTableWidth, width: totalTableWidth, display: 'flex', flexDirection: 'column' }}>
            {/* Header del Gantt: Columnas a la izquierda (530px sticky) | Años, Meses, Días y HOY a la derecha */}
            <div
              style={{
                display: 'flex',
                background: '#ffffff',
                borderBottom: '2px solid #C2D4E2',
                position: 'sticky',
                top: 0,
                zIndex: 35,
              }}
            >
              {/* Columnas Izquierdas Header (530px en total: 360px + 85px + 85px) */}
              <div
                style={{
                  width: 530,
                  minWidth: 530,
                  maxWidth: 530,
                  height: 74,
                  display: 'flex',
                  alignItems: 'stretch',
                  borderRight: '1px solid #C2D4E2',
                  boxSizing: 'border-box',
                  background: '#F3F7FA',
                  position: 'sticky',
                  left: 0,
                  zIndex: 40,
                  boxShadow: '2px 0 5px rgba(0,0,0,0.03)',
                }}
              >
                <div
                  style={{
                    width: 360,
                    minWidth: 360,
                    maxWidth: 360,
                    padding: '0 12px',
                    fontWeight: 700,
                    fontSize: 11,
                    color: '#334155',
                    borderRight: '1px solid #DCE6EE',
                    boxSizing: 'border-box',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <span>Iniciativa (Nombre completo)</span>
                  <span style={{ fontSize: 10, color: '#7893A8', fontWeight: 500 }}>
                    ({sortedRows.length} en total)
                  </span>
                </div>
                <div
                  style={{
                    width: 85,
                    minWidth: 85,
                    maxWidth: 85,
                    padding: '0 4px',
                    fontWeight: 700,
                    fontSize: 11,
                    color: '#334155',
                    textAlign: 'center',
                    borderRight: '1px solid #DCE6EE',
                    boxSizing: 'border-box',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  F. Inicio
                </div>
                <div
                  style={{
                    width: 85,
                    minWidth: 85,
                    maxWidth: 85,
                    padding: '0 4px',
                    fontWeight: 700,
                    fontSize: 11,
                    color: '#334155',
                    textAlign: 'center',
                    boxSizing: 'border-box',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  F. Fin
                </div>
              </div>

              {/* Pista Temporal Header (3 Tiers: Años, Meses, Días) */}
              <div
                style={{
                  width: trackMinWidth,
                  minWidth: trackMinWidth,
                  flex: 1,
                  position: 'relative',
                  height: 74,
                  display: 'flex',
                  flexDirection: 'column',
                  boxSizing: 'border-box',
                  overflow: 'hidden',
                }}
              >
                {/* Tier 1: Años (24px) */}
                <div style={{ position: 'relative', height: 24, width: '100%', background: '#0B4670', borderBottom: '1px solid #0B4670' }}>
                  {yearColumns.map((y, idx) => {
                    const isUpcoming = y.year > today.getFullYear();
                    return (
                      <div
                        key={idx}
                        style={{
                          position: 'absolute',
                          left: `${y.leftPct}%`,
                          width: `${y.widthPct}%`,
                          height: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 800,
                          fontSize: 11,
                          letterSpacing: '0.05em',
                          color: '#ffffff',
                          backgroundColor: isUpcoming ? '#009994' : '#0B4670',
                          borderRight: '1px solid #334155',
                          boxSizing: 'border-box',
                        }}
                      >
                        {y.year}
                      </div>
                    );
                  })}
                </div>

                {/* Tier 2: Meses (28px) */}
                <div style={{ position: 'relative', height: 28, width: '100%', background: '#0B4670', borderBottom: '1px solid #334155' }}>
                  {monthColumns.map((col, idx) => (
                    <div
                      key={idx}
                      style={{
                        position: 'absolute',
                        left: `${col.leftPct}%`,
                        width: `${col.widthPct}%`,
                        height: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 11,
                        fontWeight: 700,
                        color: '#F3F7FA',
                        textTransform: 'capitalize',
                        borderRight: '1px solid #334155',
                        boxSizing: 'border-box',
                        letterSpacing: '0.02em',
                      }}
                    >
                      {col.monthName}
                    </div>
                  ))}
                </div>

                {/* Tier 3: Días (Lunes / Hitos semanales) (22px) */}
                <div style={{ position: 'relative', height: 22, width: '100%', background: '#F3F7FA', borderBottom: '1px solid #C2D4E2' }}>
                  {allMondays.map((m, idx) => (
                    <div
                      key={idx}
                      style={{
                        position: 'absolute',
                        left: `${m.leftPct}%`,
                        width: `${m.widthPct}%`,
                        height: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 9.5,
                        fontWeight: 600,
                        color: '#7893A8',
                        borderRight: '1px solid #DCE6EE',
                        boxSizing: 'border-box',
                      }}
                    >
                      {m.dayNumber}
                    </div>
                  ))}
                </div>

                {/* Línea vertical de HOY en la cabecera (Alto Contraste) */}
                <div
                  style={{
                    position: 'absolute',
                    left: `${todayPct}%`,
                    top: 24,
                    bottom: 0,
                    width: 0,
                    borderLeft: '2.5px dashed #FC6246',
                    boxShadow: '0 0 6px rgba(220, 38, 38, 0.8)',
                    zIndex: 38,
                    pointerEvents: 'none',
                  }}
                />

                {/* Badge de HOY flotante en la cabecera */}
                <div
                  style={{
                    position: 'absolute',
                    left: `${todayPct}%`,
                    top: 2,
                    transform: 'translateX(-50%)',
                    zIndex: 50,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '3px 10px',
                    borderRadius: 14,
                    backgroundColor: '#FC6246',
                    color: '#ffffff',
                    fontSize: 9.5,
                    fontWeight: 800,
                    boxShadow: '0 2px 8px rgba(220, 38, 38, 0.6), 0 0 0 2px #ffffff',
                    whiteSpace: 'nowrap',
                    pointerEvents: 'none',
                  }}
                >
                  <span style={{ fontSize: 10 }}>📍</span>
                  <span>HOY</span>
                  <span style={{ fontWeight: 600, opacity: 0.95 }}>
                    ({format(today, 'dd/MM/yy')})
                  </span>
                </div>
              </div>
            </div>

            {/* GRUPOS POR COLUMNA AM */}
            <div style={{ position: 'relative', width: totalTableWidth, minWidth: totalTableWidth }}>
              {/* CUADRÍCULA GLOBAL DE MESES Y LUNES DE FONDO */}
              <div
                style={{
                  position: 'absolute',
                  left: 530,
                  width: trackMinWidth,
                  top: 0,
                  bottom: 0,
                  pointerEvents: 'none',
                  zIndex: 0,
                }}
              >
                {/* Líneas de lunes */}
                {allMondays.map((m, idx) => (
                  <div
                    key={`m-${idx}`}
                    style={{
                      position: 'absolute',
                      left: `${m.leftPct}%`,
                      width: 1,
                      top: 0,
                      bottom: 0,
                      borderRight: '1px dashed #F3F7FA',
                      boxSizing: 'border-box',
                    }}
                  />
                ))}

                {/* Líneas divisorias de meses */}
                {monthColumns.map((col, idx) => (
                  <div
                    key={`col-${idx}`}
                    style={{
                      position: 'absolute',
                      left: `${col.leftPct}%`,
                      width: `${col.widthPct}%`,
                      top: 0,
                      bottom: 0,
                      borderRight: '1px solid #DCE6EE',
                      boxSizing: 'border-box',
                    }}
                  />
                ))}
              </div>

              {/* LÍNEA VERTICAL DE HOY GLOBAL SUPERPUESTA A TODAS LAS FILAS (ALTO CONTRASTE) */}
              <div
                style={{
                  position: 'absolute',
                  left: 530,
                  width: trackMinWidth,
                  top: 0,
                  bottom: 0,
                  pointerEvents: 'none',
                  zIndex: 25,
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    left: `${todayPct}%`,
                    top: 0,
                    bottom: 0,
                    width: 0,
                    borderLeft: '2.5px dashed #FC6246',
                    boxShadow: '0 0 6px rgba(220, 38, 38, 0.8), 0 0 12px rgba(239, 68, 68, 0.4)',
                    pointerEvents: 'none',
                  }}
                />
              </div>

              {groupedData.map(grp => {
                const isCollapsed = Boolean(collapsedGroups[grp.key]);

                return (
                  <div key={grp.key} style={{ borderBottom: '1px solid #DCE6EE', position: 'relative', zIndex: 1 }}>
                    {/* ENCABEZADO DE GRUPO (ACCORDION) */}
                    <div
                      onClick={() => {
                        if (dragInfoRef.current.hasMoved) return;
                        toggleGroup(grp.key);
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '7px 14px',
                        background: grp.headerBg,
                        borderBottom: isCollapsed ? 'none' : '1px solid ' + grp.headerBorder,
                        cursor: 'pointer',
                        userSelect: 'none',
                        transition: 'background-color 0.15s ease',
                      }}
                      onMouseEnter={e => {
                        (e.currentTarget as HTMLElement).style.filter = 'brightness(0.97)';
                      }}
                      onMouseLeave={e => {
                        (e.currentTarget as HTMLElement).style.filter = 'none';
                      }}
                    >
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 8,
                          position: 'sticky',
                          left: 14,
                          zIndex: 15,
                          background: grp.headerBg,
                          padding: '2px 8px',
                          borderRadius: 6,
                        }}
                      >
                        {isCollapsed ? (
                          <ChevronRight size={14} style={{ color: grp.headerText }} />
                        ) : (
                          <ChevronDown size={14} style={{ color: grp.headerText }} />
                        )}
                        <span style={{ fontSize: 12, fontWeight: 700, color: grp.headerText }}>
                          {grp.title} · {grp.rows.length} iniciativas
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {grp.key === 'Sin Clasificar' && grp.rows.length > 0 && (
                          <span style={{ fontSize: 10, color: '#b45309', fontWeight: 600 }}>
                            (Registros con columna AM pendiente de regularizar)
                          </span>
                        )}
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: 12,
                            background: grp.badgeBg,
                            color: grp.badgeText,
                            border: `1px solid ${grp.headerBorder}`,
                          }}
                        >
                          {grp.tag} ({grp.rows.length})
                        </span>
                      </div>
                    </div>

                    {/* FILAS DE INICIATIVAS DEL GRUPO */}
                    {!isCollapsed && (
                      grp.rows.length === 0 ? (
                        <div
                          style={{
                            padding: '10px 16px',
                            color: '#7893A8',
                            fontSize: 11,
                            fontStyle: 'italic',
                            background: '#fafafa',
                          }}
                        >
                          No hay iniciativas en este grupo con los filtros seleccionados.
                        </div>
                      ) : (
                        (() => {
                          const isSearchActive = Boolean(searchTerm.trim());
                          const limit = showAllRows || isSearchActive
                            ? grp.rows.length
                            : (displayLimits[grp.key] || DEFAULT_TIMELINE_PAGE_SIZE);
                          const visibleRows = grp.rows.slice(0, limit);
                          const hasMore = grp.rows.length > limit;

                          // Agrupar las filas visibles por estado (etapa_actual) siguiendo el orden del pipeline
                          const stageOrder = [...ETAPAS_CONFIG, ...ETAPAS_PLANIFICADAS_CONFIG];
                          const byStage = new Map<string, typeof visibleRows>();
                          visibleRows.forEach(r => {
                            const st = r.iniciativa.etapa_actual;
                            if (!byStage.has(st)) byStage.set(st, []);
                            byStage.get(st)!.push(r);
                          });
                          const stageSubgroups: Array<{
                            etapaId: string;
                            label: string;
                            color: string;
                            bgColor: string;
                            textColor: string;
                            rows: typeof visibleRows;
                          }> = [];
                          stageOrder.forEach(cfg => {
                            const list = byStage.get(cfg.id);
                            if (list && list.length > 0) {
                              stageSubgroups.push({
                                etapaId: cfg.id,
                                label: cfg.label,
                                color: cfg.color,
                                bgColor: cfg.bgColor,
                                textColor: cfg.textColor,
                                rows: list,
                              });
                              byStage.delete(cfg.id);
                            }
                          });
                          byStage.forEach((list, etapaId) => {
                            stageSubgroups.push({
                              etapaId,
                              label: getEtapaHumanLabel(etapaId as EtapaPipeline),
                              color: '#7893A8',
                              bgColor: '#F3F7FA',
                              textColor: '#3B5B75',
                              rows: list,
                            });
                          });

                          return (
                            <>
                              {stageSubgroups.map(sub => {
                                const subKey = `${grp.key}::${sub.etapaId}`;
                                const isSubCollapsed = Boolean(collapsedSubgroups[subKey]);

                                return (
                                  <React.Fragment key={subKey}>
                                    {/* SUBSECCIÓN POR ESTADO */}
                                    <div
                                      onClick={() => {
                                        if (dragInfoRef.current.hasMoved) return;
                                        toggleSubgroup(subKey);
                                      }}
                                      style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        padding: '5px 14px 5px 28px',
                                        background: `${sub.color}14`,
                                        borderBottom: `1px solid ${sub.color}30`,
                                        cursor: 'pointer',
                                        userSelect: 'none',
                                        transition: 'filter 0.15s ease',
                                      }}
                                      onMouseEnter={e => {
                                        (e.currentTarget as HTMLElement).style.filter = 'brightness(0.97)';
                                      }}
                                      onMouseLeave={e => {
                                        (e.currentTarget as HTMLElement).style.filter = 'none';
                                      }}
                                    >
                                      <div
                                        style={{
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: 7,
                                          position: 'sticky',
                                          left: 28,
                                          zIndex: 14,
                                          padding: '1px 6px',
                                          borderRadius: 6,
                                        }}
                                      >
                                        {isSubCollapsed ? (
                                          <ChevronRight size={13} style={{ color: sub.textColor }} />
                                        ) : (
                                          <ChevronDown size={13} style={{ color: sub.textColor }} />
                                        )}
                                        <span
                                          style={{
                                            width: 7,
                                            height: 7,
                                            borderRadius: '50%',
                                            background: sub.color,
                                            flexShrink: 0,
                                          }}
                                        />
                                        <span style={{ fontSize: 11.5, fontWeight: 700, color: sub.textColor }}>
                                          {sub.label} · {sub.rows.length} {sub.rows.length === 1 ? 'iniciativa' : 'iniciativas'}
                                        </span>
                                      </div>

                                      <span
                                        style={{
                                          fontSize: 10,
                                          fontWeight: 700,
                                          padding: '1px 8px',
                                          borderRadius: 12,
                                          background: sub.bgColor,
                                          color: sub.textColor,
                                          border: `1px solid ${sub.color}40`,
                                        }}
                                      >
                                        {sub.label} ({sub.rows.length})
                                      </span>
                                    </div>

                                    {!isSubCollapsed && sub.rows.map((row, rowIdx) => {
                                const etapaCfg =
                                  ETAPAS_MAP.get(row.iniciativa.etapa_actual) ||
                                  ETAPAS_PLANIFICADAS_MAP.get(row.iniciativa.etapa_actual);

                                return (
                                  <div
                                    key={row.iniciativa.id}
                                    style={{
                                      display: 'flex',
                                      minHeight: 34,
                                      background: rowIdx % 2 === 0 ? 'rgba(255,255,255,0.85)' : 'rgba(252,252,253,0.85)',
                                      borderBottom: '1px solid #F3F7FA',
                                      transition: 'background-color 0.15s ease',
                                    }}
                                    onMouseEnter={e => {
                                      (e.currentTarget as HTMLElement).style.backgroundColor = '#F3F7FA';
                                    }}
                                    onMouseLeave={e => {
                                      (e.currentTarget as HTMLElement).style.backgroundColor =
                                        rowIdx % 2 === 0 ? 'rgba(255,255,255,0.85)' : 'rgba(252,252,253,0.85)';
                                    }}
                                  >
                                    {/* Bloque Sticky Izquierdo: Columnas 1, 2 y 3 (530px) */}
                                    <div
                                      style={{
                                        width: 530,
                                        minWidth: 530,
                                        maxWidth: 530,
                                        display: 'flex',
                                        alignItems: 'stretch',
                                        position: 'sticky',
                                        left: 0,
                                        zIndex: 10,
                                        backgroundColor: rowIdx % 2 === 0 ? '#ffffff' : '#fcfcfd',
                                        borderRight: '1px solid #C2D4E2',
                                        boxShadow: '2px 0 5px rgba(0,0,0,0.03)',
                                      }}
                                    >
                                      {/* Columna 1: ID · Título (360px) - Nombre Completo */}
                                      <div
                                        style={{
                                          width: 360,
                                          minWidth: 360,
                                          maxWidth: 360,
                                          padding: '6px 12px',
                                          borderRight: '1px solid #F3F7FA',
                                          display: 'flex',
                                          alignItems: 'flex-start',
                                          gap: 6,
                                          boxSizing: 'border-box',
                                        }}
                                      >
                                        <span
                                          onClick={() => {
                                            if (dragInfoRef.current.hasMoved) return;
                                            onOpenDetailModal && onOpenDetailModal(row.iniciativa);
                                          }}
                                          title={`Ver detalle de #${row.iniciativa.id}`}
                                          style={{
                                            fontSize: 10.5,
                                            fontWeight: 700,
                                            color: '#FC6246',
                                            cursor: 'pointer',
                                            flexShrink: 0,
                                            paddingTop: 1.5,
                                          }}
                                        >
                                          {row.iniciativa.id} ·
                                        </span>

                                        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                                          <span
                                            onClick={() => {
                                              if (dragInfoRef.current.hasMoved) return;
                                              onOpenDetailModal && onOpenDetailModal(row.iniciativa);
                                            }}
                                            title={`${row.iniciativa.titulo}\nVP: ${row.iniciativa.vp_solicitante || '—'}\nEtapa: ${getEtapaHumanLabel(row.iniciativa.etapa_actual)}\nColumna AM: ${row.iniciativa.proyecto_o_req || '(Vacío)'}`}
                                            style={{
                                              fontSize: 11,
                                              fontWeight: 600,
                                              color: '#0B4670',
                                              cursor: 'pointer',
                                              whiteSpace: 'normal',
                                              wordBreak: 'break-word',
                                              lineHeight: 1.35,
                                            }}
                                          >
                                            {row.iniciativa.titulo}
                                          </span>

                                          {/* Badge para iniciativas eliminadas: Muestra fecha de eliminación y motivo */}
                                          {(row.iniciativa.etapa_actual === 'eliminadas' || row.iniciativa.etapa_actual === 'eliminada') && (
                                            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4, marginTop: 2 }}>
                                              <span
                                                style={{
                                                  fontSize: 9.5,
                                                  fontWeight: 700,
                                                  padding: '1px 6px',
                                                  borderRadius: 4,
                                                  background: '#FFEAE6',
                                                  color: '#991b1b',
                                                  border: '1px solid #fca5a5',
                                                  display: 'inline-flex',
                                                  alignItems: 'center',
                                                  gap: 3,
                                                }}
                                                title={row.iniciativa.motivo_eliminacion || undefined}
                                              >
                                                ✕ Eliminada: {row.iniciativa.fecha_eliminacion ? fmtDateShort(row.iniciativa.fecha_eliminacion) : 'Sin fecha'}
                                              </span>
                                            </div>
                                          )}
                                        </div>

                                        {row.iniciativa.institucion && (
                                          <span
                                            title={`Institución: ${row.iniciativa.institucion}`}
                                            style={{
                                              flexShrink: 0,
                                              alignSelf: 'center',
                                              fontSize: 9.5,
                                              fontWeight: 700,
                                              padding: '2px 6px',
                                              borderRadius: 5,
                                              backgroundColor: '#F3F7FA',
                                              color: '#3B5B75',
                                              border: '1px solid #DCE6EE',
                                              whiteSpace: 'nowrap',
                                              maxWidth: 72,
                                              overflow: 'hidden',
                                              textOverflow: 'ellipsis',
                                            }}
                                          >
                                            {row.iniciativa.institucion}
                                          </span>
                                        )}
                                      </div>

                                      {/* Columna 2: F. Inicio (85px) */}
                                      <div
                                        style={{
                                          width: 85,
                                          minWidth: 85,
                                          maxWidth: 85,
                                          padding: '6px 4px',
                                          borderRight: '1px solid #F3F7FA',
                                          display: 'flex',
                                          alignItems: 'center',
                                          justifyContent: 'center',
                                          fontSize: 11,
                                          fontWeight: 600,
                                          color: '#334155',
                                          fontVariantNumeric: 'tabular-nums',
                                          boxSizing: 'border-box',
                                        }}
                                      >
                                        {fmtDateShort(row.startDate)}
                                      </div>

                                      {/* Columna 3: F. Fin (85px) */}
                                      <div
                                        style={{
                                          width: 85,
                                          minWidth: 85,
                                          maxWidth: 85,
                                          padding: '6px 4px',
                                          display: 'flex',
                                          alignItems: 'center',
                                          justifyContent: 'center',
                                          fontSize: 11,
                                          fontWeight: 600,
                                          color: '#334155',
                                          fontVariantNumeric: 'tabular-nums',
                                          boxSizing: 'border-box',
                                        }}
                                      >
                                        {fmtDateShort(row.endDate)}
                                      </div>
                                    </div>

                                    {/* Columna 4: Pista Temporal (Gantt Track) */}
                                    <div
                                      style={{
                                        width: trackMinWidth,
                                        minWidth: trackMinWidth,
                                        flex: 1,
                                        position: 'relative',
                                        boxSizing: 'border-box',
                                        minHeight: 34,
                                      }}
                                    >
                                      {/* Si no tiene fechas */}
                                      {!row.hasDates ? (
                                        <div
                                          style={{
                                            position: 'absolute',
                                            top: '50%',
                                            transform: 'translateY(-50%)',
                                            left: 16,
                                            color: '#7893A8',
                                            fontSize: 10,
                                            fontStyle: 'italic',
                                          }}
                                        >
                                          Sin fechas registradas
                                        </div>
                                      ) : (
                                        /* Segmentos de Tiempo con ID impreso FUERA de la barra, al lado izquierdo */
                                        row.segments.map((seg, sIdx) => {
                                          const isElimSeg = seg.stageKey === 'eliminada';
                                          const leftPct = Math.max(
                                            0,
                                            ((seg.start.getTime() - minDate.getTime()) / totalDuration) * 100
                                          );
                                          const rightPct = Math.min(
                                            100,
                                            ((seg.end.getTime() - minDate.getTime()) / totalDuration) * 100
                                          );
                                          const rawWidthPct = Math.max(0, rightPct - leftPct);
                                          const widthPct = seg.isSingleDay
                                            ? Math.max(1.0, rawWidthPct)
                                            : Math.max(1.5, rawWidthPct);

                                          return (
                                            <div
                                              key={seg.id}
                                              style={{
                                                position: 'absolute',
                                                left: `${leftPct}%`,
                                                width: `${widthPct}%`,
                                                top: '50%',
                                                transform: 'translateY(-50%)',
                                                height: 18,
                                                borderRadius: 4,
                                                background: seg.gradient || grp.barGradient,
                                                border: `1px solid ${seg.borderColor || grp.barBorder}`,
                                                boxShadow: isElimSeg ? '0 1px 3px rgba(239, 68, 68, 0.45)' : '0 1px 2px rgba(0,0,0,0.12)',
                                                cursor: 'pointer',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                padding: '0 4px',
                                                boxSizing: 'border-box',
                                                zIndex: isElimSeg ? 9 : seg.isSingleDay ? 8 : 4 + sIdx,
                                                transition: 'transform 0.1s ease, filter 0.1s ease, z-index 0.1s ease',
                                              }}
                                              onMouseEnter={e => {
                                                const target = e.currentTarget as HTMLElement;
                                                target.style.transform = 'translateY(-50%) scaleY(1.2)';
                                                target.style.filter = 'brightness(1.15)';
                                                target.style.zIndex = '30';
                                                const rect = target.getBoundingClientRect();
                                                setTooltipData({
                                                  seg,
                                                  iniciativa: row.iniciativa,
                                                  x: rect.left + rect.width / 2,
                                                  y: rect.top,
                                                });
                                              }}
                                              onMouseLeave={e => {
                                                const target = e.currentTarget as HTMLElement;
                                                target.style.transform = 'translateY(-50%)';
                                                target.style.filter = 'none';
                                                target.style.zIndex = String(isElimSeg ? 9 : seg.isSingleDay ? 8 : 4 + sIdx);
                                                setTooltipData(null);
                                              }}
                                              onClick={() => {
                                                if (dragInfoRef.current.hasMoved) return;
                                                onOpenDetailModal && onOpenDetailModal(row.iniciativa);
                                              }}
                                            >
                                              {/* 3. Número de iniciativa FUERA de la barra, al lado izquierdo (solo en el primer segmento) */}
                                              {sIdx === 0 && (
                                                <div
                                                  style={{
                                                    position: 'absolute',
                                                    right: 'calc(100% + 6px)',
                                                    top: '50%',
                                                    transform: 'translateY(-50%)',
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    gap: 3,
                                                    padding: '1px 5px',
                                                    borderRadius: 10,
                                                    backgroundColor: '#F3F7FA',
                                                    border: '1px solid #C2D4E2',
                                                    fontSize: 10,
                                                    fontWeight: 800,
                                                    color: '#334155',
                                                    whiteSpace: 'nowrap',
                                                    lineHeight: 1.2,
                                                    boxShadow: '0 1px 2px rgba(0,0,0,0.06)',
                                                    pointerEvents: 'none',
                                                    zIndex: 10,
                                                  }}
                                                >
                                                  {isElimSeg && <span style={{ color: '#FC6246' }}>✕</span>}
                                                  {row.iniciativa.id}
                                                </div>
                                              )}

                                              {/* Contenido dentro de la barra: limpio y elegante */}
                                              {isElimSeg && (
                                                <span style={{ fontSize: 9, fontWeight: 800, color: '#ffffff' }}>✕</span>
                                              )}
                                            </div>
                                          );
                                        })
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                                  </React.Fragment>
                                );
                              })}

                              {/* Footer de "Mostrar más" si el grupo tiene más registros */}
                              {hasMore && (
                                <div
                                  style={{
                                    padding: '8px 16px',
                                    background: '#F3F7FA',
                                    borderBottom: '1px solid #DCE6EE',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: 12,
                                  }}
                                >
                                  <span style={{ fontSize: 11, color: '#7893A8' }}>
                                    Mostrando <strong>{visibleRows.length}</strong> de <strong>{grp.rows.length}</strong> {grp.tag.toLowerCase()}s
                                  </span>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                    <button
                                      type="button"
                                      onClick={() => setDisplayLimits(prev => ({
                                        ...prev,
                                        [grp.key]: (prev[grp.key] || DEFAULT_TIMELINE_PAGE_SIZE) + 40,
                                      }))}
                                      style={{
                                        padding: '4px 10px',
                                        fontSize: 11,
                                        fontWeight: 700,
                                        borderRadius: 6,
                                        border: '1px solid #C2D4E2',
                                        background: '#ffffff',
                                        color: '#FC6246',
                                        cursor: 'pointer',
                                      }}
                                    >
                                      Mostrar 40 más
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setDisplayLimits(prev => ({
                                        ...prev,
                                        [grp.key]: grp.rows.length,
                                      }))}
                                      style={{
                                        padding: '4px 10px',
                                        fontSize: 11,
                                        fontWeight: 700,
                                        borderRadius: 6,
                                        border: '1px solid #C2D4E2',
                                        background: '#E6F3F7',
                                        color: '#0B4670',
                                        cursor: 'pointer',
                                      }}
                                    >
                                      Mostrar todas ({grp.rows.length})
                                    </button>
                                  </div>
                                </div>
                              )}
                            </>
                          );
                        })()
                      )
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Footer del Timeline */}
      <div
        style={{
          padding: '10px 20px',
          background: '#F3F7FA',
          borderTop: '1px solid #DCE6EE',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          fontSize: 11,
          color: '#7893A8',
        }}
      >
        <div>
          Total iniciativas visibles: <strong style={{ color: '#0B4670' }}>{sortedRows.length}</strong>
          {groupedData.map(grp => (
            <span key={grp.key}>
              {' • '}
              <span style={{ color: grp.headerText, fontWeight: 600 }}>{grp.title}</span>: <strong>{grp.rows.length}</strong>
            </span>
          ))}
        </div>

        <div style={{ fontSize: 10, color: '#7893A8' }}>
          * Haz clic en los encabezados de grupo para expandir o colapsar. Clic en cualquier iniciativa para ver su detalle completo.
        </div>
      </div>

      {/* Tooltip Flotante */}
      {tooltipData && (
        <div
          style={{
            position: 'fixed',
            left: tooltipData.x,
            top: tooltipData.y - 8,
            transform: 'translate(-50%, -100%)',
            background: '#0B4670',
            color: '#F3F7FA',
            padding: '10px 14px',
            borderRadius: 8,
            fontSize: 11,
            lineHeight: 1.4,
            boxShadow: '0 10px 25px -5px rgba(0,0,0,0.3)',
            zIndex: 99999,
            pointerEvents: 'none',
            maxWidth: 320,
            whiteSpace: 'normal',
          }}
        >
          {/* Cabecera del tooltip */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 2,
                backgroundColor: tooltipData.seg.color,
                display: 'inline-block',
              }}
            />
            <span style={{ fontWeight: 700, color: '#ffffff' }}>
              {tooltipData.seg.stageName}
            </span>
            <span style={{ color: '#7893A8', fontSize: 10 }}>
              (#{tooltipData.iniciativa.id})
            </span>
          </div>

          <div style={{ color: '#C2D4E2', fontWeight: 600, marginBottom: 6, fontSize: 11 }}>
            {tooltipData.iniciativa.titulo}
          </div>

          {/* Fechas */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 10 }}>
            {tooltipData.seg.stageKey === 'eliminada' ? (
              <div style={{ padding: '6px 8px', background: 'rgba(239, 68, 68, 0.25)', border: '1px solid #FC6246', borderRadius: 6, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <div style={{ color: '#fca5a5', fontWeight: 800 }}>
                  ✕ Iniciativa Eliminada el {format(tooltipData.seg.start, 'dd/MM/yyyy')}
                </div>

                {tooltipData.iniciativa.motivo_eliminacion && (
                  <div style={{ color: '#fecdd3', fontStyle: 'italic' }}>
                    Motivo: {tooltipData.iniciativa.motivo_eliminacion}
                  </div>
                )}
              </div>
            ) : (
              <>
                <div>
                  <span style={{ color: '#7893A8' }}>Inicio:</span>{' '}
                  <strong style={{ color: '#ffffff' }}>
                    {format(tooltipData.seg.start, 'dd/MM/yyyy')}
                  </strong>{' '}
                  <span style={{ color: '#7893A8' }}>➔ Fin:</span>{' '}
                  <strong style={{ color: '#ffffff' }}>
                    {format(tooltipData.seg.end, 'dd/MM/yyyy')}
                  </strong>
                </div>

                <div>
                  <span style={{ color: '#7893A8' }}>Duración:</span>{' '}
                  <span style={{ color: '#38bdf8', fontWeight: 600 }}>
                    {Math.max(1, differenceInCalendarDays(tooltipData.seg.end, tooltipData.seg.start) + 1)} días calendario
                  </span>
                </div>

                {/* Relación con HOY */}
                <div style={{ marginTop: 2, paddingTop: 4, borderTop: '1px solid #334155' }}>
                  {tooltipData.seg.end < today ? (
                    <span style={{ color: '#7893A8' }}>
                      ✓ Concluida ({differenceInCalendarDays(today, tooltipData.seg.end)} días atrás vs HOY)
                    </span>
                  ) : tooltipData.seg.start <= today && tooltipData.seg.end >= today ? (
                    <span style={{ color: '#facc15', fontWeight: 700 }}>
                      ⚡ En curso respecto a HOY (quedan {differenceInCalendarDays(tooltipData.seg.end, today)} días)
                    </span>
                  ) : (
                    <span style={{ color: '#60a5fa' }}>
                      ⏳ Futura (inicia en {differenceInCalendarDays(tooltipData.seg.start, today)} días vs HOY)
                    </span>
                  )}
                </div>
              </>
            )}

            {tooltipData.seg.details && (
              <div style={{ color: '#DCE6EE', marginTop: 4, fontStyle: 'italic' }}>
                {tooltipData.seg.details}
              </div>
            )}

            <div style={{ marginTop: 4, paddingTop: 4, borderTop: '1px solid #334155', color: '#7893A8', fontSize: 10 }}>
              <div>Columna AM: <span style={{ color: '#ffffff', fontWeight: 600 }}>{tooltipData.iniciativa.proyecto_o_req || '(Vacío / Por regularizar)'}</span></div>
              <div>VP: <span style={{ color: '#ffffff', fontWeight: 500 }}>{optLabel(tooltipData.iniciativa.vp_solicitante)}</span></div>
              {tooltipData.iniciativa.lider_dominio && (
                <div>Líder: <span style={{ color: '#ffffff', fontWeight: 500 }}>{optLabel(tooltipData.iniciativa.lider_dominio)}</span></div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Helpers para Dashboard Estadístico y Pipeline de 4 Fases
// ---------------------------------------------------------------------------
function getInitiativePhase(etapa: EtapaPipeline | string): 1 | 2 | 3 | 4 {
  const p = getVpPipelinePhase(etapa);
  if (p === 1) return 1;
  if (p === 2) return 2;
  if (p === 3) return 3;
  return 4; // 'observaciones'
}

function getInitiativeActionOwner(i: Iniciativa): 'IT' | 'Negocio' | 'None' {
  const norm = (i.etapa_actual || '').toLowerCase();
  if (
    norm === 'implementadas' ||
    norm === 'implementada' ||
    norm === 'terminado' ||
    norm === 'eliminadas' ||
    norm === 'eliminada'
  ) {
    return 'None';
  }
  if (
    norm === 'registro_incompleto' ||
    norm === 'por_aprobar_estimacion' ||
    norm === 'por_habilitar_presupuesto' ||
    norm === 'aprobar_planificacion' ||
    norm === 'por_aprobar_planificacion' ||
    norm === 'detenido'
  ) {
    return 'Negocio';
  }
  // por_estimar, por_reestimar, por_planificar, planificadas, por_iniciar, en_ejecucion
  return 'IT';
}

function getEcosistema(i: Iniciativa): string {
  let rawName = '';
  if (i.frente && i.frente.trim()) rawName = i.frente.trim();
  else if (i.raw_fields) {
    const rawEco = (i.raw_fields['Ecosistema'] || i.raw_fields['ecosistema'] || i.raw_fields['Dominio'] || i.raw_fields['dominio']) as string | undefined;
    if (rawEco && typeof rawEco === 'string' && rawEco.trim()) rawName = rawEco.trim();
  }
  if (!rawName && i.pilar_estrategico && i.pilar_estrategico.trim()) rawName = i.pilar_estrategico.trim();
  if (!rawName && i.lider_dominio && i.lider_dominio.trim()) rawName = i.lider_dominio.trim();
  if (!rawName && i.institucion && i.institucion.trim()) rawName = i.institucion.trim();
  return normalizeEcosistemaName(rawName || 'General / Otros');
}

function getInitiativeMilestoneDate(i: Iniciativa): string | null {
  const phase = getVpPipelinePhase(i.etapa_actual);
  if (phase === 3) {
    return i.fecha_fin_planificada || i.fecha_fin_real || i.fecha_inicio_planificada || i.fecha_entrega_requerida || null;
  }
  if (phase === 2) {
    return i.fecha_fin_planificada || i.fecha_inicio_planificada || i.fecha_entrega_requerida || null;
  }
  if (phase === 1) {
    return i.fecha_fin_estimacion || i.fecha_fin_reestimacion || i.fecha_inicio_estimacion || i.fecha_entrega_requerida || null;
  }
  if (phase === 'observaciones') {
    return i.fecha_eliminacion || i.fecha_entrega_requerida || null;
  }
  return i.fecha_fin_planificada || i.fecha_pase_produccion || i.fecha_entrega_requerida || null;
}

function escapeHtml(str: unknown): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function exportReportToHTML(
  iniciativas: Iniciativa[],
  selectedVPs: string[],
  macro: MacroFilters,
  reportTitle: string = 'Reporte de Gestión de la Demanda TI',
  allAvailableVPs: string[] = [],
  initialDateFilters: DateFilterRule[] = []
) {
  const now = new Date();
  const fechaGeneracion = format(now, 'dd/MM/yyyy HH:mm:ss');
  const fileDate = format(now, 'yyyyMMdd_HHmm');

  // Solo incluir iniciativas correspondientes a la VP seleccionada (o las VPs seleccionadas)
  const dataFiltered = iniciativas;

  const vpFiltrosTexto = selectedVPs.length > 0
    ? selectedVPs.map(v => optLabel(v)).join(', ')
    : 'Todas las Vicepresidencias';

  // Pasar la lista completa de VPs seleccionadas (o disponibles) para asegurar que incluso VPs sin iniciativas se incluyan
  const serializedAllVPs = JSON.stringify(
    (selectedVPs.length > 0 ? selectedVPs : (allAvailableVPs.length > 0 ? allAvailableVPs : Array.from(new Set(iniciativas.map(i => i.vp_solicitante).filter(Boolean)))))
      .map(v => optLabel(v))
  ).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');

  // Serializar datos limpios para el runtime JS interactivo del HTML exportado
  const serializedIniciativas = JSON.stringify(dataFiltered).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
  const serializedDateFilters = JSON.stringify(initialDateFilters).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700;800;900&display=swap" rel="stylesheet">
  <title>${escapeHtml(reportTitle)} - ${escapeHtml(vpFiltrosTexto)}</title>
  <style>
    :root {
      --primary: #FC6246;
      --primary-dark: #0B4670;
      --bg: #F3F7FA;
      --border: #DCE6EE;
      --border-dark: #C2D4E2;
      --text: #0B4670;
      --text-muted: #7893A8;
      --orange: #FC6246;
      --navy: #0B4670;
      --blue-mid: #07698E;
      --teal: #00B8B2;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Montserrat', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #F3F7FA;
      color: var(--text);
      line-height: 1.5;
      padding: 0;
    }
    .sticky-header {
      position: sticky; top: 0; z-index: 100;
      background: linear-gradient(135deg, var(--orange) 0%, var(--navy) 100%);
      box-shadow: 0 4px 20px rgba(11,70,112,.22);
    }
    .header-inner { display: flex; align-items: center; justify-content: space-between; padding: 16px 32px; }
    .h-divider { height: 4px; background: linear-gradient(90deg, var(--orange) 0%, var(--blue-mid) 50%, var(--teal) 100%); }
    .page-footer {
      margin-top: 36px; padding: 18px 24px; background: #fff;
      border: 1px solid #DCE6EE; border-radius: 12px;
      display: flex; justify-content: space-between; align-items: center;
      gap: 16px; flex-wrap: wrap; box-shadow: 0 2px 16px rgba(11,70,112,.08);
    }
    .footer-text { font-size: 11px; color: var(--text-muted); line-height: 1.5; }
    .footer-mail { font-size: 11px; font-weight: 700; color: var(--navy); }
    .main-content { padding: 16px 28px 36px; width: 100%; max-width: 100%; margin: 0 auto; }
    .group-section-header {
      background: #f0fdfa;
      cursor: pointer;
      user-select: none;
      transition: background 0.15s ease;
    }
    .group-section-header:hover {
      filter: brightness(0.97);
    }
    .group-section-header td {
      padding: 8px 14px !important;
      border-top: 1px solid #ccfbf1;
      border-bottom: 1px solid #ccfbf1;
    }

    /* Barra Superior de Filtros idéntica a la app */
    .top-filter-bar {
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 14px 18px;
      margin-bottom: 16px;
      box-shadow: 0 1px 3px rgba(0,0,0,0.03);
    }
    .top-filter-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
      flex-wrap: wrap;
      gap: 10px;
    }
    .top-filter-title {
      font-size: 13px;
      font-weight: 800;
      color: #0B4670;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .filter-inputs-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 10px;
    }
    .filter-box {
      background: #F3F7FA;
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 6px 10px;
      display: flex;
      flex-direction: column;
    }
    .filter-box-label {
      font-size: 9.5px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #7893A8;
      margin-bottom: 2px;
    }
    /* Filtros de Fecha interactivos (Reporte VP) */
    .df-section {
      margin-top: 12px;
      padding-top: 12px;
      border-top: 1px solid #F3F7FA;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .df-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }
    .df-header-left {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .df-title {
      font-size: 11.5px;
      font-weight: 700;
      color: #0B4670;
    }
    .df-badge {
      font-size: 10px;
      font-weight: 700;
      color: #07698E;
      background: #e0f2fe;
      padding: 1px 7px;
      border-radius: 10px;
      border: 1px solid #C2D4E2;
    }
    .df-header-actions {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .df-btn-add {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 10px;
      font-size: 11px;
      font-weight: 600;
      color: #07698E;
      background: #F3F7FA;
      border: 1px solid #C2D4E2;
      border-radius: 6px;
      cursor: pointer;
      font-family: inherit;
      transition: background 0.15s;
    }
    .df-btn-add:hover {
      background: #e0f2fe;
    }
    .df-btn-clear {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 8px;
      font-size: 11px;
      font-weight: 500;
      color: #7893A8;
      background: transparent;
      border: none;
      border-radius: 6px;
      cursor: pointer;
      font-family: inherit;
    }
    .df-btn-clear:hover {
      color: #FC6246;
    }
    .df-quick-bar {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      padding: 8px 12px;
      background: #F3F7FA;
      border: 1px solid #DCE6EE;
      border-radius: 8px;
      margin-top: 4px;
      margin-bottom: 4px;
    }
    .df-quick-label {
      display: flex;
      align-items: center;
      gap: 5px;
      font-size: 11px;
      font-weight: 700;
      color: #334155;
    }
    .df-quick-group {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 8px;
      border-radius: 6px;
      background: #ffffff;
      border: 1px solid #C2D4E2;
      box-shadow: 0 1px 2px rgba(0,0,0,0.03);
      transition: all 0.15s ease;
    }
    .df-quick-group.active {
      background: #e0f2fe;
      border: 1.5px solid #07698E;
    }
    .df-quick-select {
      font-family: inherit;
      font-size: 11px;
      font-weight: 700;
      color: #0B4670;
      padding: 2px 6px;
      border-radius: 4px;
      border: 1px solid #7893A8;
      background: #ffffff;
      cursor: pointer;
      outline: none;
    }
    .df-quick-btn-sub {
      font-family: inherit;
      background: #F3F7FA;
      color: #334155;
      border: 1px solid #C2D4E2;
      border-radius: 4px;
      padding: 2px 8px;
      font-size: 10.5px;
      font-weight: 700;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .df-quick-group.active .df-quick-btn-sub {
      background: #07698E;
      color: #ffffff;
      border-color: #07698E;
    }
    .df-quick-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      font-size: 11px;
      font-weight: 600;
      color: #334155;
      background: #ffffff;
      border: 1px solid #C2D4E2;
      border-radius: 6px;
      cursor: pointer;
      font-family: inherit;
      box-shadow: 0 1px 2px rgba(0,0,0,0.03);
      transition: all 0.15s ease;
    }
    .df-quick-btn:hover {
      background: #F3F7FA;
    }
    .df-quick-btn.active {
      background: #e0f2fe !important;
      border: 1.5px solid #07698E !important;
      color: #07698E !important;
      font-weight: 700;
    }
    .df-quick-btn.active-green {
      background: #dcfce7 !important;
      border: 1.5px solid #00B8B2 !important;
      color: #15803d !important;
      font-weight: 700;
    }
    .df-quick-btn.active-amber {
      background: #fef3c7 !important;
      border: 1.5px solid #f59e0b !important;
      color: #b45309 !important;
      font-weight: 700;
    }
    .df-rows-container {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .df-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 10px;
      background: #F3F7FA;
      border: 1px solid #DCE6EE;
      border-radius: 8px;
      flex-wrap: wrap;
    }
    .df-row-num {
      font-size: 10px;
      font-weight: 700;
      color: #7893A8;
      width: 18px;
    }
    .df-field-group {
      display: flex;
      align-items: center;
      gap: 4px;
      flex: 1 1 200px;
      min-width: 180px;
    }
    .df-label {
      font-size: 10px;
      color: #7893A8;
      font-weight: 600;
    }
    .df-select, .df-input-date {
      font-family: inherit;
      font-size: 11px;
      color: #0B4670;
      padding: 3px 7px;
      background: #ffffff;
      border: 1px solid #C2D4E2;
      border-radius: 6px;
      outline: none;
    }
    .df-select {
      width: 100%;
      font-weight: 600;
      cursor: pointer;
    }
    .df-date-group {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .df-btn-remove {
      margin-left: auto;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      color: #7893A8;
      background: transparent;
      border: none;
      border-radius: 4px;
      cursor: pointer;
      font-size: 12px;
      font-weight: bold;
    }
    .df-btn-remove:hover {
      color: #FC6246;
      background: #FFEAE6;
    }
    .df-empty-hint {
      font-size: 11px;
      color: #7893A8;
      font-style: italic;
      padding: 2px 0;
    }
    .filter-select {
      font-size: 11.5px;
      font-weight: 700;
      color: #07698E;
      background: transparent;
      border: none;
      outline: none;
      cursor: pointer;
      width: 100%;
      text-overflow: ellipsis;
      padding: 0;
    }
    .filter-select option {
      color: #0B4670;
      background: #ffffff;
      font-weight: 500;
    }

    /* Card principal del reporte */
    .report-card {
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 20px;
      box-shadow: 0 1px 3px rgba(0,0,0,0.03);
    }
    .report-card-title {
      font-size: 15px;
      font-weight: 800;
      color: #0B4670;
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 16px;
    }

    /* Sección Colapsible de Pipeline */
    .section-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 10px 14px;
      background: #F3F7FA;
      border: 1px solid var(--border);
      border-radius: 8px;
      margin-bottom: 16px;
      font-size: 12px;
      font-weight: 800;
      color: #0B4670;
    }

    /* 4 Phase Cards (Filtros dinámicos interactivos) */
    .phase-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 14px;
      margin-bottom: 20px;
    }
    .phase-grid.cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
    .phase-grid.cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }
    .phase-grid.cols-1 { grid-template-columns: minmax(0, 1fr); }

    .phase-grid.cols-3 .phase-card { padding: 18px 22px; }
    .phase-grid.cols-3 .phase-title { font-size: 14.5px; }
    .phase-grid.cols-3 .phase-desc { font-size: 11px; }
    .phase-grid.cols-3 .phase-count { font-size: 32px; }
    .phase-grid.cols-3 .subetapa-item { font-size: 11.5px; }

    .phase-grid.cols-2 .phase-card { padding: 20px 26px; }
    .phase-grid.cols-2 .phase-title { font-size: 15.5px; }
    .phase-grid.cols-2 .phase-desc { font-size: 11.5px; }
    .phase-grid.cols-2 .phase-count { font-size: 34px; }
    .phase-grid.cols-2 .subetapa-item { font-size: 12px; }

    .phase-grid.cols-1 .phase-card { padding: 22px 28px; }
    .phase-grid.cols-1 .phase-title { font-size: 16.5px; }
    .phase-grid.cols-1 .phase-desc { font-size: 12px; }
    .phase-grid.cols-1 .phase-count { font-size: 36px; }
    .phase-grid.cols-1 .subetapa-item { font-size: 12.5px; }

    @media (max-width: 1024px) {
      .phase-grid, .phase-grid.cols-3 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 640px) {
      .phase-grid, .phase-grid.cols-3, .phase-grid.cols-2 { grid-template-columns: 1fr; }
    }
    /* Multi-select Columna AM en Timeline */
    .am-ms-wrap { position: relative; display: inline-flex; align-items: center; gap: 6px; z-index: 60; }
    .am-ms-btn {
      display: inline-flex; align-items: center; justify-content: space-between; gap: 6px;
      padding: 4px 10px; font-size: 11px; border-radius: 8px; border: 1px solid #C2D4E2;
      background: #ffffff; color: #0B4670; font-weight: 500; min-width: 170px; max-width: 230px;
      cursor: pointer; font-family: inherit; text-align: left;
    }
    .am-ms-btn.active { border-color: #07698E; background: #E6F3F7; color: #0B4670; font-weight: 600; }
    .tl-select-filter {
      padding: 4px 8px; font-size: 11px; border-radius: 8px; border: 1px solid #C2D4E2;
      background: #ffffff; color: #0B4670; font-weight: 400; cursor: pointer; font-family: inherit;
    }
    .tl-select-filter.active { border-color: #07698E; background: #E6F3F7; color: #0B4670; font-weight: 600; }
    .am-ms-drop {
      position: absolute; top: calc(100% + 4px); right: 0; min-width: 270px; max-width: 340px;
      background: #ffffff; border: 1px solid #C2D4E2; border-radius: 10px;
      box-shadow: 0 12px 28px -4px rgba(15,23,42,0.18), 0 4px 10px rgba(15,23,42,0.08);
      z-index: 9999; display: none; flex-direction: column; overflow: hidden;
    }
    .am-ms-drop.open { display: flex; }
    .am-ms-opt {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 6px 10px; font-size: 11px; color: #0B4670; cursor: pointer; user-select: none;
    }
    .am-ms-opt:hover { background: #F3F7FA; }
    .am-ms-opt.checked { background: #E6F3F7; color: #0B4670; font-weight: 600; }
    .phase-card {
      background: #ffffff;
      border-radius: 12px;
      padding: 16px 18px;
      cursor: pointer;
      transition: all 0.15s ease;
      position: relative;
      user-select: none;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .phase-card:hover {
      transform: translateY(-2px);
      box-shadow: 0 6px 16px rgba(0,0,0,0.06);
    }
    .phase-card-1 {
      border: 1px solid #fed7aa;
      box-shadow: 0 1px 3px rgba(0,0,0,0.04);
    }
    .phase-card-1.active {
      border-color: #f59e0b;
      box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.35), 0 8px 18px rgba(0,0,0,0.06);
    }
    .phase-card-2 {
      border: 1px solid #C2D4E2;
      box-shadow: 0 1px 3px rgba(0,0,0,0.04);
    }
    .phase-card-2.active {
      border-color: #07698E;
      box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.35), 0 8px 18px rgba(0,0,0,0.06);
    }
    .phase-card-3 {
      border: 1px solid #80DDD9;
      box-shadow: 0 1px 3px rgba(0,0,0,0.04);
    }
    .phase-card-3.active {
      border-color: #009994;
      box-shadow: 0 0 0 3px rgba(5, 150, 105, 0.35), 0 8px 18px rgba(0,0,0,0.06);
    }
    .phase-card-obs {
      border: 1px solid #fecdd3;
      box-shadow: 0 1px 3px rgba(0,0,0,0.04);
    }
    .phase-card-obs.active {
      border-color: #e11d48;
      box-shadow: 0 0 0 3px rgba(225, 29, 72, 0.35), 0 8px 18px rgba(0,0,0,0.06);
    }

    .phase-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 6px;
    }
    .phase-pill {
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      padding: 2px 8px;
      border-radius: 4px;
    }
    .phase-title {
      font-size: 13.5px;
      font-weight: 800;
      color: #0B4670;
      margin: 0 0 2px 0;
    }
    .phase-desc {
      font-size: 10.5px;
      color: #7893A8;
      margin: 0 0 8px 0;
    }
    .phase-count {
      font-size: 28px;
      font-weight: 900;
      color: #0B4670;
      margin-bottom: 10px;
      line-height: 1;
    }
    .subetapa-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-height: 48px;
      margin-bottom: 12px;
    }
    .subetapa-item {
      display: flex;
      justify-content: space-between;
      font-size: 11px;
      color: #3B5B75;
    }
    .phase-footer {
      padding-top: 10px;
      border-top: 1px solid #F3F7FA;
    }
    .action-row {
      display: flex;
      justify-content: space-between;
      font-size: 10px;
      font-weight: 700;
      color: #7893A8;
      margin-bottom: 5px;
    }
    .progress-bar-container {
      height: 6px;
      width: 100%;
      background: #F3F7FA;
      border-radius: 4px;
      overflow: hidden;
      display: flex;
      margin-bottom: 8px;
    }
    .filter-btn-pill {
      font-size: 10px;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 12px;
      display: inline-block;
      transition: all 0.15s ease;
    }

    /* 3 Strategic Cards */
    .strat-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
      gap: 14px;
      margin-bottom: 24px;
    }
    .strat-card {
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 16px 18px;
      box-shadow: 0 1px 3px rgba(0,0,0,0.04);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .strat-card-title {
      font-size: 13.5px;
      font-weight: 800;
      color: #0B4670;
      margin: 0 0 3px 0;
    }
    .strat-card-sub {
      font-size: 11px;
      color: #7893A8;
      margin: 0 0 12px 0;
    }

    /* Timeline Section */
    .timeline-container {
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 12px;
      overflow: hidden;
      box-shadow: 0 1px 3px rgba(0,0,0,0.02);
    }
    .timeline-header {
      padding: 12px 18px;
      background: #F3F7FA;
      border-bottom: 1px solid var(--border);
      font-size: 13px;
      font-weight: 800;
      color: #0B4670;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
    }
    .filter-banner {
      background: linear-gradient(135deg, #E6F3F7 0%, #E5F8F7 100%);
      border-bottom: 1px solid #C2D4E2;
      padding: 8px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }
    .timeline-body {
      overflow-x: auto;
      min-width: 100%;
      cursor: grab;
      user-select: auto;
      border-radius: 8px;
    }
    .timeline-body.is-dragging {
      cursor: grabbing;
      user-select: none;
    }
    .timeline-table {
      --gantt-width: 1050px;
      width: 100%;
      min-width: calc(635px + var(--gantt-width));
      border-collapse: collapse;
      font-size: 11px;
    }
    .timeline-table th {
      background: #F3F7FA;
      color: #3B5B75;
      font-weight: 700;
      padding: 8px 10px;
      border-bottom: 1px solid var(--border);
      text-align: left;
      font-size: 11px;
    }
    .timeline-table td {
      padding: 8px 10px;
      border-bottom: 1px solid #F3F7FA;
      vertical-align: middle;
    }
    .timeline-table th.col-sticky-id,
    .timeline-table td.col-sticky-id {
      position: sticky;
      left: 0;
      z-index: 25;
      background: #ffffff;
    }
    .timeline-table th.col-sticky-id { background: #F3F7FA; z-index: 30; }
    .timeline-table th.col-sticky-title,
    .timeline-table td.col-sticky-title {
      position: sticky;
      left: 55px;
      z-index: 25;
      background: #ffffff;
      box-shadow: 3px 0 6px -3px rgba(11, 70, 112, 0.12);
    }
    .timeline-table th.col-sticky-title { background: #F3F7FA; z-index: 30; }
    .timeline-table tr:hover td {
      background: #F3F7FA;
    }
    .timeline-table tr:hover td.col-sticky-id,
    .timeline-table tr:hover td.col-sticky-title {
      background: #F3F7FA;
    }
    .gantt-cell {
      position: relative;
      height: 36px;
      min-width: var(--gantt-width);
      width: var(--gantt-width);
      background: #F3F7FA;
      overflow: visible;
    }
    .gantt-bar {
      position: absolute;
      top: 50%;
      transform: translateY(-50%);
      height: 18px;
      border-radius: 4px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      font-size: 9px;
      font-weight: 800;
      padding: 0 4px;
      box-shadow: 0 1px 2px rgba(0,0,0,0.12);
      cursor: pointer;
      white-space: nowrap;
      overflow: visible;
      transition: transform 0.1s ease, filter 0.1s ease;
    }
    .gantt-bar:hover {
      transform: translateY(-50%) scaleY(1.2);
      filter: brightness(1.15);
      z-index: 30;
    }
    .gantt-id-badge {
      position: absolute;
      right: calc(100% + 6px);
      top: 50%;
      transform: translateY(-50%);
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 1px 6px;
      border-radius: 4px;
      background-color: #F3F7FA;
      border: 1px solid #C2D4E2;
      color: #0B4670;
      font-size: 9.5px;
      font-weight: 800;
      white-space: nowrap;
      box-shadow: 0 1px 2px rgba(0,0,0,0.06);
      pointer-events: auto;
    }

    /* Multiselect Component Styles */
    .ms-btn {
      display: flex;
      align-items: center;
      justify-content: space-between;
      cursor: pointer;
      padding: 2px 0;
      user-select: none;
    }
    .ms-btn-text {
      font-size: 11.5px;
      font-weight: 700;
      color: #07698E;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 170px;
    }
    .ms-dropdown {
      position: absolute;
      top: 100%;
      left: 0;
      right: 0;
      margin-top: 4px;
      background: #ffffff;
      border: 1px solid var(--border-dark);
      border-radius: 8px;
      box-shadow: 0 10px 25px -5px rgba(0,0,0,0.15), 0 8px 10px -6px rgba(0,0,0,0.1);
      z-index: 100;
      max-height: 240px;
      overflow-y: auto;
      display: none;
      padding: 6px;
    }
    .ms-dropdown.open {
      display: block;
    }
    .ms-item {
      display: flex;
      align-items: center;
      gap: 7px;
      padding: 5px 8px;
      border-radius: 5px;
      font-size: 11px;
      color: #334155;
      cursor: pointer;
      transition: background 0.1s ease;
      user-select: none;
    }
    .ms-item:hover {
      background: #F3F7FA;
    }
    .ms-item input[type="checkbox"] {
      cursor: pointer;
      accent-color: #07698E;
    }
    .ms-actions {
      display: flex;
      justify-content: space-between;
      padding: 4px 6px 6px 6px;
      border-bottom: 1px solid var(--border);
      margin-bottom: 4px;
      font-size: 10.5px;
      color: #07698E;
      font-weight: 700;
      cursor: pointer;
    }
    .filter-box {
      position: relative;
    }

    /* Modal de Detalle Completo de Iniciativa */
    .detail-modal-overlay {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.65);
      backdrop-filter: blur(2px);
      z-index: 9999;
      display: none;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }
    .detail-modal-overlay.open {
      display: flex;
    }
    .detail-modal-card {
      background: #ffffff;
      width: 100%;
      max-width: 1080px;
      max-height: 90vh;
      border-radius: 16px;
      box-shadow: 0 25px 50px -12px rgba(0,0,0,0.25);
      border: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      animation: modalZoomIn 0.18s ease-out;
    }
    @keyframes modalZoomIn {
      from { transform: scale(0.96); opacity: 0; }
      to { transform: scale(1); opacity: 1; }
    }
    .detail-modal-header {
      padding: 14px 20px;
      background: #ffffff;
      border-bottom: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .detail-modal-body {
      padding: 20px;
      overflow-y: auto;
      flex: 1;
      font-size: 12px;
      color: #334155;
      background: #F3F7FA;
    }
    .detail-modal-footer {
      padding: 12px 20px;
      background: #ffffff;
      border-top: 1px solid var(--border);
      display: flex;
      justify-content: flex-end;
    }
    .dm-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .dm-grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
    .dm-grid-4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
    .dm-fields-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; padding: 12px; background: #F3F7FA; border-top: 1px solid #F3F7FA; }
    .dm-narrative-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); border-top: 1px solid #F3F7FA; background: rgba(248,250,252,0.4); }
    .dm-narrative-cell { padding: 12px; border-bottom: 1px solid #F3F7FA; border-right: 1px solid #F3F7FA; display: flex; flex-direction: column; }
    .dm-sec-card { background: #ffffff; border: 1px solid #DCE6EE; border-radius: 12px; overflow: hidden; box-shadow: 0 1px 2px rgba(15,23,42,0.03); }
    .dm-sec-card.is-current { border-color: #07698E; box-shadow: 0 0 0 2px #E6F3F7; }
    .dm-sec-card.is-done { border-color: #80DDD9; }
    .dm-sec-btn { width: 100%; display: flex; align-items: center; gap: 8px; padding: 9px 12px; background: transparent; border: none; cursor: pointer; text-align: left; font-family: inherit; transition: background 0.15s; }
    .dm-sec-btn:hover { background: #F3F7FA; }
    .dm-sec-btn.is-current { background: rgba(239,246,255,0.4); }
    .dm-sec-btn.is-current:hover { background: rgba(239,246,255,0.8); }
    .dm-field-box { background: #ffffff; padding: 9px 10px; border-radius: 8px; border: 1px solid #F3F7FA; display: flex; flex-direction: column; justify-content: flex-start; }
    .dm-field-box.span-full { grid-column: 1 / -1; }
    .dm-tab-btn { font-size: 11.5px; padding: 6px 14px; border-radius: 7px; font-weight: 600; border: none; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; transition: all 0.15s; background: transparent; color: #3B5B75; font-family: inherit; }
    .dm-tab-btn:hover { background: #F3F7FA; }
    .dm-tab-btn.active { background: #07698E; color: #ffffff; box-shadow: 0 1px 2px rgba(37,99,235,0.25); }
    .dm-raw-table { width: 100%; border-collapse: collapse; font-size: 11.5px; text-align: left; }
    .dm-raw-table th { background: #F3F7FA; padding: 9px 14px; font-size: 10px; text-transform: uppercase; font-weight: 700; color: #7893A8; border-bottom: 1px solid #DCE6EE; position: sticky; top: 0; z-index: 2; }
    .dm-raw-table td { padding: 9px 14px; border-bottom: 1px solid #F3F7FA; vertical-align: top; word-break: break-word; }
    .dm-raw-table tr:hover td { background: #F3F7FA; }
    @media (max-width: 900px) {
      .dm-grid-2, .dm-grid-3, .dm-fields-grid, .dm-narrative-grid { grid-template-columns: 1fr; }
      .dm-grid-4 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    .detail-badge-pill {
      font-size: 11px;
      font-weight: 800;
      padding: 2px 8px;
      border-radius: 6px;
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .modal-box {
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 12px 14px;
      box-shadow: 0 1px 2px rgba(0,0,0,0.02);
    }
    .modal-box-title {
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #7893A8;
      margin-bottom: 4px;
    }
    .modal-box-val {
      font-size: 14px;
      font-weight: 700;
      color: #0B4670;
    }

    /* Enlace de ID para ver detalle */
    .id-link {
      font-weight: 800;
      color: #07698E;
      text-decoration: none;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 2px 6px;
      border-radius: 4px;
      transition: all 0.12s ease;
    }
    .id-link:hover {
      background: #e0f2fe;
      color: #0B4670;
      text-decoration: underline;
    }

    /* Gantt Estilizado Profesional */
    .gantt-cell {
      position: relative;
      height: 38px;
      min-width: 480px;
      background: repeating-linear-gradient(90deg, #fafafa, #fafafa 40px, #ffffff 40px, #ffffff 80px);
    }
    .gantt-bar {
      position: absolute;
      top: 50%;
      transform: translateY(-50%);
      height: 22px;
      border-radius: 5px;
      display: flex;
      align-items: center;
      justify-content: flex-start;
      color: #ffffff;
      font-size: 9.5px;
      font-weight: 800;
      padding: 0 6px;
      box-shadow: 0 2px 4px rgba(0,0,0,0.14), inset 0 1px 0 rgba(255,255,255,0.25);
      cursor: pointer;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      transition: transform 0.12s ease, filter 0.12s ease;
    }
    .gantt-bar:hover {
      transform: translateY(-50%) scaleY(1.18);
      filter: brightness(1.15) drop-shadow(0 4px 6px rgba(0,0,0,0.18));
      z-index: 25;
    }

    /* Tooltip */
    #tooltip {
      position: fixed;
      display: none;
      background: #0B4670;
      color: #ffffff;
      padding: 8px 12px;
      border-radius: 6px;
      font-size: 11px;
      pointer-events: none;
      z-index: 1000;
      box-shadow: 0 4px 14px rgba(0,0,0,0.25);
      max-width: 320px;
    }

    @media print {
      body { background: white; padding: 0; }
      .no-print { display: none !important; }
      .phase-card, .strat-card, .timeline-container, .top-filter-bar, .report-card { box-shadow: none; border-color: #C2D4E2; }
      .timeline-table th, .timeline-table td { font-size: 9.5px; padding: 4px 6px; }
    }
  </style>
</head>
<body>
  <div id="tooltip"></div>

  <!-- HEADER LAUREATE OFICIAL -->
  <div class="sticky-header">
    <div class="header-inner">
      <div style="display:flex;align-items:center;">
        <img alt="Laureate Perú" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAANYAAABPCAYAAACXijulAAABCGlDQ1BJQ0MgUHJvZmlsZQAAeJxjYGA8wQAELAYMDLl5JUVB7k4KEZFRCuwPGBiBEAwSk4sLGHADoKpv1yBqL+viUYcLcKakFicD6Q9ArFIEtBxopAiQLZIOYWuA2EkQtg2IXV5SUAJkB4DYRSFBzkB2CpCtkY7ETkJiJxcUgdT3ANk2uTmlyQh3M/Ck5oUGA2kOIJZhKGYIYnBncAL5H6IkfxEDg8VXBgbmCQixpJkMDNtbGRgkbiHEVBYwMPC3MDBsO48QQ4RJQWJRIliIBYiZ0tIYGD4tZ2DgjWRgEL7AwMAVDQsIHG5TALvNnSEfCNMZchhSgSKeDHkMyQx6QJYRgwGDIYMZAKbWPz9HbOBQAABIK0lEQVR4nO29x7NlSXLm93OPOOdc8WTqzKrKkl2iZbUCGiAwAiBtBI2LWQyNQ+OafxONK25oXHA5wmZoY5zBDIHGoHW1qOrqrC6VlfplPnXvPSIinIuIc9/L7OoG0FU9g8Y8N3uWedURccLD3T//3EMO/ucX+W0VlxQfG9QgaiJqJGqPaSRJQEm4BGqKmiLJo6kCHAmPSSK4/N0zOZNPU/x/6Qv4JGJSFAowSUQBEyVhgAdL+XsoCQURTCEBVn6fX53JmXy68lutWFEgukgSwcTKux5QGjPqDYKJNGsWAJGAhLOQP5LXPyZ/K2W32rFQhJRA1mlNL9luv4/COVDElYsHJhEEjF/K6X1d87kTD4t+a1WLCHi6Ml2ScF8+deBaVGy8csJJOEskSQijJbKcaKIZ3Imn478VisWgEsJIRajE8A8qahMjqEUyEoFCcFwqby2ooRnciafsvxWK5YaeFOE7M0lFJOsSlEgyuPAhDNFLaHmUctWLugZfHEmn778VitWjqFq1qohiqSM/I1ia2RCSQaColYMlpT46gy9OJNPWf7GK5bZCbIg8rgGJDwdQoYrBBVF1AAjpkhMEfWOECPOeUyVYRBAUe+IcQAGzmzWmXza8jdesUZ5UqkAkhlSVQwxwhCRvkdIVOpoasekaYiidBioIAiRhJmQEqSUkDPc4kx+A/I3XrE+TqGgWDIxBmvx3tFUHp88LgQsRFLXkQYQFTQlzCmqObZyqnhXI5KIZ9bqTH4D8lujWKddwvH9NDHjiEJwYQ6OXwCxSFVRVJhECMpeK+ICLFrsRiQFCEZoqfzXmdyJp+O/I1XrF8lIkbVVEQMS46eipAqojgGHIMqg0Z87diY1HjrGeKAjz1VMrxAT/1f+jbO5G+h/FYo1mitzAwRWf8lgShGJw5cjekUqbbQ+Q66sYWbzmz73BaTxjOpErZ/n4Ofvy3D3Y8IQ0tlJ2niMzmTT1P+xivWaaU6LSKCaEWspth0Ez/bhfkFcztXmV17lo3rL+AuXYKLuyABwgr52Q9xfWUHB4NYt8fEQiZenMVZZ/IpyydWLJdyfGJSyK1PJGVHbqw+wcdLUhgRT8Q3LpE5gOtjKdEExJPwDM6TfI05T+cnbD73sl187mXqVz4PTz8Hk01wU3A1+BqSgQZwh+BmrCL0IdJojXcVIa7W5zaUpCknnsttmCSSWEmIFdqUJJShfCFTosZ7T5J/L5bLVZJoZoVIKKyP/LMo+XfOAmKQ9CTB/eTYPT5GqbyTyiufz0daM/wBfFIwXT8XtYScWkCi+HJdhZFSvotpeQ/EEromUsr6zCb5szw+evLc1s+23DtKLJdepZTv57H5MR4DIr7MCdb3c3LNip0agyQJ5dRzESsJf0i4UuGQp7az9NjcGzTPu5P3RxVIhZxdPicgZohVGErQ/LmWscrJUiFqzFS5lM+VxT6ZYqkpPmVKUBRIausJNj6GSjzEhMXsdGWwABQlYkjKw1tVNWkIVChYxNxAT8IUolXAjK7eot2+yOzqdXv6lc/DS6/B7mWop1A30HjwBqqAy0oQAF9BOiC0h7ijB8zbIyZi9H2Pd6EMa36wQXK11iQqzhIr1+GmntgnUqxISVERzA6oK4ekCck8STPBN2pESTQhM0JUKgYiSRJeBipLSFKWzFATZqKEoSM0FVESyQmrtmVjOiN0AZeUqvKkaMQU0MrhNWEp07csKoKDsKCZeFZVoOs6JmmKi57OObCEc4YNAYkBqWqCV3TSEMIxFlNWFKnBufzkbMBLgDQgBpYcohXmHKiQYiCEgJvMIAku9hAiSQXnJwiOiKNTpXICi44J4Lyn61agAs4QjQwI0TV05lCtcCEi7RGbE0cKCeeUiCeaIQLeKSm1DMMSVc90WtF1R5gZTbNLm5Q2edSUiUXE8sSPogTnMQloWiGmeCY5/WJ9foZSIRpwcYnGSJ0aBjyrJjFoojHwOFyaEE3oXQvWsyHGVD2pXyH6CRULWDPLrZBcOaVUaoqYZEJsiWW0EM6TRsSMeupyTsnyxImmiIMlwtA0dDjc7By755/j0tOvGs+9DFefg/OXYfM8aA2uJlV5pYRuvcoJRcdKCUloV9jySKYMKIKVaxitxMh+16S4pHnVVCWEnhQF0Zqq2sCrkYZDUmjxTFCTU79PpSRFsyUyyXVgAmYRJaKuwWmNJaUblhgwhEisPCKOpmlwlceLJ7aBGCOKUvkas0AIA9iAqhBjpJo0gCdIpCeAUxRPGox6OqEPHWoBdYJ4T3BCGAL9Ucd0pqCGREFSJKGIumz9ANFEJaBWEaLQD4GA4LxQz2asglGJ4L3DaV5gRXJecUhK8p7BPCqWS3TESLVDRPAK/dCRXJ6GqooIiEZUEzEamDGEhDkDqYgp0Lcd3gem0yltENpS6CoYIbSkOMG5KU3doMtjXMrWKbhEECNpxKdstQIdlgTRhKrDVHMsr5EKweGJUhNdwLTH0oAMAxKycZhMlRDB+kBMAzEMePmErmAS6LwBkZHo6lJWKmesGeY2zlw1kiRMIyY9RqQNsUzKCioliadXzx4ef/4qzaWnbOepz7D13Bfg2otw/ipM56AViINUHgrZIkZGc+4yb9CRrZYJw2LB4viQbcnJ4l9VLVI8DABCAlWXXVKEGAOVOiy5wlE8zYtSxIrbg+YLcoqgmDiy2gmd5SVgPt3CUiClgDglxh4xYXF0jCRj2swI3YBohVdHCIYlQ6vMJDFvpBq6mOjDQKwdWju6wZFCZFguUBJmPc5BmnqSExrnqALQDYW1Imt3N6G0OIIF+uTxRKY4FKhQDCOIEszRdQtw0FvEWw8SqQSq5FFRok7onKOfKW3MLq+I4mPM4JFUKAo2UNmQ5xCGNKlwYlx2rKQqbqpDpQIx+iREN2cRO/BTak24KFTJkKHHhcQUUI2YDMQq4GpFRPMC7yCwIKVcbY5OiCliIRA1Yq6mjUYniUEHzK1wLKldpEktmKMfHEOMVAaY4XxNRD6ZYp1U7YIQcAVgcAnEJJfMF4uFCkYocVPAGDACIo6UEomeyjUokuOo6Zwrn/+6bX72K3D5RTj/LLg5NA3tGOFYYkMsT+IkiEYQIWVGYL5GBbEAJFiu6BcrRARLEZd/yMflsZJkXqGhqCqVNqy6vDp1Xc9mI0zrmtTn+x8VUUtsBfn/MRmq2QUWlBSUIcHKCSup2Y+J2k+YKtRpoBJoGkfbSf6dgKllKxwGCAPqPVIpwZSh8phr2HcrkjrqZoKGRIiC1oJXoXYN2lf0GnnkIm0KzJzQWE6oT5zgJStMDImojk4rOmlIDbg4YENkIkbtK8wpS1V6YLa7gzNjCD1dWDJYS2OBjTIXQt8R1GiaKQFYiaL1BB8cBKMRl5+5DSQxjAHvjEk1Y2hXOPE4V2HJiLFHnUfrCX1Ulnifv56YlJy/VQKgI2BpwiU+5lh0jJKW+uUmrBYR1J2Ihy4BO2Unk8kq2FdS6CpBqjVSlxNWjh9STJKSk4q1pEgiimriEZdTkUl6iqjGOBrSMVKZS3r5tSR9hyhMWKoD" style="height:38px;width:auto;display:block;"/>
      </div>
      <div style="text-align:center;">
        <div style="font-size:18px;font-weight:800;color:#fff;font-family:'Montserrat',sans-serif;">Reporte de <span style="color:rgba(235,154,70,1)">Gestión de la Demanda TI</span></div>
        <div style="font-size:10px;color:rgba(255,255,255,.7);font-weight:500;letter-spacing:1px;text-transform:uppercase;margin-top:2px;">Reporte de Proyectos y Demanda de Tecnología</div>
      </div>
      <div style="text-align:right;display:flex;flex-direction:column;align-items:flex-end;gap:2px;">
        <span style="font-size:9px;font-weight:600;color:rgba(255,255,255,.55);text-transform:uppercase;letter-spacing:1px;">Generado</span>
        <span style="font-size:13px;font-weight:800;color:rgba(255,255,255,.95);letter-spacing:.3px;">${escapeHtml(fechaGeneracion)}</span>
      </div>
    </div>
  </div>
  <div class="h-divider"></div>

  <div class="main-content">
  <!-- Barra Superior de Filtros (Fija al estilo de la app, interactiva con multiselectores) -->
  <div class="top-filter-bar">
    <div class="top-filter-header">
      <div class="top-filter-title">
        <span>🔍 Filtros del Reporte</span>
        <span id="top-counter-badge" style="font-size: 11px; font-weight: 700; color: #07698E; background: #e0f2fe; padding: 2px 8px; border-radius: 12px;">
          ${dataFiltered.length} iniciativas
        </span>
      </div>
      <div style="display: flex; align-items: center; gap: 8px;">
        <span style="font-size: 11px; color: #7893A8;">Generado: <strong>${escapeHtml(fechaGeneracion)}</strong></span>
      </div>
    </div>
    <div class="filter-inputs-grid">
      <!-- VP Solicitante -->
      <div class="filter-box" id="fbox-vp">
        <div class="filter-box-label">VP Solicitante</div>
        <div class="ms-btn" onclick="toggleMsDropdown('vp')">
          <span class="ms-btn-text" id="ms-text-vp">Todas</span>
          <span style="font-size: 9px; color: #7893A8;">▼</span>
        </div>
        <div class="ms-dropdown" id="ms-drop-vp"></div>
      </div>
      <!-- Dirección del Área Solicitante (Col AB) -->
      <div class="filter-box" id="fbox-direccion">
        <div class="filter-box-label">Dirección Solicitante</div>
        <div class="ms-btn" onclick="toggleMsDropdown('direccion')">
          <span class="ms-btn-text" id="ms-text-direccion">Todas</span>
          <span style="font-size: 9px; color: #7893A8;">▼</span>
        </div>
        <div class="ms-dropdown" id="ms-drop-direccion"></div>
      </div>
      <!-- Institución -->
      <div class="filter-box" id="fbox-institucion">
        <div class="filter-box-label">Institución</div>
        <div class="ms-btn" onclick="toggleMsDropdown('institucion')">
          <span class="ms-btn-text" id="ms-text-institucion">Todos</span>
          <span style="font-size: 9px; color: #7893A8;">▼</span>
        </div>
        <div class="ms-dropdown" id="ms-drop-institucion"></div>
      </div>
      <!-- IT BP -->
      <div class="filter-box" id="fbox-itbp">
        <div class="filter-box-label">IT BP</div>
        <div class="ms-btn" onclick="toggleMsDropdown('itbp')">
          <span class="ms-btn-text" id="ms-text-itbp">Todos</span>
          <span style="font-size: 9px; color: #7893A8;">▼</span>
        </div>
        <div class="ms-dropdown" id="ms-drop-itbp"></div>
      </div>
      <!-- Estado -->
      <div class="filter-box" id="fbox-estado">
        <div class="filter-box-label">Estado</div>
        <div class="ms-btn" onclick="toggleMsDropdown('estado')">
          <span class="ms-btn-text" id="ms-text-estado">Todos</span>
          <span style="font-size: 9px; color: #7893A8;">▼</span>
        </div>
        <div class="ms-dropdown" id="ms-drop-estado"></div>
      </div>
      <!-- Líder de Dominio -->
      <div class="filter-box" id="fbox-lider">
        <div class="filter-box-label">Líder de Dominio</div>
        <div class="ms-btn" onclick="toggleMsDropdown('lider')">
          <span class="ms-btn-text" id="ms-text-lider">Todos</span>
          <span style="font-size: 9px; color: #7893A8;">▼</span>
        </div>
        <div class="ms-dropdown" id="ms-drop-lider"></div>
      </div>
    </div>

    <!-- Sección de Filtros de Fecha interactivos -->
    <div class="df-section" id="df-section">
      <div class="df-header">
        <div class="df-header-left">
          <span style="font-size: 13px;">📅</span>
          <span class="df-title">Filtros de Fecha</span>
          <span id="df-count-badge" class="df-badge" style="display:none;">0 activos</span>
        </div>
        <div class="df-header-actions">
          <button type="button" class="df-btn-add" onclick="addDateFilterRow()">+ Agregar filtro de fecha</button>
          <button type="button" class="df-btn-clear" id="df-btn-clear" style="display:none;" onclick="clearAllDateFilters()">✕ Limpiar fechas</button>
        </div>
      </div>

      <!-- Barra de Filtros Rápidos -->
      <div class="df-quick-bar">
        <div class="df-quick-label">
          <span style="color: #f59e0b;">⚡</span>
          <span>Filtros Rápidos:</span>
        </div>
        <div class="df-quick-group" id="qg-reg-months">
          <span style="font-size: 11px; font-weight: 600; color: #3B5B75;">📥 Registradas últimos</span>
          <select id="df-quick-months" class="df-quick-select" onchange="applyQuickDateFilter('reg_months', this.value)">
            <option value="1">1 mes</option>
            <option value="2">2 meses</option>
            <option value="3" selected>3 meses</option>
            <option value="4">4 meses</option>
            <option value="5">5 meses</option>
            <option value="6">6 meses</option>
          </select>
          <button type="button" class="df-quick-btn-sub" id="btn-quick-reg" onclick="applyQuickDateFilter('reg_months')">Aplicar</button>
        </div>
        <button type="button" class="df-quick-btn" id="btn-quick-2026" onclick="applyQuickDateFilter('year_2026')">
          📅 Todo lo solicitado 2026
        </button>
        <button type="button" class="df-quick-btn" id="btn-quick-plan-fin" onclick="applyQuickDateFilter('plan_fin_month')">
          🎯 Terminan este mes (Planificación)
        </button>
        <button type="button" class="df-quick-btn" id="btn-quick-est-fin" onclick="applyQuickDateFilter('est_fin_month')">
          ⏱️ Terminan este mes (Estimación)
        </button>
        <button type="button" class="df-quick-btn" id="btn-quick-plan-ini" onclick="applyQuickDateFilter('plan_ini_month')">
          🚀 Inician este mes (Planificación)
        </button>
      </div>
      <div id="df-rows-container" class="df-rows-container"></div>
    </div>
  </div>

  <!-- Card Principal: Reporte por VP del Área Solicitante -->
  <div class="report-card">
    <div class="report-card-title">
      <span>👥 Reporte por VP del Área Solicitante</span>
    </div>

    <!-- Toggle Header: Pipeline Estadístico -->
    <div class="section-header">
      <div style="display: flex; align-items: center; gap: 8px;">
        <span>📊 PIPELINE ESTADÍSTICO DE INICIATIVAS</span>
        <span style="font-size: 10.5px; font-weight: 700; color: #FC6246; background: #FFF1EE; padding: 2px 8px; border-radius: 12px;">
          ${dataFiltered.length} iniciativas
        </span>
      </div>
    </div>

    <!-- 4 Tarjetas de Fases -->
    <div class="phase-grid" id="phase-cards-container"></div>


    <!-- Cronograma Timeline Gantt -->
    <div class="timeline-container" id="timeline-section">
      <div class="timeline-header">
        <div style="display: flex; align-items: center; gap: 8px;">
          <span>Cronograma de Iniciativas (Timeline Gantt)</span>
          <span id="timeline-count-badge" style="font-size: 11px; font-weight: 700; color: #FC6246; background: #FFF1EE; padding: 2px 8px; border-radius: 12px;">
            ${dataFiltered.length} iniciativas
          </span>
          <span style="display: inline-flex; align-items: center; gap: 4px; font-size: 10.5px; font-weight: 600; color: #3B5B75; background: #F3F7FA; padding: 2px 8px; border-radius: 12px; border: 1px solid #C2D4E2;">✋ Clic y arrastra para moverte</span>
        </div>
        <div class="no-print" style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px;">
          <div id="am-multiselect-wrap" class="am-ms-wrap"></div>
          <div style="display: inline-flex; align-items: center; gap: 5px;">
            <span style="font-size: 11px; font-weight: 600; color: #7893A8;">Tipo de iniciativa:</span>
            <select id="filter-tipo-iniciativa" class="tl-select-filter" onchange="onTimelineFlagFilterChange()">
              <option value="ALL">Todos</option>
              <option value="Regulatoria">Regulatoria</option>
              <option value="Seguridad TI">Seguridad TI</option>
              <option value="ITSM">ITSM</option>
              <option value="Otro">Otro</option>
            </select>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: '#7893A8' }}>SPO:</span>
            <select id="filter-spo" class="tl-select-filter" onchange="onTimelineFlagFilterChange()">
              <option value="ALL">Todos</option>
              <option value="SI">Sí</option>
              <option value="NO">No</option>
            </select>
          </div>
          <div style="display: inline-flex; align-items: center; gap: 5px;">
            <span style="font-size: 11px; font-weight: 600; color: #7893A8;">Requiere presupuesto:</span>
            <select id="filter-budget" class="tl-select-filter" onchange="onTimelineFlagFilterChange()">
              <option value="ALL">Todos</option>
              <option value="SI">Sí (con estimación S/ o $)</option>
              <option value="NO">No (sin estimación)</option>
            </select>
          </div>
          <div style="display: inline-flex; align-items: center; gap: 5px;">
            <span style="font-size: 11px; font-weight: 600; color: #7893A8;">Dirección solicitante:</span>
            <select id="filter-direccion" class="tl-select-filter" onchange="onTimelineFlagFilterChange()" style="max-width: 210px;">
              <option value="ALL">Todas</option>
            </select>
          </div>
          <input type="text" id="filter-search" placeholder="🔍 Buscar ID, título..." style="font-size: 11px; padding: 4px 8px; border: 1px solid var(--border); border-radius: 6px; width: 180px;">
          <button id="btn-clear-filters" style="display: none; background: #F3F7FA; border: 1px solid var(--border); color: #3B5B75; font-size: 11px; font-weight: 700; padding: 4px 8px; border-radius: 6px; cursor: pointer;" onclick="clearAllFilters()">✕ Restablecer</button>
        </div>
      </div>

      <div class="filter-banner" id="active-filter-banner" style="display: none;">
        <div style="display: flex; align-items: center; gap: 8px;">
          <span style="font-size: 10px; font-weight: 800; text-transform: uppercase; padding: 2px 8px; border-radius: 4px; background: #FC6246; color: white;">Filtro Activo</span>
          <span style="font-size: 12px; font-weight: 700; color: #0B4670;" id="filter-banner-text"></span>
        </div>
        <button style="background: white; border: 1px solid #C2D4E2; color: #3B5B75; font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 6px; cursor: pointer;" onclick="clearAllFilters()">✕ Ver todas las fases</button>
      </div>

      <div class="timeline-body">
        <table class="timeline-table">
          <thead>
            <tr>
              <th class="col-sticky-id" style="width: 55px; min-width: 55px;">ID</th>
              <th class="col-sticky-title" style="width: 280px; min-width: 280px;">Iniciativa</th>
              <th style="width: 140px; min-width: 140px;">Fase / Etapa</th>
              <th style="width: 80px; min-width: 80px;">Inicio</th>
              <th style="width: 80px; min-width: 80px;">Fin</th>
              <th id="gantt-header-th" style="padding: 0; min-width: var(--gantt-width); width: var(--gantt-width); position: relative; height: 74px; overflow: visible;">
                <div id="gantt-month-headers" style="position: relative; width: 100%; height: 74px;"></div>
              </th>
            </tr>
          </thead>
          <tbody id="timeline-tbody"></tbody>
        </table>
      </div>
    </div>
  </div>

  <!-- Modal de Detalle Completo de la Iniciativa -->
  <div class="detail-modal-overlay" id="detail-modal-overlay" onclick="closeDetailModal(event)">
    <div class="detail-modal-card" onclick="event.stopPropagation()">
      <div class="detail-modal-header">
        <div style="display: flex; align-items: center; gap: 10px;">
          <div style="width: 32px; height: 32px; border-radius: 8px; background: #07698E; color: white; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 13px;">
            TI
          </div>
          <div>
            <h3 style="font-size: 14px; font-weight: 800; color: #0B4670; margin: 0;">Detalle Completo de la Iniciativa</h3>
            <p style="font-size: 11px; color: #7893A8; margin: 0;">Todos los campos, registros y enlaces del archivo Excel</p>
          </div>
        </div>
        <button onclick="closeDetailModal()" style="background: none; border: none; font-size: 18px; color: #7893A8; cursor: pointer; padding: 4px 8px; border-radius: 6px;">✕</button>
      </div>
      <div class="detail-modal-body" id="detail-modal-content"></div>
      <div class="detail-modal-footer">
        <button onclick="closeDetailModal()" style="padding: 7px 16px; background: #F3F7FA; color: #334155; border: 1px solid var(--border-dark); border-radius: 6px; font-size: 11.5px; font-weight: 700; cursor: pointer;">
          Cerrar
        </button>
      </div>
    </div>
  </div>

  <!-- PIE DE PÁGINA LAUREATE OFICIAL -->
  <footer class="page-footer">
    <div style="display:flex;align-items:center;gap:12px;">
      <svg aria-hidden="true" fill="none" height="20" viewbox="0 0 22 28" width="16">
        <path d="M11 0 C11 0 0 6 0 16 C0 22.6 4.8 27.4 11 28 C11 28 11 15.5 20.5 9 C20.5 9 17.5 0 11 0Z" fill="#FC6246"></path>
        <path d="M11 28 C11 28 11 15 3.5 10" opacity="0.5" stroke="#FC6246" stroke-linecap="round" stroke-width="1.4"></path>
      </svg>
      <div class="footer-text">Para consultas o escalar algún pendiente, contacte al equipo de Business Partner.<br/><strong>Dirección de Proyectos VP TTD</strong></div>
    </div>
    <div style="display:flex;gap:16px;align-items:center;">
      <button onclick="exportarExcel()" style="padding:8px 16px;background:var(--orange);color:#fff;border:none;border-radius:8px;font-family:'Montserrat',sans-serif;font-size:11px;font-weight:700;cursor:pointer;letter-spacing:.5px;">⬇ Exportar a Excel</button>
      <div class="footer-mail">IniciativasTTD@Laureate.pe</div>
    </div>
  </footer>
  </div><!-- .main-content -->

  <!-- Runtime JS Interactivo -->
  <script>
    const RAW_DATA = ${serializedIniciativas};
    const ALL_VPS = ${serializedAllVPs};
    let initialDateFilters = ${serializedDateFilters};
    let dateFilters = Array.isArray(initialDateFilters) ? JSON.parse(JSON.stringify(initialDateFilters)) : [];
    let dfIdCounter = Date.now();

    const DATE_FILTER_FIELDS = [
      { key: 'fecha_inicio_planificada', label: 'Fecha Inicio Planificada' },
      { key: 'fecha_fin_planificada', label: 'Fecha Fin Planificada' },
      { key: 'fecha_pase_produccion', label: 'Fecha Pase a Producción' },
      { key: 'fecha_conformidad', label: 'Fecha de Conformidad' },
      { key: 'fecha_registro', label: 'Fecha de Registro' },
      { key: 'fecha_entrega_requerida', label: 'Fecha Entrega Requerida' },
      { key: 'fecha_asignacion', label: 'Fecha Asignación LD' },
      { key: 'fecha_inicio_estimacion', label: 'Fecha Inicio Estimación' },
      { key: 'fecha_fin_estimacion', label: 'Fecha Fin Estimación' },
      { key: 'fecha_inicio_reestimacion', label: 'Fecha Inicio Re-estimación' },
      { key: 'fecha_fin_reestimacion', label: 'Fecha Fin Re-estimación' },
      { key: 'fecha_eliminacion', label: 'Fecha de Eliminación' },
      { key: 'fecha_inicio_real', label: 'Fecha Inicio Real' },
      { key: 'fecha_fin_real', label: 'Fecha Fin Real' }
    ];

    const PHASE_ETAPAS = {
      1: ['por_estimar', 'por_aprobar_estimacion', 'por_reestimar'],
      2: ['por_planificar', 'aprobar_planificacion', 'por_aprobar_planificacion', 'por_habilitar_presupuesto'],
      3: ['planificadas', 'planificada', 'implementadas', 'implementada', 'por_iniciar', 'en_ejecucion', 'terminado', 'detenido'],
      'observaciones': ['registro_incompleto', 'eliminadas', 'eliminada']
    };

    function getPhaseEtapasInDataset(targetPhase) {
      const stagesFound = new Set();
      RAW_DATA.forEach(i => {
        if (i.etapa_actual && getPhase(i.etapa_actual) === targetPhase) {
          stagesFound.add(i.etapa_actual);
        }
      });
      if (stagesFound.size === 0 && PHASE_ETAPAS[targetPhase]) {
        PHASE_ETAPAS[targetPhase].forEach(s => stagesFound.add(s));
      }
      return Array.from(stagesFound);
    }

    function getActivePhases() {
      const drop = document.getElementById('ms-drop-estado');
      const totalCount = drop ? drop.querySelectorAll('input[type="checkbox"]').length : 0;
      if (selectedEstados.size === 0 || (totalCount > 0 && selectedEstados.size === totalCount)) return [];
      const set = new Set();
      selectedEstados.forEach(est => {
        const p = getPhase(est);
        if (p !== null && p !== undefined) set.add(p);
      });
      return Array.from(set);
    }

    let searchQuery = '';

    // Filtros superiores multiselector (Conjuntos de valores seleccionados)
    let selectedVPs = new Set();
    let selectedDirecciones = new Set();
    let selectedInstituciones = new Set();
    let selectedITBPs = new Set();
    let selectedEstados = new Set();
    let selectedLideres = new Set();

    // Meses en español
    const MONTH_NAMES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];

    // Clasificación fiel y exacta por texto de la Columna AM
    function classifyGroupAM(i) {
      const rawVal = i.proyecto_o_req || (i.raw_fields && (
        i.raw_fields['Indicar si es Proyecto o Requerimiento No BAU'] ||
        i.raw_fields['Proyecto o Requerimiento No BAU'] ||
        i.raw_fields['Proyecto o Requerimiento'] ||
        i.raw_fields['Indicar si es Proyecto o Requerimiento no catalogado'] ||
        i.raw_fields['Proyecto o Req. No catalogado'] ||
        i.raw_fields['Proyecto o Req. no catalogado'] ||
        i.raw_fields['Proyecto o Req'] ||
        i.raw_fields['No BAU']
      ));
      if (!rawVal) return 'Sin Clasificar';
      const s = String(rawVal).trim();
      const lower = s.toLowerCase();
      if (!s || lower === 'null' || lower === 'undefined' || lower === 'vacio' || lower === '(vacio)' || lower === '(sin asignar)' || lower.startsWith('http://') || lower.startsWith('https://')) {
        return 'Sin Clasificar';
      }
      return s;
    }

    const AM_PALETTES = [
      { headerBg: '#E6F3F7', headerBorder: '#C2D4E2', headerText: '#0B4670' },
      { headerBg: '#F3F7FA', headerBorder: '#C2D4E2', headerText: '#334155' }
    ];

    function getGroupAMStyle(key, idx) {
      if (key === 'Sin Clasificar') {
        return {
          title: 'Sin Clasificar',
          headerBg: '#fffbeb',
          headerBorder: '#fde68a',
          headerText: '#b45309'
        };
      }
      const p = AM_PALETTES[idx % AM_PALETTES.length];
      return {
        title: key,
        ...p
      };
    }

    let collapsedGroups = {};

    function toggleGroupCollapse(key) {
      collapsedGroups[key] = !collapsedGroups[key];
      renderTimeline(false);
    }

    function getPhase(etapa) {
      if (!etapa) return 1;
      const e = String(etapa).toLowerCase().trim();
      if (['por_estimar', 'por_aprobar_estimacion', 'por_reestimar'].includes(e)) return 1;
      if (['por_planificar', 'aprobar_planificacion', 'por_aprobar_planificacion', 'por_habilitar_presupuesto'].includes(e)) return 2;
      if (['planificadas', 'planificada', 'implementadas', 'implementada', 'por_iniciar', 'en_ejecucion', 'terminado', 'detenido'].includes(e)) return 3;
      if (['eliminadas', 'eliminada', 'registro_incompleto'].includes(e)) return 'observaciones';
      return 1;
    }

    function getEtapaLabel(etapa) {
      if (!etapa) return 'Sin etapa';
      const map = {
        'registro_incompleto': 'Registro incompleto',
        'por_estimar': 'Por estimar',
        'por_aprobar_estimacion': 'Por aprobar estimación',
        'por_reestimar': 'Por reestimar',
        'por_habilitar_presupuesto': 'Habilitar presupuesto',
        'por_planificar': 'Por planificar',
        'aprobar_planificacion': 'Por aprobar planificación',
        'por_aprobar_planificacion': 'Por aprobar planificación',
        'planificadas': 'Planificadas',
        'planificada': 'Planificadas',
        'por_iniciar': 'Por iniciar',
        'en_ejecucion': 'En ejecución',
        'terminado': 'Terminado',
        'detenido': 'Detenido',
        'implementadas': 'Implementadas',
        'implementada': 'Implementadas',
        'eliminadas': 'Eliminadas',
        'eliminada': 'Eliminadas'
      };
      return map[etapa] || etapa.replace(/_/g, ' ');
    }

    function parseDate(val) {
      if (!val) return null;
      try {
        const d = new Date(val);
        return isNaN(d.getTime()) ? null : d;
      } catch { return null; }
    }

    function fmtDate(d) {
      if (!d) return '—';
      const dt = typeof d === 'string' ? parseDate(d) : d;
      if (!dt) return '—';
      const dd = String(dt.getDate()).padStart(2, '0');
      const mm = String(dt.getMonth() + 1).padStart(2, '0');
      const yyyy = dt.getFullYear();
      return \`\${dd}/\${mm}/\${yyyy}\`;
    }

    function fmtMoneyUSD(v) {
      if (v === null || v === undefined || isNaN(v)) return '—';
      return '$ ' + Number(v).toLocaleString('en-US');
    }
    function fmtMoneyPEN(v) {
      if (v === null || v === undefined || isNaN(v)) return '—';
      return 'S/ ' + Number(v).toLocaleString('es-PE');
    }

    function getResponsable(i) {
      const e = (i.etapa_actual || '').toLowerCase();
      if (['por_aprobar_estimacion', 'por_habilitar_presupuesto', 'aprobar_planificacion', 'por_aprobar_planificacion'].includes(e)) {
        return 'Negocio';
      }
      if (['por_estimar', 'por_reestimar', 'por_planificar', 'planificadas', 'planificada', 'en_ejecucion', 'por_iniciar'].includes(e)) {
        return 'IT';
      }
      return 'None';
    }

    function getFrenteName(i) {
      let raw = '';
      if (i.frente && i.frente.trim()) raw = i.frente.trim();
      else if (i.raw_fields) {
        const rf = i.raw_fields['Ecosistema'] || i.raw_fields['ecosistema'] || i.raw_fields['Dominio'] || i.raw_fields['dominio'];
        if (rf && typeof rf === 'string' && rf.trim()) raw = rf.trim();
      }
      if (!raw && i.pilar_estrategico && i.pilar_estrategico.trim()) raw = i.pilar_estrategico.trim();
      if (!raw && i.lider_dominio && i.lider_dominio.trim()) raw = i.lider_dominio.trim();
      if (!raw && i.institucion && i.institucion.trim()) raw = i.institucion.trim();
      if (!raw) return 'General / Otros';
      return raw.charAt(0).toUpperCase() + raw.slice(1);
    }

    function getMilestoneDate(i) {
      const phase = getPhase(i.etapa_actual);
      if (phase === 3) return i.fecha_fin_planificada || i.fecha_fin_real || i.fecha_inicio_planificada || i.fecha_entrega_requerida || null;
      if (phase === 2) return i.fecha_fin_planificada || i.fecha_inicio_planificada || i.fecha_entrega_requerida || null;
      if (phase === 1) return i.fecha_fin_estimacion || i.fecha_inicio_estimacion || i.fecha_entrega_requerida || null;
      return i.fecha_eliminacion || null;
    }

    // Modal de Detalle Completo de la Iniciativa (idéntico a la versión web, con Descripción y Contexto desplegada por defecto)
    let dmState = {
      ini: null,
      activeTab: 'secciones',
      fieldSearch: '',
      narrativeOpen: true,
      registroOpen: false,
      estimacionOpen: true,
      openSections: {}
    };

    const DM_PIPELINE_STEPS = [
      { key: 'por_estimar', label: 'Por Estimar', short: 'Estimar' },
      { key: 'por_aprobar_estimacion', label: 'Ap. Estimación', short: 'Ap. Est.' },
      { key: 'por_habilitar_presupuesto', label: 'Hab. Presupuesto', short: 'Presup.' },
      { key: 'por_planificar', label: 'Por Planificar', short: 'Planificar' },
      { key: 'aprobar_planificacion', label: 'Ap. Planificación', short: 'Ap. Plan.' },
      { key: 'planificadas', label: 'Planificadas', short: 'Planificada' },
      { key: 'implementadas', label: 'Implementadas', short: 'Implementada' }
    ];

    function dmNormalizeEtapaForStepper(etapa) {
      const e = String(etapa || '').toLowerCase().trim();
      if (e === 'por_aprobar_planificacion') return 'aprobar_planificacion';
      if (['planificada', 'por_iniciar', 'en_ejecucion', 'detenido'].includes(e)) return 'planificadas';
      if (['implementada', 'terminado'].includes(e)) return 'implementadas';
      if (e === 'eliminada') return 'eliminadas';
      return e;
    }

    function dmEsc(val) {
      if (val === null || val === undefined) return '';
      return String(val)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function dmFmtDate(d) {
      if (!d) return null;
      const dt = typeof d === 'string' ? parseDate(d) : d;
      if (!dt) {
        const s = String(d).trim();
        return s ? s : null;
      }
      const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
      const dd = String(dt.getDate()).padStart(2, '0');
      const mmm = months[dt.getMonth()];
      const yyyy = dt.getFullYear();
      return \`\${dd} \${mmm} \${yyyy}\`;
    }

    function dmFmtDateTime(d) {
      if (!d) return null;
      const dt = typeof d === 'string' ? parseDate(d) : d;
      if (!dt) return dmFmtDate(d);
      const base = dmFmtDate(dt);
      const hh = dt.getHours();
      const mm = dt.getMinutes();
      if (hh === 0 && mm === 0) return base;
      return \`\${base} \${String(hh).padStart(2, '0')}:\${String(mm).padStart(2, '0')}\`;
    }

    function dmFmtMoneyUSD(v) {
      if (v === null || v === undefined || v === '' || isNaN(Number(v))) return null;
      return '$ ' + Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 });
    }

    function dmFmtMoneyPEN(v) {
      if (v === null || v === undefined || v === '' || isNaN(Number(v))) return null;
      return 'S/ ' + Number(v).toLocaleString('es-PE', { maximumFractionDigits: 0 });
    }

    function dmGetRawVal(ini, ...keys) {
      if (!ini || !ini.raw_fields) return null;
      const entries = Object.keys(ini.raw_fields);
      for (const key of keys) {
        const normSearch = key.toLowerCase().replace(/[\\r\\n\\s]+/g, ' ').trim();
        const found = entries.find(k => k.toLowerCase().replace(/[\\r\\n\\s]+/g, ' ').trim() === normSearch);
        if (found !== undefined && ini.raw_fields[found] !== undefined && ini.raw_fields[found] !== null && ini.raw_fields[found] !== '') {
          return ini.raw_fields[found];
        }
      }
      return null;
    }

    function dmFormatValueHtml(val) {
      if (val === null || val === undefined || val === '' || val === '—') {
        return '<span style="color:#C2D4E2;font-style:italic;font-weight:400;">—</span>';
      }
      const str = String(val).trim();
      if (!str || str === '—') {
        return '<span style="color:#C2D4E2;font-style:italic;font-weight:400;">—</span>';
      }
      if (/^https?:\\/\\//i.test(str)) {
        const parts = str.split(/\\s+/).filter(Boolean);
        return parts.map(p => {
          if (/^https?:\\/\\//i.test(p)) {
            const safeUrl = dmEsc(p);
            const shortUrl = p.length > 55 ? p.slice(0, 52) + '…' : p;
            return \`<a href="\${safeUrl}" target="_blank" rel="noopener noreferrer" style="color:#07698E;text-decoration:underline;word-break:break-all;">\${dmEsc(shortUrl)} ↗</a>\`;
          }
          return dmEsc(p);
        }).join('<br/>');
      }
      return dmEsc(str).replace(/\\n/g, '<br/>');
    }

    function dmGetHighlight(label) {
      const norm = String(label || '').toLowerCase().trim();
      if (norm.includes('costo') && (norm.includes('dólares') || norm.includes('dolares') || norm.includes('usd'))) {
        return {
          badge: 'USD',
          bg: 'linear-gradient(135deg,#E5F8F7 0%,#DCF6F5 100%)',
          border: '#6ee7b7',
          labelColor: '#065f46',
          badgeBg: '#DCF6F5',
          badgeColor: '#065f46',
          badgeBorder: '#6ee7b7',
          valStyle: 'color:#064e3b;font-weight:800;font-family:monospace;font-size:13px;'
        };
      }
      if (norm.includes('costo') && (norm.includes('soles') || norm.includes('pen'))) {
        return {
          badge: 'PEN',
          bg: 'linear-gradient(135deg,#E6F3F7 0%,#E6F3F7 100%)',
          border: '#07698E',
          labelColor: '#0B4670',
          badgeBg: '#E6F3F7',
          badgeColor: '#0B4670',
          badgeBorder: '#07698E',
          valStyle: 'color:#172554;font-weight:800;font-family:monospace;font-size:13px;'
        };
      }
      if (norm.includes('fecha inicio') && norm.includes('estimaci')) {
        return {
          badge: 'Inicio Est.',
          bg: 'linear-gradient(135deg,#fffbeb 0%,#fef3c7 100%)',
          border: '#fcd34d',
          labelColor: '#92400e',
          badgeBg: '#fef3c7',
          badgeColor: '#92400e',
          badgeBorder: '#fcd34d',
          valStyle: 'color:#451a03;font-weight:700;font-family:monospace;font-size:11.5px;'
        };
      }
      if (norm.includes('fecha fin') && norm.includes('estimaci')) {
        return {
          badge: 'Fin Est.',
          bg: 'linear-gradient(135deg,#fffbeb 0%,#fef3c7 100%)',
          border: '#fcd34d',
          labelColor: '#92400e',
          badgeBg: '#fef3c7',
          badgeColor: '#92400e',
          badgeBorder: '#fcd34d',
          valStyle: 'color:#451a03;font-weight:700;font-family:monospace;font-size:11.5px;'
        };
      }
      if (norm.includes('tiempo estimado') || (norm.includes('duración') && norm.includes('meses'))) {
        return {
          badge: 'Duración',
          bg: 'linear-gradient(135deg,#E8F0F6 0%,#E8F0F6 100%)',
          border: '#c4b5fd',
          labelColor: '#5b21b6',
          badgeBg: '#E8F0F6',
          badgeColor: '#5b21b6',
          badgeBorder: '#c4b5fd',
          valStyle: 'color:#2e1065;font-weight:800;font-family:monospace;font-size:13px;'
        };
      }
      if (norm.includes('fecha inicio') && norm.includes('planificad')) {
        return {
          badge: 'Inicio Plan.',
          bg: 'linear-gradient(135deg,#f0fdfa 0%,#ccfbf1 100%)',
          border: '#5eead4',
          labelColor: '#115e59',
          badgeBg: '#ccfbf1',
          badgeColor: '#115e59',
          badgeBorder: '#5eead4',
          valStyle: 'color:#042f2e;font-weight:700;font-family:monospace;font-size:11.5px;'
        };
      }
      if (norm.includes('fecha fin') && norm.includes('planificad')) {
        return {
          badge: 'Fin Plan.',
          bg: 'linear-gradient(135deg,#f0fdfa 0%,#ccfbf1 100%)',
          border: '#5eead4',
          labelColor: '#115e59',
          badgeBg: '#ccfbf1',
          badgeColor: '#115e59',
          badgeBorder: '#5eead4',
          valStyle: 'color:#042f2e;font-weight:700;font-family:monospace;font-size:11.5px;'
        };
      }
      return null;
    }

    function dmBuildAllRawEntries(t) {
      const map = new Map();
      if (t.id) map.set('ID', t.id);
      if (t.titulo) map.set('Título de la Iniciativa', t.titulo);
      if (t.etapa_actual) map.set('Etapa Actual', getEtapaLabel(t.etapa_actual));
      if (t.objetivo) map.set('Objetivo', t.objetivo);
      if (t.institucion) map.set('Institución', t.institucion);
      if (t.vp_solicitante) map.set('VP del Área Solicitante', t.vp_solicitante);
      if (t.direccion_solicitante) map.set('Dirección del Área Solicitante', t.direccion_solicitante);
      if (t.priorizacion_vp) map.set('Priorización VP', t.priorizacion_vp);
      if (t.usuario_negocio) map.set('Usuario Solicitante del Negocio', t.usuario_negocio);
      if (t.it_bp) map.set('IT BP', t.it_bp);
      if (t.fecha_registro) map.set('Fecha de Registro', dmFmtDateTime(t.fecha_registro));
      if (t.fecha_entrega_requerida) map.set('Fecha Entrega Requerida', dmFmtDate(t.fecha_entrega_requerida));
      if (t.proyecto_spo) map.set('Proyecto SPO', t.proyecto_spo);
      if (t.tipo_iniciativa) map.set('Tipo de Iniciativa', t.tipo_iniciativa);
      if (t.pilar_estrategico) map.set('Pilar Estratégico', t.pilar_estrategico);
      if (t.estabilizacion_sis) map.set('Estabilización SIS', t.estabilizacion_sis);
      if (t.usuarios_beneficiados) map.set('Usuarios Beneficiados', t.usuarios_beneficiados);
      if (t.beneficio_cuantitativo) map.set('Beneficio Cuantitativo', t.beneficio_cuantitativo);
      if (t.complejidad) map.set('Complejidad', t.complejidad);
      if (t.lider_dominio) map.set('Líder de Dominio', t.lider_dominio);
      if (t.asignado_por) map.set('Asignado por', t.asignado_por);
      if (t.fecha_asignacion) map.set('Fecha Asignación', dmFmtDate(t.fecha_asignacion));
      if (t.duracion_meses !== null && t.duracion_meses !== undefined) map.set('Tiempo Estimado (meses)', t.duracion_meses);
      if (t.tiempo_estimado !== null && t.tiempo_estimado !== undefined) map.set('Tiempo Estimado', t.tiempo_estimado);
      if (t.costo_usd !== null && t.costo_usd !== undefined) map.set('Costo en Dólares (USD)', dmFmtMoneyUSD(t.costo_usd));
      if (t.costo_soles !== null && t.costo_soles !== undefined) map.set('Costo en Soles (PEN)', dmFmtMoneyPEN(t.costo_soles));
      if (t.tipo_recurso) map.set('Tipo de Recurso', t.tipo_recurso);
      if (t.proyecto_o_req) map.set('Proyecto o Requerimiento', t.proyecto_o_req);
      if (t.estatus_estimacion) map.set('Estatus Estimación', t.estatus_estimacion);
      if (t.fecha_inicio_estimacion) map.set('Fecha Inicio Estimación', dmFmtDate(t.fecha_inicio_estimacion));
      if (t.fecha_fin_estimacion) map.set('Fecha Fin Estimación', dmFmtDate(t.fecha_fin_estimacion));
      if (t.fecha_inicio_reestimacion) map.set('Fecha Inicio Reestimación', dmFmtDate(t.fecha_inicio_reestimacion));
      if (t.fecha_fin_reestimacion) map.set('Fecha Fin Reestimación', dmFmtDate(t.fecha_fin_reestimacion));
      if (t.accion_brm) map.set('Acción BRM', t.accion_brm);
      if (t.prioridad_brm) map.set('Prioridad BRM', t.prioridad_brm);
      if (t.fecha_inicio_planificada) map.set('Fecha Inicio Planificada', dmFmtDate(t.fecha_inicio_planificada));
      if (t.fecha_fin_planificada) map.set('Fecha Fin Planificada', dmFmtDate(t.fecha_fin_planificada));
      if (t.impacto_sox) map.set('Impacto SOX', t.impacto_sox);
      if (t.aprobar_estimacion) map.set('Aprobar Estimación', t.aprobar_estimacion);
      if (t.presupuesto_habilitado) map.set('Presupuesto Habilitado', t.presupuesto_habilitado);
      if (t.planificacion_aprobada) map.set('Planificación Aprobada', t.planificacion_aprobada);
      if (t.fecha_pase_produccion) map.set('Fecha Pase a Producción', dmFmtDate(t.fecha_pase_produccion));
      if (t.persona_conformidad) map.set('Persona que da Conformidad', t.persona_conformidad);
      if (t.fecha_conformidad) map.set('Fecha de Conformidad', dmFmtDate(t.fecha_conformidad));
      if (t.fecha_eliminacion) map.set('Fecha de Eliminación', dmFmtDate(t.fecha_eliminacion));
      if (t.motivo_eliminacion) map.set('Motivo de Eliminación', t.motivo_eliminacion);

      if (t.raw_fields) {
        Object.entries(t.raw_fields).forEach(([k, v]) => {
          if (v !== undefined && v !== null && v !== '') {
            map.set(k, v);
          }
        });
      }
      return Array.from(map.entries()).map(([key, value]) => ({ key, value }));
    }

    function dmBuildNarrativeFields(t) {
      const list = [];
      if (t.objetivo) list.push({ label: 'Objetivo de la Iniciativa', value: t.objetivo });
      const descProb = dmGetRawVal(t, 'Descripción del problema o desafío', 'Descripción del problema', 'Descripcion');
      if (descProb) list.push({ label: 'Descripción del Problema o Desafío', value: descProb });
      const sitDes = dmGetRawVal(t, 'Situación deseada', 'Situacion deseada');
      if (sitDes) list.push({ label: 'Situación Deseada', value: sitDes });
      const procImp = dmGetRawVal(t, 'Procesos y áreas impactadas', 'Procesos impactados');
      if (procImp) list.push({ label: 'Procesos y Áreas Impactadas', value: procImp });
      const asunc = dmGetRawVal(t, 'Asunciones', 'Supuestos');
      if (asunc) list.push({ label: 'Asunciones y Supuestos', value: asunc });
      const coments = dmGetRawVal(t, 'Comentarios', 'Comentarios_1', 'Comentarios_2', 'Comentarios_3');
      if (coments) list.push({ label: 'Comentarios Adicionales', value: coments });
      return list;
    }

    function dmBuildSections(t) {
      const normEtapa = dmNormalizeEtapaForStepper(t.etapa_actual);
      const tiempoEst = t.tiempo_estimado ?? t.duracion_meses ?? dmGetRawVal(t, 'Tiempo estimado (meses)', 'Tiempo estimado\\r\\n(meses)', 'Tiempo estimado\\n(meses)', 'Tiempo estimado', 'Tiempo Estimado (meses)', 'Tiempo Estimado');
      const sections = [
        {
          etapaKey: 'registro',
          title: '1 · Registro de la Iniciativa (Datos Generales & Clasificación)',
          icon: '📋',
          fields: [
            { label: 'ID Iniciativa', value: String(t.id).padStart(4, '0') },
            { label: 'Fecha de Registro', value: dmFmtDateTime(t.fecha_registro) },
            { label: 'Institución', value: t.institucion },
            { label: 'VP Solicitante', value: t.vp_solicitante },
            { label: 'Dirección del área solicitante', value: t.direccion_solicitante ?? dmGetRawVal(t, 'Dirección del área solicitante', 'Direccion del area solicitante', 'Dirección solicitante') },
            { label: 'Priorización VP', value: t.priorizacion_vp ?? dmGetRawVal(t, 'Priorización VP', 'Priorizacion VP') },
            { label: 'Usuario / Gerencia Solicitante', value: t.usuario_negocio },
            { label: 'Correo Solicitante', value: dmGetRawVal(t, 'Correo electrónico', 'Email', 'Correo') },
            { label: 'Nombre Solicitante', value: dmGetRawVal(t, 'Nombre') },
            { label: 'IT BP Responsable', value: t.it_bp || t.it_business_partner },
            { label: 'Fecha Entrega Requerida', value: dmFmtDate(t.fecha_entrega_requerida) },
            { label: 'Tipo de Iniciativa', value: t.tipo_iniciativa },
            { label: 'Pilar Estratégico', value: t.pilar_estrategico },
            { label: 'Proyecto o Requerimiento (No BAU)', value: t.proyecto_o_req },
            { label: 'Funcionalidad Nueva', value: t.funcionalidad_nueva },
            { label: 'Proyecto SPO', value: t.proyecto_spo },
            { label: 'Workstream SPO', value: dmGetRawVal(t, 'Workstream del proyecto SPO', 'Workstream') },
            { label: 'ID SPO', value: dmGetRawVal(t, 'ID SPO') },
            { label: 'Estabilización de Procesos SIS', value: t.estabilizacion_sis },
            { label: 'Impacto SOX', value: t.impacto_sox },
            { label: 'Puntaje Sugerido', value: dmGetRawVal(t, 'Puntaje Sugerido', 'Puntaje sugerido', 'Puntaje') },
            { label: 'Usuarios Beneficiados / Afectados', value: t.usuarios_beneficiados },
            { label: 'Beneficio Cuantitativo', value: t.beneficio_cuantitativo },
            { label: 'Beneficios Cualitativos', value: dmGetRawVal(t, 'Beneficios cualitativos') },
            { label: 'Evidencia de Aprobación VP / Director', value: dmGetRawVal(t, 'Evidencia de la aprobación del VP o Director', 'Evidencia de la aprobación', 'Aprobación') },
            { label: 'Adjuntos / Documentación', value: dmGetRawVal(t, 'Adjuntos', 'Adjuntar') }
          ]
        }
      ];

      if (normEtapa === 'registro_incompleto') {
        sections.push({
          etapaKey: 'registro_incompleto',
          title: 'Observación · Registro Incompleto',
          icon: '⚠️',
          fields: [
            { label: 'Motivo de Registro Incompleto', value: dmGetRawVal(t, 'Completar información', 'Motivo', 'STRING') },
            { label: 'Asignado por', value: t.asignado_por },
            { label: 'Fecha de Asignación', value: dmFmtDate(t.fecha_asignacion) },
            { label: 'Líder de Dominio Asignado', value: t.lider_dominio }
          ]
        });
      }

      sections.push({
        etapaKey: 'por_estimar',
        title: '2 · Estimación (Recursos, Costos & Planificación Inicial)',
        icon: '💲',
        fields: [
          { label: 'Líder de Dominio', value: t.lider_dominio },
          { label: 'Asignado por', value: t.asignado_por },
          { label: 'Fecha de Asignación al LD', value: dmFmtDate(t.fecha_asignacion) },
          { label: 'Complejidad Estimada', value: t.complejidad },
          { label: 'Tipo de Recurso', value: t.tipo_recurso },
          { label: 'Costo Dólares (USD)', value: dmFmtMoneyUSD(t.costo_usd) },
          { label: 'Costo Soles (PEN)', value: dmFmtMoneyPEN(t.costo_soles) },
          { label: 'Fecha Inicio Estimación', value: dmFmtDate(t.fecha_inicio_estimacion) },
          { label: 'Fecha Fin Estimación', value: dmFmtDate(t.fecha_fin_estimacion) },
          { label: 'Tiempo estimado (meses)', value: tiempoEst },
          { label: 'Asunciones', value: dmGetRawVal(t, 'Asunciones', 'Supuestos', 'Asunciones / Supuestos') },
          { label: 'Comentarios', value: dmGetRawVal(t, 'Comentarios', 'Comentario') },
          { label: 'Puntaje Sugerido', value: dmGetRawVal(t, 'Puntaje Sugerido', 'Puntaje sugerido', 'Puntaje') },
          { label: 'Beneficios Cualitativos', value: dmGetRawVal(t, 'Beneficios cualitativos', 'Beneficio cualitativo') },
          { label: 'Workstream SPO', value: dmGetRawVal(t, 'Workstream del proyecto SPO', 'Workstream') },
          { label: 'Evidencia de Aprobación', value: dmGetRawVal(t, 'Evidencia de la aprobación del VP o Director', 'Evidencia de la aprobación', 'Aprobación') },
          { label: 'Estatus Estimación', value: t.estatus_estimacion },
          { label: 'Acción BRM', value: t.accion_brm },
          { label: 'Prioridad BRM', value: t.prioridad_brm }
        ]
      });

      if (normEtapa === 'por_reestimar') {
        const reestUsd = dmGetRawVal(t, 'Costo total dolares');
        const reestPen = dmGetRawVal(t, 'Costo total Soles');
        sections.push({
          etapaKey: 'por_reestimar',
          title: 'Ajuste · Reestimación',
          icon: '🔄',
          fields: [
            { label: 'Motivo de Reestimación', value: dmGetRawVal(t, 'Motivo de Reestimación', 'Motivo de Reestimacion', 'Reestimación') },
            { label: 'Complejidad Reestimada', value: dmGetRawVal(t, 'Complejidad_1', 'Complejidad reestimación') },
            { label: 'Duración Reestimada (meses)', value: dmGetRawVal(t, 'Tiempo estimado\\r\\n(meses)_1', 'Tiempo estimado (meses)_1') },
            { label: 'Costo Total USD Reestimación', value: reestUsd ? dmFmtMoneyUSD(Number(reestUsd)) : null },
            { label: 'Costo Total Soles Reestimación', value: reestPen ? dmFmtMoneyPEN(Number(reestPen)) : null },
            { label: 'Fecha Inicio Reestimación', value: dmFmtDate(t.fecha_inicio_reestimacion) },
            { label: 'Fecha Fin Reestimación', value: dmFmtDate(t.fecha_fin_reestimacion) },
            { label: 'Estatus Reestimación', value: dmGetRawVal(t, 'Estatus Reestimación', 'Estatus Reestimacion') }
          ]
        });
      }

      sections.push(
        {
          etapaKey: 'por_aprobar_estimacion',
          title: '3 · Aprobación de Estimación',
          icon: '☑️',
          fields: [
            { label: 'Estado Aprobación Estimación', value: t.aprobar_estimacion ?? dmGetRawVal(t, 'Aprobar estimación', 'Aprobar estimacion', 'Aprobación de estimación') ?? '—' },
            { label: 'Fecha Máxima de Estimación', value: dmFmtDate(dmGetRawVal(t, 'Fecha máxima de estimación', 'Fecha maxima estimacion')) }
          ]
        },
        {
          etapaKey: 'por_habilitar_presupuesto',
          title: '4 · Habilitación de Presupuesto',
          icon: '💵',
          fields: [
            { label: 'Presupuesto Habilitado', value: t.presupuesto_habilitado ?? dmGetRawVal(t, 'Presupuesto Habilitado', 'Presupuesto habilitado', 'Habilitación de presupuesto', 'Presupuesto') ?? '—' }
          ]
        },
        {
          etapaKey: 'por_planificar',
          title: '5 · Planificación',
          icon: '📅',
          fields: [
            { label: 'Fecha Inicio Planificada', value: dmFmtDate(t.fecha_inicio_planificada) },
            { label: 'Fecha Fin Planificada', value: dmFmtDate(t.fecha_fin_planificada) }
          ]
        },
        {
          etapaKey: 'planificadas',
          title: '6 · Planificación y Pase a Producción',
          icon: '🗓️',
          fields: [
            { label: 'Planificación Aprobada', value: t.planificacion_aprobada ?? dmGetRawVal(t, 'Planificación aprobada', 'Planificacion aprobada', 'Aprobar planificación') ?? '—' },
            { label: 'Fecha Pase a Producción', value: dmFmtDate(t.fecha_pase_produccion) || dmFmtDate(dmGetRawVal(t, 'Fecha de pase a producción', 'Fecha pase a produccion', 'Pase a producción')) },
            { label: 'Comentarios Planificación', value: dmGetRawVal(t, 'Comentarios') }
          ]
        },
        {
          etapaKey: 'implementadas',
          title: '7 · Implementación y Conformidad',
          icon: '✅',
          fields: [
            { label: 'Persona que da Conformidad', value: t.persona_conformidad ?? dmGetRawVal(t, 'Persona que da conformidad', 'Persona conformidad', 'Conformidad') },
            { label: 'Fecha de Conformidad', value: dmFmtDate(t.fecha_conformidad) || dmFmtDate(dmGetRawVal(t, 'Fecha de conformidad', 'Fecha conformidad')) }
          ]
        }
      );

      if (normEtapa === 'eliminadas') {
        sections.push({
          etapaKey: 'eliminadas',
          title: 'Detalle de Eliminación',
          icon: '🗑️',
          fields: [
            { label: 'Fecha de Eliminación', value: dmFmtDate(t.fecha_eliminacion) || dmFmtDate(dmGetRawVal(t, 'Fecha de eliminación', 'Fecha eliminacion')) },
            { label: 'Motivo de Eliminación', value: t.motivo_eliminacion || dmGetRawVal(t, 'Motivo', 'Motivo de eliminación') }
          ]
        });
      }

      return sections;
    }

    function dmToggleNarrative() { dmState.narrativeOpen = !dmState.narrativeOpen; renderDetailModal(); }
    function dmToggleRegistro() { dmState.registroOpen = !dmState.registroOpen; renderDetailModal(); }
    function dmToggleEstimacion() { dmState.estimacionOpen = !dmState.estimacionOpen; renderDetailModal(); }
    function dmToggleSection(title) {
      const curr = dmState.openSections[title] !== undefined ? dmState.openSections[title] : true;
      dmState.openSections[title] = !curr;
      renderDetailModal();
    }
    function dmSetTab(tab) { dmState.activeTab = tab; renderDetailModal(); }
    function dmSetSearch(val) {
      dmState.fieldSearch = val;
      renderDetailModal(true);
    }
    function dmCopyAll(btn) {
      if (!dmState.ini) return;
      const entries = dmBuildAllRawEntries(dmState.ini);
      const text = entries.map(e => \`\${e.key}: \${e.value !== null && e.value !== undefined && e.value !== '' ? e.value : '—'}\`).join('\\n');
      navigator.clipboard.writeText(text);
      if (btn) {
        const prev = btn.innerHTML;
        btn.innerHTML = '✓ ¡Copiado!';
        btn.style.color = '#009994';
        setTimeout(() => { btn.innerHTML = prev; btn.style.color = '#334155'; }, 1800);
      }
    }
    function dmCopyField(idx, btn) {
      if (!dmState.ini) return;
      const entries = dmBuildAllRawEntries(dmState.ini);
      const q = dmState.fieldSearch.toLowerCase().trim();
      const filtered = q ? entries.filter(x => x.key.toLowerCase().includes(q) || String(x.value ?? '').toLowerCase().includes(q)) : entries;
      const item = filtered[idx];
      if (!item) return;
      navigator.clipboard.writeText(String(item.value ?? ''));
      if (btn) {
        btn.innerHTML = '✓';
        btn.style.color = '#009994';
        setTimeout(() => { btn.innerHTML = '📋'; btn.style.color = '#7893A8'; }, 1400);
      }
    }

    function renderDetailModal(preserveSearchFocus = false) {
      const ini = dmState.ini;
      if (!ini) return;
      const content = document.getElementById('detail-modal-content');
      if (!content) return;

      const phase = getPhase(ini.etapa_actual);
      const phaseClass = phase === 1 ? 'badge-fase1' : phase === 2 ? 'badge-fase2' : phase === 3 ? 'badge-fase3' : 'badge-faseobs';
      const normEtapa = dmNormalizeEtapaForStepper(ini.etapa_actual);
      const isRegistroIncompleto = normEtapa === 'registro_incompleto';
      const isPorReestimar = normEtapa === 'por_reestimar';
      const isEliminada = normEtapa === 'eliminadas';
      const isLateralStage = isRegistroIncompleto || isPorReestimar || isEliminada;
      const currentPipelineIndex = DM_PIPELINE_STEPS.findIndex(s => s.key === normEtapa);

      const allRawEntries = dmBuildAllRawEntries(ini);
      const narrativeFields = dmBuildNarrativeFields(ini);
      const sections = dmBuildSections(ini);

      const tiempoVal = ini.tiempo_estimado !== null && ini.tiempo_estimado !== undefined
        ? \`\${ini.tiempo_estimado} meses\`
        : (ini.duracion_meses !== null && ini.duracion_meses !== undefined ? \`\${ini.duracion_meses} meses\` : null);

      // Stepper HTML
      let stepperHtml = '<div style="overflow-x:auto;padding-bottom:4px;"><div style="display:flex;align-items:center;gap:4px;min-width:max-content;">';
      if (isRegistroIncompleto) {
        stepperHtml += '<div style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:8px;background:#FFF1EE;border:1px solid #FCA897;color:#C93B22;font-size:10px;font-weight:700;margin-right:8px;">⚠️ Registro Incompleto <span style="color:#f87171;font-weight:400;">— Subsanar para retomar flujo</span></div>';
      }
      if (isPorReestimar) {
        stepperHtml += '<div style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:8px;background:#fffbeb;border:1px solid #fde68a;color:#92400e;font-size:10px;font-weight:700;margin-right:8px;">🔄 Por Reestimar <span style="color:#d97706;font-weight:400;">— Requiere ajuste en estimación</span></div>';
      }
      if (isEliminada) {
        stepperHtml += '<div style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:8px;background:#FFF1EE;border:1px solid #FCA897;color:#991b1b;font-size:10px;font-weight:700;margin-right:8px;">🗑️ Eliminada <span style="color:#FC6246;font-weight:400;">— Fuera de pipeline activo</span></div>';
      }
      DM_PIPELINE_STEPS.forEach((step, idx) => {
        const isDone = !isLateralStage && idx < currentPipelineIndex;
        const isCurrent = !isLateralStage && idx === currentPipelineIndex;
        const circleStyle = isDone
          ? 'background:#00B8B2;color:#ffffff;'
          : isCurrent
          ? 'background:#07698E;color:#ffffff;box-shadow:0 0 0 3px #C2D4E2;transform:scale(1.1);'
          : isLateralStage
          ? 'background:#F3F7FA;color:#C2D4E2;'
          : 'background:#DCE6EE;color:#7893A8;';
        const labelColor = isCurrent ? '#07698E' : isDone ? '#009994' : '#7893A8';
        stepperHtml += \`
          <div style="display:flex;flex-direction:column;align-items:center;">
            <div style="width:20px;height:20px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:700;\${circleStyle}">
              \${isDone ? '✓' : (idx + 1)}
            </div>
            <span style="margin-top:3px;font-size:9px;font-weight:600;white-space:nowrap;color:\${labelColor};">\${step.short}</span>
          </div>
        \`;
        if (idx < DM_PIPELINE_STEPS.length - 1) {
          stepperHtml += \`<div style="height:2px;width:24px;margin:0 2px;margin-top:-10px;border-radius:999px;background:\${isDone ? '#34d399' : '#DCE6EE'};"></div>\`;
        }
      });
      stepperHtml += '</div></div>';

      // Helper para renderizar caja de campo
      const renderFieldBox = (f, extraClass = '') => {
        const hl = dmGetHighlight(f.label);
        if (hl) {
          return \`
            <div style="background:\${hl.bg};border:1px solid \${hl.border};border-radius:8px;padding:9px 10px;display:flex;flex-direction:column;justify-content:space-between;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;margin-bottom:4px;">
                <span style="font-size:10px;font-weight:700;color:\${hl.labelColor};text-transform:uppercase;letter-spacing:0.04em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">\${dmEsc(f.label)}</span>
                <span style="font-size:8px;font-weight:700;padding:1px 5px;border-radius:4px;background:\${hl.badgeBg};color:\${hl.badgeColor};border:1px solid \${hl.badgeBorder};text-transform:uppercase;flex-shrink:0;">\${hl.badge}</span>
              </div>
              <div style="\${hl.valStyle}line-height:1.4;word-break:break-word;">\${dmFormatValueHtml(f.value)}</div>
            </div>
          \`;
        }
        return \`
          <div class="dm-field-box \${extraClass}">
            <span style="font-size:9px;font-weight:700;color:#7893A8;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:2px;">\${dmEsc(f.label)}</span>
            <div style="font-size:11.5px;color:#0B4670;font-weight:500;line-height:1.45;word-break:break-word;">\${dmFormatValueHtml(f.value)}</div>
          </div>
        \`;
      };

      // Tab 1: Vista Estructurada por Secciones
      let tab1Html = '';
      if (dmState.activeTab === 'secciones' && !dmState.fieldSearch.trim()) {
        tab1Html += '<div style="display:flex;flex-direction:column;gap:12px;">';

        // Sección 0: Descripción y Contexto de la Iniciativa (DESPLEGADA POR DEFECTO)
        if (narrativeFields.length > 0) {
          tab1Html += \`
            <div class="dm-sec-card">
              <button type="button" class="dm-sec-btn" onclick="dmToggleNarrative()">
                <span style="font-size:11px;color:#7893A8;display:inline-block;transition:transform 0.15s;\${dmState.narrativeOpen ? 'transform:rotate(90deg);' : ''}">›</span>
                <span style="font-size:13px;">📄</span>
                <span style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:#3B5B75;flex:1;">Descripción y Contexto de la Iniciativa</span>
                <span style="font-size:9px;font-weight:600;padding:2px 7px;border-radius:999px;background:#F3F7FA;color:#7893A8;">\${narrativeFields.length} campo\${narrativeFields.length !== 1 ? 's' : ''}</span>
              </button>
              \${dmState.narrativeOpen ? \`
                <div class="dm-narrative-grid">
                  \${narrativeFields.map(nf => \`
                    <div class="dm-narrative-cell">
                      <span style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:#7893A8;margin-bottom:4px;">\${dmEsc(nf.label)}</span>
                      <div style="font-size:12px;color:#0B4670;line-height:1.5;max-height:190px;overflow-y:auto;padding-right:4px;">\${dmFormatValueHtml(nf.value)}</div>
                    </div>
                  \`).join('')}
                </div>
              \` : ''}
            </div>
          \`;
        }

        // Sección 1: Registro de la Iniciativa (plegada por defecto)
        const registroSec = sections.find(s => s.etapaKey === 'registro');
        if (registroSec) {
          const validReg = registroSec.fields.filter(f => f.value !== null && f.value !== undefined && f.value !== '' && f.value !== '—');
          if (validReg.length > 0) {
            tab1Html += \`
              <div class="dm-sec-card">
                <button type="button" class="dm-sec-btn" onclick="dmToggleRegistro()">
                  <span style="font-size:11px;color:#7893A8;display:inline-block;transition:transform 0.15s;\${dmState.registroOpen ? 'transform:rotate(90deg);' : ''}">›</span>
                  <span style="font-size:13px;">📋</span>
                  <span style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:#3B5B75;flex:1;">\${dmEsc(registroSec.title)}</span>
                  <span style="font-size:9px;font-weight:600;padding:2px 7px;border-radius:999px;background:#F3F7FA;color:#7893A8;">\${validReg.length} campos</span>
                  <span style="font-size:8.5px;font-weight:700;padding:2px 7px;border-radius:999px;background:#E5F8F7;color:#009994;">✓ Completado</span>
                </button>
                \${dmState.registroOpen ? \`
                  <div class="dm-fields-grid">
                    \${validReg.map(f => {
                      const lbl = f.label.toLowerCase();
                      const isWide = lbl.includes('adjunt') || lbl.includes('documentac') || lbl.includes('evidencia') || lbl.includes('beneficios cualitativos');
                      return renderFieldBox(f, isWide ? 'span-full' : '');
                    }).join('')}
                  </div>
                \` : ''}
              </div>
            \`;
          }
        }

        // Sección 2: Estimación (abierta por defecto)
        const estSec = sections.find(s => s.etapaKey === 'por_estimar');
        if (estSec) {
          const validEst = estSec.fields.filter(f => f.value !== null && f.value !== undefined && f.value !== '' && f.value !== '—');
          if (validEst.length > 0) {
            const isCurEst = normEtapa === 'por_estimar';
            const estPipeIdx = DM_PIPELINE_STEPS.findIndex(s => s.key === 'por_estimar');
            const isDoneEst = !isLateralStage && estPipeIdx !== -1 && estPipeIdx < currentPipelineIndex;
            tab1Html += \`
              <div class="dm-sec-card \${isCurEst ? 'is-current' : isDoneEst ? 'is-done' : ''}">
                <button type="button" class="dm-sec-btn \${isCurEst ? 'is-current' : ''}" onclick="dmToggleEstimacion()">
                  <span style="font-size:11px;color:#7893A8;display:inline-block;transition:transform 0.15s;\${dmState.estimacionOpen ? 'transform:rotate(90deg);' : ''}">›</span>
                  <span style="font-size:13px;">💲</span>
                  <span style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:#3B5B75;flex:1;">\${dmEsc(estSec.title)}</span>
                  <span style="font-size:9px;font-weight:600;padding:2px 7px;border-radius:999px;background:#F3F7FA;color:#7893A8;">\${validEst.length} campos</span>
                  \${isCurEst ? '<span style="font-size:8.5px;font-weight:700;padding:2px 7px;border-radius:999px;background:#E6F3F7;color:#0B4670;">◉ EN CURSO</span>' : isDoneEst ? '<span style="font-size:8.5px;font-weight:700;padding:2px 7px;border-radius:999px;background:#E5F8F7;color:#009994;">✓ Completado</span>' : ''}
                </button>
                \${dmState.estimacionOpen ? \`
                  <div class="dm-fields-grid">
                    \${validEst.map(f => renderFieldBox(f)).join('')}
                  </div>
                \` : ''}
              </div>
            \`;
          }
        }

        // Rejilla de secciones restantes (3, 4, 5, 6, 7, Observación, Reestimación, Eliminadas) ABIERTAS por defecto
        tab1Html += '<div class="dm-grid-3">';
        sections.filter(s => s.etapaKey !== 'registro' && s.etapaKey !== 'por_estimar').forEach(sec => {
          const validFields = sec.fields.filter(f => f.value !== null && f.value !== undefined && f.value !== '' && f.value !== '—');
          if (validFields.length === 0 && (sec.etapaKey === 'registro_incompleto' || sec.etapaKey === 'por_reestimar')) return;
          const displayFields = validFields.length > 0 ? validFields : sec.fields;
          const isCur = sec.etapaKey === normEtapa;
          const secIdx = DM_PIPELINE_STEPS.findIndex(s => s.key === sec.etapaKey);
          const isDone = !isLateralStage && secIdx !== -1 && secIdx < currentPipelineIndex;
          const isOpen = dmState.openSections[sec.title] !== undefined ? dmState.openSections[sec.title] : true;
          const safeTitleJs = sec.title.replace(/'/g, "\\\\'");
          const badgeHtml = isCur
            ? '<span style="font-size:8px;font-weight:700;padding:2px 6px;border-radius:999px;background:#E6F3F7;color:#0B4670;white-space:nowrap;">◉ EN CURSO</span>'
            : isDone
            ? '<span style="font-size:8px;font-weight:700;padding:2px 6px;border-radius:999px;background:#E5F8F7;color:#009994;">✓</span>'
            : '<span style="font-size:8px;font-weight:700;padding:2px 6px;border-radius:999px;background:#F3F7FA;color:#7893A8;">—</span>';

          tab1Html += \`
            <div class="dm-sec-card \${isCur ? 'is-current' : isDone ? 'is-done' : ''}">
              <button type="button" class="dm-sec-btn \${isCur ? 'is-current' : ''}" onclick="dmToggleSection('\${safeTitleJs}')">
                <span style="font-size:11px;color:\${isCur ? '#07698E' : '#7893A8'};display:inline-block;transition:transform 0.15s;\${isOpen ? 'transform:rotate(90deg);' : ''}">›</span>
                <span style="font-size:12px;">\${sec.icon}</span>
                <span style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:#3B5B75;flex:1;line-height:1.2;">\${dmEsc(sec.title)}</span>
                <span style="font-size:8.5px;font-weight:600;padding:1px 6px;border-radius:999px;background:#F3F7FA;color:#7893A8;">\${displayFields.length}</span>
                \${badgeHtml}
              </button>
              \${isOpen ? \`
                <div style="border-top:1px solid #F3F7FA;padding:10px 12px;display:flex;flex-direction:column;gap:8px;">
                  \${displayFields.map(f => {
                    const hl = dmGetHighlight(f.label);
                    if (hl) return renderFieldBox(f);
                    return \`
                      <div style="padding-top:6px;border-top:1px solid #F3F7FA;">
                        <span style="font-size:9.5px;font-weight:600;color:#7893A8;text-transform:uppercase;letter-spacing:0.04em;display:block;margin-bottom:2px;">\${dmEsc(f.label)}</span>
                        <div style="font-size:11.5px;color:#0B4670;font-weight:500;line-height:1.45;word-break:break-word;">\${dmFormatValueHtml(f.value)}</div>
                      </div>
                    \`;
                  }).join('')}
                </div>
              \` : ''}
            </div>
          \`;
        });
        tab1Html += '</div></div>';
      }

      // Tab 2 o Búsqueda activa
      let tab2Html = '';
      if (dmState.activeTab === 'todos' || dmState.fieldSearch.trim()) {
        const q = dmState.fieldSearch.toLowerCase().trim();
        const filteredRaw = q
          ? allRawEntries.filter(x => x.key.toLowerCase().includes(q) || String(x.value ?? '').toLowerCase().includes(q))
          : allRawEntries;

        tab2Html = \`
          <div style="background:#ffffff;border:1px solid #DCE6EE;border-radius:12px;overflow:hidden;box-shadow:0 1px 2px rgba(15,23,42,0.03);">
            <div style="padding:10px 14px;background:#F3F7FA;border-bottom:1px solid #DCE6EE;display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:#3B5B75;">
              <span style="font-weight:600;">Mostrando \${filteredRaw.length} de \${allRawEntries.length} campos del registro</span>
              \${q ? \`<span style="color:#07698E;font-weight:600;">Filtrado por: "\${dmEsc(dmState.fieldSearch)}"</span>\` : ''}
            </div>
            <div style="max-height:420px;overflow-y:auto;">
              <table class="dm-raw-table">
                <thead>
                  <tr>
                    <th style="width:34%;">Nombre del Campo / Columna</th>
                    <th style="width:58%;">Valor Registrado</th>
                    <th style="width:8%;text-align:center;">Copiar</th>
                  </tr>
                </thead>
                <tbody>
                  \${filteredRaw.map((item, idx) => {
                    const hl = dmGetHighlight(item.key);
                    return \`
                      <tr style="\${hl ? 'background:rgba(255,251,235,0.4);' : ''}">
                        <td style="font-weight:600;color:#334155;">
                          <span>\${dmEsc(item.key)}</span>
                          \${hl ? \`<span style="margin-left:6px;font-size:8px;font-weight:700;padding:1px 5px;border-radius:4px;background:\${hl.badgeBg};color:\${hl.badgeColor};border:1px solid \${hl.badgeBorder};text-transform:uppercase;">★ \${hl.badge}</span>\` : ''}
                        </td>
                        <td style="\${hl ? hl.valStyle : 'color:#0B4670;'}line-height:1.45;">\${dmFormatValueHtml(item.value)}</td>
                        <td style="text-align:center;">
                          <button type="button" onclick="dmCopyField(\${idx}, this)" title="Copiar valor" style="background:none;border:none;cursor:pointer;color:#7893A8;font-size:13px;padding:3px 6px;border-radius:5px;">📋</button>
                        </td>
                      </tr>
                    \`;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div>
        \`;
      }

      content.innerHTML = \`
        <div style="display:flex;flex-direction:column;gap:16px;">
          <!-- Cabecera de la Iniciativa -->
          <div style="display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:12px;padding-bottom:14px;border-bottom:1px solid #DCE6EE;">
            <div style="display:flex;align-items:flex-start;gap:12px;flex:1;min-width:260px;">
              <div style="background:#07698E;color:#ffffff;font-family:monospace;font-size:12px;font-weight:700;padding:5px 10px;border-radius:8px;flex-shrink:0;margin-top:2px;">
                ID: \${String(ini.id).padStart(4, '0')}
              </div>
              <div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <h2 style="font-size:15.5px;font-weight:800;color:#0B4670;margin:0;line-height:1.35;">\${dmEsc(ini.titulo || 'Sin Título')}</h2>
                  <span class="detail-badge-pill \${phaseClass}">\${dmEsc(getEtapaLabel(ini.etapa_actual))}</span>
                  \${ini.sub_estado ? \`<span style="font-size:10.5px;font-weight:700;background:#F3F7FA;color:#3B5B75;padding:2px 7px;border-radius:4px;">\${dmEsc(ini.sub_estado)}</span>\` : ''}
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:8px;font-size:11.5px;color:#7893A8;margin-top:4px;align-items:center;">
                  <span>Institución: <strong style="color:#334155;">\${dmEsc(ini.institucion || '—')}</strong></span>
                  <span>•</span>
                  <span>Solicitante: <strong style="color:#334155;">\${dmEsc(ini.usuario_negocio || '—')}</strong></span>
                  <span>•</span>
                  <span>IT BP: <strong style="color:#334155;">\${dmEsc(ini.it_bp || ini.it_business_partner || '—')}</strong></span>
                  <span>•</span>
                  <span>Líder Dominio: <strong style="color:#334155;">\${dmEsc(ini.lider_dominio || '—')}</strong></span>
                  \${ini.vp_solicitante ? \`<span>•</span><span>VP: <strong style="color:#334155;">\${dmEsc(ini.vp_solicitante)}</strong></span>\` : ''}
                </div>
              </div>
            </div>
            <button type="button" onclick="dmCopyAll(this)" style="font-size:11.5px;font-weight:600;color:#334155;background:#ffffff;border:1px solid #DCE6EE;padding:6px 12px;border-radius:8px;cursor:pointer;display:inline-flex;align-items:center;gap:6px;box-shadow:0 1px 2px rgba(0,0,0,0.03);flex-shrink:0;">
              📋 Copiar todo
            </button>
          </div>

          <!-- Stepper visual del pipeline -->
          \${stepperHtml}

          <!-- Barra de Destacados: 2 · Estimación Clave & 5 · Planificación Clave -->
          <div class="dm-grid-2">
            <!-- Bloque 1: 2 · Estimación Clave -->
            <div style="background:linear-gradient(135deg,rgba(245,158,11,0.10) 0%,rgba(255,251,235,0.6) 60%,rgba(255,247,237,0.4) 100%);border:1px solid #fde68a;border-radius:12px;padding:12px;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid rgba(253,230,138,0.7);">
                <div style="display:flex;align-items:center;gap:6px;">
                  <span style="padding:3px 6px;border-radius:6px;background:#f59e0b;color:#ffffff;font-size:11px;font-weight:800;">$</span>
                  <span style="font-size:11px;font-weight:800;color:#78350f;text-transform:uppercase;letter-spacing:0.04em;">2 · Estimación Clave</span>
                </div>
                <span style="font-size:9px;font-weight:700;padding:2px 8px;border-radius:999px;background:#fef3c7;color:#92400e;border:1px solid #fcd34d;">★ CAMPOS PRIORITARIOS</span>
              </div>
              <div class="dm-grid-4">
                <div style="background:#ffffff;padding:8px;border-radius:8px;border:1px solid #80DDD9;">
                  <div style="display:flex;justify-content:space-between;align-items:center;font-size:9px;font-weight:700;color:#7893A8;text-transform:uppercase;">
                    <span>Costo USD</span>
                    <span style="font-size:8px;padding:1px 4px;border-radius:4px;background:#DCF6F5;color:#065f46;border:1px solid #80DDD9;">USD</span>
                  </div>
                  <div style="font-size:12px;font-weight:800;font-family:monospace;color:#064e3b;margin-top:4px;">\${dmFmtMoneyUSD(ini.costo_usd) || '<span style="color:#C2D4E2;font-style:italic;font-weight:400;font-family:sans-serif;">—</span>'}</div>
                </div>
                <div style="background:#ffffff;padding:8px;border-radius:8px;border:1px solid #C2D4E2;">
                  <div style="display:flex;justify-content:space-between;align-items:center;font-size:9px;font-weight:700;color:#7893A8;text-transform:uppercase;">
                    <span>Costo Soles</span>
                    <span style="font-size:8px;padding:1px 4px;border-radius:4px;background:#E6F3F7;color:#0B4670;border:1px solid #C2D4E2;">PEN</span>
                  </div>
                  <div style="font-size:12px;font-weight:800;font-family:monospace;color:#172554;margin-top:4px;">\${dmFmtMoneyPEN(ini.costo_soles) || '<span style="color:#C2D4E2;font-style:italic;font-weight:400;font-family:sans-serif;">—</span>'}</div>
                </div>
                <div style="background:#ffffff;padding:8px;border-radius:8px;border:1px solid #C2D4E2;">
                  <div style="display:flex;justify-content:space-between;align-items:center;font-size:9px;font-weight:700;color:#7893A8;text-transform:uppercase;">
                    <span>Tiempo Estimado</span>
                    <span style="font-size:10px;color:#0B4670;">🕒</span>
                  </div>
                  <div style="font-size:12px;font-weight:800;font-family:monospace;color:#2e1065;margin-top:4px;">\${tiempoVal ? dmEsc(tiempoVal) : '<span style="color:#C2D4E2;font-style:italic;font-weight:400;font-family:sans-serif;">—</span>'}</div>
                </div>
                <div style="background:#ffffff;padding:8px;border-radius:8px;border:1px solid #fde68a;">
                  <div style="display:flex;justify-content:space-between;align-items:center;font-size:9px;font-weight:700;color:#7893A8;text-transform:uppercase;">
                    <span>Fechas Estimación</span>
                    <span style="font-size:10px;color:#d97706;">📅</span>
                  </div>
                  <div style="font-size:10px;font-weight:700;font-family:monospace;color:#451a03;margin-top:4px;line-height:1.3;">
                    \${(ini.fecha_inicio_estimacion || ini.fecha_fin_estimacion) ? \`\${dmFmtDate(ini.fecha_inicio_estimacion) || '—'} <span style="color:#f59e0b;">→</span> \${dmFmtDate(ini.fecha_fin_estimacion) || '—'}\` : '<span style="color:#C2D4E2;font-style:italic;font-weight:400;font-family:sans-serif;">—</span>'}
                  </div>
                </div>
              </div>
            </div>

            <!-- Bloque 2: 5 · Planificación Clave -->
            <div style="background:linear-gradient(135deg,rgba(20,184,166,0.10) 0%,rgba(240,253,250,0.6) 60%,rgba(236,253,245,0.4) 100%);border:1px solid #99f6e4;border-radius:12px;padding:12px;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid rgba(153,246,228,0.7);">
                <div style="display:flex;align-items:center;gap:6px;">
                  <span style="padding:3px 6px;border-radius:6px;background:#00B8B2;color:#ffffff;font-size:11px;font-weight:800;">📅</span>
                  <span style="font-size:11px;font-weight:800;color:#134e4a;text-transform:uppercase;letter-spacing:0.04em;">5 · Planificación Clave</span>
                </div>
                <span style="font-size:9px;font-weight:700;padding:2px 8px;border-radius:999px;background:#ccfbf1;color:#115e59;border:1px solid #5eead4;">★ CRONOGRAMA</span>
              </div>
              <div class="dm-grid-2">
                <div style="background:#ffffff;padding:8px 10px;border-radius:8px;border:1px solid #99f6e4;">
                  <div style="display:flex;justify-content:space-between;align-items:center;font-size:9px;font-weight:700;color:#7893A8;text-transform:uppercase;">
                    <span>Fecha Inicio Planificada</span>
                    <span style="font-size:10px;color:#00B8B2;">📅</span>
                  </div>
                  <div style="font-size:12px;font-weight:800;font-family:monospace;color:#042f2e;margin-top:4px;">\${dmFmtDate(ini.fecha_inicio_planificada) || '<span style="color:#C2D4E2;font-style:italic;font-weight:400;font-family:sans-serif;">—</span>'}</div>
                </div>
                <div style="background:#ffffff;padding:8px 10px;border-radius:8px;border:1px solid #99f6e4;">
                  <div style="display:flex;justify-content:space-between;align-items:center;font-size:9px;font-weight:700;color:#7893A8;text-transform:uppercase;">
                    <span>Fecha Fin Planificada</span>
                    <span style="font-size:10px;color:#00B8B2;">🗓️</span>
                  </div>
                  <div style="font-size:12px;font-weight:800;font-family:monospace;color:#042f2e;margin-top:4px;">\${dmFmtDate(ini.fecha_fin_planificada) || '<span style="color:#C2D4E2;font-style:italic;font-weight:400;font-family:sans-serif;">—</span>'}</div>
                </div>
              </div>
            </div>
          </div>

          <!-- Selector de Pestañas y Buscador interno -->
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;background:#ffffff;padding:8px 10px;border-radius:10px;border:1px solid #DCE6EE;">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <button type="button" class="dm-tab-btn \${dmState.activeTab === 'secciones' && !dmState.fieldSearch.trim() ? 'active' : ''}" onclick="dmSetTab('secciones')">
                🗂️ Vista Estructurada por Secciones
              </button>
              <button type="button" class="dm-tab-btn \${dmState.activeTab === 'todos' || dmState.fieldSearch.trim() ? 'active' : ''}" onclick="dmSetTab('todos')">
                📄 Todos los Campos del Registro (\${allRawEntries.length})
              </button>
            </div>
            <div style="position:relative;min-width:240px;">
              <span style="position:absolute;left:9px;top:50%;transform:translateY(-50%);font-size:11px;color:#7893A8;pointer-events:none;">🔍</span>
              <input id="dm-search-input" type="text" value="\${dmEsc(dmState.fieldSearch)}" oninput="dmSetSearch(this.value)" placeholder="Filtrar campos o valores…" style="width:100%;padding:6px 26px 6px 28px;font-size:11.5px;background:#F3F7FA;border:1px solid #DCE6EE;border-radius:7px;outline:none;color:#334155;" />
              \${dmState.fieldSearch ? '<button type="button" onclick="dmSetSearch(\\'\\')" style="position:absolute;right:7px;top:50%;transform:translateY(-50%);background:none;border:none;cursor:pointer;color:#7893A8;font-size:12px;">✕</button>' : ''}
            </div>
          </div>

          \${tab1Html}
          \${tab2Html}
        </div>
      \`;

      if (preserveSearchFocus) {
        const inp = document.getElementById('dm-search-input');
        if (inp) {
          inp.focus();
          const len = inp.value.length;
          inp.setSelectionRange(len, len);
        }
      }
    }

    function openDetailModal(id) {
      const ini = RAW_DATA.find(x => String(x.id) === String(id));
      if (!ini) return;

      dmState = {
        ini,
        activeTab: 'secciones',
        fieldSearch: '',
        narrativeOpen: true,
        registroOpen: false,
        estimacionOpen: true,
        openSections: {}
      };
      renderDetailModal();

      const overlay = document.getElementById('detail-modal-overlay');
      overlay.classList.add('open');
      document.body.style.overflow = 'hidden';
    }

    function closeDetailModal(e) {
      if (e && e.target !== document.getElementById('detail-modal-overlay') && e.target.tagName !== 'BUTTON') return;
      const overlay = document.getElementById('detail-modal-overlay');
      overlay.classList.remove('open');
      document.body.style.overflow = '';
    }

    // Toggle dropdown multiselector
    let activeDropdown = null;
    function toggleMsDropdown(key) {
      const drop = document.getElementById('ms-drop-' + key);
      if (!drop) return;
      const isOpen = drop.classList.contains('open');

      // Cerrar otros dropdowns abiertos
      document.querySelectorAll('.ms-dropdown').forEach(d => d.classList.remove('open'));

      if (!isOpen) {
        drop.classList.add('open');
        activeDropdown = key;
      } else {
        activeDropdown = null;
      }
    }

    // Cerrar dropdown si se hace clic fuera
    document.addEventListener('click', e => {
      if (!e.target.closest('.filter-box')) {
        document.querySelectorAll('.ms-dropdown').forEach(d => d.classList.remove('open'));
        activeDropdown = null;
      }
    });

    // Poblar las opciones de los multiselectores
    function initFilterOptions() {
      const vps = new Set(Array.isArray(ALL_VPS) && ALL_VPS.length > 0 ? ALL_VPS : []);
      const direcciones = new Set();
      const insts = new Set();
      const bps = new Set();
      const estados = new Set();
      const lideres = new Set();

      RAW_DATA.forEach(i => {
        vps.add((i.vp_solicitante || '').trim());
        direcciones.add((i.direccion_solicitante || '').trim());
        insts.add((i.institucion || '').trim());
        bps.add((i.it_bp || i.it_business_partner || '').trim());
        estados.add((i.etapa_actual || '').trim());
        lideres.add((i.lider_dominio || '').trim());
      });

      const buildDropdown = (key, set, isState = false) => {
        const drop = document.getElementById('ms-drop-' + key);
        if (!drop) return;

        const sorted = Array.from(set).sort((a,b) => {
          if (a === '') return 1;
          if (b === '') return -1;
          if (isState) return getEtapaLabel(a).localeCompare(getEtapaLabel(b));
          return a.localeCompare(b);
        });

        drop.innerHTML = \`
          <div class="ms-actions">
            <span onclick="selectAllMs('\${key}', true)">Seleccionar todos</span>
            <span onclick="selectAllMs('\${key}', false)">Limpiar</span>
          </div>
          <div style="display: flex; flex-direction: column; gap: 2px;">
            \${sorted.map(val => {
              const label = val === '' ? '(Sin asignar)' : (isState ? getEtapaLabel(val) : val);
              return \`
                <label class="ms-item">
                  <input type="checkbox" value="\${escapeJs(val)}" onchange="onCheckboxChange('\${key}')" checked>
                  <span title="\${label}">\${label}</span>
                </label>
              \`;
            }).join('')}
          </div>
        \`;
      };

      buildDropdown('vp', vps);
      buildDropdown('direccion', direcciones);
      buildDropdown('institucion', insts);
      buildDropdown('itbp', bps);
      buildDropdown('estado', estados, true);
      buildDropdown('lider', lideres);

      // Iniciar todos como seleccionados
      selectedVPs = new Set(vps);
      selectedDirecciones = new Set(direcciones);
      selectedInstituciones = new Set(insts);
      selectedITBPs = new Set(bps);
      selectedEstados = new Set(estados);
      selectedLideres = new Set(lideres);

      updateButtonLabels();
    }

    function selectAllMs(key, selectAll) {
      const drop = document.getElementById('ms-drop-' + key);
      if (!drop) return;
      const inputs = drop.querySelectorAll('input[type="checkbox"]');
      inputs.forEach(input => { input.checked = selectAll; });
      onCheckboxChange(key);
    }

    function onCheckboxChange(key) {
      const drop = document.getElementById('ms-drop-' + key);
      if (!drop) return;
      const checkedVals = new Set(Array.from(drop.querySelectorAll('input[type="checkbox"]:checked')).map(i => i.value));

      if (key === 'vp') selectedVPs = checkedVals;
      else if (key === 'direccion') selectedDirecciones = checkedVals;
      else if (key === 'institucion') selectedInstituciones = checkedVals;
      else if (key === 'itbp') selectedITBPs = checkedVals;
      else if (key === 'estado') selectedEstados = checkedVals;
      else if (key === 'lider') selectedLideres = checkedVals;

      updateButtonLabels();
      onFilterChange();
    }

    function updateButtonLabels() {
      const setLabel = (key, set, totalCount, isState = false) => {
        const textEl = document.getElementById('ms-text-' + key);
        if (!textEl) return;
        if (set.size === 0) {
          textEl.innerText = 'Ninguno';
          textEl.style.color = '#FC6246';
        } else if (set.size === totalCount) {
          textEl.innerText = 'Todos (' + totalCount + ')';
          textEl.style.color = '#07698E';
        } else if (set.size === 1) {
          const val = Array.from(set)[0];
          textEl.innerText = isState ? getEtapaLabel(val) : val;
          textEl.style.color = '#07698E';
        } else {
          textEl.innerText = set.size + ' seleccionados';
          textEl.style.color = '#07698E';
        }
      };

      const countTotal = key => {
        const drop = document.getElementById('ms-drop-' + key);
        return drop ? drop.querySelectorAll('input[type="checkbox"]').length : 0;
      };

      setLabel('vp', selectedVPs, countTotal('vp'));
      setLabel('direccion', selectedDirecciones, countTotal('direccion'));
      setLabel('institucion', selectedInstituciones, countTotal('institucion'));
      setLabel('itbp', selectedITBPs, countTotal('itbp'));
      setLabel('estado', selectedEstados, countTotal('estado'), true);
      setLabel('lider', selectedLideres, countTotal('lider'));
    }

    // Funciones del Filtro de Fechas interactivo
    function renderDateFilterRows() {
      const container = document.getElementById('df-rows-container');
      const badge = document.getElementById('df-count-badge');
      const clearBtn = document.getElementById('df-btn-clear');
      if (!container) return;

      const activeCount = dateFilters.filter(df => df.desde || df.hasta).length;
      if (badge) {
        if (activeCount > 0) {
          badge.style.display = 'inline-block';
          badge.innerText = activeCount + ' activo' + (activeCount === 1 ? '' : 's');
        } else {
          badge.style.display = 'none';
        }
      }
      if (clearBtn) {
        clearBtn.style.display = dateFilters.length > 0 ? 'inline-flex' : 'none';
      }

      updateQuickFilterButtonsState();

      if (dateFilters.length === 0) {
        container.innerHTML = '<div class="df-empty-hint">No hay filtros de fecha aplicados. Haz clic en "+ Agregar filtro de fecha" para filtrar por inicio/fin planificado, registro, pase a producción, etc.</div>';
        return;
      }

      let rowsHtml = '';
      for (let idx = 0; idx < dateFilters.length; idx++) {
        const df = dateFilters[idx];
        let optionsHtml = '';
        for (let j = 0; j < DATE_FILTER_FIELDS.length; j++) {
          const f = DATE_FILTER_FIELDS[j];
          optionsHtml += '<option value="' + f.key + '"' + (f.key === df.field ? ' selected' : '') + '>' + f.label + '</option>';
        }

        rowsHtml += \`<div class="df-row" data-id="\${df.id}">
          <span class="df-row-num">#\${idx + 1}</span>
          <div class="df-field-group">
            <span class="df-label">Campo:</span>
            <select class="df-select" onchange="updateDateFilterField('\${df.id}', this.value)">
              \${optionsHtml}
            </select>
          </div>
          <div class="df-date-group">
            <span class="df-label">Desde:</span>
            <input type="date" class="df-input-date" value="\${df.desde || ''}" onchange="updateDateFilterDesde('\${df.id}', this.value)" />
          </div>
          <div class="df-date-group">
            <span class="df-label">Hasta:</span>
            <input type="date" class="df-input-date" value="\${df.hasta || ''}" onchange="updateDateFilterHasta('\${df.id}', this.value)" />
          </div>
          <button type="button" class="df-btn-remove" title="Eliminar filtro" onclick="removeDateFilterRow('\${df.id}')">✕</button>
        </div>\`;
      }
      container.innerHTML = rowsHtml;
    }

    function addDateFilterRow() {
      dfIdCounter++;
      dateFilters.push({
        id: 'df_' + dfIdCounter,
        field: 'fecha_inicio_planificada',
        desde: '',
        hasta: ''
      });
      renderDateFilterRows();
      onFilterChange();
    }

    function removeDateFilterRow(id) {
      dateFilters = dateFilters.filter(df => df.id !== id);
      renderDateFilterRows();
      onFilterChange();
    }

    function updateDateFilterField(id, field) {
      const df = dateFilters.find(d => d.id === id);
      if (df) {
        df.field = field;
        onFilterChange();
      }
    }

    function updateDateFilterDesde(id, val) {
      const df = dateFilters.find(d => d.id === id);
      if (df) {
        df.desde = val;
        renderDateFilterRows();
        onFilterChange();
      }
    }

    function updateDateFilterHasta(id, val) {
      const df = dateFilters.find(d => d.id === id);
      if (df) {
        df.hasta = val;
        renderDateFilterRows();
        onFilterChange();
      }
    }

    function clearAllDateFilters() {
      dateFilters = [];
      renderDateFilterRows();
      onFilterChange();
    }

    function updateQuickFilterButtonsState() {
      const today = new Date();
      const pad = n => String(n).padStart(2, '0');
      const toIso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

      const selMonths = document.getElementById('df-quick-months');
      const months = Number(selMonths ? selMonths.value : 3);
      const dRegDesde = toIso(new Date(today.getFullYear(), today.getMonth() - months, today.getDate()));
      const dRegHasta = toIso(today);

      const dMonthIni = toIso(new Date(today.getFullYear(), today.getMonth(), 1));
      const dMonthFin = toIso(new Date(today.getFullYear(), today.getMonth() + 1, 0));

      const isRegActive = dateFilters.length === 1 && dateFilters[0].field === 'fecha_registro' && dateFilters[0].desde === dRegDesde && dateFilters[0].hasta === dRegHasta;
      const is2026Active = dateFilters.length === 1 && dateFilters[0].field === 'fecha_registro' && dateFilters[0].desde === '2026-01-01' && dateFilters[0].hasta === '2026-12-31';
      const isPlanFinActive = dateFilters.length === 1 && dateFilters[0].field === 'fecha_fin_planificada' && dateFilters[0].desde === dMonthIni && dateFilters[0].hasta === dMonthFin;
      const isEstFinActive = dateFilters.length === 1 && dateFilters[0].field === 'fecha_fin_estimacion' && dateFilters[0].desde === dMonthIni && dateFilters[0].hasta === dMonthFin;
      const isPlanIniActive = dateFilters.length === 1 && dateFilters[0].field === 'fecha_inicio_planificada' && dateFilters[0].desde === dMonthIni && dateFilters[0].hasta === dMonthFin;

      const qgReg = document.getElementById('qg-reg-months');
      const btnReg = document.getElementById('btn-quick-reg');
      if (qgReg) qgReg.classList.toggle('active', isRegActive);
      if (btnReg) btnReg.innerText = isRegActive ? '✓ Activo' : 'Aplicar';

      const btn2026 = document.getElementById('btn-quick-2026');
      if (btn2026) {
        btn2026.classList.toggle('active', is2026Active);
        btn2026.innerText = is2026Active ? '✓ Solicitado todo 2026' : '📅 Todo lo solicitado 2026';
      }

      const btnPlanFin = document.getElementById('btn-quick-plan-fin');
      if (btnPlanFin) {
        btnPlanFin.classList.toggle('active-green', isPlanFinActive);
        btnPlanFin.innerText = isPlanFinActive ? '✓ Terminan este mes (Planificación)' : '🎯 Terminan este mes (Planificación)';
      }

      const btnEstFin = document.getElementById('btn-quick-est-fin');
      if (btnEstFin) {
        btnEstFin.classList.toggle('active-amber', isEstFinActive);
        btnEstFin.innerText = isEstFinActive ? '✓ Terminan este mes (Estimación)' : '⏱️ Terminan este mes (Estimación)';
      }

      const btnPlanIni = document.getElementById('btn-quick-plan-ini');
      if (btnPlanIni) {
        btnPlanIni.classList.toggle('active', isPlanIniActive);
        btnPlanIni.innerText = isPlanIniActive ? '✓ Inician este mes (Planificación)' : '🚀 Inician este mes (Planificación)';
      }
    }

    function applyQuickDateFilter(type, param) {
      const today = new Date();
      const pad = n => String(n).padStart(2, '0');
      const toIso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

      let targetField = '';
      let targetDesde = '';
      let targetHasta = '';

      if (type === 'reg_months') {
        const sel = document.getElementById('df-quick-months');
        const months = Number(param || (sel ? sel.value : 3));
        targetField = 'fecha_registro';
        targetHasta = toIso(today);
        const dDesde = new Date(today.getFullYear(), today.getMonth() - months, today.getDate());
        targetDesde = toIso(dDesde);
      } else if (type === 'year_2026') {
        targetField = 'fecha_registro';
        targetDesde = '2026-01-01';
        targetHasta = '2026-12-31';
      } else if (type === 'plan_fin_month') {
        targetField = 'fecha_fin_planificada';
        targetDesde = toIso(new Date(today.getFullYear(), today.getMonth(), 1));
        targetHasta = toIso(new Date(today.getFullYear(), today.getMonth() + 1, 0));
      } else if (type === 'est_fin_month') {
        targetField = 'fecha_fin_estimacion';
        targetDesde = toIso(new Date(today.getFullYear(), today.getMonth(), 1));
        targetHasta = toIso(new Date(today.getFullYear(), today.getMonth() + 1, 0));
      } else if (type === 'plan_ini_month') {
        targetField = 'fecha_inicio_planificada';
        targetDesde = toIso(new Date(today.getFullYear(), today.getMonth(), 1));
        targetHasta = toIso(new Date(today.getFullYear(), today.getMonth() + 1, 0));
      }

      // Alternar / Toggle off si ya está activo
      const isAlreadyActive =
        dateFilters.length === 1 &&
        dateFilters[0].field === targetField &&
        dateFilters[0].desde === targetDesde &&
        dateFilters[0].hasta === targetHasta;

      if (isAlreadyActive) {
        dateFilters = [];
      } else {
        dfIdCounter++;
        dateFilters = [{
          id: 'df_quick_' + dfIdCounter,
          field: targetField,
          desde: targetDesde,
          hasta: targetHasta
        }];
      }

      renderDateFilterRows();
      onFilterChange();
    }

    // Obtener data filtrada por los multiselectores y filtros de fechas
    function getActiveDataset() {
      return RAW_DATA.filter(i => {
        const vp = (i.vp_solicitante || '').trim();
        if (selectedVPs.size > 0 && !selectedVPs.has(vp)) return false;

        const dir = (i.direccion_solicitante || '').trim();
        if (selectedDirecciones.size > 0 && !selectedDirecciones.has(dir)) return false;

        const inst = (i.institucion || '').trim();
        if (selectedInstituciones.size > 0 && !selectedInstituciones.has(inst)) return false;

        const bp = (i.it_bp || i.it_business_partner || '').trim();
        if (selectedITBPs.size > 0 && !selectedITBPs.has(bp)) return false;

        const est = (i.etapa_actual || '').trim();
        if (selectedEstados.size > 0 && !selectedEstados.has(est)) return false;

        const lid = (i.lider_dominio || '').trim();
        if (selectedLideres.size > 0 && !selectedLideres.has(lid)) return false;

        if (Array.isArray(dateFilters) && dateFilters.length > 0) {
          for (let k = 0; k < dateFilters.length; k++) {
            const df = dateFilters[k];
            if (!df.desde && !df.hasta) continue;
            const rawVal = i[df.field];
            if (!rawVal) return false;
            const d = String(rawVal).slice(0, 10);
            if (df.desde && d < df.desde) return false;
            if (df.hasta && d > df.hasta) return false;
          }
        }

        return true;
      });
    }

    // Filtro multiselección de Columna AM en el Timeline
    let selectedAMGroups = new Set();
    let amDropdownOpen = false;
    let amSearchQuery = '';
    let selectedTipoIniciativaFilter = 'ALL';
    let selectedSpoFilter = 'ALL';
    let selectedBudgetFilter = 'ALL';
    let selectedDireccionFilter = 'ALL';

    function populateDireccionSelect() {
      const selEl = document.getElementById('filter-direccion');
      if (!selEl) return;
      const set = new Set();
      let hasEmpty = false;
      RAW_DATA.forEach(i => {
        const val = String(i.direccion_solicitante || '').trim();
        if (!val) hasEmpty = true;
        else set.add(val);
      });
      const sorted = Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
      const opts = hasEmpty ? [...sorted, '__EMPTY__'] : sorted;
      selEl.innerHTML = '<option value="ALL">Todas</option>' + opts.map(opt => {
        const label = opt === '__EMPTY__' ? '(Sin asignar)' : opt;
        return \`<option value="\${dmEsc(opt)}">\${dmEsc(label)}</option>\`;
      }).join('');
      selEl.value = selectedDireccionFilter;
    }

    function populateTipoIniciativaSelect() {
      const selEl = document.getElementById('filter-tipo-iniciativa');
      if (!selEl) return;
      const canonical = ['Regulatoria', 'Seguridad TI', 'ITSM', 'Otro'];
      const seenLower = new Set(canonical.map(v => v.toLowerCase()));
      const extras = [];
      let hasEmpty = false;
      RAW_DATA.forEach(i => {
        const val = String(i.tipo_iniciativa || '').trim();
        if (!val) {
          hasEmpty = true;
        } else if (!seenLower.has(val.toLowerCase())) {
          seenLower.add(val.toLowerCase());
          extras.push(val);
        }
      });
      extras.sort((a, b) => a.localeCompare(b, 'es'));
      const opts = hasEmpty ? [...canonical, ...extras, '__EMPTY__'] : [...canonical, ...extras];
      selEl.innerHTML = '<option value="ALL">Todos</option>' + opts.map(opt => {
        const label = opt === '__EMPTY__' ? 'Sin especificar' : opt;
        return \`<option value="\${dmEsc(opt)}">\${dmEsc(label)}</option>\`;
      }).join('');
      selEl.value = selectedTipoIniciativaFilter;
    }

    function onTimelineFlagFilterChange() {
      const tipoEl = document.getElementById('filter-tipo-iniciativa');
      const spoEl = document.getElementById('filter-spo');
      const budgetEl = document.getElementById('filter-budget');
      const dirEl = document.getElementById('filter-direccion');
      selectedTipoIniciativaFilter = tipoEl ? tipoEl.value : 'ALL';
      selectedSpoFilter = spoEl ? spoEl.value : 'ALL';
      selectedBudgetFilter = budgetEl ? budgetEl.value : 'ALL';
      selectedDireccionFilter = dirEl ? dirEl.value : 'ALL';
      if (tipoEl) tipoEl.classList.toggle('active', selectedTipoIniciativaFilter !== 'ALL');
      if (spoEl) spoEl.classList.toggle('active', selectedSpoFilter !== 'ALL');
      if (budgetEl) budgetEl.classList.toggle('active', selectedBudgetFilter !== 'ALL');
      if (dirEl) dirEl.classList.toggle('active', selectedDireccionFilter !== 'ALL');
      renderTimeline();
    }

    function formatAMOptLabel(grpName) {
      return grpName === 'Sin Clasificar' ? '⚠️ Sin Clasificar (Vacíos)' : grpName;
    }

    function getAMGroupCounts() {
      const base = getActiveDataset();
      const counts = new Map();
      base.forEach(i => {
        const g = classifyGroupAM(i);
        counts.set(g, (counts.get(g) || 0) + 1);
      });
      return Array.from(counts.entries()).sort((a, b) => {
        if (a[0] === 'Sin Clasificar') return 1;
        if (b[0] === 'Sin Clasificar') return -1;
        return b[1] - a[1];
      });
    }

    function renderAMFilterUI(preserveSearchFocus = false) {
      const wrap = document.getElementById('am-multiselect-wrap');
      if (!wrap) return;
      const baseCount = getActiveDataset().length;
      const allOpts = getAMGroupCounts();
      const q = amSearchQuery.toLowerCase().trim();
      const filteredOpts = q
        ? allOpts.filter(([name]) => formatAMOptLabel(name).toLowerCase().includes(q))
        : allOpts;

      const hasSel = selectedAMGroups.size > 0;
      const selArr = Array.from(selectedAMGroups);
      const triggerText = !hasSel
        ? \`Todos los grupos (\${baseCount})\`
        : selArr.length === 1
        ? formatAMOptLabel(selArr[0])
        : \`\${selArr.length} grupos seleccionados\`;

      wrap.innerHTML = \`
        <span style="font-size: 11px; font-weight: 600; color: #7893A8;">Clasificación de la iniciativa:</span>
        <div style="position: relative;">
          <button type="button" class="am-ms-btn \${hasSel ? 'active' : ''}" onclick="toggleAMDropdown(event)" title="\${hasSel ? dmEsc(selArr.map(formatAMOptLabel).join(', ')) : 'Filtrar por una o más cabeceras de Clasificación de la iniciativa'}">
            <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">\${dmEsc(triggerText)}</span>
            <span style="display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0;">
              \${hasSel ? '<span role="button" onclick="clearAMGroups(event)" title="Limpiar selección" style="color:#07698E;font-weight:700;padding:0 2px;">✕</span>' : ''}
              <span style="font-size: 10px; color: \${hasSel ? '#07698E' : '#7893A8'};">\${amDropdownOpen ? '▴' : '▾'}</span>
            </span>
          </button>
          <div id="am-ms-drop" class="am-ms-drop \${amDropdownOpen ? 'open' : ''}" onclick="event.stopPropagation()">
            <div style="padding: 8px 8px 6px 8px; border-bottom: 1px solid #F3F7FA; background: #F3F7FA;">
              <div style="position: relative; display: flex; align-items: center;">
                <span style="position: absolute; left: 8px; font-size: 11px; color: #7893A8; pointer-events: none;">🔍</span>
                <input id="am-ms-search" type="text" value="\${dmEsc(amSearchQuery)}" oninput="setAMSearch(this.value)" placeholder="Buscar cabecera..." style="width: 100%; padding: 4px 22px 4px 24px; font-size: 11px; border: 1px solid #C2D4E2; border-radius: 6px; outline: none; background: #ffffff;" />
                \${amSearchQuery ? '<button type="button" onclick="setAMSearch(\\'\\')" style="position:absolute;right:5px;background:none;border:none;cursor:pointer;color:#7893A8;font-size:11px;">✕</button>' : ''}
              </div>
              <div style="display: flex; align-items: center; justify-content: space-between; margin-top: 6px; font-size: 10px;">
                <button type="button" onclick="selectAllAMGroups()" style="background:none;border:none;padding:0;color:#07698E;font-weight:600;cursor:pointer;">Seleccionar todos (\${allOpts.length})</button>
                <button type="button" onclick="clearAMGroups(event)" \${hasSel ? '' : 'disabled'} style="background:none;border:none;padding:0;color:\${hasSel ? '#FC6246' : '#7893A8'};font-weight:600;cursor:\${hasSel ? 'pointer' : 'default'};">Limpiar (\${selectedAMGroups.size})</button>
              </div>
            </div>
            <div style="max-height: 250px; overflow-y: auto; padding: 4px 0;">
              \${filteredOpts.length === 0
                ? '<div style="padding:12px;text-align:center;font-size:11px;color:#7893A8;">Sin coincidencias</div>'
                : filteredOpts.map(([grpName, count]) => {
                    const isChk = selectedAMGroups.has(grpName);
                    const safeGrp = grpName.replace(/'/g, "\\\\'");
                    return \`
                      <label class="am-ms-opt \${isChk ? 'checked' : ''}">
                        <span style="display:flex;align-items:center;gap:7px;min-width:0;">
                          <input type="checkbox" \${isChk ? 'checked' : ''} onchange="toggleAMGroup('\${safeGrp}')" style="cursor:pointer;accent-color:#07698E;flex-shrink:0;" />
                          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">\${dmEsc(formatAMOptLabel(grpName))}</span>
                        </span>
                        <span style="font-size:10px;font-weight:600;color:\${isChk ? '#0B4670' : '#7893A8'};background:\${isChk ? '#E6F3F7' : '#F3F7FA'};padding:1px 6px;border-radius:10px;flex-shrink:0;">\${count}</span>
                      </label>
                    \`;
                  }).join('')}
            </div>
          </div>
        </div>
      \`;

      if (preserveSearchFocus) {
        const inp = document.getElementById('am-ms-search');
        if (inp) {
          inp.focus();
          const len = inp.value.length;
          inp.setSelectionRange(len, len);
        }
      }
    }

    function toggleAMDropdown(e) {
      if (e) e.stopPropagation();
      amDropdownOpen = !amDropdownOpen;
      renderAMFilterUI(amDropdownOpen);
    }

    function setAMSearch(val) {
      amSearchQuery = val;
      renderAMFilterUI(true);
    }

    function toggleAMGroup(grpName) {
      if (selectedAMGroups.has(grpName)) selectedAMGroups.delete(grpName);
      else selectedAMGroups.add(grpName);
      renderAMFilterUI();
      renderTimeline();
    }

    function selectAllAMGroups() {
      const allOpts = getAMGroupCounts();
      selectedAMGroups = new Set(allOpts.map(([name]) => name));
      renderAMFilterUI();
      renderTimeline();
    }

    function clearAMGroups(e) {
      if (e) e.stopPropagation();
      selectedAMGroups.clear();
      renderAMFilterUI();
      renderTimeline();
    }

    document.addEventListener('mousedown', function(e) {
      if (!amDropdownOpen) return;
      const wrap = document.getElementById('am-multiselect-wrap');
      if (wrap && !wrap.contains(e.target)) {
        amDropdownOpen = false;
        renderAMFilterUI();
      }
    });

    function onFilterChange() {
      const currentDataset = getActiveDataset();
      const badge = document.getElementById('top-counter-badge');
      if (badge) badge.innerText = currentDataset.length + ' iniciativa' + (currentDataset.length === 1 ? '' : 's');

      const tlBadge = document.getElementById('timeline-count-badge');
      if (tlBadge) tlBadge.innerText = currentDataset.length + ' iniciativa' + (currentDataset.length === 1 ? '' : 's');

      renderAMFilterUI();
      renderPhaseCards();
      renderTimeline();
    }

    // Dataset para las tarjetas de Fase (sin filtrar por selectedEstados para mostrar siempre los totales reales por fase)
    function getPhaseDataset() {
      return RAW_DATA.filter(i => {
        const vp = (i.vp_solicitante || '').trim();
        if (selectedVPs.size > 0 && !selectedVPs.has(vp)) return false;

        const dir = (i.direccion_solicitante || '').trim();
        if (selectedDirecciones.size > 0 && !selectedDirecciones.has(dir)) return false;

        const inst = (i.institucion || '').trim();
        if (selectedInstituciones.size > 0 && !selectedInstituciones.has(inst)) return false;

        const bp = (i.it_bp || i.it_business_partner || '').trim();
        if (selectedITBPs.size > 0 && !selectedITBPs.has(bp)) return false;

        const lid = (i.lider_dominio || '').trim();
        if (selectedLideres.size > 0 && !selectedLideres.has(lid)) return false;

        if (Array.isArray(dateFilters) && dateFilters.length > 0) {
          for (let k = 0; k < dateFilters.length; k++) {
            const df = dateFilters[k];
            if (!df.desde && !df.hasta) continue;
            const rawVal = i[df.field];
            if (!rawVal) return false;
            const d = String(rawVal).slice(0, 10);
            if (df.desde && d < df.desde) return false;
            if (df.hasta && d > df.hasta) return false;
          }
        }
        return true;
      });
    }

    // Render Cards de Fase con estilos idénticos a la app
    function renderPhaseCards() {
      const dataset = getPhaseDataset();
      const total = dataset.length || 1;
      const f1 = dataset.filter(i => getPhase(i.etapa_actual) === 1);
      const f2 = dataset.filter(i => getPhase(i.etapa_actual) === 2);
      const f3 = dataset.filter(i => getPhase(i.etapa_actual) === 3);
      const fObs = dataset.filter(i => getPhase(i.etapa_actual) === 'observaciones');
      const activePhases = getActivePhases();

      const calcAction = list => {
        const it = list.filter(i => getResponsable(i) === 'IT').length;
        const neg = list.filter(i => getResponsable(i) === 'Negocio').length;
        const tot = it + neg || 1;
        return { it, neg, itPct: Math.round((it / tot) * 100), negPct: Math.round((neg / tot) * 100) };
      };

      const a1 = calcAction(f1);
      const a2 = calcAction(f2);
      const a3 = calcAction(f3);

      const isF1Active = activePhases.includes(1);
      const isF2Active = activePhases.includes(2);
      const isF3Active = activePhases.includes(3);
      const isObsActive = activePhases.includes('observaciones');

      const container = document.getElementById('phase-cards-container');
      const cardsHtml = [];

      if (f1.length > 0) {
        cardsHtml.push(\`
        <!-- FASE 1 -->
        <div class="phase-card phase-card-1 \${isF1Active ? 'active' : ''}" onclick="togglePhase(1, event)" title="Haz clic para seleccionar estados de Fase 1 (Ctrl+clic para selección múltiple)">
          <div>
            <div class="phase-top">
              <span class="phase-pill" style="color: #b45309; background: #fef3c7;">FASE 1</span>
              <span style="font-size: 11px; font-weight: 700; color: #b45309;">\${Math.round((f1.length / total) * 100)}%</span>
            </div>
            <h4 class="phase-title">Estimación y Aprobación</h4>
            <p class="phase-desc">Por estimar, aprobar estimación y reestimar</p>
            <div class="phase-count">\${f1.length}</div>
            <div class="subetapa-list">
              <div class="subetapa-item">
                <span style="display: flex; align-items: center; gap: 5px;"><span style="width: 6px; height: 6px; border-radius: 50%; background: #f59e0b;"></span>Por estimar</span>
                <strong>\${f1.filter(i => i.etapa_actual === 'por_estimar').length}</strong>
              </div>
              <div class="subetapa-item">
                <span style="display: flex; align-items: center; gap: 5px;"><span style="width: 6px; height: 6px; border-radius: 50%; background: #f59e0b;"></span>Por aprobar estimación</span>
                <strong>\${f1.filter(i => i.etapa_actual === 'por_aprobar_estimacion').length}</strong>
              </div>
              <div class="subetapa-item">
                <span style="display: flex; align-items: center; gap: 5px;"><span style="width: 6px; height: 6px; border-radius: 50%; background: #f59e0b;"></span>Por reestimar</span>
                <strong>\${f1.filter(i => i.etapa_actual === 'por_reestimar').length}</strong>
              </div>
            </div>
          </div>
          <div class="phase-footer" style="border-top: 1px solid #fed7aa;">
            <div class="action-row">
              <span>Siguiente acción</span>
              <span>IT: \${a1.it} · Neg: \${a1.neg}</span>
            </div>
            <div class="progress-bar-container">
              <div style="width: \${a1.itPct}%; background: #07698E;"></div>
              <div style="width: \${a1.negPct}%; background: #f59e0b;"></div>
            </div>
            <div style="text-align: center;">
              <span class="filter-btn-pill" style="background: \${isF1Active ? '#b45309' : '#fffbeb'}; color: \${isF1Active ? '#ffffff' : '#b45309'};">
                \${isF1Active ? '✓ Filtrando en cronograma' : '🔍 Clic para seleccionar estados'}
              </span>
            </div>
          </div>
        </div>\`);
      }

      if (f2.length > 0) {
        cardsHtml.push(\`
        <!-- FASE 2 -->
        <div class="phase-card phase-card-2 \${isF2Active ? 'active' : ''}" onclick="togglePhase(2, event)" title="Haz clic para seleccionar estados de Fase 2 (Ctrl+clic para selección múltiple)">
          <div>
            <div class="phase-top">
              <span class="phase-pill" style="color: #0B4670; background: #E6F3F7;">FASE 2</span>
              <span style="font-size: 11px; font-weight: 700; color: #0B4670;">\${Math.round((f2.length / total) * 100)}%</span>
            </div>
            <h4 class="phase-title">Planificación y Presupuesto</h4>
            <p class="phase-desc">Por planificar, aprobar planif. y habilitar presupuesto</p>
            <div class="phase-count">\${f2.length}</div>
            <div class="subetapa-list">
              <div class="subetapa-item">
                <span style="display: flex; align-items: center; gap: 5px;"><span style="width: 6px; height: 6px; border-radius: 50%; background: #07698E;"></span>Por planificar</span>
                <strong>\${f2.filter(i => i.etapa_actual === 'por_planificar').length}</strong>
              </div>
              <div class="subetapa-item">
                <span style="display: flex; align-items: center; gap: 5px;"><span style="width: 6px; height: 6px; border-radius: 50%; background: #07698E;"></span>Por aprobar planificación</span>
                <strong>\${f2.filter(i => ['aprobar_planificacion', 'por_aprobar_planificacion'].includes(i.etapa_actual)).length}</strong>
              </div>
              <div class="subetapa-item">
                <span style="display: flex; align-items: center; gap: 5px;"><span style="width: 6px; height: 6px; border-radius: 50%; background: #07698E;"></span>Habilitar presupuesto</span>
                <strong>\${f2.filter(i => i.etapa_actual === 'por_habilitar_presupuesto').length}</strong>
              </div>
            </div>
          </div>
          <div class="phase-footer" style="border-top: 1px solid #C2D4E2;">
            <div class="action-row">
              <span>Siguiente acción</span>
              <span>IT: \${a2.it} · Neg: \${a2.neg}</span>
            </div>
            <div class="progress-bar-container">
              <div style="width: \${a2.itPct}%; background: #07698E;"></div>
              <div style="width: \${a2.negPct}%; background: #f59e0b;"></div>
            </div>
            <div style="text-align: center;">
              <span class="filter-btn-pill" style="background: \${isF2Active ? '#0B4670' : '#E6F3F7'}; color: \${isF2Active ? '#ffffff' : '#0B4670'};">
                \${isF2Active ? '✓ Filtrando en cronograma' : '🔍 Clic para seleccionar estados'}
              </span>
            </div>
          </div>
        </div>\`);
      }

      if (f3.length > 0) {
        cardsHtml.push(\`
        <!-- FASE 3 -->
        <div class="phase-card phase-card-3 \${isF3Active ? 'active' : ''}" onclick="togglePhase(3, event)" title="Haz clic para seleccionar estados de Fase 3 (Ctrl+clic para selección múltiple)">
          <div>
            <div class="phase-top">
              <span class="phase-pill" style="color: #007E7A; background: #DCF6F5;">FASE 3</span>
              <span style="font-size: 11px; font-weight: 700; color: #009994;">\${Math.round((f3.length / total) * 100)}%</span>
            </div>
            <h4 class="phase-title">Planificadas e Implementadas</h4>
            <p class="phase-desc">Iniciativas en ejecución, planificadas e implementadas</p>
            <div class="phase-count">\${f3.length}</div>
            <div class="subetapa-list">
              <div class="subetapa-item">
                <span style="display: flex; align-items: center; gap: 5px;"><span style="width: 6px; height: 6px; border-radius: 50%; background: #009994;"></span>Planificadas</span>
                <strong>\${f3.filter(i => ['planificadas', 'planificada', 'en_ejecucion', 'por_iniciar'].includes(i.etapa_actual)).length}</strong>
              </div>
              <div class="subetapa-item">
                <span style="display: flex; align-items: center; gap: 5px;"><span style="width: 6px; height: 6px; border-radius: 50%; background: #009994;"></span>Implementadas</span>
                <strong>\${f3.filter(i => ['implementadas', 'implementada', 'terminado'].includes(i.etapa_actual)).length}</strong>
              </div>
            </div>
          </div>
          <div class="phase-footer" style="border-top: 1px solid #DCF6F5;">
            <div class="action-row">
              <span>Siguiente acción</span>
              <span>IT: \${a3.it} · Neg: \${a3.neg}</span>
            </div>
            <div class="progress-bar-container">
              <div style="width: \${a3.itPct}%; background: #00B8B2;"></div>
              <div style="width: \${a3.negPct}%; background: #f59e0b;"></div>
            </div>
            <div style="text-align: center;">
              <span class="filter-btn-pill" style="background: \${isF3Active ? '#009994' : '#E5F8F7'}; color: \${isF3Active ? '#ffffff' : '#007E7A'};">
                \${isF3Active ? '✓ Filtrando en cronograma' : '🔍 Clic para seleccionar estados'}
              </span>
            </div>
          </div>
        </div>\`);
      }

      if (fObs.length > 0) {
        cardsHtml.push(\`
        <!-- CON OBSERVACIONES -->
        <div class="phase-card phase-card-obs \${isObsActive ? 'active' : ''}" onclick="togglePhase('observaciones', event)" title="Haz clic para seleccionar estados con Observaciones (Ctrl+clic para selección múltiple)">
          <div>
            <div class="phase-top">
              <span class="phase-pill" style="color: #9f1239; background: #ffe4e6;">CON OBSERVACIONES</span>
              <span style="font-size: 11px; font-weight: 700; color: #e11d48;">\${Math.round((fObs.length / total) * 100)}%</span>
            </div>
            <h4 class="phase-title">Con Observaciones</h4>
            <p class="phase-desc">Registros incompletos y registros eliminados</p>
            <div class="phase-count">\${fObs.length}</div>
            <div class="subetapa-list">
              <div class="subetapa-item">
                <span style="display: flex; align-items: center; gap: 5px;"><span style="width: 6px; height: 6px; border-radius: 50%; background: #e11d48;"></span>Eliminadas</span>
                <strong>\${fObs.filter(i => ['eliminadas', 'eliminada'].includes(i.etapa_actual)).length}</strong>
              </div>
              <div class="subetapa-item">
                <span style="display: flex; align-items: center; gap: 5px;"><span style="width: 6px; height: 6px; border-radius: 50%; background: #e11d48;"></span>Registro incompleto</span>
                <strong>\${fObs.filter(i => i.etapa_actual === 'registro_incompleto').length}</strong>
              </div>
            </div>
          </div>
          <div class="phase-footer" style="border-top: 1px solid #ffe4e6;">
            <div class="action-row">
              <span>Siguiente acción</span>
              <span>Revisión</span>
            </div>
            <div class="progress-bar-container">
              <div style="width: 100%; background: #e11d48;"></div>
            </div>
            <div style="text-align: center;">
              <span class="filter-btn-pill" style="background: \${isObsActive ? '#e11d48' : '#fff1f2'}; color: \${isObsActive ? '#ffffff' : '#be123c'};">
                \${isObsActive ? '✓ Filtrando en cronograma' : '🔍 Clic para seleccionar estados'}
              </span>
            </div>
          </div>
        </div>\`);
      }

      const visibleCount = cardsHtml.length;
      container.className = 'phase-grid cols-' + Math.max(1, visibleCount);
      container.innerHTML = visibleCount > 0 ? \`
        \${cardsHtml.join('')}
        <div style="grid-column: 1 / -1; margin-top: -4px; margin-bottom: 6px; font-size: 11px; color: #7893A8; font-weight: 500; display: flex; align-items: center; gap: 6px;">
          <span>💡</span>
          <span>
            Haz clic en un rectángulo de fase para seleccionar automáticamente sus estados en el filtro superior.
            Mantén presionado <strong>Ctrl</strong> (o <strong>Cmd</strong> en Mac) para seleccionar varias fases simultáneamente.
          </span>
        </div>
      \` : '';
    }

    function syncEstadoCheckboxes() {
      const drop = document.getElementById('ms-drop-estado');
      if (!drop) return;
      const inputs = drop.querySelectorAll('input[type="checkbox"]');
      inputs.forEach(input => {
        input.checked = selectedEstados.has(input.value);
      });
      updateButtonLabels();
      onFilterChange();
    }

    // Toggle interactivo de fase (normal o multi-selección con Ctrl)
    function togglePhase(phase, event) {
      const isCtrl = Boolean(event && (event.ctrlKey || event.metaKey));
      const totalEstadosCount = document.querySelectorAll('#ms-drop-estado input[type="checkbox"]').length;
      const isAllSelected = selectedEstados.size === totalEstadosCount || selectedEstados.size === 0;

      const currentActive = isAllSelected ? [] : getActivePhases();
      const stagesForPhase = getPhaseEtapasInDataset(phase);

      if (!isCtrl) {
        if (currentActive.length === 1 && currentActive[0] === phase) {
          // Si solo esta fase estaba seleccionada, al hacer clic de nuevo se deselecciona (vuelve a Todos)
          selectAllMs('estado', true);
        } else {
          // Seleccionar únicamente las etapas de esta fase
          selectedEstados = new Set(stagesForPhase);
          syncEstadoCheckboxes();
        }
      } else {
        // Multi-selección con Ctrl
        if (isAllSelected) {
          selectedEstados = new Set(stagesForPhase);
        } else if (currentActive.includes(phase)) {
          // Quitar etapas de esta fase
          stagesForPhase.forEach(st => selectedEstados.delete(st));
          if (selectedEstados.size === 0) {
            selectAllMs('estado', true);
            return;
          }
        } else {
          // Agregar etapas de esta fase
          stagesForPhase.forEach(st => selectedEstados.add(st));
        }
        syncEstadoCheckboxes();
      }

      renderPhaseCards();
      renderTimeline();
      const el = document.getElementById('timeline-section');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }

    function clearAllFilters() {
      searchQuery = '';
      selectedAMGroups.clear();
      amSearchQuery = '';
      amDropdownOpen = false;
      selectedTipoIniciativaFilter = 'ALL';
      selectedSpoFilter = 'ALL';
      selectedBudgetFilter = 'ALL';
      selectedDireccionFilter = 'ALL';
      const tipoEl = document.getElementById('filter-tipo-iniciativa');
      if (tipoEl) { tipoEl.value = 'ALL'; tipoEl.classList.remove('active'); }
      const spoEl = document.getElementById('filter-spo');
      if (spoEl) { spoEl.value = 'ALL'; spoEl.classList.remove('active'); }
      const budgetEl = document.getElementById('filter-budget');
      if (budgetEl) { budgetEl.value = 'ALL'; budgetEl.classList.remove('active'); }
      const dirEl = document.getElementById('filter-direccion');
      if (dirEl) { dirEl.value = 'ALL'; dirEl.classList.remove('active'); }

      // Re-seleccionar todos los checkboxes
      document.querySelectorAll('.ms-dropdown input[type="checkbox"]').forEach(i => { i.checked = true; });

      initFilterOptions();
      const input = document.getElementById('filter-search'); if (input) input.value = '';

      const badge = document.getElementById('top-counter-badge');
      if (badge) badge.innerText = \`\${RAW_DATA.length} iniciativas\`;

      renderAMFilterUI();
      renderPhaseCards();
      renderTimeline();
    }

    // Centrar horizontalmente el diagrama en la línea de "HOY"
    function centerTimelineOnToday(todayLeftPct) {
      requestAnimationFrame(() => {
        const container = document.querySelector('.timeline-body');
        const headerTh = document.getElementById('gantt-header-th');
        if (!container || !headerTh) return;
        const stickyTitle = document.querySelector('.timeline-table th.col-sticky-title');
        const stickyWidth = stickyTitle ? (stickyTitle.offsetLeft + stickyTitle.offsetWidth) : 335;
        const trackLeft = headerTh.offsetLeft;
        const trackWidth = headerTh.offsetWidth;
        if (!trackWidth) return;
        const todayX = trackLeft + (todayLeftPct / 100) * trackWidth;
        const visibleTrackWidth = Math.max(0, container.clientWidth - stickyWidth);
        const visibleCenter = stickyWidth + visibleTrackWidth / 2;
        const targetScroll = todayX - visibleCenter;
        const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
        container.scrollLeft = Math.max(0, Math.min(maxScroll, targetScroll));
      });
    }

    // Render Timeline Gantt con cabecera de meses y línea de HOY
    function renderTimeline(centerToday = true) {
      let filtered = getActiveDataset();

      if (selectedAMGroups.size > 0) {
        filtered = filtered.filter(i => selectedAMGroups.has(classifyGroupAM(i)));
      }

      if (selectedTipoIniciativaFilter !== 'ALL') {
        filtered = filtered.filter(i => {
          const val = String(i.tipo_iniciativa || '').trim();
          if (selectedTipoIniciativaFilter === '__EMPTY__') return val === '';
          return val.toLowerCase() === selectedTipoIniciativaFilter.toLowerCase();
        });
      }

      if (selectedSpoFilter !== 'ALL') {
        filtered = filtered.filter(i => {
          const isSpo = String(i.proyecto_spo || '').trim().toUpperCase() === 'SI';
          return selectedSpoFilter === 'SI' ? isSpo : !isSpo;
        });
      }

      if (selectedBudgetFilter !== 'ALL') {
        filtered = filtered.filter(i => {
          const hasBudget = (i.costo_soles != null && i.costo_soles > 0) || (i.costo_usd != null && i.costo_usd > 0);
          return selectedBudgetFilter === 'SI' ? hasBudget : !hasBudget;
        });
      }

      if (selectedDireccionFilter !== 'ALL') {
        filtered = filtered.filter(i => {
          const val = String(i.direccion_solicitante || '').trim();
          if (selectedDireccionFilter === '__EMPTY__') return val === '';
          return val.toLowerCase() === selectedDireccionFilter.toLowerCase();
        });
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        filtered = filtered.filter(i =>
          String(i.id).includes(q) ||
          (i.titulo || '').toLowerCase().includes(q) ||
          (i.direccion_solicitante || '').toLowerCase().includes(q) ||
          (i.lider_dominio || '').toLowerCase().includes(q)
        );
      }

      const banner = document.getElementById('active-filter-banner');
      const clearBtn = document.getElementById('btn-clear-filters');
      const bannerText = document.getElementById('filter-banner-text');
      const countBadge = document.getElementById('timeline-count-badge');
      countBadge.innerText = \`\${filtered.length} iniciativa\${filtered.length === 1 ? '' : 's'}\`;

      const activePhases = getActivePhases();
      if (activePhases.length > 0 || searchQuery.trim() || selectedAMGroups.size > 0 || selectedTipoIniciativaFilter !== 'ALL' || selectedSpoFilter !== 'ALL' || selectedBudgetFilter !== 'ALL' || selectedDireccionFilter !== 'ALL') {
        banner.style.display = 'flex';
        clearBtn.style.display = 'inline-block';
        let txt = '';
        if (activePhases.length > 0) {
          txt = activePhases.map(p => {
            if (p === 1) return 'Fase 1 (Estimación y Aprobación)';
            if (p === 2) return 'Fase 2 (Planificación y Presupuesto)';
            if (p === 3) return 'Fase 3 (Planificadas e Implementadas)';
            return 'Con Observaciones (Registro Incompleto y Eliminadas)';
          }).join(' + ');
        }
        if (selectedAMGroups.size > 0) {
          const amLabel = selectedAMGroups.size === 1
            ? formatAMOptLabel(Array.from(selectedAMGroups)[0])
            : \`\${selectedAMGroups.size} cabeceras AM\`;
          txt += (txt ? ' • ' : '') + \`Clasificación de la iniciativa: \${amLabel}\`;
        }
        if (selectedTipoIniciativaFilter !== 'ALL') {
          const tipoLabel = selectedTipoIniciativaFilter === '__EMPTY__' ? 'Sin especificar' : selectedTipoIniciativaFilter;
          txt += (txt ? ' • ' : '') + \`Tipo de iniciativa: \${tipoLabel}\`;
        }
        if (selectedSpoFilter !== 'ALL') {
          txt += (txt ? ' • ' : '') + \`SPO: \${selectedSpoFilter === 'SI' ? 'Sí' : 'No'}\`;
        }
        if (selectedBudgetFilter !== 'ALL') {
          txt += (txt ? ' • ' : '') + \`Requiere presupuesto: \${selectedBudgetFilter === 'SI' ? 'Sí' : 'No'}\`;
        }
        if (selectedDireccionFilter !== 'ALL') {
          const dirLabel = selectedDireccionFilter === '__EMPTY__' ? '(Sin asignar)' : selectedDireccionFilter;
          txt += (txt ? ' • ' : '') + \`Dirección solicitante: \${dirLabel}\`;
        }
        if (searchQuery.trim()) txt += (txt ? ' • ' : '') + \`Búsqueda: "\${searchQuery}"\`;
        bannerText.innerText = \`Mostrando \${filtered.length} iniciativas: \${txt}\`;
      } else {
        banner.style.display = 'none';
        clearBtn.style.display = 'none';
      }

      // Fechas para calcular rango global
      const now = new Date();
      const todayTime = now.getTime();
      let minTime = todayTime;
      let maxTime = todayTime;

      filtered.forEach(i => {
        const isElim = ['eliminadas', 'eliminada'].includes(i.etapa_actual);
        if (isElim) {
          const d = parseDate(i.fecha_eliminacion);
          if (d) {
            const t = d.getTime();
            if (t < minTime) minTime = t;
            if (t > maxTime) maxTime = t;
          }
        } else {
          [i.fecha_inicio_estimacion, i.fecha_fin_estimacion, i.fecha_inicio_planificada, i.fecha_fin_planificada, i.fecha_inicio_real, i.fecha_fin_real, i.fecha_pase_produccion, i.fecha_conformidad].forEach(ds => {
            const d = parseDate(ds);
            if (d) {
              const t = d.getTime();
              if (t < minTime) minTime = t;
              if (t > maxTime) maxTime = t;
            }
          });
        }
      });

      // Asegurar margen temporal con buffer de 10 días para el badge ID al inicio
      const minDateObj = new Date(minTime);
      const maxDateObj = new Date(maxTime);
      const padStart = new Date(minDateObj);
      padStart.setDate(padStart.getDate() - 10);
      const startRange = new Date(padStart.getFullYear(), padStart.getMonth(), 1);

      const padEnd = new Date(maxDateObj);
      padEnd.setDate(padEnd.getDate() + 10);
      const endRange = new Date(padEnd.getFullYear(), padEnd.getMonth() + 1, 0, 23, 59, 59);

      const rangeMin = startRange.getTime();
      const rangeMax = endRange.getTime();
      const totalDuration = Math.max(1, rangeMax - rangeMin);

      // Calcular posición de la línea de HOY
      const todayLeftPct = Math.max(0, Math.min(100, ((todayTime - rangeMin) / totalDuration) * 100));

      // 1. Renderizar Cabecera de 3 Tiers (Años, Meses, Días Lunes) en la columna Gantt
      const monthHeaderContainer = document.getElementById('gantt-month-headers');
      if (monthHeaderContainer) {
        let curr = new Date(startRange);
        const months = [];
        const allMondays = [];
        const yearMap = new Map();

        while (curr <= endRange) {
          const next = new Date(curr.getFullYear(), curr.getMonth() + 1, 1);
          const startMs = curr.getTime();
          const endMs = Math.min(next.getTime(), rangeMax);
          const leftPct = ((startMs - rangeMin) / totalDuration) * 100;
          const widthPct = ((endMs - startMs) / totalDuration) * 100;
          const yr = curr.getFullYear();

          if (!yearMap.has(yr)) {
            yearMap.set(yr, { year: yr, minMs: startMs, maxMs: endMs });
          } else {
            const yObj = yearMap.get(yr);
            yObj.maxMs = Math.max(yObj.maxMs, endMs);
          }

          // Lunes de este mes
          const monthEnd = new Date(curr.getFullYear(), curr.getMonth() + 1, 0, 23, 59, 59);
          let d = new Date(curr);
          while (d.getDay() !== 1) {
            d.setDate(d.getDate() + 1);
          }
          while (d <= monthEnd) {
            const mDate = new Date(d);
            const mStartMs = mDate.getTime();
            const mEndMs = mStartMs + 7 * 24 * 60 * 60 * 1000;
            const mLeft = ((mStartMs - rangeMin) / totalDuration) * 100;
            const mWidth = ((Math.min(mEndMs, rangeMax) - mStartMs) / totalDuration) * 100;
            allMondays.push({
              dayNumber: mDate.getDate(),
              leftPct: mLeft,
              widthPct: mWidth
            });
            d.setDate(d.getDate() + 7);
          }

          months.push({
            label: MONTH_NAMES[curr.getMonth()],
            year: yr,
            leftPct,
            widthPct
          });
          curr = next;
        }

        const years = Array.from(yearMap.values()).map(y => {
          const leftPct = ((Math.max(rangeMin, y.minMs) - rangeMin) / totalDuration) * 100;
          const rightPct = ((Math.min(rangeMax, y.maxMs) - rangeMin) / totalDuration) * 100;
          return {
            year: y.year,
            leftPct,
            widthPct: Math.max(0, rightPct - leftPct)
          };
        });

        const currentYear = now.getFullYear();
        const ganttMinWidthPx = Math.max(1050, months.length * 88);
        const tlTable = document.querySelector('.timeline-table');
        if (tlTable) {
          tlTable.style.setProperty('--gantt-width', ganttMinWidthPx + 'px');
        }

        monthHeaderContainer.innerHTML = \`
          <div style="position: relative; width: 100%; height: 74px; display: flex; flex-direction: column; overflow: hidden;">
            <!-- Tier 1: Años (24px) -->
            <div style="position: relative; height: 24px; width: 100%; background: #0B4670; border-bottom: 1px solid #0B4670;">
              \${years.map(y => \`
                <div style="position: absolute; left: \${y.leftPct}%; width: \${y.widthPct}%; height: 100%; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 11px; letter-spacing: 0.05em; color: #ffffff; background-color: \${y.year > currentYear ? '#009994' : '#0B4670'}; border-right: 1px solid #334155; box-sizing: border-box;">
                  \${y.year}
                </div>
              \`).join('')}
            </div>

            <!-- Tier 2: Meses (28px) -->
            <div style="position: relative; height: 28px; width: 100%; background: #0B4670; border-bottom: 1px solid #334155;">
              \${months.map(m => \`
                <div style="position: absolute; left: \${m.leftPct}%; width: \${m.widthPct}%; height: 100%; display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700; color: #F3F7FA; text-transform: capitalize; border-right: 1px solid #334155; box-sizing: border-box; letter-spacing: 0.02em;">
                  \${m.label}
                </div>
              \`).join('')}
            </div>

            <!-- Tier 3: Días (Lunes / Hitos semanales) (22px) -->
            <div style="position: relative; height: 22px; width: 100%; background: #F3F7FA; border-bottom: 1px solid #C2D4E2;">
              \${allMondays.map(m => \`
                <div style="position: absolute; left: \${m.leftPct}%; width: \${m.widthPct}%; height: 100%; display: flex; align-items: center; justify-content: center; font-size: 9.5px; font-weight: 600; color: #7893A8; border-right: 1px solid #DCE6EE; box-sizing: border-box;">
                  \${m.dayNumber}
                </div>
              \`).join('')}
            </div>

            <!-- Línea vertical de HOY en la cabecera (Alto Contraste) -->
            <div style="position: absolute; left: \${todayLeftPct}%; top: 24px; bottom: 0; width: 0; border-left: 2.5px dashed #FC6246; box-shadow: 0 0 6px rgba(220, 38, 38, 0.8); z-index: 38; pointer-events: none;"></div>

            <!-- Badge de HOY flotante en la cabecera -->
            <div style="position: absolute; left: \${todayLeftPct}%; top: 2px; transform: translateX(-50%); z-index: 50; display: inline-flex; align-items: center; gap: 4px; padding: 3px 10px; border-radius: 14px; background-color: #FC6246; color: #ffffff; font-size: 9.5px; font-weight: 800; box-shadow: 0 2px 8px rgba(220, 38, 38, 0.6), 0 0 0 2px #ffffff; white-space: nowrap; pointer-events: none;">
              <span>📍 HOY</span>
              <span style="font-weight: 600; opacity: 0.95;">(\${fmtDate(now)})</span>
            </div>
          </div>
        \`;
      }

      // 2. Renderizar Filas de iniciativas agrupadas en Secciones AM
      const tbody = document.getElementById('timeline-tbody');
      if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; padding: 24px; color: #7893A8;">No hay iniciativas que coincidan con los filtros seleccionados.</td></tr>';
        if (centerToday) centerTimelineOnToday(todayLeftPct);
        return;
      }

      // Agrupar dinámicamente por el texto exacto de la Columna AM
      const groupMap = new Map();
      filtered.forEach(i => {
        const key = classifyGroupAM(i);
        if (!groupMap.has(key)) groupMap.set(key, []);
        groupMap.get(key).push(i);
      });

      const sortedGroupKeys = Array.from(groupMap.keys()).sort((a, b) => {
        if (a === 'Sin Clasificar') return 1;
        if (b === 'Sin Clasificar') return -1;
        return groupMap.get(b).length - groupMap.get(a).length;
      });

      const activeGroups = sortedGroupKeys.map((key, idx) => {
        const style = getGroupAMStyle(key, idx);
        return {
          key,
          ...style,
          items: groupMap.get(key)
        };
      });

      const renderInitiativeRow = i => {
        const isElim = ['eliminadas', 'eliminada'].includes(i.etapa_actual);
        const phase = getPhase(i.etapa_actual);
        const phaseClass = phase === 1 ? 'badge-fase1' : phase === 2 ? 'badge-fase2' : phase === 3 ? 'badge-fase3' : 'badge-faseobs';

        const segments = [];
        let startDisplay = '—';
        let endDisplay = '—';

        if (isElim) {
          const dElim = parseDate(i.fecha_eliminacion);
          if (dElim) {
            startDisplay = fmtDate(dElim);
            endDisplay = fmtDate(dElim);
            segments.push({
              start: dElim,
              end: dElim,
              label: '✕ #' + i.id,
              bg: 'linear-gradient(135deg, #FC6246 0%, #C93B22 100%)',
              border: '#991b1b',
              tooltip: \`<b>[Eliminada]</b> #\${i.id}<br>Fecha: \${fmtDate(dElim)}<br>\${i.motivo_eliminacion ? 'Motivo: ' + i.motivo_eliminacion : ''}\`
            });
          }
        } else {
          const isPlan = ['planificadas', 'planificada', 'en_ejecucion', 'terminado'].includes(i.etapa_actual) || Boolean(i.fecha_inicio_planificada || i.fecha_fin_planificada || i.fecha_inicio_real || i.fecha_fin_real);
          if (!isPlan) {
            const s = parseDate(i.fecha_inicio_estimacion);
            const e = parseDate(i.fecha_fin_estimacion);
            if (s || e) {
              const st = (s && e) ? (s <= e ? s : e) : (s || e);
              const en = (s && e) ? (s <= e ? e : s) : (e || s);
              startDisplay = fmtDate(st);
              endDisplay = fmtDate(en);
              segments.push({
                start: st,
                end: en,
                label: '#' + i.id,
                bg: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
                border: '#b45309',
                tooltip: \`<b>[Estimación]</b> #\${i.id}<br>\${fmtDate(st)} - \${fmtDate(en)}<br>\${i.estatus_estimacion || ''}\`
              });
            }
          }

          const sp = parseDate(i.fecha_inicio_planificada || i.fecha_inicio_real);
          const ep = parseDate(i.fecha_fin_planificada || i.fecha_fin_real);
          if (sp || ep) {
            const st = (sp && ep) ? (sp <= ep ? sp : ep) : (sp || ep);
            const en = (sp && ep) ? (sp <= ep ? ep : sp) : (ep || sp);
            startDisplay = fmtDate(st);
            endDisplay = fmtDate(en);
            segments.push({
              start: st,
              end: en,
              label: '#' + i.id,
              bg: 'linear-gradient(135deg, #00B8B2 0%, #009994 100%)',
              border: '#007E7A',
              tooltip: \`<b>[Planificada]</b> #\${i.id}<br>\${fmtDate(st)} - \${fmtDate(en)}<br>\${i.planificacion_aprobada ? 'Aprobada: ' + i.planificacion_aprobada : ''}\`
            });
          }
        }

        // Fallbacks seguros: asegurar que no queden vacíos si hay segmentos
        if (segments.length > 0) {
          if (startDisplay === '—') {
            const minSeg = new Date(Math.min(...segments.map(s => s.start.getTime())));
            startDisplay = fmtDate(minSeg);
          }
          if (endDisplay === '—') {
            const maxSeg = new Date(Math.max(...segments.map(s => s.end.getTime())));
            endDisplay = fmtDate(maxSeg);
          }
        }

        return \`
          <tr>
            <td class="col-sticky-id" style="font-weight: 800; color: #3B5B75; text-align: center;">
              <span class="id-link" onclick="if(window._tlHasMoved) return; openDetailModal('\${i.id}')" title="Clic para ver detalle completo">
                #\${i.id}
              </span>
            </td>
            <td class="col-sticky-title">
              <div style="font-weight: 700; color: #0B4670; max-width: 280px; word-break: break-word; cursor: pointer;" onclick="if(window._tlHasMoved) return; openDetailModal('\${i.id}')" title="Clic para ver detalle completo">
                \${i.titulo || 'Sin Título'}
              </div>
              \${isElim ? \`
                <div style="margin-top: 2px;">
                  <span style="font-size: 9.5px; font-weight: 700; color: #C93B22; background: #FFF1EE; border: 1px solid #FC624666; padding: 1px 5px; border-radius: 4px;">
                    ✕ Eliminada: \${fmtDate(i.fecha_eliminacion)}
                  </span>
                </div>
              \` : ''}
            </td>
            <td>
              <span style="display: inline-block; padding: 2px 8px; border-radius: 12px; font-size: 10.5px; font-weight: 700; background: #FFF1EE; color: #C93B22; border: 1px solid #FC624644;">
                \${getEtapaLabel(i.etapa_actual)}
              </span>
            </td>
            <td style="font-family: monospace; color: #7893A8;">\${startDisplay}</td>
            <td style="font-family: monospace; color: #7893A8;">\${endDisplay}</td>
            <td class="gantt-cell">
              <!-- Línea vertical de HOY (Alto Contraste) -->
              <div style="position: absolute; left: \${todayLeftPct}%; top: 0; bottom: 0; width: 0; border-left: 2.5px dashed #FC6246; box-shadow: 0 0 6px rgba(220, 38, 38, 0.8), 0 0 12px rgba(239, 68, 68, 0.4); z-index: 25; pointer-events: none;"></div>

              \${segments.length === 0 ? '<span style="font-size: 10px; color: #7893A8; font-style: italic; position: relative; z-index: 2;">Sin fechas</span>' : ''}
              \${segments.map((seg, sIdx) => {
                const left = Math.max(0, ((seg.start.getTime() - rangeMin) / totalDuration) * 100);
                const right = Math.min(100, ((seg.end.getTime() - rangeMin) / totalDuration) * 100);
                const width = Math.max(1.5, right - left);
                return \`
                  <div class="gantt-bar"
                       style="left: \${left}%; width: \${width}%; background: \${seg.bg}; border: 1px solid \${seg.border};"
                       onclick="if(window._tlHasMoved) return; openDetailModal('\${i.id}')"
                       onmouseenter="showTooltip(event, '\${escapeJs(seg.tooltip)}')"
                       onmouseleave="hideTooltip()">
                    \${sIdx === 0 ? \`
                      <div class="gantt-id-badge" onclick="if(window._tlHasMoved) return; openDetailModal('\${i.id}')" title="Iniciativa #\${i.id}">
                        #\${i.id}
                      </div>
                    \` : ''}
                  </div>
                \`;
              }).join('')}
            </td>
          </tr>
        \`;
      };

      tbody.innerHTML = activeGroups.map(grp => {
        const isCol = Boolean(collapsedGroups[grp.key]);
        const headerRow = \`
          <tr class="group-section-header" onclick="if(window._tlHasMoved) return; toggleGroupCollapse('\${grp.key}')" style="background: \${grp.headerBg};">
            <td colspan="6" style="padding: 8px 14px; border-top: 1px solid \${grp.headerBorder}; border-bottom: 1px solid \${grp.headerBorder}; cursor: pointer;">
              <div style="display: flex; align-items: center; justify-content: space-between;">
                <div style="position: sticky; left: 14px; display: inline-flex; align-items: center; gap: 8px; font-weight: 800; font-size: 12px; color: \${grp.headerText}; background: \${grp.headerBg}; padding: 2px 8px; border-radius: 6px; z-index: 15;">
                  <span>\${isCol ? '▶' : '▼'}</span>
                  <span>\${grp.title} · \${grp.items.length} iniciativa\${grp.items.length === 1 ? '' : 's'}</span>
                </div>
                <div style="font-size: 10.5px; font-weight: 600; color: \${grp.headerText}; opacity: 0.85;">
                  \${isCol ? 'Desplegar' : 'Plegar'}
                </div>
              </div>
            </td>
          </tr>
        \`;
        if (isCol) return headerRow;
        return headerRow + grp.items.map(renderInitiativeRow).join('');
      }).join('');

      if (centerToday) {
        centerTimelineOnToday(todayLeftPct);
      }
    }

    function escapeJs(str) {
      if (!str) return '';
      return str.replace(/'/g, "\\\\'").replace(/"/g, '&quot;');
    }

    const tip = document.getElementById('tooltip');
    function showTooltip(e, html) {
      tip.innerHTML = html;
      tip.style.display = 'block';
      tip.style.left = (e.clientX + 14) + 'px';
      tip.style.top = (e.clientY + 14) + 'px';
    }
    function hideTooltip() {
      tip.style.display = 'none';
    }

        function exportarExcel() {
      const dataset = getActiveDataset();
      const columnas = [
        { key: 'id', label: 'ID' },
        { key: 'titulo', label: 'Título' },
        { key: 'vp_solicitante', label: 'VP Solicitante' },
        { key: 'institucion', label: 'Institución' },
        { key: 'it_bp', label: 'IT BP' },
        { key: 'lider_dominio', label: 'Líder de Dominio' },
        { key: 'etapa_actual', label: 'Estado / Etapa' },
        { key: 'usuario_negocio', label: 'Solicitante' },
        { key: 'fecha_inicio_estimacion', label: 'Inicio Estimación' },
        { key: 'fecha_fin_estimacion', label: 'Fin Estimación' },
        { key: 'fecha_inicio_planificada', label: 'Inicio Planificado' },
        { key: 'fecha_fin_planificada', label: 'Fin Planificado' },
        { key: 'fecha_eliminacion', label: 'Fecha Eliminación' },
        { key: 'costo_usd', label: 'Costo USD' },
        { key: 'costo_soles', label: 'Costo Soles' }
      ];

      let html = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="UTF-8"></head><body>';
      html += '<table border="1"><thead><tr>';
      columnas.forEach(c => {
        html += '<th style="background:#0D436C;color:#fff;font-weight:bold;padding:8px 12px;text-align:left;">' + c.label + '</th>';
      });
      html += '</tr></thead><tbody>';

      dataset.forEach(i => {
        html += '<tr>';
        columnas.forEach(c => {
          let v = i[c.key];
          if (c.key === 'etapa_actual') v = getEtapaLabel(v);
          if (c.key === 'it_bp') v = i.it_bp || i.it_business_partner || '';
          html += '<td style="padding:6px 10px;">' + (v === null || v === undefined ? '' : String(v).replace(/</g, '&lt;').replace(/>/g, '&gt;')) + '</td>';
        });
        html += '</tr>';
      });

      html += '</tbody></table></body></html>';
      const blob = new Blob(['\uFEFF', html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = "Iniciativas_Demanda_TI.xls";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    document.getElementById('filter-search').addEventListener('input', e => {
      searchQuery = e.target.value;
      renderTimeline();
    });

    // Drag-to-scroll horizontal en el Timeline Gantt (clic y arrastrar)
    (function initDragToScroll() {
      const container = document.querySelector('.timeline-body');
      if (!container) return;

      let isDown = false;
      let startX = 0;
      let scrollLeft = 0;
      window._tlHasMoved = false;

      container.addEventListener('mousedown', e => {
        if (e.button !== 0) return;
        isDown = true;
        window._tlHasMoved = false;
        container.classList.add('is-dragging');
        startX = e.pageX - container.offsetLeft;
        scrollLeft = container.scrollLeft;
      });

      window.addEventListener('mouseup', () => {
        if (!isDown) return;
        isDown = false;
        container.classList.remove('is-dragging');
        setTimeout(() => {
          window._tlHasMoved = false;
        }, 80);
      });

      container.addEventListener('mousemove', e => {
        if (!isDown) return;
        const x = e.pageX - container.offsetLeft;
        const walk = x - startX;
        if (Math.abs(walk) > 3) {
          window._tlHasMoved = true;
        }
        container.scrollLeft = scrollLeft - walk;
      });
    })();

    // Inicialización completa
    initFilterOptions();
    populateTipoIniciativaSelect();
    populateDireccionSelect();
    renderAMFilterUI();
    renderDateFilterRows();
    renderPhaseCards();
    if (typeof renderStrategicCards === 'function') renderStrategicCards();
    renderTimeline();
  </script>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Reporte_Demanda_TI_${fileDate}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// Componente: DashboardEstadisticoVP (Reemplazo visual de barras de colores)
// ---------------------------------------------------------------------------
interface DashboardEstadisticoVPProps {
  iniciativas: Iniciativa[];
  onOpenDetailModal?: (iniciativa: Iniciativa) => void;
  selectedPhase?: VpPipelinePhase | null;
  selectedPhases?: VpPipelinePhase[];
  onSelectPhase?: (phase: VpPipelinePhase, isCtrl: boolean) => void;
}

function DashboardEstadisticoVP({
  iniciativas,
  onOpenDetailModal,
  selectedPhase,
  selectedPhases,
  onSelectPhase,
}: DashboardEstadisticoVPProps) {
  const total = iniciativas.length || 1;

  const activePhasesList = useMemo<VpPipelinePhase[]>(() => {
    if (selectedPhases && selectedPhases.length > 0) return selectedPhases;
    if (selectedPhase) return [selectedPhase];
    return [];
  }, [selectedPhases, selectedPhase]);

  // 1. Clasificación por las 4 Fases Ejecutivas solicitadas
  const { fase1, fase2, fase3, faseObs } = useMemo(() => {
    const f1: Iniciativa[] = [];
    const f2: Iniciativa[] = [];
    const f3: Iniciativa[] = [];
    const fObs: Iniciativa[] = [];

    iniciativas.forEach(i => {
      const p = getVpPipelinePhase(i.etapa_actual);
      if (p === 1) f1.push(i);
      else if (p === 2) f2.push(i);
      else if (p === 3) f3.push(i);
      else if (p === 'observaciones') fObs.push(i);
    });

    return { fase1: f1, fase2: f2, fase3: f3, faseObs: fObs };
  }, [iniciativas]);

  // Sub-etapas helper con nombres legibles en español (sin variables snake_case)
  const getSubEtapas = (list: Iniciativa[]) => {
    const counts: Record<string, number> = {};
    list.forEach(i => {
      const key = (i.etapa_actual || '').toLowerCase();
      counts[key] = (counts[key] || 0) + 1;
    });
    return Object.entries(counts)
      .filter(([, c]) => c > 0)
      .map(([etapa, count]) => ({
        etapa,
        label: getEtapaHumanLabel(etapa),
        count,
      }))
      .sort((a, b) => b.count - a.count);
  };

  const getActionBreakdown = (list: Iniciativa[]) => {
    const it = list.filter(i => getInitiativeActionOwner(i) === 'IT').length;
    const neg = list.filter(i => getInitiativeActionOwner(i) === 'Negocio').length;
    const actTot = it + neg || 1;
    const itPct = Math.round((it / actTot) * 100);
    const negPct = 100 - itPct;
    return { it, neg, itPct, negPct };
  };

  const f1Action = getActionBreakdown(fase1);
  const f2Action = getActionBreakdown(fase2);
  const f3Action = getActionBreakdown(fase3);
  const fObsAction = getActionBreakdown(faseObs);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* ------------------------------------------------------------- */}
      {/* SECCIÓN SUPERIOR: 4 TARJETAS DINÁMICAS DEL PIPELINE */}
      {/* ------------------------------------------------------------- */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: 14,
        }}
      >
        {/* FASE 1: Estimación y Aprobación */}
        {(() => {
          const isSelected = activePhasesList.includes(1);
          return (
            <div
              onClick={e => onSelectPhase && onSelectPhase(1, e.ctrlKey || e.metaKey)}
              style={{
                background: '#ffffff',
                border: isSelected ? '2px solid #f59e0b' : '1px solid #fde68a',
                borderTop: '4px solid #f59e0b',
                borderRadius: 12,
                padding: '14px 16px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                boxShadow: isSelected
                  ? '0 0 0 3px rgba(245, 158, 11, 0.35), 0 8px 18px rgba(0,0,0,0.06)'
                  : '0 1px 3px rgba(0,0,0,0.04)',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                position: 'relative',
              }}
              title="Haz clic para seleccionar estados de Fase 1 (Ctrl+clic para seleccionar varias fases)"
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 800,
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                      color: '#b45309',
                      background: '#fef3c7',
                      padding: '2px 8px',
                      borderRadius: 4,
                    }}
                  >
                    FASE 1
                  </span>
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#d97706' }}>
                    {Math.round((fase1.length / total) * 100)}%
                  </span>
                </div>

                <h4 style={{ fontSize: 13.5, fontWeight: 800, color: '#0B4670', margin: '0 0 2px 0' }}>
                  Estimación y Aprobación
                </h4>
                <p style={{ fontSize: 10.5, color: '#7893A8', margin: '0 0 8px 0' }}>
                  Por estimar, aprobar estimación y reestimar
                </p>

                <div style={{ fontSize: 28, fontWeight: 900, color: '#0B4670', marginBottom: 10, lineHeight: 1 }}>
                  {fase1.length}
                </div>

                {/* Sub-etapas con nombres de campos legibles */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minHeight: 48, marginBottom: 12 }}>
                  {getSubEtapas(fase1).length > 0 ? (
                    getSubEtapas(fase1).map(s => (
                      <div key={s.etapa} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#3B5B75' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#f59e0b', flexShrink: 0 }} />
                          {s.label}
                        </span>
                        <strong style={{ color: '#0B4670' }}>{s.count}</strong>
                      </div>
                    ))
                  ) : (
                    <span style={{ fontSize: 11, color: '#7893A8', fontStyle: 'italic' }}>Sin iniciativas en esta fase</span>
                  )}
                </div>
              </div>

              {/* Siguiente acción footer + indicador interactivo */}
              <div style={{ paddingTop: 10, borderTop: '1px solid #fef3c7' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, fontWeight: 700, color: '#7893A8', marginBottom: 5 }}>
                  <span>Siguiente acción</span>
                  <span>IT: {f1Action.it} · Neg: {f1Action.neg}</span>
                </div>
                <div style={{ height: 6, width: '100%', background: '#F3F7FA', borderRadius: 4, overflow: 'hidden', display: 'flex', marginBottom: 8 }}>
                  <div style={{ width: `${f1Action.itPct}%`, background: '#07698E' }} title={`IT: ${f1Action.it}`} />
                  <div style={{ width: `${f1Action.negPct}%`, background: '#f59e0b' }} title={`Negocio: ${f1Action.neg}`} />
                </div>
                <div style={{ textAlign: 'center' }}>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: 12,
                      background: isSelected ? '#f59e0b' : '#fffbeb',
                      color: isSelected ? '#ffffff' : '#b45309',
                      display: 'inline-block',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {isSelected ? '✓ Filtrando en cronograma' : '🔍 Clic para seleccionar estados'}
                  </span>
                </div>
              </div>
            </div>
          );
        })()}

        {/* FASE 2: Planificación y Presupuesto */}
        {(() => {
          const isSelected = activePhasesList.includes(2);
          return (
            <div
              onClick={e => onSelectPhase && onSelectPhase(2, e.ctrlKey || e.metaKey)}
              style={{
                background: '#ffffff',
                border: isSelected ? '2px solid #07698E' : '1px solid #C2D4E2',
                borderTop: '4px solid #07698E',
                borderRadius: 12,
                padding: '14px 16px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                boxShadow: isSelected
                  ? '0 0 0 3px rgba(37, 99, 235, 0.35), 0 8px 18px rgba(0,0,0,0.06)'
                  : '0 1px 3px rgba(0,0,0,0.04)',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                position: 'relative',
              }}
              title="Haz clic para seleccionar estados de Fase 2 (Ctrl+clic para seleccionar varias fases)"
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 800,
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                      color: '#0B4670',
                      background: '#E6F3F7',
                      padding: '2px 8px',
                      borderRadius: 4,
                    }}
                  >
                    FASE 2
                  </span>
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#FC6246' }}>
                    {Math.round((fase2.length / total) * 100)}%
                  </span>
                </div>

                <h4 style={{ fontSize: 13.5, fontWeight: 800, color: '#0B4670', margin: '0 0 2px 0' }}>
                  Planificación y Presupuesto
                </h4>
                <p style={{ fontSize: 10.5, color: '#7893A8', margin: '0 0 8px 0' }}>
                  Por planificar, aprobar plan y habilitar presupuesto
                </p>

                <div style={{ fontSize: 28, fontWeight: 900, color: '#0B4670', marginBottom: 10, lineHeight: 1 }}>
                  {fase2.length}
                </div>

                {/* Sub-etapas con nombres de campos legibles */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minHeight: 48, marginBottom: 12 }}>
                  {getSubEtapas(fase2).length > 0 ? (
                    getSubEtapas(fase2).map(s => (
                      <div key={s.etapa} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#3B5B75' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#07698E', flexShrink: 0 }} />
                          {s.label}
                        </span>
                        <strong style={{ color: '#0B4670' }}>{s.count}</strong>
                      </div>
                    ))
                  ) : (
                    <span style={{ fontSize: 11, color: '#7893A8', fontStyle: 'italic' }}>Sin iniciativas en esta fase</span>
                  )}
                </div>
              </div>

              {/* Siguiente acción footer + indicador interactivo */}
              <div style={{ paddingTop: 10, borderTop: '1px solid #E6F3F7' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, fontWeight: 700, color: '#7893A8', marginBottom: 5 }}>
                  <span>Siguiente acción</span>
                  <span>IT: {f2Action.it} · Neg: {f2Action.neg}</span>
                </div>
                <div style={{ height: 6, width: '100%', background: '#F3F7FA', borderRadius: 4, overflow: 'hidden', display: 'flex', marginBottom: 8 }}>
                  <div style={{ width: `${f2Action.itPct}%`, background: '#07698E' }} title={`IT: ${f2Action.it}`} />
                  <div style={{ width: `${f2Action.negPct}%`, background: '#f59e0b' }} title={`Negocio: ${f2Action.neg}`} />
                </div>
                <div style={{ textAlign: 'center' }}>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: 12,
                      background: isSelected ? '#07698E' : '#E6F3F7',
                      color: isSelected ? '#ffffff' : '#0B4670',
                      display: 'inline-block',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {isSelected ? '✓ Filtrando en cronograma' : '🔍 Clic para seleccionar estados'}
                  </span>
                </div>
              </div>
            </div>
          );
        })()}

        {/* FASE 3: Planificadas e Implementadas */}
        {(() => {
          const isSelected = activePhasesList.includes(3);
          return (
            <div
              onClick={e => onSelectPhase && onSelectPhase(3, e.ctrlKey || e.metaKey)}
              style={{
                background: '#ffffff',
                border: isSelected ? '2px solid #009994' : '1px solid #80DDD9',
                borderTop: '4px solid #009994',
                borderRadius: 12,
                padding: '14px 16px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                boxShadow: isSelected
                  ? '0 0 0 3px rgba(5, 150, 105, 0.35), 0 8px 18px rgba(0,0,0,0.06)'
                  : '0 1px 3px rgba(0,0,0,0.04)',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                position: 'relative',
              }}
              title="Haz clic para seleccionar estados de Fase 3 (Ctrl+clic para seleccionar varias fases)"
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 800,
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                      color: '#007E7A',
                      background: '#DCF6F5',
                      padding: '2px 8px',
                      borderRadius: 4,
                    }}
                  >
                    FASE 3
                  </span>
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#009994' }}>
                    {Math.round((fase3.length / total) * 100)}%
                  </span>
                </div>

                <h4 style={{ fontSize: 13.5, fontWeight: 800, color: '#0B4670', margin: '0 0 2px 0' }}>
                  Planificadas e Implementadas
                </h4>
                <p style={{ fontSize: 10.5, color: '#7893A8', margin: '0 0 8px 0' }}>
                  Iniciativas en ejecución, planificadas e implementadas
                </p>

                <div style={{ fontSize: 28, fontWeight: 900, color: '#0B4670', marginBottom: 10, lineHeight: 1 }}>
                  {fase3.length}
                </div>

                {/* Sub-etapas con nombres de campos legibles */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minHeight: 48, marginBottom: 12 }}>
                  {getSubEtapas(fase3).length > 0 ? (
                    getSubEtapas(fase3).map(s => (
                      <div key={s.etapa} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#3B5B75' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#009994', flexShrink: 0 }} />
                          {s.label}
                        </span>
                        <strong style={{ color: '#0B4670' }}>{s.count}</strong>
                      </div>
                    ))
                  ) : (
                    <span style={{ fontSize: 11, color: '#7893A8', fontStyle: 'italic' }}>Sin iniciativas en esta fase</span>
                  )}
                </div>
              </div>

              {/* Siguiente acción footer + indicador interactivo */}
              <div style={{ paddingTop: 10, borderTop: '1px solid #DCF6F5' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, fontWeight: 700, color: '#7893A8', marginBottom: 5 }}>
                  <span>Siguiente acción</span>
                  <span>IT: {f3Action.it} · Neg: {f3Action.neg}</span>
                </div>
                <div style={{ height: 6, width: '100%', background: '#F3F7FA', borderRadius: 4, overflow: 'hidden', display: 'flex', marginBottom: 8 }}>
                  <div style={{ width: `${f3Action.itPct}%`, background: '#00B8B2' }} title={`IT: ${f3Action.it}`} />
                  <div style={{ width: `${f3Action.negPct}%`, background: '#f59e0b' }} title={`Negocio: ${f3Action.neg}`} />
                </div>
                <div style={{ textAlign: 'center' }}>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: 12,
                      background: isSelected ? '#009994' : '#E5F8F7',
                      color: isSelected ? '#ffffff' : '#007E7A',
                      display: 'inline-block',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {isSelected ? '✓ Filtrando en cronograma' : '🔍 Clic para seleccionar estados'}
                  </span>
                </div>
              </div>
            </div>
          );
        })()}

        {/* CON OBSERVACIONES: Registro Incompleto y Eliminadas */}
        {(() => {
          const isSelected = activePhasesList.includes('observaciones');
          return (
            <div
              onClick={e => onSelectPhase && onSelectPhase('observaciones', e.ctrlKey || e.metaKey)}
              style={{
                background: '#ffffff',
                border: isSelected ? '2px solid #e11d48' : '1px solid #fecdd3',
                borderTop: '4px solid #e11d48',
                borderRadius: 12,
                padding: '14px 16px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                boxShadow: isSelected
                  ? '0 0 0 3px rgba(225, 29, 72, 0.35), 0 8px 18px rgba(0,0,0,0.06)'
                  : '0 1px 3px rgba(0,0,0,0.04)',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                position: 'relative',
              }}
              title="Haz clic para seleccionar estados con Observaciones (Ctrl+clic para seleccionar varias fases)"
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 800,
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                      color: '#9f1239',
                      background: '#ffe4e6',
                      padding: '2px 8px',
                      borderRadius: 4,
                    }}
                  >
                    CON OBSERVACIONES
                  </span>
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#e11d48' }}>
                    {Math.round((faseObs.length / total) * 100)}%
                  </span>
                </div>

                <h4 style={{ fontSize: 13.5, fontWeight: 800, color: '#0B4670', margin: '0 0 2px 0' }}>
                  Con Observaciones
                </h4>
                <p style={{ fontSize: 10.5, color: '#7893A8', margin: '0 0 8px 0' }}>
                  Registros incompletos y registros eliminados
                </p>

                <div style={{ fontSize: 28, fontWeight: 900, color: '#0B4670', marginBottom: 10, lineHeight: 1 }}>
                  {faseObs.length}
                </div>

                {/* Sub-etapas con nombres de campos legibles */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minHeight: 48, marginBottom: 12 }}>
                  {getSubEtapas(faseObs).length > 0 ? (
                    getSubEtapas(faseObs).map(s => (
                      <div key={s.etapa} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#3B5B75' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#e11d48', flexShrink: 0 }} />
                          {s.label}
                        </span>
                        <strong style={{ color: '#0B4670' }}>{s.count}</strong>
                      </div>
                    ))
                  ) : (
                    <span style={{ fontSize: 11, color: '#7893A8', fontStyle: 'italic' }}>Sin iniciativas observadas</span>
                  )}
                </div>
              </div>

              {/* Siguiente acción footer + indicador interactivo */}
              <div style={{ paddingTop: 10, borderTop: '1px solid #ffe4e6' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, fontWeight: 700, color: '#7893A8', marginBottom: 5 }}>
                  <span>Siguiente acción</span>
                  <span>{fObsAction.neg > 0 ? `Por regularizar (${fObsAction.neg})` : 'Revisión'}</span>
                </div>
                <div style={{ height: 6, width: '100%', background: '#F3F7FA', borderRadius: 4, overflow: 'hidden', display: 'flex', marginBottom: 8 }}>
                  <div style={{ width: '100%', background: '#e11d48' }} title={`Observadas: ${faseObs.length}`} />
                </div>
                <div style={{ textAlign: 'center' }}>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: 12,
                      background: isSelected ? '#e11d48' : '#fff1f2',
                      color: isSelected ? '#ffffff' : '#be123c',
                      display: 'inline-block',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {isSelected ? '✓ Filtrando en cronograma' : '🔍 Clic para seleccionar estados'}
                  </span>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#7893A8', marginTop: -4, padding: '0 4px' }}>
        <span>💡</span>
        <span>
          Haz clic en un rectángulo de fase para seleccionar automáticamente sus estados en el filtro superior.
          Mantén presionado <strong>Ctrl</strong> (o <strong>Cmd</strong> en Mac) para seleccionar varias fases simultáneamente.
        </span>
      </div>

    </div>
  );
}

// ---------------------------------------------------------------------------
// Componente de Cabecera Plegable (Toggle) para Secciones
// ---------------------------------------------------------------------------
interface SectionHeaderToggleProps {
  title: string;
  badge?: React.ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  actions?: React.ReactNode;
}

function SectionHeaderToggle({ title, badge, isOpen, onToggle, actions }: SectionHeaderToggleProps) {
  return (
    <div
      onClick={onToggle}
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        padding: '11px 16px',
        background: '#F3F7FA',
        borderBottom: isOpen ? '1px solid #F3F7FA' : 'none',
        cursor: 'pointer',
        userSelect: 'none',
        transition: 'all 0.15s ease',
      }}
      onMouseEnter={e => (e.currentTarget.style.background = '#F3F7FA')}
      onMouseLeave={e => (e.currentTarget.style.background = '#F3F7FA')}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span
          style={{
            display: 'flex',
            alignItems: 'center',
            color: '#FC6246',
            transition: 'transform 0.15s ease',
          }}
        >
          {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </span>
        <span style={{ fontSize: 11, fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
          {title}
        </span>
        {badge}
      </div>

      <div
        style={{ display: 'flex', alignItems: 'center', gap: 8 }}
        onClick={e => e.stopPropagation()}
      >
        {actions}
        <button
          type="button"
          onClick={onToggle}
          style={{
            background: 'none',
            border: 'none',
            fontSize: 11,
            color: '#7893A8',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            padding: '2px 6px',
            borderRadius: 4,
            fontWeight: 600,
          }}
        >
          <span>{isOpen ? 'Plegar' : 'Desplegar'}</span>
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// REPORTE 1 — Por VP del Área Solicitante
// ---------------------------------------------------------------------------
function ReporteVP({
  iniciativas,
  iniciativasTotalVP,
  onNavigate,
  macro,
  onOpenDetailModal,
  onOpenVPSelector,
  selectedEtapas,
  onSelectEtapas,
}: {
  iniciativas: Iniciativa[];
  iniciativasTotalVP?: Iniciativa[];
  onNavigate: NavigateFn;
  macro: MacroFilters;
  onOpenDetailModal?: (iniciativa: Iniciativa) => void;
  onOpenVPSelector?: () => void;
  selectedEtapas?: string[];
  onSelectEtapas?: (etapas: string[]) => void;
}) {
  // Estados plegables (toggles) para cada sección
  const [isPipelineStatsOpen, setIsPipelineStatsOpen] = useState(true);
  const [isTimelineOpen, setIsTimelineOpen] = useState(true);

  // Derivar fases activas a partir de las etapas seleccionadas en el filtro ESTADO
  const activePhases = useMemo<VpPipelinePhase[]>(() => {
    if (!selectedEtapas || selectedEtapas.length === 0) return [];
    const set = new Set<VpPipelinePhase>();
    selectedEtapas.forEach(st => {
      set.add(getVpPipelinePhase(st));
    });
    return Array.from(set);
  }, [selectedEtapas]);

  // Selección de fase (normal o multi-selección con Ctrl)
  const handleSelectPhase = (phase: VpPipelinePhase, isCtrl: boolean) => {
    if (!onSelectEtapas) return;

    const baseList = iniciativasTotalVP && iniciativasTotalVP.length > 0 ? iniciativasTotalVP : iniciativas;
    const stagesFound = Array.from(new Set(
      baseList
        .filter(i => getVpPipelinePhase(i.etapa_actual) === phase)
        .map(i => i.etapa_actual)
        .filter(Boolean)
    ));
    const stagesForPhase = stagesFound.length > 0 ? stagesFound : (PHASE_ETAPAS_MAP[phase] || []);
    const isAllSelected = !selectedEtapas || selectedEtapas.length === 0;

    if (!isCtrl) {
      if (activePhases.length === 1 && activePhases[0] === phase) {
        // Toggle OFF si ya era la única fase activa: restablecer a Todos
        onSelectEtapas([]);
      } else {
        // Seleccionar únicamente las etapas asociadas a este rectángulo
        onSelectEtapas(stagesForPhase);
      }
    } else {
      // Multi-selección con Ctrl
      if (isAllSelected) {
        onSelectEtapas(stagesForPhase);
      } else if (activePhases.includes(phase)) {
        // Quitar las etapas de esta fase de la selección
        const stagesSet = new Set(stagesForPhase);
        const remaining = (selectedEtapas || []).filter(s => !stagesSet.has(s) && getVpPipelinePhase(s) !== phase);
        onSelectEtapas(remaining);
      } else {
        // Agregar las etapas de esta fase a la selección existente
        const combined = Array.from(new Set([...(selectedEtapas || []), ...stagesForPhase]));
        onSelectEtapas(combined);
      }
    }

    setIsTimelineOpen(true);
    setTimeout(() => {
      const el = document.getElementById('cronograma-timeline-section');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 60);
  };

  const totalPool = iniciativasTotalVP && iniciativasTotalVP.length > 0 ? iniciativasTotalVP : iniciativas;
  if (totalPool.length === 0) {
    const isNoVpSelected = macro.vp_solicitantes.length === 0;
    return (
      <div style={{ textAlign: 'center', padding: '56px 24px', background: '#ffffff', borderRadius: 14, border: '1.5px dashed #C2D4E2', boxShadow: '0 1px 3px rgba(0,0,0,0.02)' }}>
        {isNoVpSelected ? (
          <>
            <Users size={42} style={{ color: '#FC6246', margin: '0 auto 14px' }} />
            <h4 style={{ fontSize: 16, fontWeight: 700, color: '#0B4670', marginBottom: 6 }}>
              Ninguna Vicepresidencia seleccionada
            </h4>
            <p style={{ fontSize: 13, color: '#7893A8', maxWidth: 480, margin: '0 auto 16px', lineHeight: 1.5 }}>
              Para una mejor experiencia y evitar abrumar la pantalla, selecciona una o más Vicepresidencias en el combo selector superior <strong>"VP Solicitante"</strong> (puedes marcar varias a la vez).
            </p>
            {onOpenVPSelector && (
              <button
                type="button"
                onMouseDown={e => e.stopPropagation()}
                onClick={e => {
                  e.stopPropagation();
                  onOpenVPSelector();
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '9px 20px',
                  backgroundColor: '#07698E',
                  color: '#ffffff',
                  borderRadius: 8,
                  border: 'none',
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  boxShadow: '0 2px 6px rgba(37, 99, 235, 0.3)',
                  marginTop: 6,
                  transition: 'all 0.15s ease',
                }}
                onMouseOver={e => (e.currentTarget.style.backgroundColor = '#0B4670')}
                onMouseOut={e => (e.currentTarget.style.backgroundColor = '#07698E')}
              >
                <ChevronDown size={14} />
                <span>selecciona alguna VP</span>
              </button>
            )}
          </>
        ) : (
          <>
            <Building2 size={36} style={{ color: '#7893A8', margin: '0 auto 12px' }} />
            <h4 style={{ fontSize: 15, fontWeight: 700, color: '#0B4670', marginBottom: 6 }}>
              No se encontraron iniciativas
            </h4>
            <p style={{ fontSize: 13, color: '#7893A8', maxWidth: 450, margin: '0 auto' }}>
              No hay iniciativas que coincidan con los filtros seleccionados en la cabecera. Intenta ajustar o limpiar los filtros.
            </p>
          </>
        )}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* ------------------------------------------------------------- */}
      {/* SECCIÓN 1: PIPELINE ESTADÍSTICO DINÁMICO (PLEGABLE) */}
      {/* ------------------------------------------------------------- */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #DCE6EE',
          borderRadius: 12,
          overflow: 'hidden',
          boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
        }}
      >
        <SectionHeaderToggle
          title="Pipeline Estadístico de Iniciativas"
          badge={
            <span style={{ fontSize: 11, fontWeight: 700, color: '#FC6246', background: '#e0f2fe', padding: '2px 8px', borderRadius: 12 }}>
              {totalPool.length} iniciativa{totalPool.length === 1 ? '' : 's'}
            </span>
          }
          isOpen={isPipelineStatsOpen}
          onToggle={() => setIsPipelineStatsOpen(prev => !prev)}
        />
        {isPipelineStatsOpen && (
          <div style={{ padding: 16 }}>
            <DashboardEstadisticoVP
              iniciativas={totalPool}
              onOpenDetailModal={onOpenDetailModal}
              selectedPhases={activePhases}
              onSelectPhase={handleSelectPhase}
            />
          </div>
        )}
      </div>

      {/* ------------------------------------------------------------- */}
      {/* SECCIÓN 2: CRONOGRAMA DE INICIATIVAS (TIMELINE GANTT PLEGABLE) */}
      {/* ------------------------------------------------------------- */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #DCE6EE',
          borderRadius: 12,
          overflow: 'hidden',
          boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
        }}
      >
        <SectionHeaderToggle
          title="Cronograma de Iniciativas (Timeline Gantt)"
          badge={
            <span style={{ fontSize: 11, fontWeight: 700, color: '#FC6246', background: '#e0f2fe', padding: '2px 8px', borderRadius: 12 }}>
              {iniciativas.length} iniciativa{iniciativas.length === 1 ? '' : 's'}
            </span>
          }
          isOpen={isTimelineOpen}
          onToggle={() => setIsTimelineOpen(prev => !prev)}
        />
        {isTimelineOpen && (
          <div id="cronograma-timeline-section">
            <TimelineIniciativasVP
              iniciativas={iniciativas}
              onOpenDetailModal={onOpenDetailModal}
              selectedPhases={activePhases}
              onClearPhaseFilter={() => onSelectEtapas && onSelectEtapas([])}
            />
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// REPORTE 2 — Por Estado (Etapa)
// ---------------------------------------------------------------------------
function ReporteEstados({
  iniciativas, onNavigate, macro,
}: {
  iniciativas: Iniciativa[];
  onNavigate: NavigateFn;
  macro: MacroFilters;
}) {
  const data = useMemo(() => {
    const counts: Record<string, number> = {};
    iniciativas.forEach(i => { counts[i.etapa_actual] = (counts[i.etapa_actual] || 0) + 1; });
    const total = iniciativas.length || 1;
    const configList = [...ETAPAS_CONFIG, ...ETAPAS_PLANIFICADAS_CONFIG];
    return configList.filter(e => counts[e.id]).map(e => ({
      ...e,
      total: counts[e.id] || 0,
      pct: Math.round(((counts[e.id] || 0) / total) * 100),
    }));
  }, [iniciativas]);

  if (data.length === 0)
    return <div style={{ textAlign: 'center', color: '#7893A8', fontSize: 13, padding: '40px 0' }}>Sin datos disponibles.</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <ResponsiveContainer width="100%" height={Math.max(180, data.length * 42 + 30)}>
        <BarChart data={data.map(d => ({ name: d.label, value: d.total, color: d.color }))} layout="vertical" margin={{ top: 0, right: 65, left: 8, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f0f4f8" />
          <XAxis type="number" style={{ fontSize: 10 }} allowDecimals={false} />
          <YAxis dataKey="name" type="category" width={170} style={{ fontSize: 11 }} tick={{ fill: '#3B5B75' }} />
          <Tooltip content={<ReportTooltip />} />
          <Bar dataKey="value" name="Iniciativas" radius={[0, 6, 6, 0]}>
            {data.map((e, i) => <Cell key={i} fill={e.color} />)}
            <LabelList
              content={(props: any) => {
                const { x, y, width, height, value } = props;
                if (value === undefined || value === null || value === 0) return null;
                return (
                  <text
                    x={x + width + 8}
                    y={y + height / 2}
                    fill="#0B4670"
                    textAnchor="start"
                    dominantBaseline="central"
                    style={{ fontSize: 11, fontWeight: 700 }}
                  >
                    {value}
                  </text>
                );
              }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
        {data.map(e => {
          const nav = buildNavFilters(macro, { etapas: [e.id] });
          return (
            <ClickableCard key={e.id} onClick={() => onNavigate(nav)} title={`Ver: ${e.label}`} borderColor={e.color} bg={e.bgColor}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: e.textColor, lineHeight: 1.3, maxWidth: '70%' }}>{e.label}</span>
                <span style={{ fontSize: 22, fontWeight: 800, color: e.color, lineHeight: 1 }}>{e.total}</span>
              </div>
              <div style={{ height: 4, borderRadius: 4, background: `${e.color}22`, overflow: 'hidden', marginTop: 6 }}>
                <div style={{ height: '100%', borderRadius: 4, background: e.color, width: `${e.pct}%`, transition: 'width 0.4s' }} />
              </div>
              <div style={{ fontSize: 10, color: e.textColor, opacity: 0.7, display: 'flex', justifyContent: 'space-between' }}>
                <span>{e.pct}% del total</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 3, opacity: 0.6 }}><ExternalLink size={9} /> Ver detalle</span>
              </div>
            </ClickableCard>
          );
        })}
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ background: '#F3F7FA' }}>
              <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>Estado / Etapa</th>
              <th style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>Iniciativas</th>
              <th style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>% del Total</th>
              <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>Tipo</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row, idx) => {
              const nav = buildNavFilters(macro, { etapas: [row.id] });
              return (
                <tr key={row.id} style={{ background: idx % 2 === 0 ? '#fff' : '#fafafa', borderBottom: '1px solid #F3F7FA' }}>
                  <td style={{ padding: '8px 12px' }}>
                    <span
                      onClick={() => onNavigate(nav)}
                      title={`Ver iniciativas: ${row.label}`}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 700,
                        padding: '3px 10px', borderRadius: 20, background: row.bgColor, color: row.textColor,
                        border: `1.5px solid ${row.color}55`, cursor: 'pointer', transition: 'all 0.12s',
                      }}
                      onMouseEnter={e => { (e.currentTarget as HTMLElement).style.boxShadow = `0 0 0 3px ${row.color}33`; (e.currentTarget as HTMLElement).style.borderColor = row.color; }}
                      onMouseLeave={e => { (e.currentTarget as HTMLElement).style.boxShadow = 'none'; (e.currentTarget as HTMLElement).style.borderColor = `${row.color}55`; }}
                    >
                      <span style={{ display: 'inline-block', width: 7, height: 7, borderRadius: '50%', background: row.color }} />
                      {row.label}
                    </span>
                  </td>
                  <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 800, fontSize: 13, color: '#0B4670' }}>{row.total}</td>
                  <td style={{ padding: '8px 12px', textAlign: 'right' }}>
                    <span style={{ display: 'inline-block', fontSize: 11, fontWeight: 700, color: '#FC6246', background: '#E6F3F7', padding: '1px 8px', borderRadius: 20 }}>{row.pct}%</span>
                  </td>
                  <td style={{ padding: '8px 12px' }}>
                    {row.isTerminal
                      ? <span style={{ fontSize: 10, color: '#FC6246', fontWeight: 600, background: '#FFF1EE', padding: '2px 8px', borderRadius: 20, border: '1px solid #FCA897' }}>Terminal</span>
                      : <span style={{ fontSize: 10, color: '#FC6246', fontWeight: 600, background: '#F3F7FA', padding: '2px 8px', borderRadius: 20, border: '1px solid #C2D4E2' }}>Operativa</span>
                    }
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr style={{ background: '#F3F7FA', borderTop: '2px solid #DCE6EE' }}>
              <td style={{ padding: '8px 12px', fontWeight: 700, fontSize: 12, color: '#334155' }}>TOTAL</td>
              <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 800, fontSize: 13, color: '#0B4670' }}>{iniciativas.length}</td>
              <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, color: '#FC6246' }}>100%</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// REPORTE 3 — Por IT BP
// ---------------------------------------------------------------------------
function ReporteITBP({
  iniciativas, onNavigate, macro,
}: {
  iniciativas: Iniciativa[];
  onNavigate: NavigateFn;
  macro: MacroFilters;
}) {
  const [sortField, setSortField] = useState<'total' | 'bp'>('total');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const data = useMemo(() => {
    const byBP: Record<string, { total: number; byEtapa: Record<EtapaPipeline, number> }> = {};
    iniciativas.forEach(i => {
      const bp = normalize(i.it_bp);
      if (!byBP[bp]) byBP[bp] = { total: 0, byEtapa: {} as Record<EtapaPipeline, number> };
      byBP[bp].total++;
      byBP[bp].byEtapa[i.etapa_actual] = (byBP[bp].byEtapa[i.etapa_actual] || 0) + 1;
    });
    const total = iniciativas.length || 1;
    return Object.entries(byBP).map(([bp, s]) => ({
      bp, total: s.total, pct: Math.round((s.total / total) * 100), byEtapa: s.byEtapa,
    }));
  }, [iniciativas]);

  const sorted = useMemo(() => {
    return [...data].sort((a, b) => {
      const cmp = sortField === 'total'
        ? a.total - b.total
        : optLabel(a.bp).localeCompare(optLabel(b.bp), 'es');
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [data, sortField, sortDir]);

  const topEtapas = useMemo(() => {
    const counts: Record<string, number> = {};
    iniciativas.forEach(i => { counts[i.etapa_actual] = (counts[i.etapa_actual] || 0) + 1; });
    const configList = [...ETAPAS_CONFIG, ...ETAPAS_PLANIFICADAS_CONFIG];
    return configList.filter(e => counts[e.id] > 0)
      .sort((a, b) => (counts[b.id] || 0) - (counts[a.id] || 0)).slice(0, 6);
  }, [iniciativas]);

  const stackedData = useMemo(() =>
    sorted.slice(0, 20).map(d => {
      const row: Record<string, string | number> = {
        name: optLabel(d.bp).length > 28 ? optLabel(d.bp).slice(0, 26) + '…' : optLabel(d.bp),
        total: d.total,
      };
      topEtapas.forEach(e => { row[e.label] = d.byEtapa[e.id] || 0; });
      return row;
    }), [sorted, topEtapas]);

  const toggleSort = (f: typeof sortField) => {
    if (sortField === f) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(f); setSortDir('desc'); }
  };

  const SortIcon = ({ field }: { field: typeof sortField }) =>
    sortField !== field
      ? <ChevronRight size={12} style={{ opacity: 0.3, transform: 'rotate(90deg)' }} />
      : sortDir === 'asc' ? <ChevronUp size={12} /> : <ChevronDown size={12} />;

  if (data.length === 0)
    return <div style={{ textAlign: 'center', color: '#7893A8', fontSize: 13, padding: '40px 0' }}>Sin datos disponibles.</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div>
        <p style={{ fontSize: 10, color: '#7893A8', marginBottom: 8, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Iniciativas por IT BP (top 20)</p>
        <ResponsiveContainer width="100%" height={Math.max(220, sorted.slice(0, 20).length * 36 + 40)}>
          <BarChart data={stackedData} layout="vertical" margin={{ top: 0, right: 65, left: 8, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f0f4f8" />
            <XAxis type="number" style={{ fontSize: 10 }} allowDecimals={false} />
            <YAxis dataKey="name" type="category" width={160} style={{ fontSize: 11 }} tick={{ fill: '#3B5B75' }} />
            <Tooltip content={<ReportTooltip />} />
            {topEtapas.map((e, etapaIdx) => (
              <Bar key={e.id} dataKey={e.label} stackId="a" fill={e.color} radius={[0, 2, 2, 0]}>
                <LabelList
                  content={(props: any) => {
                    const { index, x, y, width, height } = props;
                    const row = stackedData[index];
                    if (!row || !row.total) return null;
                    const currentVal = Number(row[topEtapas[etapaIdx]?.label]) || 0;
                    if (currentVal <= 0) return null;
                    for (let i = etapaIdx + 1; i < topEtapas.length; i++) {
                      if ((Number(row[topEtapas[i]?.label]) || 0) > 0) return null;
                    }
                    return (
                      <text
                        x={x + width + 8}
                        y={y + height / 2}
                        fill="#0B4670"
                        textAnchor="start"
                        dominantBaseline="central"
                        style={{ fontSize: 11, fontWeight: 700 }}
                      >
                        {row.total}
                      </text>
                    );
                  }}
                />
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
        <EtapasLegend etapas={topEtapas} />
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ background: '#F3F7FA' }}>
              <th onClick={() => toggleSort('bp')} style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE', cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>IT BP <SortIcon field="bp" /></span>
              </th>
              <th onClick={() => toggleSort('total')} style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE', cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' }}>
                <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>Total <SortIcon field="total" /></span>
              </th>
              <th style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE', whiteSpace: 'nowrap' }}>% del Total</th>
              <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE', whiteSpace: 'nowrap' }}>Distribución por Etapa</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((row, idx) => {
              const base = buildNavFilters(macro, { it_bps: [row.bp] });
              return (
                <tr key={row.bp} style={{ background: idx % 2 === 0 ? '#fff' : '#fafafa', borderBottom: '1px solid #F3F7FA' }}>
                  <td style={{ padding: '8px 12px' }}>
                    <ClickableCell label={optLabel(row.bp)} onClick={() => onNavigate(base)} title={`Ver iniciativas de: ${optLabel(row.bp)}`} />
                  </td>
                  <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, color: '#0B4670' }}>{row.total}</td>
                  <td style={{ padding: '8px 12px', textAlign: 'right' }}>
                    <span style={{ display: 'inline-block', fontSize: 11, fontWeight: 700, color: '#FC6246', background: '#E6F3F7', padding: '1px 8px', borderRadius: 20 }}>{row.pct}%</span>
                  </td>
                  <td style={{ padding: '8px 12px' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {[...ETAPAS_CONFIG, ...ETAPAS_PLANIFICADAS_CONFIG].filter(e => (row.byEtapa[e.id] || 0) > 0).map(e => (
                        <EtapaBadge key={e.id} etapaId={e.id} count={row.byEtapa[e.id] || 0} navFilters={base} onNavigate={onNavigate} />
                      ))}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr style={{ background: '#F3F7FA', borderTop: '2px solid #DCE6EE' }}>
              <td style={{ padding: '8px 12px', fontWeight: 700, fontSize: 12, color: '#334155' }}>TOTAL</td>
              <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 800, fontSize: 13, color: '#0B4670' }}>{iniciativas.length}</td>
              <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, color: '#FC6246' }}>100%</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// REPORTE: Control de Pendientes por IT BP
// ---------------------------------------------------------------------------

function isAffirmative(v: string | null | undefined): boolean {
  if (!v) return false;
  const s = String(v).toUpperCase().trim();
  return ['SI', 'SÍ', 'YES', 'S', '1', 'TRUE'].includes(s);
}

type PendingBPTab = 'consolidado' | 'por_aprobar_estimacion' | 'por_habilitar_presupuesto' | 'aprobar_planificacion' | 'mover_etapa';
type BPModalStageFilter = 'all' | 'por_aprobar_estimacion' | 'por_habilitar_presupuesto' | 'aprobar_planificacion' | 'mover_etapa';
type BPModalSortField = 'id' | 'titulo' | 'it_bp' | 'vp_solicitante' | 'solicitante' | 'lider_dominio' | 'etapa_actual' | 'accion_bp';

const DEFAULT_BP_MODAL_COLS: { id: BPModalSortField; label: string }[] = [
  { id: 'id', label: 'ID' },
  { id: 'titulo', label: 'Título de la Iniciativa' },
  { id: 'it_bp', label: 'IT BP' },
  { id: 'vp_solicitante', label: 'VP Área Solicitante' },
  { id: 'solicitante', label: 'Solicitante' },
  { id: 'lider_dominio', label: 'Líder Dominio' },
  { id: 'etapa_actual', label: 'Etapa Pipeline' },
  { id: 'accion_bp', label: 'Acción Pendiente BP' },
];

interface ReportePendientesBPProps {
  iniciativas: Iniciativa[];
  onNavigate: NavigateFn;
  macro: MacroFilters;
  onOpenDetailModal: (ini: Iniciativa) => void;
}

export function ReportePendientesBP({
  iniciativas,
  onNavigate,
  macro,
  onOpenDetailModal,
}: ReportePendientesBPProps) {
  const [activeTab, setActiveTab] = useState<PendingBPTab>('consolidado');
  const [sortField, setSortField] = useState<'total' | 'bp' | 'est' | 'presup' | 'plan' | 'mover'>('total');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [selectedModalData, setSelectedModalData] = useState<{
    bp: string;
    title: string;
    items: Iniciativa[];
  } | null>(null);
  const [modalSearch, setModalSearch] = useState('');
  const [modalStageFilter, setModalStageFilter] = useState<BPModalStageFilter>('all');
  const [bpModalSortField, setBpModalSortField] = useState<BPModalSortField>('id');
  const [bpModalSortDir, setBpModalSortDir] = useState<'asc' | 'desc'>('asc');
  const [bpModalColOrder, setBpModalColOrder] = useState<BPModalSortField[]>(() => DEFAULT_BP_MODAL_COLS.map(c => c.id));
  const [bpHiddenModalCols, setBpHiddenModalCols] = useState<Set<BPModalSortField>>(() => new Set());
  const [showBpModalColPicker, setShowBpModalColPicker] = useState(false);
  const [bpDraggingColId, setBpDraggingColId] = useState<BPModalSortField | null>(null);
  const [bpDragOverColId, setBpDragOverColId] = useState<BPModalSortField | null>(null);

  const toggleBpModalCol = (colId: BPModalSortField) => {
    setBpHiddenModalCols(prev => {
      const next = new Set(prev);
      if (next.has(colId)) next.delete(colId);
      else next.add(colId);
      return next;
    });
  };
  const moveBpModalCol = (colId: BPModalSortField, dir: 'up' | 'down') => {
    setBpModalColOrder(prev => {
      const idx = prev.indexOf(colId);
      if (idx === -1) return prev;
      const target = dir === 'up' ? idx - 1 : idx + 1;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };
  const resetBpModalCols = () => {
    setBpModalColOrder(DEFAULT_BP_MODAL_COLS.map(c => c.id));
    setBpHiddenModalCols(new Set());
  };

  // Clasificar iniciativas según aprobaciones y movimientos de etapa pendientes por BP
  const {
    itemsEstimacion,
    itemsPresupuesto,
    itemsPlanificacion,
    itemsMoverEtapa,
    allPendingItems,
  } = useMemo(() => {
    const est: Iniciativa[] = [];
    const presup: Iniciativa[] = [];
    const plan: Iniciativa[] = [];
    const mover: Iniciativa[] = [];

    iniciativas.forEach(i => {
      // 1. Por Aprobar Estimación
      if (i.etapa_actual === 'por_aprobar_estimacion' && !isAffirmative(i.aprobar_estimacion)) {
        est.push(i);
      }
      // 2. Por Habilitar Presupuesto
      if (i.etapa_actual === 'por_habilitar_presupuesto' && !isAffirmative(i.presupuesto_habilitado)) {
        presup.push(i);
      }
      // 3. Aprobar Planificación
      if (i.etapa_actual === 'aprobar_planificacion' && !isAffirmative(i.planificacion_aprobada)) {
        plan.push(i);
      }
      // 4. Por Mover de Etapa (estimación/reestimación/planificación llena sin avanzar)
      if (getMoverEtapaAction(i)) {
        mover.push(i);
      }
    });

    const all = Array.from(new Set([...est, ...presup, ...plan, ...mover]));

    return {
      itemsEstimacion: est,
      itemsPresupuesto: presup,
      itemsPlanificacion: plan,
      itemsMoverEtapa: mover,
      allPendingItems: all,
    };
  }, [iniciativas]);

  // Agrupación por IT BP
  const summaryByBP = useMemo(() => {
    const map: Record<
      string,
      {
        bp: string;
        estCount: number;
        presupCount: number;
        planCount: number;
        moverCount: number;
        totalCount: number;
        itemsEst: Iniciativa[];
        itemsPresup: Iniciativa[];
        itemsPlan: Iniciativa[];
        itemsMover: Iniciativa[];
        itemsAll: Iniciativa[];
      }
    > = {};

    const getEntry = (bp: string | null | undefined) => {
      const normalized = normalize(bp);
      if (!map[normalized]) {
        map[normalized] = {
          bp: normalized,
          estCount: 0,
          presupCount: 0,
          planCount: 0,
          moverCount: 0,
          totalCount: 0,
          itemsEst: [],
          itemsPresup: [],
          itemsPlan: [],
          itemsMover: [],
          itemsAll: [],
        };
      }
      return map[normalized];
    };

    itemsEstimacion.forEach(i => {
      const entry = getEntry(i.it_bp);
      entry.estCount++;
      entry.itemsEst.push(i);
    });

    itemsPresupuesto.forEach(i => {
      const entry = getEntry(i.it_bp);
      entry.presupCount++;
      entry.itemsPresup.push(i);
    });

    itemsPlanificacion.forEach(i => {
      const entry = getEntry(i.it_bp);
      entry.planCount++;
      entry.itemsPlan.push(i);
    });

    itemsMoverEtapa.forEach(i => {
      const entry = getEntry(i.it_bp);
      entry.moverCount++;
      entry.itemsMover.push(i);
    });

    Object.values(map).forEach(entry => {
      const combined = Array.from(new Set([...entry.itemsEst, ...entry.itemsPresup, ...entry.itemsPlan, ...entry.itemsMover]));
      entry.itemsAll = combined;
      entry.totalCount = combined.length;
    });

    return Object.values(map);
  }, [itemsEstimacion, itemsPresupuesto, itemsPlanificacion, itemsMoverEtapa]);

  // Ordenamiento
  const sortedSummary = useMemo(() => {
    return [...summaryByBP].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'total') cmp = a.totalCount - b.totalCount;
      else if (sortField === 'bp') cmp = optLabel(a.bp).localeCompare(optLabel(b.bp), 'es');
      else if (sortField === 'est') cmp = a.estCount - b.estCount;
      else if (sortField === 'presup') cmp = a.presupCount - b.presupCount;
      else if (sortField === 'plan') cmp = a.planCount - b.planCount;
      else if (sortField === 'mover') cmp = a.moverCount - b.moverCount;
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [summaryByBP, sortField, sortDir]);

  const toggleSort = (field: typeof sortField) => {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir('desc'); }
  };

  const SortIcon = ({ field }: { field: typeof sortField }) =>
    sortField !== field
      ? <ChevronRight size={12} style={{ opacity: 0.3, transform: 'rotate(90deg)' }} />
      : sortDir === 'asc' ? <ChevronUp size={12} /> : <ChevronDown size={12} />;

  // Chart data consolidado
  const chartDataConsolidado = useMemo(() => {
    return sortedSummary
      .filter(s => s.totalCount > 0)
      .slice(0, 15)
      .map(s => ({
        name: optLabel(s.bp).length > 24 ? optLabel(s.bp).slice(0, 22) + '…' : optLabel(s.bp),
        'Por Aprobar Est.': s.estCount,
        'Hab. Presupuesto': s.presupCount,
        'Aprobar Planif.': s.planCount,
        'Por Mover Etapa': s.moverCount,
        total: s.totalCount,
      }));
  }, [sortedSummary]);

  // Chart data específico para etapa
  const chartDataEstimacion = useMemo(() => {
    return sortedSummary
      .filter(s => s.estCount > 0)
      .map(s => ({
        name: optLabel(s.bp).length > 24 ? optLabel(s.bp).slice(0, 22) + '…' : optLabel(s.bp),
        value: s.estCount,
      }));
  }, [sortedSummary]);

  const chartDataPresupuesto = useMemo(() => {
    return sortedSummary
      .filter(s => s.presupCount > 0)
      .map(s => ({
        name: optLabel(s.bp).length > 24 ? optLabel(s.bp).slice(0, 22) + '…' : optLabel(s.bp),
        value: s.presupCount,
      }));
  }, [sortedSummary]);

  const chartDataPlanificacion = useMemo(() => {
    return sortedSummary
      .filter(s => s.planCount > 0)
      .map(s => ({
        name: optLabel(s.bp).length > 24 ? optLabel(s.bp).slice(0, 22) + '…' : optLabel(s.bp),
        value: s.planCount,
      }));
  }, [sortedSummary]);

  const chartDataMoverEtapa = useMemo(() => {
    return sortedSummary
      .filter(s => s.moverCount > 0)
      .map(s => ({
        name: optLabel(s.bp).length > 24 ? optLabel(s.bp).slice(0, 22) + '…' : optLabel(s.bp),
        value: s.moverCount,
      }));
  }, [sortedSummary]);

  const openBPModal = (bp: string, items: Iniciativa[], title?: string, stageFilter: BPModalStageFilter = 'all') => {
    setModalSearch('');
    setModalStageFilter(stageFilter);
    setSelectedModalData({
      bp,
      title: title || `Iniciativas Pendientes de BP TI: ${optLabel(bp)}`,
      items,
    });
  };

  const getBPActionText = (t: Iniciativa): string => {
    const moverAction = getMoverEtapaAction(t);
    if (moverAction) return moverAction;
    if (t.etapa_actual === 'por_aprobar_estimacion') return `Aprobar Estimación: ${t.aprobar_estimacion || 'Pendiente'}`;
    if (t.etapa_actual === 'por_habilitar_presupuesto') return `Habilitar Presupuesto: ${t.presupuesto_habilitado || 'Pendiente'}`;
    if (t.etapa_actual === 'aprobar_planificacion') return `Aprobar Planificación: ${t.planificacion_aprobada || 'Pendiente'}`;
    return 'Pendiente';
  };

  const filteredModalItems = useMemo(() => {
    if (!selectedModalData) return [];
    let list = selectedModalData.items;

    if (modalStageFilter === 'mover_etapa') {
      list = list.filter(i => Boolean(getMoverEtapaAction(i)));
    } else if (modalStageFilter !== 'all') {
      list = list.filter(i => i.etapa_actual === modalStageFilter);
    }

    if (modalSearch.trim()) {
      const q = modalSearch.toLowerCase().trim();
      list = list.filter(i => {
        const idStr = String(i.id).padStart(4, '0');
        const tit = (i.titulo || '').toLowerCase();
        const bp = (i.it_bp || '').toLowerCase();
        const vp = (i.vp_solicitante || '').toLowerCase();
        const sol = (i.usuario_negocio || '').toLowerCase();
        const ld = (i.lider_dominio || '').toLowerCase();
        const act = getBPActionText(i).toLowerCase();
        return idStr.includes(q) || tit.includes(q) || bp.includes(q) || vp.includes(q) || sol.includes(q) || ld.includes(q) || act.includes(q);
      });
    }

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (bpModalSortField === 'id') cmp = a.id - b.id;
      else if (bpModalSortField === 'titulo') cmp = (a.titulo || '').localeCompare(b.titulo || '', 'es');
      else if (bpModalSortField === 'it_bp') cmp = (a.it_bp || '').localeCompare(b.it_bp || '', 'es');
      else if (bpModalSortField === 'vp_solicitante') cmp = (a.vp_solicitante || '').localeCompare(b.vp_solicitante || '', 'es');
      else if (bpModalSortField === 'solicitante') cmp = (a.usuario_negocio || '').localeCompare(b.usuario_negocio || '', 'es');
      else if (bpModalSortField === 'lider_dominio') cmp = (a.lider_dominio || '').localeCompare(b.lider_dominio || '', 'es');
      else if (bpModalSortField === 'etapa_actual') cmp = (ETAPAS_MAP.get(a.etapa_actual)?.label || a.etapa_actual).localeCompare(ETAPAS_MAP.get(b.etapa_actual)?.label || b.etapa_actual, 'es');
      else if (bpModalSortField === 'accion_bp') cmp = getBPActionText(a).localeCompare(getBPActionText(b), 'es');
      return bpModalSortDir === 'asc' ? cmp : -cmp;
    });
  }, [selectedModalData, modalSearch, modalStageFilter, bpModalSortField, bpModalSortDir]);

  const TABS_CONFIG = [
    { id: 'consolidado' as PendingBPTab, label: 'Consolidado General', count: allPendingItems.length, color: '#0B4670', bg: '#E8F0F6' },
    { id: 'por_aprobar_estimacion' as PendingBPTab, label: 'Por Aprobar Estimación', count: itemsEstimacion.length, color: '#0B4670', bg: '#E8F0F6' },
    { id: 'por_habilitar_presupuesto' as PendingBPTab, label: 'Por Habilitar Presupuesto', count: itemsPresupuesto.length, color: '#06b6d4', bg: '#ecfeff' },
    { id: 'aprobar_planificacion' as PendingBPTab, label: 'Aprobar Planificación', count: itemsPlanificacion.length, color: '#00B8B2', bg: '#E5F8F7' },
    { id: 'mover_etapa' as PendingBPTab, label: 'Por Mover de Etapa', count: itemsMoverEtapa.length, color: '#d97706', bg: '#fffbeb' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Sub-navegación por pestañas */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, borderBottom: '1px solid #DCE6EE', paddingBottom: 12 }}>
        {TABS_CONFIG.map(tab => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 16px',
                borderRadius: 10,
                border: isActive ? `1.5px solid ${tab.color}` : '1.5px solid #DCE6EE',
                background: isActive ? tab.bg : '#ffffff',
                color: isActive ? tab.color : '#7893A8',
                fontWeight: isActive ? 800 : 600,
                fontSize: 12,
                cursor: 'pointer',
                boxShadow: isActive ? `0 2px 8px ${tab.color}20` : 'none',
                transition: 'all 0.15s ease',
              }}
            >
              <span>{tab.label}</span>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  padding: '2px 7px',
                  borderRadius: 20,
                  background: isActive ? tab.color : '#F3F7FA',
                  color: isActive ? '#ffffff' : '#7893A8',
                }}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Tarjetas de Resumen KPI */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
        <div
          onClick={() => setActiveTab('consolidado')}
          style={{
            background: '#ffffff',
            border: activeTab === 'consolidado' ? '1.5px solid #0B4670' : '1px solid #DCE6EE',
            borderRadius: 14,
            padding: '14px 18px',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            cursor: 'pointer',
            boxShadow: '0 2px 6px rgba(0,0,0,0.02)',
          }}
        >
          <span style={{ fontSize: 11, fontWeight: 700, color: '#7893A8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Total Pendientes BPs
          </span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
            <span style={{ fontSize: 24, fontWeight: 900, color: '#0B4670' }}>{allPendingItems.length}</span>
            <span style={{ fontSize: 11, color: '#7893A8' }}>iniciativas</span>
          </div>
          <span style={{ fontSize: 10, color: '#0B4670', fontWeight: 600 }}>En fases de aprobación</span>
        </div>

        <div
          onClick={() => setActiveTab('por_aprobar_estimacion')}
          style={{
            background: '#ffffff',
            border: activeTab === 'por_aprobar_estimacion' ? '1.5px solid #0B4670' : '1px solid #DCE6EE',
            borderRadius: 14,
            padding: '14px 18px',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            cursor: 'pointer',
            boxShadow: '0 2px 6px rgba(0,0,0,0.02)',
          }}
        >
          <span style={{ fontSize: 11, fontWeight: 700, color: '#7893A8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Por Aprobar Estimación
          </span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
            <span style={{ fontSize: 24, fontWeight: 900, color: '#0B4670' }}>{itemsEstimacion.length}</span>
            <span style={{ fontSize: 11, color: '#7893A8' }}>iniciativas</span>
          </div>
          <span style={{ fontSize: 10, color: '#0B4670', fontWeight: 600 }}>Esperando aprobación técnica</span>
        </div>

        <div
          onClick={() => setActiveTab('por_habilitar_presupuesto')}
          style={{
            background: '#ffffff',
            border: activeTab === 'por_habilitar_presupuesto' ? '1.5px solid #06b6d4' : '1px solid #DCE6EE',
            borderRadius: 14,
            padding: '14px 18px',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            cursor: 'pointer',
            boxShadow: '0 2px 6px rgba(0,0,0,0.02)',
          }}
        >
          <span style={{ fontSize: 11, fontWeight: 700, color: '#7893A8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Por Habilitar Presupuesto
          </span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
            <span style={{ fontSize: 24, fontWeight: 900, color: '#0891b2' }}>{itemsPresupuesto.length}</span>
            <span style={{ fontSize: 11, color: '#7893A8' }}>iniciativas</span>
          </div>
          <span style={{ fontSize: 10, color: '#0891b2', fontWeight: 600 }}>Esperando asignación fondos</span>
        </div>

        <div
          onClick={() => setActiveTab('aprobar_planificacion')}
          style={{
            background: '#ffffff',
            border: activeTab === 'aprobar_planificacion' ? '1.5px solid #00B8B2' : '1px solid #DCE6EE',
            borderRadius: 14,
            padding: '14px 18px',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            cursor: 'pointer',
            boxShadow: '0 2px 6px rgba(0,0,0,0.02)',
          }}
        >
          <span style={{ fontSize: 11, fontWeight: 700, color: '#7893A8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Aprobar Planificación
          </span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
            <span style={{ fontSize: 24, fontWeight: 900, color: '#009994' }}>{itemsPlanificacion.length}</span>
            <span style={{ fontSize: 11, color: '#7893A8' }}>iniciativas</span>
          </div>
          <span style={{ fontSize: 10, color: '#009994', fontWeight: 600 }}>Esperando visto bueno plan</span>
        </div>

        <div
          onClick={() => setActiveTab('mover_etapa')}
          style={{
            background: '#ffffff',
            border: activeTab === 'mover_etapa' ? '1.5px solid #d97706' : '1px solid #DCE6EE',
            borderRadius: 14,
            padding: '14px 18px',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            cursor: 'pointer',
            boxShadow: '0 2px 6px rgba(0,0,0,0.02)',
          }}
        >
          <span style={{ fontSize: 11, fontWeight: 700, color: '#7893A8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Por Mover de Etapa
          </span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
            <span style={{ fontSize: 24, fontWeight: 900, color: '#d97706' }}>{itemsMoverEtapa.length}</span>
            <span style={{ fontSize: 11, color: '#7893A8' }}>iniciativas</span>
          </div>
          <span style={{ fontSize: 10, color: '#d97706', fontWeight: 600 }}>Con datos completos sin avanzar</span>
        </div>
      </div>

      {/* VISTA 1: CONSOLIDADO GENERAL */}
      {activeTab === 'consolidado' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Gráfico de Barras Apiladas */}
          <div>
            <p style={{ fontSize: 10, color: '#7893A8', marginBottom: 8, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Distribución de Iniciativas Pendientes por IT BP (Top 15)
            </p>
            {chartDataConsolidado.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '30px 0', color: '#7893A8', fontSize: 12 }}>
                🎉 No hay iniciativas pendientes de BPs en los datos filtrados.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(220, chartDataConsolidado.length * 38 + 40)}>
                <BarChart data={chartDataConsolidado} layout="vertical" margin={{ top: 0, right: 65, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f0f4f8" />
                  <XAxis type="number" style={{ fontSize: 10 }} allowDecimals={false} />
                  <YAxis dataKey="name" type="category" width={175} style={{ fontSize: 11 }} tick={{ fill: '#3B5B75' }} />
                  <Tooltip content={<ReportTooltip />} />
                  <Bar dataKey="Por Aprobar Est." stackId="a" fill="#0B4670" />
                  <Bar dataKey="Hab. Presupuesto" stackId="a" fill="#06b6d4" />
                  <Bar dataKey="Aprobar Planif." stackId="a" fill="#00B8B2" />
                  <Bar dataKey="Por Mover Etapa" stackId="a" fill="#f59e0b" radius={[0, 4, 4, 0]}>
                    <LabelList
                      content={(props: any) => {
                        const { index, x, y, width, height } = props;
                        const row = chartDataConsolidado[index];
                        if (!row || !row.total) return null;
                        return (
                          <text
                            x={x + width + 8}
                            y={y + height / 2}
                            fill="#5b21b6"
                            textAnchor="start"
                            dominantBaseline="central"
                            style={{ fontSize: 11, fontWeight: 700 }}
                          >
                            {row.total}
                          </text>
                        );
                      }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
            {/* Legend */}
            <div style={{ display: 'flex', justifyContent: 'center', gap: 16, marginTop: 8 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#3B5B75' }}>
                <span style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: '#0B4670' }} />
                Por Aprobar Estimación
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#3B5B75' }}>
                <span style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: '#06b6d4' }} />
                Por Habilitar Presupuesto
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#3B5B75' }}>
                <span style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: '#00B8B2' }} />
                Aprobar Planificación
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#3B5B75' }}>
                <span style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: '#f59e0b' }} />
                Por Mover de Etapa
              </span>
            </div>
          </div>

          {/* Tabla Consolidada */}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ background: '#F3F7FA' }}>
                  <th onClick={() => toggleSort('bp')} style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE', cursor: 'pointer', userSelect: 'none' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>IT BP <SortIcon field="bp" /></span>
                  </th>
                  <th onClick={() => toggleSort('est')} style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE', cursor: 'pointer', userSelect: 'none' }}>
                    <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>Por Aprobar Est. <SortIcon field="est" /></span>
                  </th>
                  <th onClick={() => toggleSort('presup')} style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE', cursor: 'pointer', userSelect: 'none' }}>
                    <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>Hab. Presupuesto <SortIcon field="presup" /></span>
                  </th>
                  <th onClick={() => toggleSort('plan')} style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE', cursor: 'pointer', userSelect: 'none' }}>
                    <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>Aprobar Planif. <SortIcon field="plan" /></span>
                  </th>
                  <th onClick={() => toggleSort('mover')} style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE', cursor: 'pointer', userSelect: 'none' }}>
                    <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>Mover Etapa <SortIcon field="mover" /></span>
                  </th>
                  <th onClick={() => toggleSort('total')} style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE', cursor: 'pointer', userSelect: 'none' }}>
                    <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>Total Pendientes <SortIcon field="total" /></span>
                  </th>
                  <th style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>% del Total</th>
                  <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>Acción</th>
                </tr>
              </thead>
              <tbody>
                {sortedSummary.filter(s => s.totalCount > 0).length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ padding: '30px 12px', textAlign: 'center', color: '#7893A8' }}>
                      Sin pendientes por parte de los IT BPs.
                    </td>
                  </tr>
                ) : (
                  sortedSummary.filter(s => s.totalCount > 0).map((row, idx) => (
                    <tr key={row.bp} style={{ background: idx % 2 === 0 ? '#fff' : '#fafafa', borderBottom: '1px solid #F3F7FA' }}>
                      <td style={{ padding: '10px 12px' }}>
                        <ClickableCell
                          label={optLabel(row.bp)}
                          onClick={() => openBPModal(row.bp, row.itemsAll)}
                          title={`Ver iniciativas pendientes de: ${optLabel(row.bp)}`}
                        />
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                        {row.estCount > 0 ? (
                          <span
                            onClick={() => openBPModal(row.bp, row.itemsEst, `Iniciativas Por Aprobar Estimación: ${optLabel(row.bp)}`, 'por_aprobar_estimacion')}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '2px 8px',
                              borderRadius: 20,
                              background: '#E8F0F6',
                              color: '#0B4670',
                              border: '1px solid #C2D4E2',
                              fontWeight: 700,
                              fontSize: 11,
                              cursor: 'pointer',
                            }}
                            title="Ver iniciativas por aprobar estimación"
                          >
                            {row.estCount}
                          </span>
                        ) : (
                          <span style={{ color: '#C2D4E2' }}>—</span>
                        )}
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                        {row.presupCount > 0 ? (
                          <span
                            onClick={() => openBPModal(row.bp, row.itemsPresup, `Iniciativas Por Habilitar Presupuesto: ${optLabel(row.bp)}`, 'por_habilitar_presupuesto')}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '2px 8px',
                              borderRadius: 20,
                              background: '#ecfeff',
                              color: '#0891b2',
                              border: '1px solid #a5f3fc',
                              fontWeight: 700,
                              fontSize: 11,
                              cursor: 'pointer',
                            }}
                            title="Ver iniciativas por habilitar presupuesto"
                          >
                            {row.presupCount}
                          </span>
                        ) : (
                          <span style={{ color: '#C2D4E2' }}>—</span>
                        )}
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                        {row.planCount > 0 ? (
                          <span
                            onClick={() => openBPModal(row.bp, row.itemsPlan, `Iniciativas Por Aprobar Planificación: ${optLabel(row.bp)}`, 'aprobar_planificacion')}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '2px 8px',
                              borderRadius: 20,
                              background: '#E5F8F7',
                              color: '#009994',
                              border: '1px solid #80DDD9',
                              fontWeight: 700,
                              fontSize: 11,
                              cursor: 'pointer',
                            }}
                            title="Ver iniciativas por aprobar planificación"
                          >
                            {row.planCount}
                          </span>
                        ) : (
                          <span style={{ color: '#C2D4E2' }}>—</span>
                        )}
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                        {row.moverCount > 0 ? (() => {
                          const cntEst = row.itemsMover.filter(x => x.etapa_actual === 'por_estimar').length;
                          const cntReest = row.itemsMover.filter(x => x.etapa_actual === 'por_reestimar').length;
                          const cntPlan = row.itemsMover.filter(x => x.etapa_actual === 'por_planificar').length;
                          return (
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
                              <span
                                onClick={() => openBPModal(row.bp, row.itemsMover, `Iniciativas Por Mover de Etapa: ${optLabel(row.bp)}`, 'mover_etapa')}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  minWidth: 28,
                                  padding: '2px 10px',
                                  borderRadius: 20,
                                  background: '#fef3c7',
                                  color: '#92400e',
                                  border: '1px solid #fde68a',
                                  fontWeight: 800,
                                  fontSize: 12,
                                  cursor: 'pointer',
                                }}
                                title="Ver todas las iniciativas por mover de etapa"
                              >
                                {row.moverCount}
                              </span>
                              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 4 }}>
                                {cntEst > 0 && (
                                  <span
                                    onClick={() => openBPModal(row.bp, row.itemsMover.filter(x => x.etapa_actual === 'por_estimar'), `Por Mover a Aprobar Estimación: ${optLabel(row.bp)}`, 'mover_etapa')}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 4,
                                      padding: '1px 7px',
                                      borderRadius: 999,
                                      background: '#fffbeb',
                                      border: '1px solid #fcd34d',
                                      color: '#92400e',
                                      fontSize: 10,
                                      fontWeight: 600,
                                      whiteSpace: 'nowrap',
                                      cursor: 'pointer',
                                    }}
                                    title="Por Estimar con tiempo lleno → Mover a Por aprobar estimación"
                                  >
                                    <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: '#f59e0b' }} />
                                    {cntEst} Por Estimar
                                  </span>
                                )}
                                {cntReest > 0 && (
                                  <span
                                    onClick={() => openBPModal(row.bp, row.itemsMover.filter(x => x.etapa_actual === 'por_reestimar'), `Por Mover a Aprobar Estimación (Reestimar): ${optLabel(row.bp)}`, 'mover_etapa')}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 4,
                                      padding: '1px 7px',
                                      borderRadius: 999,
                                      background: '#ffedd5',
                                      border: '1px solid #fdba74',
                                      color: '#9a3412',
                                      fontSize: 10,
                                      fontWeight: 600,
                                      whiteSpace: 'nowrap',
                                      cursor: 'pointer',
                                    }}
                                    title="Por Reestimar con tiempo lleno → Mover a Por aprobar estimación"
                                  >
                                    <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: '#FC6246' }} />
                                    {cntReest} Por Reestimar
                                  </span>
                                )}
                                {cntPlan > 0 && (
                                  <span
                                    onClick={() => openBPModal(row.bp, row.itemsMover.filter(x => x.etapa_actual === 'por_planificar'), `Por Mover a Aprobar Planificación: ${optLabel(row.bp)}`, 'mover_etapa')}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 4,
                                      padding: '1px 7px',
                                      borderRadius: 999,
                                      background: '#DCF6F5',
                                      border: '1px solid #6ee7b7',
                                      color: '#065f46',
                                      fontSize: 10,
                                      fontWeight: 600,
                                      whiteSpace: 'nowrap',
                                      cursor: 'pointer',
                                    }}
                                    title="Por Planificar con fechas llenas → Mover a Aprobar planificación"
                                  >
                                    <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: '#00B8B2' }} />
                                    {cntPlan} Por Planificar
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })() : (
                          <span style={{ color: '#C2D4E2' }}>—</span>
                        )}
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                        <span style={{ fontWeight: 800, color: '#5b21b6', fontSize: 13 }}>
                          {row.totalCount}
                        </span>
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                        <span style={{ display: 'inline-block', fontSize: 11, fontWeight: 700, color: '#0B4670', background: '#E8F0F6', padding: '2px 8px', borderRadius: 20 }}>
                          {Math.round((row.totalCount / (allPendingItems.length || 1)) * 100)}%
                        </span>
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                        <button
                          onClick={() => openBPModal(row.bp, row.itemsAll)}
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            color: '#0B4670',
                            background: '#E8F0F6',
                            border: '1px solid #C2D4E2',
                            borderRadius: 6,
                            padding: '4px 12px',
                            cursor: 'pointer',
                            transition: 'all 0.15s',
                          }}
                        >
                          Ver Iniciativas
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr style={{ background: '#F3F7FA', borderTop: '2px solid #DCE6EE' }}>
                  <td style={{ padding: '10px 12px', fontWeight: 700, fontSize: 12, color: '#334155' }}>TOTAL</td>
                  <td style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 800, color: '#0B4670' }}>{itemsEstimacion.length}</td>
                  <td style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 800, color: '#0891b2' }}>{itemsPresupuesto.length}</td>
                  <td style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 800, color: '#009994' }}>{itemsPlanificacion.length}</td>
                  <td style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 800, color: '#d97706' }}>{itemsMoverEtapa.length}</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 900, fontSize: 14, color: '#5b21b6' }}>{allPendingItems.length}</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700, color: '#0B4670' }}>100%</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* VISTA 2: POR APROBAR ESTIMACIÓN */}
      {activeTab === 'por_aprobar_estimacion' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ background: '#E8F0F6', border: '1px solid #C2D4E2', borderRadius: 10, padding: '10px 16px', fontSize: 11.5, color: '#5b21b6', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Clock size={16} style={{ flexShrink: 0, color: '#0B4670' }} />
            <span>
              <strong>Fase Auditada:</strong> Iniciativas en etapa <code>Por aprobar estimacion</code> donde el campo <code>Aprobar Estimación</code> está pendiente (distinto de "SÍ").
            </span>
          </div>

          <div>
            <p style={{ fontSize: 10, color: '#7893A8', marginBottom: 8, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Iniciativas Por Aprobar Estimación por IT BP
            </p>
            {chartDataEstimacion.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '30px 0', color: '#7893A8', fontSize: 12 }}>
                🎉 No hay estimaciones pendientes de aprobación.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(200, chartDataEstimacion.length * 36 + 30)}>
                <BarChart data={chartDataEstimacion} layout="vertical" margin={{ top: 0, right: 65, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f0f4f8" />
                  <XAxis type="number" style={{ fontSize: 10 }} allowDecimals={false} />
                  <YAxis dataKey="name" type="category" width={175} style={{ fontSize: 11 }} tick={{ fill: '#3B5B75' }} />
                  <Tooltip content={<ReportTooltip />} />
                  <Bar dataKey="value" name="Por Aprobar Estimación" fill="#0B4670" radius={[0, 4, 4, 0]}>
                    <LabelList
                      content={(props: any) => {
                        const { x, y, width, height, value } = props;
                        if (!value) return null;
                        return (
                          <text
                            x={x + width + 8}
                            y={y + height / 2}
                            fill="#0B4670"
                            textAnchor="start"
                            dominantBaseline="central"
                            style={{ fontSize: 11, fontWeight: 700 }}
                          >
                            {value}
                          </text>
                        );
                      }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ background: '#F3F7FA' }}>
                  <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>IT BP</th>
                  <th style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>Pendientes Estimación</th>
                  <th style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>% del Total</th>
                  <th style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>Acción</th>
                </tr>
              </thead>
              <tbody>
                {sortedSummary.filter(s => s.estCount > 0).map((row, idx) => (
                  <tr key={row.bp} style={{ background: idx % 2 === 0 ? '#fff' : '#fafafa', borderBottom: '1px solid #F3F7FA' }}>
                    <td style={{ padding: '10px 12px' }}>
                      <ClickableCell label={optLabel(row.bp)} onClick={() => openBPModal(row.bp, row.itemsEst, `Por Aprobar Estimación: ${optLabel(row.bp)}`, 'por_aprobar_estimacion')} />
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 800, color: '#0B4670', fontSize: 13 }}>{row.estCount}</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                      <span style={{ display: 'inline-block', fontSize: 11, fontWeight: 700, color: '#0B4670', background: '#E8F0F6', padding: '2px 8px', borderRadius: 20 }}>
                        {Math.round((row.estCount / (itemsEstimacion.length || 1)) * 100)}%
                      </span>
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                      <button
                        onClick={() => openBPModal(row.bp, row.itemsEst, `Por Aprobar Estimación: ${optLabel(row.bp)}`, 'por_aprobar_estimacion')}
                        style={{ fontSize: 11, fontWeight: 600, color: '#0B4670', background: '#E8F0F6', border: '1px solid #C2D4E2', borderRadius: 6, padding: '4px 12px', cursor: 'pointer' }}
                      >
                        Ver Iniciativas
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ background: '#F3F7FA', borderTop: '2px solid #DCE6EE' }}>
                  <td style={{ padding: '10px 12px', fontWeight: 700, fontSize: 12, color: '#334155' }}>TOTAL</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 800, fontSize: 13, color: '#0B4670' }}>{itemsEstimacion.length}</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700, color: '#0B4670' }}>100%</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* VISTA 3: POR HABILITAR PRESUPUESTO */}
      {activeTab === 'por_habilitar_presupuesto' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ background: '#ecfeff', border: '1px solid #a5f3fc', borderRadius: 10, padding: '10px 16px', fontSize: 11.5, color: '#0e7490', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Clock size={16} style={{ flexShrink: 0, color: '#0891b2' }} />
            <span>
              <strong>Fase Auditada:</strong> Iniciativas en etapa <code>Por habilitar presup.</code> donde el campo <code>Presupuesto Habilitado</code> está pendiente (distinto de "SÍ").
            </span>
          </div>

          <div>
            <p style={{ fontSize: 10, color: '#7893A8', marginBottom: 8, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Iniciativas Por Habilitar Presupuesto por IT BP
            </p>
            {chartDataPresupuesto.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '30px 0', color: '#7893A8', fontSize: 12 }}>
                🎉 No hay iniciativas pendientes de habilitación de presupuesto.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(200, chartDataPresupuesto.length * 36 + 30)}>
                <BarChart data={chartDataPresupuesto} layout="vertical" margin={{ top: 0, right: 65, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f0f4f8" />
                  <XAxis type="number" style={{ fontSize: 10 }} allowDecimals={false} />
                  <YAxis dataKey="name" type="category" width={175} style={{ fontSize: 11 }} tick={{ fill: '#3B5B75' }} />
                  <Tooltip content={<ReportTooltip />} />
                  <Bar dataKey="value" name="Por Habilitar Presupuesto" fill="#06b6d4" radius={[0, 4, 4, 0]}>
                    <LabelList
                      content={(props: any) => {
                        const { x, y, width, height, value } = props;
                        if (!value) return null;
                        return (
                          <text
                            x={x + width + 8}
                            y={y + height / 2}
                            fill="#0e7490"
                            textAnchor="start"
                            dominantBaseline="central"
                            style={{ fontSize: 11, fontWeight: 700 }}
                          >
                            {value}
                          </text>
                        );
                      }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ background: '#F3F7FA' }}>
                  <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>IT BP</th>
                  <th style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>Pendientes Presupuesto</th>
                  <th style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>% del Total</th>
                  <th style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>Acción</th>
                </tr>
              </thead>
              <tbody>
                {sortedSummary.filter(s => s.presupCount > 0).map((row, idx) => (
                  <tr key={row.bp} style={{ background: idx % 2 === 0 ? '#fff' : '#fafafa', borderBottom: '1px solid #F3F7FA' }}>
                    <td style={{ padding: '10px 12px' }}>
                      <ClickableCell label={optLabel(row.bp)} onClick={() => openBPModal(row.bp, row.itemsPresup, `Por Habilitar Presupuesto: ${optLabel(row.bp)}`, 'por_habilitar_presupuesto')} />
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 800, color: '#0891b2', fontSize: 13 }}>{row.presupCount}</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                      <span style={{ display: 'inline-block', fontSize: 11, fontWeight: 700, color: '#0891b2', background: '#ecfeff', padding: '2px 8px', borderRadius: 20 }}>
                        {Math.round((row.presupCount / (itemsPresupuesto.length || 1)) * 100)}%
                      </span>
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                      <button
                        onClick={() => openBPModal(row.bp, row.itemsPresup, `Por Habilitar Presupuesto: ${optLabel(row.bp)}`, 'por_habilitar_presupuesto')}
                        style={{ fontSize: 11, fontWeight: 600, color: '#0891b2', background: '#ecfeff', border: '1px solid #a5f3fc', borderRadius: 6, padding: '4px 12px', cursor: 'pointer' }}
                      >
                        Ver Iniciativas
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ background: '#F3F7FA', borderTop: '2px solid #DCE6EE' }}>
                  <td style={{ padding: '10px 12px', fontWeight: 700, fontSize: 12, color: '#334155' }}>TOTAL</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 800, fontSize: 13, color: '#0891b2' }}>{itemsPresupuesto.length}</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700, color: '#0891b2' }}>100%</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* VISTA 4: APROBAR PLANIFICACIÓN */}
      {activeTab === 'aprobar_planificacion' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ background: '#E5F8F7', border: '1px solid #80DDD9', borderRadius: 10, padding: '10px 16px', fontSize: 11.5, color: '#065f46', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Clock size={16} style={{ flexShrink: 0, color: '#009994' }} />
            <span>
              <strong>Fase Auditada:</strong> Iniciativas en etapa <code>Aprobar Planificación</code> donde el campo <code>Planificación Aprobada</code> está pendiente (distinto de "SÍ").
            </span>
          </div>

          <div>
            <p style={{ fontSize: 10, color: '#7893A8', marginBottom: 8, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Iniciativas Por Aprobar Planificación por IT BP
            </p>
            {chartDataPlanificacion.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '30px 0', color: '#7893A8', fontSize: 12 }}>
                🎉 No hay iniciativas pendientes de aprobación de planificación.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(200, chartDataPlanificacion.length * 36 + 30)}>
                <BarChart data={chartDataPlanificacion} layout="vertical" margin={{ top: 0, right: 65, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f0f4f8" />
                  <XAxis type="number" style={{ fontSize: 10 }} allowDecimals={false} />
                  <YAxis dataKey="name" type="category" width={175} style={{ fontSize: 11 }} tick={{ fill: '#3B5B75' }} />
                  <Tooltip content={<ReportTooltip />} />
                  <Bar dataKey="value" name="Aprobar Planificación" fill="#00B8B2" radius={[0, 4, 4, 0]}>
                    <LabelList
                      content={(props: any) => {
                        const { x, y, width, height, value } = props;
                        if (!value) return null;
                        return (
                          <text
                            x={x + width + 8}
                            y={y + height / 2}
                            fill="#007E7A"
                            textAnchor="start"
                            dominantBaseline="central"
                            style={{ fontSize: 11, fontWeight: 700 }}
                          >
                            {value}
                          </text>
                        );
                      }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ background: '#F3F7FA' }}>
                  <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>IT BP</th>
                  <th style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>Pendientes Planificación</th>
                  <th style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>% del Total</th>
                  <th style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>Acción</th>
                </tr>
              </thead>
              <tbody>
                {sortedSummary.filter(s => s.planCount > 0).map((row, idx) => (
                  <tr key={row.bp} style={{ background: idx % 2 === 0 ? '#fff' : '#fafafa', borderBottom: '1px solid #F3F7FA' }}>
                    <td style={{ padding: '10px 12px' }}>
                      <ClickableCell label={optLabel(row.bp)} onClick={() => openBPModal(row.bp, row.itemsPlan, `Aprobar Planificación: ${optLabel(row.bp)}`, 'aprobar_planificacion')} />
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 800, color: '#009994', fontSize: 13 }}>{row.planCount}</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                      <span style={{ display: 'inline-block', fontSize: 11, fontWeight: 700, color: '#009994', background: '#E5F8F7', padding: '2px 8px', borderRadius: 20 }}>
                        {Math.round((row.planCount / (itemsPlanificacion.length || 1)) * 100)}%
                      </span>
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                      <button
                        onClick={() => openBPModal(row.bp, row.itemsPlan, `Aprobar Planificación: ${optLabel(row.bp)}`, 'aprobar_planificacion')}
                        style={{ fontSize: 11, fontWeight: 600, color: '#009994', background: '#E5F8F7', border: '1px solid #80DDD9', borderRadius: 6, padding: '4px 12px', cursor: 'pointer' }}
                      >
                        Ver Iniciativas
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ background: '#F3F7FA', borderTop: '2px solid #DCE6EE' }}>
                  <td style={{ padding: '10px 12px', fontWeight: 700, fontSize: 12, color: '#334155' }}>TOTAL</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 800, fontSize: 13, color: '#009994' }}>{itemsPlanificacion.length}</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700, color: '#009994' }}>100%</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* VISTA 5: POR MOVER DE ETAPA */}
      {activeTab === 'mover_etapa' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 10, padding: '10px 14px', fontSize: 12, color: '#92400e', display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertCircle size={15} style={{ flexShrink: 0 }} />
            <span>
              Iniciativas que aún figuran en <strong>Por estimar</strong> (col. AJ llena), <strong>Por Reestimar</strong> (col. AW llena) o <strong>Por Planificar</strong> (fechas de inicio y fin planificadas llenas) y requieren que el IT BP las mueva a la siguiente etapa.
            </span>
          </div>

          <div>
            <p style={{ fontSize: 10, color: '#7893A8', marginBottom: 8, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Iniciativas Por Mover de Etapa por IT BP
            </p>
            {chartDataMoverEtapa.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '30px 0', color: '#7893A8', fontSize: 12 }}>
                🎉 No hay iniciativas pendientes de cambio de etapa.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(200, chartDataMoverEtapa.length * 36 + 30)}>
                <BarChart data={chartDataMoverEtapa} layout="vertical" margin={{ top: 0, right: 65, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f0f4f8" />
                  <XAxis type="number" style={{ fontSize: 10 }} allowDecimals={false} />
                  <YAxis dataKey="name" type="category" width={175} style={{ fontSize: 11 }} tick={{ fill: '#3B5B75' }} />
                  <Tooltip content={<ReportTooltip />} />
                  <Bar dataKey="value" name="Por Mover de Etapa" fill="#f59e0b" radius={[0, 4, 4, 0]}>
                    <LabelList
                      content={(props: any) => {
                        const { x, y, width, height, value } = props;
                        if (!value) return null;
                        return (
                          <text
                            x={x + width + 8}
                            y={y + height / 2}
                            fill="#b45309"
                            textAnchor="start"
                            dominantBaseline="central"
                            style={{ fontSize: 11, fontWeight: 700 }}
                          >
                            {value}
                          </text>
                        );
                      }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ background: '#F3F7FA' }}>
                  <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>IT BP</th>
                  <th style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>Pendientes Mover Etapa</th>
                  <th style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>% del Total</th>
                  <th style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 700, fontSize: 11, color: '#7893A8', borderBottom: '2px solid #DCE6EE' }}>Acción</th>
                </tr>
              </thead>
              <tbody>
                {sortedSummary.filter(s => s.moverCount > 0).map((row, idx) => {
                  const cntEst = row.itemsMover.filter(x => x.etapa_actual === 'por_estimar').length;
                  const cntReest = row.itemsMover.filter(x => x.etapa_actual === 'por_reestimar').length;
                  const cntPlan = row.itemsMover.filter(x => x.etapa_actual === 'por_planificar').length;
                  return (
                    <tr key={row.bp} style={{ background: idx % 2 === 0 ? '#fff' : '#fafafa', borderBottom: '1px solid #F3F7FA' }}>
                      <td style={{ padding: '10px 12px' }}>
                        <ClickableCell label={optLabel(row.bp)} onClick={() => openBPModal(row.bp, row.itemsMover, `Por Mover de Etapa: ${optLabel(row.bp)}`, 'mover_etapa')} />
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
                          <span
                            onClick={() => openBPModal(row.bp, row.itemsMover, `Por Mover de Etapa: ${optLabel(row.bp)}`, 'mover_etapa')}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              minWidth: 28,
                              padding: '2px 10px',
                              borderRadius: 20,
                              background: '#fef3c7',
                              color: '#92400e',
                              border: '1px solid #fde68a',
                              fontWeight: 800,
                              fontSize: 12,
                              cursor: 'pointer',
                            }}
                          >
                            {row.moverCount}
                          </span>
                          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 4 }}>
                            {cntEst > 0 && (
                              <span
                                onClick={() => openBPModal(row.bp, row.itemsMover.filter(x => x.etapa_actual === 'por_estimar'), `Por Mover a Aprobar Estimación: ${optLabel(row.bp)}`, 'mover_etapa')}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '1px 7px', borderRadius: 999, background: '#fffbeb', border: '1px solid #fcd34d', color: '#92400e', fontSize: 10, fontWeight: 600, whiteSpace: 'nowrap', cursor: 'pointer' }}
                              >
                                <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: '#f59e0b' }} />
                                {cntEst} Por Estimar
                              </span>
                            )}
                            {cntReest > 0 && (
                              <span
                                onClick={() => openBPModal(row.bp, row.itemsMover.filter(x => x.etapa_actual === 'por_reestimar'), `Por Mover a Aprobar Estimación (Reestimar): ${optLabel(row.bp)}`, 'mover_etapa')}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '1px 7px', borderRadius: 999, background: '#ffedd5', border: '1px solid #fdba74', color: '#9a3412', fontSize: 10, fontWeight: 600, whiteSpace: 'nowrap', cursor: 'pointer' }}
                              >
                                <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: '#FC6246' }} />
                                {cntReest} Por Reestimar
                              </span>
                            )}
                            {cntPlan > 0 && (
                              <span
                                onClick={() => openBPModal(row.bp, row.itemsMover.filter(x => x.etapa_actual === 'por_planificar'), `Por Mover a Aprobar Planificación: ${optLabel(row.bp)}`, 'mover_etapa')}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '1px 7px', borderRadius: 999, background: '#DCF6F5', border: '1px solid #6ee7b7', color: '#065f46', fontSize: 10, fontWeight: 600, whiteSpace: 'nowrap', cursor: 'pointer' }}
                              >
                                <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: '#00B8B2' }} />
                                {cntPlan} Por Planificar
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                        <span style={{ display: 'inline-block', fontSize: 11, fontWeight: 700, color: '#d97706', background: '#fffbeb', padding: '2px 8px', borderRadius: 20 }}>
                          {Math.round((row.moverCount / (itemsMoverEtapa.length || 1)) * 100)}%
                        </span>
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                        <button
                          onClick={() => openBPModal(row.bp, row.itemsMover, `Por Mover de Etapa: ${optLabel(row.bp)}`, 'mover_etapa')}
                          style={{ fontSize: 11, fontWeight: 600, color: '#d97706', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 6, padding: '4px 12px', cursor: 'pointer' }}
                        >
                          Ver Iniciativas
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr style={{ background: '#F3F7FA', borderTop: '2px solid #DCE6EE' }}>
                  <td style={{ padding: '10px 12px', fontWeight: 700, fontSize: 12, color: '#334155' }}>TOTAL</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 800, fontSize: 13, color: '#d97706' }}>{itemsMoverEtapa.length}</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700, color: '#d97706' }}>100%</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* ================================================================
          MODAL DE DETALLE DE INICIATIVAS PENDIENTES DEL BP TI
      ================================================================ */}
      {selectedModalData && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.45)',
            backdropFilter: 'blur(8px)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={() => setSelectedModalData(null)}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 16,
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.15), 0 10px 10px -5px rgba(0, 0, 0, 0.05)',
              width: '96vw',
              maxWidth: 1650,
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              border: '1px solid #DCE6EE',
            }}
            onClick={e => e.stopPropagation()}
          >
            {/* Header del modal (estilo Líderes de Dominio) */}
            <div
              style={{
                padding: '16px 24px',
                borderBottom: '1px solid #F3F7FA',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'linear-gradient(to right, #F3F7FA, #ffffff)',
                flexWrap: 'wrap',
                gap: 12,
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <AlertTriangle size={18} style={{ color: '#0B4670' }} />
                  <h3 style={{ fontSize: 16, fontWeight: 700, color: '#0B4670', margin: 0 }}>
                    {selectedModalData.title}
                  </h3>
                </div>
                <p style={{ fontSize: 12, color: '#7893A8', margin: '4px 0 0 0' }}>
                  Pendientes de gestión por IT BP ({filteredModalItems.length === selectedModalData.items.length ? `${selectedModalData.items.length} iniciativas` : `mostrando ${filteredModalItems.length} de ${selectedModalData.items.length} iniciativas`})
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {/* Search box */}
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <Search size={12} style={{ position: 'absolute', left: 8, color: '#7893A8', pointerEvents: 'none' }} />
                  <input
                    type="text"
                    placeholder="Buscar en resultados..."
                    value={modalSearch}
                    onChange={e => setModalSearch(e.target.value)}
                    style={{
                      padding: '5px 24px 5px 26px',
                      fontSize: 11,
                      borderRadius: 6,
                      border: '1px solid #C2D4E2',
                      outline: 'none',
                      width: 180,
                      color: '#0B4670',
                      background: '#fff',
                    }}
                  />
                  {modalSearch && (
                    <button
                      type="button"
                      onClick={() => setModalSearch('')}
                      style={{
                        position: 'absolute',
                        right: 6,
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        padding: 0,
                        color: '#7893A8',
                        display: 'flex',
                        alignItems: 'center',
                      }}
                      title="Limpiar búsqueda"
                    >
                      <X size={11} />
                    </button>
                  )}
                </div>

                {/* Reset filters button */}
                {(Boolean(modalSearch.trim()) || modalStageFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setModalSearch('');
                      setModalStageFilter('all');
                    }}
                    style={{
                      fontSize: 10,
                      color: '#FC6246',
                      fontWeight: 700,
                      background: '#FFF1EE',
                      border: '1px solid #FCA897',
                      borderRadius: 6,
                      padding: '4px 8px',
                      cursor: 'pointer',
                    }}
                    title="Restablecer filtros del modal"
                  >
                    Limpiar filtros
                  </button>
                )}

                {/* Filtro de fase (solo opciones con resultados en la selección) */}
                {(() => {
                  const phaseOptions: { value: BPModalStageFilter; label: string; count: number }[] = [
                    {
                      value: 'por_aprobar_estimacion',
                      label: 'Por Aprobar Estimación',
                      count: selectedModalData.items.filter(i => i.etapa_actual === 'por_aprobar_estimacion' && !isAffirmative(i.aprobar_estimacion)).length,
                    },
                    {
                      value: 'por_habilitar_presupuesto',
                      label: 'Por Habilitar Presupuesto',
                      count: selectedModalData.items.filter(i => i.etapa_actual === 'por_habilitar_presupuesto' && !isAffirmative(i.presupuesto_habilitado)).length,
                    },
                    {
                      value: 'aprobar_planificacion',
                      label: 'Aprobar Planificación',
                      count: selectedModalData.items.filter(i => i.etapa_actual === 'aprobar_planificacion' && !isAffirmative(i.planificacion_aprobada)).length,
                    },
                    {
                      value: 'mover_etapa',
                      label: 'Por Mover de Etapa',
                      count: selectedModalData.items.filter(i => Boolean(getMoverEtapaAction(i))).length,
                    },
                  ].filter(opt => opt.count > 0);

                  if (phaseOptions.length === 0) return null;

                  return (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#F3F7FA', padding: '3px 8px', borderRadius: 8, border: '1px solid #DCE6EE' }}>
                      <span style={{ fontSize: 11, color: '#7893A8', fontWeight: 600 }}>Fase:</span>
                      <select
                        value={modalStageFilter}
                        onChange={e => setModalStageFilter(e.target.value as BPModalStageFilter)}
                        style={{
                          fontSize: 11,
                          padding: '3px 8px',
                          borderRadius: 6,
                          border: '1px solid #C2D4E2',
                          background: '#fff',
                          color: '#0B4670',
                          cursor: 'pointer',
                        }}
                      >
                        <option value="all">Todas las fases ({selectedModalData.items.length})</option>
                        {phaseOptions.map(opt => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label} ({opt.count})
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })()}

                {/* Sort selector toolbar */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#F3F7FA', padding: '3px 8px', borderRadius: 8, border: '1px solid #DCE6EE' }}>
                  <span style={{ fontSize: 11, color: '#7893A8', fontWeight: 600, whiteSpace: 'nowrap' }}>Ordenar por:</span>
                  <select
                    value={bpModalSortField}
                    onChange={e => setBpModalSortField(e.target.value as BPModalSortField)}
                    style={{
                      fontSize: 11,
                      padding: '3px 8px',
                      borderRadius: 6,
                      border: '1px solid #C2D4E2',
                      background: '#fff',
                      color: '#0B4670',
                      cursor: 'pointer',
                      minWidth: 130,
                    }}
                  >
                    <option value="id">ID</option>
                    <option value="titulo">Título de la Iniciativa</option>
                    <option value="it_bp">IT BP</option>
                    <option value="vp_solicitante">VP Área Solicitante</option>
                    <option value="solicitante">Solicitante</option>
                    <option value="lider_dominio">Líder de Dominio</option>
                    <option value="etapa_actual">Etapa Pipeline</option>
                    <option value="accion_bp">Acción Pendiente BP</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setBpModalSortDir(d => (d === 'asc' ? 'desc' : 'asc'))}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3,
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '3px 8px',
                      borderRadius: 6,
                      border: '1px solid #C2D4E2',
                      background: '#fff',
                      color: '#FC6246',
                      cursor: 'pointer',
                    }}
                    title={bpModalSortDir === 'asc' ? 'Orden Ascendente (clic para cambiar a Descendente)' : 'Orden Descendente (clic para cambiar a Ascendente)'}
                  >
                    {bpModalSortDir === 'asc' ? '↑ Asc' : '↓ Desc'}
                  </button>
                </div>

                {/* Columnas selector */}
                <div style={{ position: 'relative' }}>
                  <button
                    type="button"
                    onClick={() => setShowBpModalColPicker(prev => !prev)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 11,
                      fontWeight: 600,
                      color: bpHiddenModalCols.size > 0 ? '#07698E' : '#3B5B75',
                      background: bpHiddenModalCols.size > 0 ? '#E6F3F7' : '#fff',
                      border: bpHiddenModalCols.size > 0 ? '1px solid #C2D4E2' : '1px solid #C2D4E2',
                      borderRadius: 6,
                      padding: '4px 10px',
                      cursor: 'pointer',
                      boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
                    }}
                    title="Ocultar / Mostrar y reordenar columnas del modal"
                  >
                    <Columns3 size={13} style={{ color: bpHiddenModalCols.size > 0 ? '#07698E' : '#7893A8' }} />
                    <span>Columnas ({DEFAULT_BP_MODAL_COLS.length - bpHiddenModalCols.size}/{DEFAULT_BP_MODAL_COLS.length})</span>
                    <ChevronDown size={11} />
                  </button>

                  {showBpModalColPicker && (
                    <>
                      <div
                        style={{ position: 'fixed', inset: 0, zIndex: 10000 }}
                        onClick={() => setShowBpModalColPicker(false)}
                      />
                      <div
                        style={{
                          position: 'absolute',
                          right: 0,
                          marginTop: 4,
                          width: 260,
                          background: '#fff',
                          border: '1px solid #DCE6EE',
                          borderRadius: 10,
                          boxShadow: '0 10px 25px -5px rgba(0,0,0,0.15), 0 8px 10px -6px rgba(0,0,0,0.1)',
                          zIndex: 10001,
                          padding: 10,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 6, marginBottom: 6, borderBottom: '1px solid #F3F7FA' }}>
                          <span style={{ fontSize: 11, fontWeight: 700, color: '#0B4670' }}>Columnas & Orden</span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <button
                              type="button"
                              onClick={resetBpModalCols}
                              style={{ fontSize: 10, color: '#7893A8', fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}
                              title="Restablecer orden y visibilidad predeterminada"
                            >
                              Restablecer
                            </button>
                            {bpHiddenModalCols.size > 0 && (
                              <button
                                type="button"
                                onClick={() => setBpHiddenModalCols(new Set())}
                                style={{ fontSize: 10, color: '#FC6246', fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}
                              >
                                Ver todas
                              </button>
                            )}
                          </div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, maxHeight: 250, overflowY: 'auto' }}>
                          {bpModalColOrder.map((colId, idx) => {
                            const col = DEFAULT_BP_MODAL_COLS.find(c => c.id === colId);
                            if (!col) return null;
                            const isVis = !bpHiddenModalCols.has(col.id);
                            return (
                              <div
                                key={col.id}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  padding: '4px 6px',
                                  borderRadius: 6,
                                  fontSize: 11,
                                  background: isVis ? '#ffffff' : '#F3F7FA',
                                  border: '1px solid #F3F7FA',
                                }}
                              >
                                <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', flex: 1, minWidth: 0 }}>
                                  <input
                                    type="checkbox"
                                    checked={isVis}
                                    onChange={() => toggleBpModalCol(col.id)}
                                    style={{ cursor: 'pointer', accentColor: '#07698E' }}
                                  />
                                  <span style={{ color: isVis ? '#0B4670' : '#7893A8', textDecoration: isVis ? 'none' : 'line-through', fontWeight: isVis ? 500 : 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    {col.label}
                                  </span>
                                </label>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => moveBpModalCol(col.id, 'up')}
                                    style={{
                                      border: '1px solid #DCE6EE',
                                      background: idx === 0 ? '#F3F7FA' : '#ffffff',
                                      borderRadius: 4,
                                      cursor: idx === 0 ? 'not-allowed' : 'pointer',
                                      opacity: idx === 0 ? 0.3 : 0.85,
                                      padding: '1px 5px',
                                      fontSize: 9,
                                      color: '#3B5B75',
                                    }}
                                    title="Mover columna a la izquierda"
                                  >
                                    ▲
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === bpModalColOrder.length - 1}
                                    onClick={() => moveBpModalCol(col.id, 'down')}
                                    style={{
                                      border: '1px solid #DCE6EE',
                                      background: idx === bpModalColOrder.length - 1 ? '#F3F7FA' : '#ffffff',
                                      borderRadius: 4,
                                      cursor: idx === bpModalColOrder.length - 1 ? 'not-allowed' : 'pointer',
                                      opacity: idx === bpModalColOrder.length - 1 ? 0.3 : 0.85,
                                      padding: '1px 5px',
                                      fontSize: 9,
                                      color: '#3B5B75',
                                    }}
                                    title="Mover columna a la derecha"
                                  >
                                    ▼
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        <div style={{ paddingTop: 6, marginTop: 6, borderTop: '1px solid #F3F7FA', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10, color: '#7893A8' }}>
                          <span>Tip: También puedes arrastrar encabezados</span>
                          <button
                            type="button"
                            onClick={() => setShowBpModalColPicker(false)}
                            style={{ fontSize: 10, background: '#F3F7FA', border: 'none', borderRadius: 4, padding: '2px 8px', cursor: 'pointer', color: '#3B5B75', fontWeight: 600 }}
                          >
                            Cerrar
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                <button
                  onClick={() => setSelectedModalData(null)}
                  style={{
                    background: '#F3F7FA',
                    border: 'none',
                    borderRadius: '50%',
                    width: 32,
                    height: 32,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    color: '#7893A8',
                    transition: 'background-color 0.15s',
                  }}
                  onMouseOver={e => (e.currentTarget.style.backgroundColor = '#DCE6EE')}
                  onMouseOut={e => (e.currentTarget.style.backgroundColor = '#F3F7FA')}
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Tabla(s) de iniciativas */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '14px 20px', display: 'flex', flexDirection: 'column', gap: 18 }}>
              {filteredModalItems.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 20px', color: '#7893A8', fontSize: 13 }}>
                  No se encontraron iniciativas con los filtros aplicados en esta selección.
                </div>
              ) : (() => {
                const moverEstItems = filteredModalItems.filter(i => i.etapa_actual === 'por_estimar' || i.etapa_actual === 'por_reestimar');
                const moverPlanItems = filteredModalItems.filter(i => i.etapa_actual === 'por_planificar');
                const otherItems = filteredModalItems.filter(i => i.etapa_actual !== 'por_estimar' && i.etapa_actual !== 'por_reestimar' && i.etapa_actual !== 'por_planificar');

                const groups: {
                  key: string;
                  bannerTitle?: string;
                  bannerColor?: string;
                  bannerBg?: string;
                  bannerBorder?: string;
                  mode: 'other' | 'mover_est' | 'mover_plan';
                  items: Iniciativa[];
                }[] = [];

                if (otherItems.length > 0) {
                  groups.push({
                    key: 'other',
                    bannerTitle: moverEstItems.length > 0 || moverPlanItems.length > 0 ? `Aprobaciones y Habilitación de Presupuesto (${otherItems.length})` : undefined,
                    bannerColor: '#5b21b6',
                    bannerBg: '#E8F0F6',
                    bannerBorder: '#C2D4E2',
                    mode: 'other',
                    items: otherItems,
                  });
                }
                if (moverEstItems.length > 0) {
                  groups.push({
                    key: 'mover_est',
                    bannerTitle: `Pendientes de mover a "Por aprobar estimación" (${moverEstItems.length}) — Con tiempo estimado lleno`,
                    bannerColor: '#92400e',
                    bannerBg: '#fffbeb',
                    bannerBorder: '#fde68a',
                    mode: 'mover_est',
                    items: moverEstItems,
                  });
                }
                if (moverPlanItems.length > 0) {
                  groups.push({
                    key: 'mover_plan',
                    bannerTitle: `Pendientes de mover a "Aprobar planificación" (${moverPlanItems.length}) — Con fechas planificadas llenas`,
                    bannerColor: '#065f46',
                    bannerBg: '#E5F8F7',
                    bannerBorder: '#80DDD9',
                    mode: 'mover_plan',
                    items: moverPlanItems,
                  });
                }

                const renderPendingBadge = (t: Iniciativa) => {
                  const moverAction = getMoverEtapaAction(t);
                  if (moverAction) {
                    const isPlan = t.etapa_actual === 'por_planificar';
                    return (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          fontSize: 10.5,
                          padding: '3px 9px',
                          borderRadius: 6,
                          background: isPlan ? '#E5F8F7' : '#fffbeb',
                          color: isPlan ? '#065f46' : '#92400e',
                          border: `1px solid ${isPlan ? '#80DDD9' : '#fde68a'}`,
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: isPlan ? '#00B8B2' : '#f59e0b', flexShrink: 0 }} />
                        <span>{moverAction}</span>
                      </span>
                    );
                  }
                  if (t.etapa_actual === 'por_aprobar_estimacion') {
                    const statusTxt = t.aprobar_estimacion || 'Pendiente';
                    const isNo = statusTxt.toUpperCase() === 'NO';
                    return (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 10.5, padding: '3px 9px', borderRadius: 6, background: '#E8F0F6', color: '#5b21b6', border: '1px solid #C2D4E2', fontWeight: 700, whiteSpace: 'nowrap' }}>
                        <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: isNo ? '#FC6246' : '#0B4670', flexShrink: 0 }} />
                        <span>Aprobar Estimación</span>
                        <span style={{ padding: '1px 6px', borderRadius: 999, background: isNo ? '#FFEAE6' : '#E8F0F6', color: isNo ? '#C93B22' : '#0B4670', fontSize: 10 }}>
                          {statusTxt}
                        </span>
                      </span>
                    );
                  }
                  if (t.etapa_actual === 'por_habilitar_presupuesto') {
                    const statusTxt = t.presupuesto_habilitado || 'Pendiente';
                    const isNo = statusTxt.toUpperCase() === 'NO';
                    return (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 10.5, padding: '3px 9px', borderRadius: 6, background: '#ecfeff', color: '#155e75', border: '1px solid #a5f3fc', fontWeight: 700, whiteSpace: 'nowrap' }}>
                        <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: isNo ? '#FC6246' : '#06b6d4', flexShrink: 0 }} />
                        <span>Habilitar Presupuesto</span>
                        <span style={{ padding: '1px 6px', borderRadius: 999, background: isNo ? '#FFEAE6' : '#cffafe', color: isNo ? '#C93B22' : '#0e7490', fontSize: 10 }}>
                          {statusTxt}
                        </span>
                      </span>
                    );
                  }
                  if (t.etapa_actual === 'aprobar_planificacion') {
                    const statusTxt = t.planificacion_aprobada || 'Pendiente';
                    const isNo = statusTxt.toUpperCase() === 'NO';
                    return (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 10.5, padding: '3px 9px', borderRadius: 6, background: '#E5F8F7', color: '#065f46', border: '1px solid #80DDD9', fontWeight: 700, whiteSpace: 'nowrap' }}>
                        <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: isNo ? '#FC6246' : '#00B8B2', flexShrink: 0 }} />
                        <span>Aprobar Planificación</span>
                        <span style={{ padding: '1px 6px', borderRadius: 999, background: isNo ? '#FFEAE6' : '#DCF6F5', color: isNo ? '#C93B22' : '#007E7A', fontSize: 10 }}>
                          {statusTxt}
                        </span>
                      </span>
                    );
                  }
                  return null;
                };

                return groups.map(grp => (
                  <div key={grp.key} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {grp.bannerTitle && (
                      <div
                        style={{
                          padding: '7px 12px',
                          borderRadius: 8,
                          backgroundColor: grp.bannerBg,
                          border: `1px solid ${grp.bannerBorder}`,
                          color: grp.bannerColor,
                          fontSize: 12,
                          fontWeight: 700,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <AlertCircle size={14} />
                        <span>{grp.bannerTitle}</span>
                      </div>
                    )}
                    <div style={{ overflowX: 'auto', border: '1px solid #DCE6EE', borderRadius: 8 }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
                        <thead>
                          <tr style={{ textAlign: 'left', color: '#3B5B75', background: '#F3F7FA', borderBottom: '2px solid #DCE6EE' }}>
                            <th style={{ padding: '8px 6px', width: 34, textAlign: 'center', verticalAlign: 'middle', borderRight: '1px solid #DCE6EE' }} title="Ver detalle">
                              <Eye size={13} style={{ color: '#7893A8', margin: '0 auto' }} />
                            </th>
                            {bpModalColOrder.map(colId => {
                              if (bpHiddenModalCols.has(colId)) return null;
                              const colMeta = DEFAULT_BP_MODAL_COLS.find(c => c.id === colId);
                              if (!colMeta) return null;
                              const isDragging = bpDraggingColId === colId;
                              const isDragOver = bpDragOverColId === colId;

                              const renderTh = (
                                <th
                                  key={colId}
                                  draggable
                                  onDragStart={e => {
                                    e.dataTransfer.setData('text/plain', colId);
                                    e.dataTransfer.effectAllowed = 'move';
                                    setBpDraggingColId(colId);
                                  }}
                                  onDragOver={e => {
                                    e.preventDefault();
                                    e.dataTransfer.dropEffect = 'move';
                                    if (bpDragOverColId !== colId) setBpDragOverColId(colId);
                                  }}
                                  onDrop={e => {
                                    e.preventDefault();
                                    const fromId = e.dataTransfer.getData('text/plain') as BPModalSortField;
                                    if (fromId && fromId !== colId) {
                                      setBpModalColOrder(prev => {
                                        const fromIdx = prev.indexOf(fromId);
                                        const toIdx = prev.indexOf(colId);
                                        if (fromIdx === -1 || toIdx === -1) return prev;
                                        const next = [...prev];
                                        const [moved] = next.splice(fromIdx, 1);
                                        next.splice(toIdx, 0, moved);
                                        return next;
                                      });
                                    }
                                    setBpDraggingColId(null);
                                    setBpDragOverColId(null);
                                  }}
                                  onDragEnd={() => {
                                    setBpDraggingColId(null);
                                    setBpDragOverColId(null);
                                  }}
                                  onClick={() => {
                                    if (bpModalSortField === colId) setBpModalSortDir(d => d === 'asc' ? 'desc' : 'asc');
                                    else { setBpModalSortField(colId); setBpModalSortDir('asc'); }
                                  }}
                                  style={{
                                    padding: '8px 10px',
                                    whiteSpace: 'nowrap',
                                    userSelect: 'none',
                                    fontSize: 11,
                                    fontWeight: 700,
                                    color: '#3B5B75',
                                    backgroundColor: isDragOver ? '#E6F3F7' : isDragging ? '#F3F7FA' : '#F3F7FA',
                                    borderRight: isDragOver ? '2px solid #07698E' : '1px solid #DCE6EE',
                                    cursor: 'grab',
                                    opacity: isDragging ? 0.4 : 1,
                                    minWidth: colId === 'titulo' ? 260 : undefined,
                                  }}
                                  title="Clic para ordenar / Arrastrar para reordenar columna"
                                >
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                    {colMeta.label}
                                    {bpModalSortField === colId && (
                                      <span style={{ color: '#FC6246', fontSize: 10 }}>{bpModalSortDir === 'asc' ? '↑' : '↓'}</span>
                                    )}
                                  </span>
                                </th>
                              );

                              if (colId === 'accion_bp') {
                                return (
                                  <React.Fragment key={colId}>
                                    {grp.mode === 'mover_est' && (
                                      <th style={{ padding: '8px 10px', whiteSpace: 'nowrap', fontSize: 11, fontWeight: 700, color: '#92400e', backgroundColor: '#fffbeb', borderRight: '1px solid #DCE6EE' }}>
                                        Tiempo Est. (meses)
                                      </th>
                                    )}
                                    {grp.mode === 'mover_plan' && (
                                      <>
                                        <th style={{ padding: '8px 10px', whiteSpace: 'nowrap', fontSize: 11, fontWeight: 700, color: '#065f46', backgroundColor: '#E5F8F7', borderRight: '1px solid #DCE6EE' }}>
                                          F. Inicio Planif.
                                        </th>
                                        <th style={{ padding: '8px 10px', whiteSpace: 'nowrap', fontSize: 11, fontWeight: 700, color: '#065f46', backgroundColor: '#E5F8F7', borderRight: '1px solid #DCE6EE' }}>
                                          F. Fin Planif.
                                        </th>
                                      </>
                                    )}
                                    {renderTh}
                                  </React.Fragment>
                                );
                              }
                              return renderTh;
                            })}
                          </tr>
                        </thead>
                        <tbody>
                          {grp.items.map((t, idx) => {
                            const idStr = String(t.id).padStart(4, '0');
                            const cfg = ETAPAS_MAP.get(t.etapa_actual);

                            return (
                              <tr
                                key={t.id}
                                style={{
                                  borderBottom: '1px solid #F3F7FA',
                                  backgroundColor: idx % 2 === 0 ? '#ffffff' : '#F3F7FA',
                                }}
                              >
                                <td style={{ padding: '8px 6px', textAlign: 'center', borderRight: '1px solid #F3F7FA' }}>
                                  <button
                                    type="button"
                                    onClick={() => onOpenDetailModal(t)}
                                    style={{
                                      background: '#E6F3F7',
                                      border: '1px solid #C2D4E2',
                                      borderRadius: 6,
                                      width: 26,
                                      height: 26,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      cursor: 'pointer',
                                      color: '#FC6246',
                                    }}
                                    title="Abrir detalle completo de la iniciativa"
                                  >
                                    <Eye size={13} />
                                  </button>
                                </td>
                                {bpModalColOrder.map(colId => {
                                  if (bpHiddenModalCols.has(colId)) return null;
                                  if (colId === 'id') {
                                    return (
                                      <td key={colId} style={{ padding: '8px 10px', fontWeight: 700, color: '#FC6246', whiteSpace: 'nowrap', borderRight: '1px solid #F3F7FA' }}>
                                        {idStr}
                                      </td>
                                    );
                                  }
                                  if (colId === 'titulo') {
                                    return (
                                      <td key={colId} style={{ padding: '8px 10px', fontWeight: 600, color: '#0B4670', minWidth: 260, lineHeight: 1.4, borderRight: '1px solid #F3F7FA' }}>
                                        {t.titulo}
                                      </td>
                                    );
                                  }
                                  if (colId === 'it_bp') {
                                    return <td key={colId} style={{ padding: '8px 10px', color: '#3B5B75', borderRight: '1px solid #F3F7FA' }}>{t.it_bp || '—'}</td>;
                                  }
                                  if (colId === 'vp_solicitante') {
                                    return <td key={colId} style={{ padding: '8px 10px', color: '#3B5B75', borderRight: '1px solid #F3F7FA' }}>{t.vp_solicitante || '—'}</td>;
                                  }
                                  if (colId === 'solicitante') {
                                    return <td key={colId} style={{ padding: '8px 10px', color: '#3B5B75', borderRight: '1px solid #F3F7FA' }}>{t.usuario_negocio || '—'}</td>;
                                  }
                                  if (colId === 'lider_dominio') {
                                    return <td key={colId} style={{ padding: '8px 10px', color: '#3B5B75', borderRight: '1px solid #F3F7FA' }}>{t.lider_dominio || '—'}</td>;
                                  }
                                  if (colId === 'etapa_actual') {
                                    return (
                                      <td key={colId} style={{ padding: '8px 10px', borderRight: '1px solid #F3F7FA' }}>
                                        {cfg ? (
                                          <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 20, backgroundColor: cfg.bgColor, color: cfg.textColor, fontWeight: 700, whiteSpace: 'nowrap' }}>
                                            {cfg.label}
                                          </span>
                                        ) : (
                                          <span>{t.etapa_actual}</span>
                                        )}
                                      </td>
                                    );
                                  }
                                  if (colId === 'accion_bp') {
                                    return (
                                      <React.Fragment key={colId}>
                                        {grp.mode === 'mover_est' && (
                                          <td style={{ padding: '8px 10px', fontWeight: 700, color: '#92400e', backgroundColor: '#fffbeb40', whiteSpace: 'nowrap', borderRight: '1px solid #F3F7FA' }}>
                                            {getTiempoEstimadoMover(t)}
                                          </td>
                                        )}
                                        {grp.mode === 'mover_plan' && (
                                          <>
                                            <td style={{ padding: '8px 10px', fontWeight: 600, color: '#065f46', backgroundColor: '#E5F8F740', whiteSpace: 'nowrap', borderRight: '1px solid #F3F7FA' }}>
                                              {fmtDatePopup(t.fecha_inicio_planificada)}
                                            </td>
                                            <td style={{ padding: '8px 10px', fontWeight: 600, color: '#065f46', backgroundColor: '#E5F8F740', whiteSpace: 'nowrap', borderRight: '1px solid #F3F7FA' }}>
                                              {fmtDatePopup(t.fecha_fin_planificada)}
                                            </td>
                                          </>
                                        )}
                                        <td style={{ padding: '8px 10px' }}>{renderPendingBadge(t)}</td>
                                      </React.Fragment>
                                    );
                                  }
                                  return null;
                                })}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ));
              })()}
            </div>

            {/* Footer modal */}
            <div
              style={{
                padding: '12px 22px',
                borderTop: '1px solid #F3F7FA',
                display: 'flex',
                justifyContent: 'flex-end',
                backgroundColor: '#F3F7FA',
              }}
            >
              <button
                onClick={() => setSelectedModalData(null)}
                style={{
                  backgroundColor: '#0B4670',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 8,
                  padding: '7px 16px',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Componente principal: Reports
// ---------------------------------------------------------------------------
export function Reports({ iniciativas, onNavigate, mode = 'demanda' }: ReportsProps) {
  // ---- Estado de filtros macro ----
  const [macroInstituciones, setMacroInstituciones] = useState<string[]>([]);
  const [macroSPO,           setMacroSPO]           = useState<string[]>([]);
  const [macroITBPs,         setMacroITBPs]         = useState<string[]>([]);
  const [macroVPs,           setMacroVPs]           = useState<string[]>([]);
  const [macroDirecciones,   setMacroDirecciones]   = useState<string[]>([]);
  const [macroEtapas,        setMacroEtapas]        = useState<string[]>([]);
  const [macroLideres,       setMacroLideres]       = useState<string[]>([]);
  const [macroMotivos,       setMacroMotivos]       = useState<string[]>([]);
  const [dateFilters,        setDateFilters]        = useState<DateFilterRule[]>([]);
  const [isFilterPanelOpen,  setIsFilterPanelOpen]  = useState<boolean>(true);
  const [isVpDropdownOpen,   setIsVpDropdownOpen]   = useState<boolean>(false);

  const handleAddDateFilter = () => {
    setDateFilters(prev => [
      ...prev,
      {
        id: `df_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        field: 'fecha_inicio_planificada',
        desde: '',
        hasta: '',
      },
    ]);
  };

  const handleUpdateDateFilter = (id: string, updates: Partial<DateFilterRule>) => {
    setDateFilters(prev => prev.map(df => (df.id === id ? { ...df, ...updates } : df)));
  };

  const handleRemoveDateFilter = (id: string) => {
    setDateFilters(prev => prev.filter(df => df.id !== id));
  };

  const handleClearDateFilters = () => {
    setDateFilters([]);
  };

  // ---- Filtros Rápidos de Fecha ----
  const [quickRegMonths, setQuickRegMonths] = useState<number>(3);

  const toIsoDateString = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const handleApplyQuickRegMonths = (months: number) => {
    const today = new Date();
    const hasta = toIsoDateString(today);
    const dDesde = new Date(today.getFullYear(), today.getMonth() - months, today.getDate());
    const desde = toIsoDateString(dDesde);

    const isCurrentlyActive =
      dateFilters.length === 1 &&
      dateFilters[0].field === 'fecha_registro' &&
      dateFilters[0].desde === desde &&
      dateFilters[0].hasta === hasta;

    if (isCurrentlyActive) {
      setDateFilters([]);
    } else {
      setDateFilters([
        {
          id: `df_quick_reg_${months}_${Date.now()}`,
          field: 'fecha_registro',
          desde,
          hasta,
        },
      ]);
    }
  };

  const handleApplyQuickYear = (year: number = 2026) => {
    const desde = `${year}-01-01`;
    const hasta = `${year}-12-31`;

    const isCurrentlyActive =
      dateFilters.length === 1 &&
      dateFilters[0].field === 'fecha_registro' &&
      dateFilters[0].desde === desde &&
      dateFilters[0].hasta === hasta;

    if (isCurrentlyActive) {
      setDateFilters([]);
    } else {
      setDateFilters([
        {
          id: `df_quick_year_${year}_${Date.now()}`,
          field: 'fecha_registro',
          desde,
          hasta,
        },
      ]);
    }
  };

  const handleApplyQuickPlanFinMonth = () => {
    const today = new Date();
    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    const desde = toIsoDateString(startOfMonth);
    const hasta = toIsoDateString(endOfMonth);

    const isCurrentlyActive =
      dateFilters.length === 1 &&
      dateFilters[0].field === 'fecha_fin_planificada' &&
      dateFilters[0].desde === desde &&
      dateFilters[0].hasta === hasta;

    if (isCurrentlyActive) {
      setDateFilters([]);
    } else {
      setDateFilters([
        {
          id: `df_quick_plan_fin_${Date.now()}`,
          field: 'fecha_fin_planificada',
          desde,
          hasta,
        },
      ]);
    }
  };

  const handleApplyQuickEstFinMonth = () => {
    const today = new Date();
    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    const desde = toIsoDateString(startOfMonth);
    const hasta = toIsoDateString(endOfMonth);

    const isCurrentlyActive =
      dateFilters.length === 1 &&
      dateFilters[0].field === 'fecha_fin_estimacion' &&
      dateFilters[0].desde === desde &&
      dateFilters[0].hasta === hasta;

    if (isCurrentlyActive) {
      setDateFilters([]);
    } else {
      setDateFilters([
        {
          id: `df_quick_est_fin_${Date.now()}`,
          field: 'fecha_fin_estimacion',
          desde,
          hasta,
        },
      ]);
    }
  };

  const handleApplyQuickPlanIniMonth = () => {
    const today = new Date();
    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    const desde = toIsoDateString(startOfMonth);
    const hasta = toIsoDateString(endOfMonth);

    const isCurrentlyActive =
      dateFilters.length === 1 &&
      dateFilters[0].field === 'fecha_inicio_planificada' &&
      dateFilters[0].desde === desde &&
      dateFilters[0].hasta === hasta;

    if (isCurrentlyActive) {
      setDateFilters([]);
    } else {
      setDateFilters([
        {
          id: `df_quick_plan_ini_${Date.now()}`,
          field: 'fecha_inicio_planificada',
          desde,
          hasta,
        },
      ]);
    }
  };

  // ---- Estado del popup de iniciativas standard ----
  const [popupFilters, setPopupFilters] = useState<Partial<FilterState> | null>(null);
  const [popupDrilldown, setPopupDrilldown] = useState<EjecutivoDrilldownRequest | null>(null);
  const [stdSearchQuery, setStdSearchQuery] = useState('');
  const [stdFilterVP, setStdFilterVP] = useState<string[]>([]);
  const [stdFilterEtapa, setStdFilterEtapa] = useState<string[]>([]);
  const [stdFilterInst, setStdFilterInst] = useState<string[]>([]);
  const [stdFilterITBP, setStdFilterITBP] = useState<string[]>([]);
  const [stdFilterSox, setStdFilterSox] = useState<string[]>([]);
  const [collapsedPopupEstados, setCollapsedPopupEstados] = useState<Set<string>>(new Set());
  const [stdSortField, setStdSortField] = useState<
    'id' | 'titulo' | 'institucion' | 'vp_solicitante' | 'it_bp' | 'usuario_negocio' | 'etapa_actual' | 'costo_soles' | 'fecha_1' | 'fecha_2'
  >('id');
  const [stdSortDir, setStdSortDir] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    setStdSearchQuery('');
    setStdFilterVP([]);
    setStdFilterEtapa([]);
    setStdFilterInst([]);
    setStdFilterITBP([]);
    setStdFilterSox([]);
    setCollapsedPopupEstados(new Set());
    setStdSortField('id');
    setStdSortDir('desc');
  }, [popupFilters, popupDrilldown]);

  // ---- Estado del popup de iniciativas custom (fechas) ----
  const [popupCustomData, setPopupCustomData] = useState<PopupCustomData | null>(null);
  const [hiddenModalCols, setHiddenModalCols] = useState<Set<string>>(new Set());
  const [showModalColPicker, setShowModalColPicker] = useState(false);

  // ---- Filtros y búsqueda interactiva del Modal de Auditoría ----
  const [modalSearchQuery, setModalSearchQuery] = useState('');
  const [modalFilterAsigMonth, setModalFilterAsigMonth] = useState<string>('all');
  const [modalFilterInicioMonth, setModalFilterInicioMonth] = useState<string>('all');
  const [modalFilterFinMonth, setModalFilterFinMonth] = useState<string>('all');
  const [modalFilterMotivo, setModalFilterMotivo] = useState<string>('all');

  const DEFAULT_MODAL_COLS = [
    { id: 'id', label: 'ID' },
    { id: 'titulo', label: 'Título de la Iniciativa' },
    { id: 'it_bp', label: 'IT BP' },
    { id: 'vp_solicitante', label: 'VP Área Solicitante' },
    { id: 'solicitante', label: 'Solicitante' },
    { id: 'lider_dominio', label: 'Líder de Dominio' },
    { id: 'etapa_actual', label: 'Etapa Pipeline' },
    { id: 'fecha_asignacion', label: 'F. Asignación LD' },
    { id: 'complejidad', label: 'Complejidad' },
    { id: 'fecha_inicio', label: 'F. Inicio' },
    { id: 'fecha_fin', label: 'F. Fin' },
    { id: 'tiempo_estimado', label: 'Tiempo Est.' },
    { id: 'motivo', label: 'Diagnóstico / Motivo' },
    { id: 'desfase', label: 'Desfase vs HOY' },
  ];

  const [modalColOrder, setModalColOrder] = useState<string[]>(() => DEFAULT_MODAL_COLS.map(c => c.id));
  const [draggingColId, setDraggingColId] = useState<string | null>(null);
  const [dragOverColId, setDragOverColId] = useState<string | null>(null);

  const reorderModalCols = (sourceId: string, targetId: string) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    setModalColOrder(prev => {
      const next = [...prev];
      const sourceIdx = next.indexOf(sourceId);
      const targetIdx = next.indexOf(targetId);
      if (sourceIdx === -1 || targetIdx === -1) return prev;
      next.splice(sourceIdx, 1);
      next.splice(targetIdx, 0, sourceId);
      return next;
    });
  };

  const moveModalCol = (id: string, direction: 'up' | 'down') => {
    setModalColOrder(prev => {
      const next = [...prev];
      const idx = next.indexOf(id);
      if (idx === -1) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= next.length) return prev;
      const [removed] = next.splice(idx, 1);
      next.splice(targetIdx, 0, removed);
      return next;
    });
  };

  const resetModalColOrder = () => {
    setModalColOrder(DEFAULT_MODAL_COLS.map(c => c.id));
  };

  const toggleModalCol = (id: string) => {
    setHiddenModalCols(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        if (DEFAULT_MODAL_COLS.length - next.size > 1) {
          next.add(id);
        }
      }
      return next;
    });
  };

  const showAllModalCols = () => {
    setHiddenModalCols(new Set());
  };

  // Helper para extraer fechas de cualquier item del modal
  const getModalItemDates = (item: OutOfDateItem) => {
    const t = item.iniciativa;
    const asig = t.fecha_asignacion || null;
    let inicio: string | null = null;
    let fin: string | null = null;

    if (item.category === 'estimacion') {
      inicio = t.fecha_inicio_estimacion || null;
      fin = t.fecha_fin_estimacion || null;
    } else if (item.category === 'reestimacion') {
      inicio = t.fecha_inicio_reestimacion || null;
      fin = t.fecha_fin_reestimacion || null;
    } else if (item.category === 'planificacion') {
      inicio = t.fecha_inicio_planificada || null;
      fin = t.fecha_fin_planificada || null;
    } else {
      inicio = t.fecha_inicio_planificada || t.fecha_inicio_estimacion || null;
      fin = t.fecha_fin_planificada || t.fecha_fin_estimacion || null;
    }

    return { asig, inicio, fin };
  };

  // Helper para formatear etiqueta de mes
  const fmtMonthLabel = (yyyyMM: string): string => {
    try {
      const [y, m] = yyyyMM.split('-');
      const d = new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1);
      const mName = format(d, 'MMM yyyy', { locale: es });
      return mName.charAt(0).toUpperCase() + mName.slice(1);
    } catch {
      return yyyyMM;
    }
  };

  // Opciones dinámicas de meses y motivos presentes en los datos del modal abierto
  const modalFilterOptions = useMemo(() => {
    if (!popupCustomData) {
      return { asigMonths: [], inicioMonths: [], finMonths: [], hasEmptyAsig: false, hasEmptyIni: false, hasEmptyFin: false, motivos: [] };
    }
    const asigSet = new Set<string>();
    const iniSet = new Set<string>();
    const finSet = new Set<string>();
    const motivoSet = new Set<string>();

    let hasEmptyAsig = false;
    let hasEmptyIni = false;
    let hasEmptyFin = false;

    popupCustomData.items.forEach(it => {
      const { asig, inicio, fin } = getModalItemDates(it);
      if (asig) {
        try { asigSet.add(format(parseISO(asig), 'yyyy-MM')); } catch {}
      } else {
        hasEmptyAsig = true;
      }
      if (inicio) {
        try { iniSet.add(format(parseISO(inicio), 'yyyy-MM')); } catch {}
      } else {
        hasEmptyIni = true;
      }
      if (fin) {
        try { finSet.add(format(parseISO(fin), 'yyyy-MM')); } catch {}
      } else {
        hasEmptyFin = true;
      }
      if (it.reason) motivoSet.add(it.reason);
    });

    return {
      asigMonths: Array.from(asigSet).sort(),
      inicioMonths: Array.from(iniSet).sort(),
      finMonths: Array.from(finSet).sort(),
      hasEmptyAsig,
      hasEmptyIni,
      hasEmptyFin,
      motivos: Array.from(motivoSet),
    };
  }, [popupCustomData]);

  // Filtro de items dentro del modal
  const filteredModalCustomItems = useMemo(() => {
    if (!popupCustomData) return [];
    let items = popupCustomData.items;

    // 1. Buscador global
    if (modalSearchQuery.trim()) {
      const q = modalSearchQuery.toLowerCase().trim();
      items = items.filter(it => {
        const t = it.iniciativa;
        const { asig, inicio, fin } = getModalItemDates(it);
        const asigStr = fmtDateShort(asig);
        const iniStr = fmtDateShort(inicio);
        const finStr = fmtDateShort(fin);
        return (
          String(t.id).includes(q) ||
          (t.titulo || '').toLowerCase().includes(q) ||
          (t.it_bp || '').toLowerCase().includes(q) ||
          (t.vp_solicitante || '').toLowerCase().includes(q) ||
          (t.usuario_negocio || '').toLowerCase().includes(q) ||
          (t.lider_dominio || '').toLowerCase().includes(q) ||
          (t.etapa_actual || '').toLowerCase().includes(q) ||
          (it.reason || '').toLowerCase().includes(q) ||
          asigStr.toLowerCase().includes(q) ||
          iniStr.toLowerCase().includes(q) ||
          finStr.toLowerCase().includes(q)
        );
      });
    }

    // 2. Filtro mes Asignación
    if (modalFilterAsigMonth !== 'all') {
      items = items.filter(it => {
        const { asig } = getModalItemDates(it);
        if (modalFilterAsigMonth === 'empty') return !asig;
        if (!asig) return false;
        try {
          return format(parseISO(asig), 'yyyy-MM') === modalFilterAsigMonth;
        } catch {
          return false;
        }
      });
    }

    // 3. Filtro mes Inicio
    if (modalFilterInicioMonth !== 'all') {
      items = items.filter(it => {
        const { inicio } = getModalItemDates(it);
        if (modalFilterInicioMonth === 'empty') return !inicio;
        if (!inicio) return false;
        try {
          return format(parseISO(inicio), 'yyyy-MM') === modalFilterInicioMonth;
        } catch {
          return false;
        }
      });
    }

    // 4. Filtro mes Fin
    if (modalFilterFinMonth !== 'all') {
      items = items.filter(it => {
        const { fin } = getModalItemDates(it);
        if (modalFilterFinMonth === 'empty') return !fin;
        if (!fin) return false;
        try {
          return format(parseISO(fin), 'yyyy-MM') === modalFilterFinMonth;
        } catch {
          return false;
        }
      });
    }

    // 5. Filtro Motivo
    if (modalFilterMotivo !== 'all') {
      items = items.filter(it => it.reason === modalFilterMotivo);
    }

    return items;
  }, [
    popupCustomData,
    modalSearchQuery,
    modalFilterAsigMonth,
    modalFilterInicioMonth,
    modalFilterFinMonth,
    modalFilterMotivo,
  ]);

  // ---- Estado de ordenamiento del modal popup custom (fechas) ----
  type ModalSortField =
    | 'id'
    | 'titulo'
    | 'it_bp'
    | 'vp_solicitante'
    | 'solicitante'
    | 'lider_dominio'
    | 'etapa_actual'
    | 'fecha_asignacion'
    | 'complejidad'
    | 'fecha_inicio'
    | 'fecha_fin'
    | 'tiempo_estimado'
    | 'motivo'
    | 'desfase';

  const [modalSortField, setModalSortField] = useState<ModalSortField>('desfase');
  const [modalSortDir, setModalSortDir] = useState<'asc' | 'desc'>('desc');

  const toggleModalSort = (field: ModalSortField) => {
    if (modalSortField === field) {
      setModalSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setModalSortField(field);
      setModalSortDir(field === 'desfase' ? 'desc' : 'asc');
    }
  };

  const sortedModalCustomItems = useMemo(() => {
    return [...filteredModalCustomItems].sort((a, b) => {
      const tA = a.iniciativa;
      const tB = b.iniciativa;
      const datesA = getModalItemDates(a);
      const datesB = getModalItemDates(b);

      let cmp = 0;
      switch (modalSortField) {
        case 'id':
          cmp = tA.id - tB.id;
          break;
        case 'titulo':
          cmp = (tA.titulo || '').localeCompare(tB.titulo || '', 'es');
          break;
        case 'it_bp':
          cmp = (tA.it_bp || '').localeCompare(tB.it_bp || '', 'es');
          break;
        case 'vp_solicitante':
          cmp = (tA.vp_solicitante || '').localeCompare(tB.vp_solicitante || '', 'es');
          break;
        case 'solicitante':
          cmp = (tA.usuario_negocio || '').localeCompare(tB.usuario_negocio || '', 'es');
          break;
        case 'lider_dominio':
          cmp = (tA.lider_dominio || '').localeCompare(tB.lider_dominio || '', 'es');
          break;
        case 'etapa_actual':
          cmp = (tA.etapa_actual || '').localeCompare(tB.etapa_actual || '', 'es');
          break;
        case 'fecha_asignacion':
          if (!datesA.asig && !datesB.asig) cmp = 0;
          else if (!datesA.asig) return 1;
          else if (!datesB.asig) return -1;
          else cmp = datesA.asig.localeCompare(datesB.asig);
          break;
        case 'complejidad':
          cmp = (tA.complejidad || '').localeCompare(tB.complejidad || '', 'es');
          break;
        case 'fecha_inicio':
          if (!datesA.inicio && !datesB.inicio) cmp = 0;
          else if (!datesA.inicio) return 1;
          else if (!datesB.inicio) return -1;
          else cmp = datesA.inicio.localeCompare(datesB.inicio);
          break;
        case 'fecha_fin':
          if (!datesA.fin && !datesB.fin) cmp = 0;
          else if (!datesA.fin) return 1;
          else if (!datesB.fin) return -1;
          else cmp = datesA.fin.localeCompare(datesB.fin);
          break;
        case 'tiempo_estimado':
          cmp = (tA.tiempo_estimado ?? tA.duracion_meses ?? 0) - (tB.tiempo_estimado ?? tB.duracion_meses ?? 0);
          break;
        case 'motivo':
          cmp = (a.reason || '').localeCompare(b.reason || '', 'es');
          break;
        case 'desfase':
          cmp = a.delayDays - b.delayDays;
          break;
        default:
          cmp = 0;
      }
      return modalSortDir === 'asc' ? cmp : -cmp;
    });
  }, [filteredModalCustomItems, modalSortField, modalSortDir]);

  // ---- Estado para ver detalle completo de la iniciativa (modal) ----
  const [detailModalIniciativa, setDetailModalIniciativa] = useState<Iniciativa | null>(null);

  // ---- Estado del reporte activo (null = Catálogo inicial de opciones) ----
  type ReportId = 'ejecutivo_vp' | 'fuera_fecha' | 'pendientes_bp' | 'vp' | 'estados' | 'it_bp';
  const [selectedReport, setSelectedReport] = useState<ReportId | null>(null);

  // ---- Motivos únicos de auditoría de fechas ----
  const allMotivosOptions = useMemo(() => {
    const ref = new Date();
    const map = new Map<string, number>();
    iniciativas.forEach(i => {
      const resEst = checkFueraFechaEstimacion(i, ref);
      if (resEst.isOutOfDate && resEst.reason) map.set(resEst.reason, (map.get(resEst.reason) || 0) + 1);

      const resReest = checkFueraFechaReestimacion(i, ref);
      if (resReest.isOutOfDate && resReest.reason) map.set(resReest.reason, (map.get(resReest.reason) || 0) + 1);

      const resPlan = checkFueraFechaPlanificacion(i, ref);
      if (resPlan.isOutOfDate && resPlan.reason) map.set(resPlan.reason, (map.get(resPlan.reason) || 0) + 1);
    });
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([r]) => r);
  }, [iniciativas]);

  const matchesDateFilters = (i: Iniciativa) => {
    if ((selectedReport !== 'vp' && selectedReport !== 'ejecutivo_vp') || dateFilters.length === 0) return true;
    for (const df of dateFilters) {
      if (!df.desde && !df.hasta) continue;
      const rawVal = (i as any)[df.field];
      if (!rawVal) return false;
      const d = String(rawVal).slice(0, 10);
      if (df.desde && d < df.desde) return false;
      if (df.hasta && d > df.hasta) return false;
    }
    return true;
  };

  // ---- Helper para evaluar correspondencia de filtros macro excluyendo un campo específico ----
  const matchesMacroExcept = (
    i: Iniciativa,
    excludeField?: 'institucion' | 'it_bp' | 'vp' | 'direccion' | 'etapa' | 'lider' | 'motivo' | 'spo',
    refDate: Date = new Date()
  ) => {
    if (excludeField !== 'institucion' && macroInstituciones.length && !macroInstituciones.includes(normalize(i.institucion))) return false;
    if (excludeField !== 'spo' && macroSPO.length && !macroSPO.includes(normalize(i.proyecto_spo))) return false;
    if (excludeField !== 'it_bp' && macroITBPs.length && !macroITBPs.includes(normalize(i.it_bp))) return false;
    if (excludeField !== 'vp' && macroVPs.length && !macroVPs.includes(normalize(i.vp_solicitante))) return false;
    if (excludeField !== 'direccion' && macroDirecciones.length && !macroDirecciones.includes(normalize(i.direccion_solicitante))) return false;
    if (excludeField !== 'etapa' && macroEtapas.length && !macroEtapas.includes(i.etapa_actual)) return false;
    if (excludeField !== 'lider' && macroLideres.length && !macroLideres.includes(normalize(i.lider_dominio))) return false;
    if (excludeField !== 'motivo' && macroMotivos.length) {
      const resEst = checkFueraFechaEstimacion(i, refDate);
      const resReest = checkFueraFechaReestimacion(i, refDate);
      const resPlan = checkFueraFechaPlanificacion(i, refDate);
      const reasons = [
        resEst.isOutOfDate ? resEst.reason : null,
        resReest.isOutOfDate ? resReest.reason : null,
        resPlan.isOutOfDate ? resPlan.reason : null,
      ].filter(Boolean) as string[];
      const hasMatch = reasons.some(r => macroMotivos.includes(r));
      if (!hasMatch) return false;
    }
    if (!matchesDateFilters(i)) return false;
    return true;
  };

  // ---- Opciones FACETADAS (solo muestran valores con iniciativas según los demás filtros) ----
  const opts = useMemo(() => {
    const ref = new Date();
    const from = (field: 'institucion' | 'it_bp' | 'vp' | 'direccion' | 'etapa' | 'lider' | 'motivo' | 'spo') =>
      iniciativas.filter(i => matchesMacroExcept(i, field, ref));

    const fromMotivo = from('motivo');
    const motivoMap = new Map<string, number>();
    fromMotivo.forEach(i => {
      const resEst = checkFueraFechaEstimacion(i, ref);
      if (resEst.isOutOfDate && resEst.reason) motivoMap.set(resEst.reason, (motivoMap.get(resEst.reason) || 0) + 1);
      const resReest = checkFueraFechaReestimacion(i, ref);
      if (resReest.isOutOfDate && resReest.reason) motivoMap.set(resReest.reason, (motivoMap.get(resReest.reason) || 0) + 1);
      const resPlan = checkFueraFechaPlanificacion(i, ref);
      if (resPlan.isOutOfDate && resPlan.reason) motivoMap.set(resPlan.reason, (motivoMap.get(resPlan.reason) || 0) + 1);
    });
    const motivosFacetados = Array.from(motivoMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([r]) => r);

    return {
      instituciones: buildMacroOptions(from('institucion'), i => i.institucion),
      itBPs:         buildMacroOptions(from('it_bp'), i => i.it_bp),
      vps:           buildMacroOptions(from('vp'), i => i.vp_solicitante),
      direcciones:   buildMacroOptions(from('direccion'), i => i.direccion_solicitante),
      etapas:        Array.from(new Set(from('etapa').map(i => i.etapa_actual).filter(Boolean))),
      lideres:       buildMacroOptions(from('lider'), i => i.lider_dominio),
      motivos:       motivosFacetados,
    };
  }, [
    iniciativas,
    macroInstituciones,
    macroSPO,
    macroITBPs,
    macroVPs,
    macroDirecciones,
    macroEtapas,
    macroLideres,
    macroMotivos,
    dateFilters,
  ]);

  // VP principal (con mayor volumen de iniciativas registradas)
  const primaryVp = useMemo(() => {
    if (opts.vps.length === 0) return null;
    const counts: Record<string, number> = {};
    iniciativas.forEach(i => {
      const v = i.vp_solicitante ? String(i.vp_solicitante).trim() : null;
      if (v && isMeaningfulValue(v)) counts[v] = (counts[v] || 0) + 1;
    });
    const validVps = opts.vps.filter(v => v !== EMPTY_SENTINEL);
    if (validVps.length === 0) return opts.vps[0] || null;
    return validVps.reduce(
      (prev, curr) => ((counts[curr] || 0) > (counts[prev] || 0) ? curr : prev),
      validVps[0]
    );
  }, [opts.vps, iniciativas]);

  // ---- Label para etapas en el dropdown ----
  const etapaLabel = (v: string) => ETAPAS_MAP.get(v as EtapaPipeline)?.label || ETAPAS_PLANIFICADAS_MAP.get(v as EtapaPipeline)?.label || v;

  // ---- Aplicar filtros macro ----
  const filtered = useMemo(() => {
    const ref = new Date();
    // En el reporte de VP, si macroVPs está vacío, no mostrar todo para evitar abrumar la vista
    if (selectedReport === 'vp' && macroVPs.length === 0) {
      return [];
    }
    return iniciativas.filter(i => {
      if (macroInstituciones.length && !macroInstituciones.includes(normalize(i.institucion))) return false;
      if (macroSPO.length           && !macroSPO.includes(normalize(i.proyecto_spo)))          return false;
      if (macroITBPs.length         && !macroITBPs.includes(normalize(i.it_bp)))               return false;
      if (macroVPs.length           && !macroVPs.includes(normalize(i.vp_solicitante)))         return false;
      if (macroDirecciones.length   && !macroDirecciones.includes(normalize(i.direccion_solicitante))) return false;
      if (macroEtapas.length        && !macroEtapas.includes(i.etapa_actual))                  return false;
      if (macroLideres.length       && !macroLideres.includes(normalize(i.lider_dominio)))      return false;
      if (macroMotivos.length) {
        const resEst = checkFueraFechaEstimacion(i, ref);
        const resReest = checkFueraFechaReestimacion(i, ref);
        const resPlan = checkFueraFechaPlanificacion(i, ref);
        const reasons = [
          resEst.isOutOfDate ? resEst.reason : null,
          resReest.isOutOfDate ? resReest.reason : null,
          resPlan.isOutOfDate ? resPlan.reason : null,
        ].filter(Boolean) as string[];
        const hasMatch = reasons.some(r => macroMotivos.includes(r));
        if (!hasMatch) return false;
      }
      if (!matchesDateFilters(i)) return false;
      return true;
    });
  }, [iniciativas, selectedReport, macroInstituciones, macroSPO, macroITBPs, macroVPs, macroDirecciones, macroEtapas, macroLideres, macroMotivos, dateFilters]);

  // Data filtrada por todos los criterios EXCEPTO etapa (para que el Pipeline Estadístico siempre muestre los totales reales de cada fase)
  const filteredSinEtapas = useMemo(() => {
    const ref = new Date();
    if (selectedReport === 'vp' && macroVPs.length === 0) {
      return [];
    }
    return iniciativas.filter(i => {
      if (macroInstituciones.length && !macroInstituciones.includes(normalize(i.institucion))) return false;
      if (macroSPO.length           && !macroSPO.includes(normalize(i.proyecto_spo)))          return false;
      if (macroITBPs.length         && !macroITBPs.includes(normalize(i.it_bp)))               return false;
      if (macroVPs.length           && !macroVPs.includes(normalize(i.vp_solicitante)))         return false;
      if (macroDirecciones.length   && !macroDirecciones.includes(normalize(i.direccion_solicitante))) return false;
      if (macroLideres.length       && !macroLideres.includes(normalize(i.lider_dominio)))      return false;
      if (macroMotivos.length) {
        const resEst = checkFueraFechaEstimacion(i, ref);
        const resReest = checkFueraFechaReestimacion(i, ref);
        const resPlan = checkFueraFechaPlanificacion(i, ref);
        const reasons = [
          resEst.isOutOfDate ? resEst.reason : null,
          resReest.isOutOfDate ? resReest.reason : null,
          resPlan.isOutOfDate ? resPlan.reason : null,
        ].filter(Boolean) as string[];
        const hasMatch = reasons.some(r => macroMotivos.includes(r));
        if (!hasMatch) return false;
      }
      if (!matchesDateFilters(i)) return false;
      return true;
    });
  }, [iniciativas, selectedReport, macroInstituciones, macroSPO, macroITBPs, macroVPs, macroDirecciones, macroLideres, macroMotivos, dateFilters]);

  // ---- Métricas para las tarjetas del catálogo ----
  const fueraFechaMetrics = useMemo(() => {
    const refDate = new Date();
    let count = 0;
    for (const i of filtered) {
      if (
        checkFueraFechaEstimacion(i, refDate).isOutOfDate ||
        checkFueraFechaReestimacion(i, refDate).isOutOfDate ||
        checkFueraFechaPlanificacion(i, refDate).isOutOfDate
      ) {
        count++;
      }
    }
    return count;
  }, [filtered]);

  const vpsCount = useMemo(() => new Set(filtered.map(i => normalize(i.vp_solicitante)).filter(Boolean)).size, [filtered]);
  const etapasCount = useMemo(() => new Set(filtered.map(i => i.etapa_actual)).size, [filtered]);
  const itbpsCount = useMemo(() => new Set(filtered.map(i => normalize(i.it_bp)).filter(Boolean)).size, [filtered]);

  const pendientesBPMetrics = useMemo(() => {
    let count = 0;
    for (const i of filtered) {
      if (
        (i.etapa_actual === 'por_aprobar_estimacion' && !isAffirmative(i.aprobar_estimacion)) ||
        (i.etapa_actual === 'por_habilitar_presupuesto' && !isAffirmative(i.presupuesto_habilitado)) ||
        (i.etapa_actual === 'aprobar_planificacion' && !isAffirmative(i.planificacion_aprobada))
      ) {
        count++;
      }
    }
    return count;
  }, [filtered]);

  // ---- Catálogo de opciones de reportes ----
  const reportCatalog = useMemo(() => [
    {
      id: 'ejecutivo_vp' as ReportId,
      title: 'Tablero Ejecutivo KPI por VP (CEO y Directorio)',
      subtitle: '6 gráficos estadísticos KPI, inversión, pilares estratégicos y cumplimiento SOX por VP',
      category: 'Dirección Ejecutiva',
      icon: <Award size={24} style={{ color: '#0B4670' }} />,
      iconBg: 'linear-gradient(135deg, #E6F3F7 0%, #E6F3F7 100%)',
      borderColor: '#07698E',
      hoverBorder: '#0B4670',
      badgeBg: '#E6F3F7',
      badgeText: '#0B4670',
      badgeBorder: '#07698E',
      badgeLabel: 'CEO & Directorio',
      metricValue: `${vpsCount} VPs · 6 Gráficos`,
      metricLabel: `${filtered.length} iniciativas en portafolio`,
      metricHighlight: false,
      accentColor: '#0B4670',
      description: 'Reporte gerencial con 6 gráficos estadísticos interactivos para medir KPIs institucionales por VP, inversión, pilares estratégicos, tendencia y riesgo SOX, con pop-ups filtrables y ordenables.',
    },
    ...(mode === 'demanda' ? [{
      id: 'fuera_fecha' as ReportId,
      title: 'Control de Fechas por Líder de Dominio',
      subtitle: 'Estimaciones, Re-estimaciones y Planificaciones fuera de fecha vs HOY',
      category: 'Auditoría de Plazos TI',
      icon: <AlertTriangle size={24} style={{ color: '#FC6246' }} />,
      iconBg: 'linear-gradient(135deg, #FFF1EE 0%, #FFEAE6 100%)',
      borderColor: '#FCA897',
      hoverBorder: '#FC6246',
      badgeBg: '#FFF1EE',
      badgeText: '#FC6246',
      badgeBorder: '#FCA897',
      badgeLabel: 'Auditoría de Fechas',
      metricValue: `${fueraFechaMetrics} iniciativas`,
      metricLabel: 'con desfase a fecha de hoy',
      metricHighlight: fueraFechaMetrics > 0,
      accentColor: '#FC6246',
      description: 'Detecta y audita plazos vencidos en iniciativas por líder de dominio en etapas de Estimación, Re-estimación y Planificación comparadas directamente contra HOY.',
    },
    {
      id: 'pendientes_bp' as ReportId,
      title: 'Control de Pendientes por IT BP',
      subtitle: 'Aprobaciones de estimación, habilitación de presupuesto y aprobación de planificación',
      category: 'Aprobaciones y Gestión BP',
      icon: <UserCheck size={24} style={{ color: '#0B4670' }} />,
      iconBg: 'linear-gradient(135deg, #E8F0F6 0%, #E8F0F6 100%)',
      borderColor: '#C2D4E2',
      hoverBorder: '#0B4670',
      badgeBg: '#E8F0F6',
      badgeText: '#0B4670',
      badgeBorder: '#C2D4E2',
      badgeLabel: 'Pendientes BP TI',
      metricValue: `${pendientesBPMetrics} pendientes`,
      metricLabel: 'esperando acción de IT BPs',
      metricHighlight: pendientesBPMetrics > 0,
      accentColor: '#0B4670',
      description: 'Monitorea las iniciativas que requieren aprobación de estimación, habilitación de presupuesto o aprobación final de planificación por parte de los Business Partners TI.',
    }] : []),
    {
      id: 'vp' as ReportId,
      title: 'Reporte por VP del Área Solicitante',
      subtitle: 'Distribución y volumen por Vicepresidencias y etapas',
      category: 'Estructura Organizacional',
      icon: <Building2 size={24} style={{ color: '#FC6246' }} />,
      iconBg: 'linear-gradient(135deg, #E6F3F7 0%, #E6F3F7 100%)',
      borderColor: '#C2D4E2',
      hoverBorder: '#07698E',
      badgeBg: '#E6F3F7',
      badgeText: '#07698E',
      badgeBorder: '#C2D4E2',
      badgeLabel: 'Vicepresidencias',
      metricValue: `${vpsCount} VPs`,
      metricLabel: 'solicitantes con iniciativas',
      metricHighlight: false,
      accentColor: '#07698E',
      description: 'Visualiza la demanda agrupada por Vicepresidencia, permitiendo explorar iniciativas por estado, líderes responsables y áreas solicitantes.',
    },
    {
      id: 'estados' as ReportId,
      title: 'Reporte por Estado (Etapa Pipeline)',
      subtitle: 'Conteo y porcentaje en cada fase del flujo de demanda',
      category: 'Flujo de Demanda',
      icon: <Layers size={24} style={{ color: '#0B4670' }} />,
      iconBg: 'linear-gradient(135deg, #E8F0F6 0%, #E8F0F6 100%)',
      borderColor: '#C2D4E2',
      hoverBorder: '#0B4670',
      badgeBg: '#E8F0F6',
      badgeText: '#0B4670',
      badgeBorder: '#C2D4E2',
      badgeLabel: 'Pipeline TI',
      metricValue: `${etapasCount} etapas`,
      metricLabel: 'con iniciativas en curso',
      metricHighlight: false,
      accentColor: '#0B4670',
      description: 'Gráfico y tabla analítica con el estado actual de todas las iniciativas, porcentajes de avance y distribución a lo largo del pipeline.',
    },
    {
      id: 'it_bp' as ReportId,
      title: 'Reporte por IT BP (Business Partner)',
      subtitle: 'Carga de trabajo y balance de iniciativas por IT BP',
      category: 'Gestión TI',
      icon: <BarChart2 size={24} style={{ color: '#009994' }} />,
      iconBg: 'linear-gradient(135deg, #E5F8F7 0%, #DCF6F5 100%)',
      borderColor: '#80DDD9',
      hoverBorder: '#009994',
      badgeBg: '#E5F8F7',
      badgeText: '#009994',
      badgeBorder: '#80DDD9',
      badgeLabel: 'Business Partners',
      metricValue: `${itbpsCount} IT BPs`,
      metricLabel: 'con asignaciones activas',
      metricHighlight: false,
      accentColor: '#009994',
      description: 'Analiza la carga de trabajo por IT Business Partner, seguimiento de proyectos SPO y detalle de iniciativas gestionadas.',
    },
  ], [mode, fueraFechaMetrics, pendientesBPMetrics, vpsCount, etapasCount, itbpsCount]);

  // ---- Filtrar iniciativas del popup estándar ----
  const popupIniciativas = useMemo(() => {
    if (!popupFilters) return [];
    return iniciativas.filter(i => {
      if (popupFilters.instituciones?.length && !popupFilters.instituciones.includes(normalize(i.institucion))) return false;
      if (popupFilters.proyecto_spo?.length && !popupFilters.proyecto_spo.includes(normalize(i.proyecto_spo))) return false;
      if (popupFilters.it_bps?.length && !popupFilters.it_bps.includes(normalize(i.it_bp))) return false;
      if (popupFilters.vp_solicitantes?.length && !popupFilters.vp_solicitantes.includes(normalize(i.vp_solicitante))) return false;
      if (popupFilters.etapas?.length && !popupFilters.etapas.includes(i.etapa_actual)) return false;
      if (popupFilters.lideres_dominio?.length && !popupFilters.lideres_dominio.includes(normalize(i.lider_dominio))) return false;
      return true;
    });
  }, [iniciativas, popupFilters]);

  const stdPopupBaseItems = useMemo(() => {
    if (popupDrilldown) return popupDrilldown.items;
    return popupIniciativas;
  }, [popupDrilldown, popupIniciativas]);

  const stdPopupOptions = useMemo(() => {
    const vps = Array.from(new Set<string>(stdPopupBaseItems.map(i => normalize(i.vp_solicitante)))).sort((a, b) => a.localeCompare(b, 'es'));
    const etapas = Array.from(new Set<string>(stdPopupBaseItems.map(i => i.etapa_actual).filter(Boolean)));
    const insts = Array.from(new Set<string>(stdPopupBaseItems.map(i => normalize(i.institucion)))).sort((a, b) => a.localeCompare(b, 'es'));
    const itbps = Array.from(new Set<string>(stdPopupBaseItems.map(i => normalize(i.it_bp)))).sort((a, b) => a.localeCompare(b, 'es'));
    const sox = Array.from(new Set<string>(stdPopupBaseItems.map(i => (i.impacto_sox === 'SI' ? 'SI' : 'NO')))).sort();
    return { vps, etapas, insts, itbps, sox };
  }, [stdPopupBaseItems]);

  const stdPopupFilteredItems = useMemo(() => {
    const q = stdSearchQuery.trim().toLowerCase();
    return stdPopupBaseItems.filter(i => {
      if (stdFilterVP.length > 0 && !stdFilterVP.includes(normalize(i.vp_solicitante))) return false;
      if (stdFilterEtapa.length > 0 && !stdFilterEtapa.includes(i.etapa_actual)) return false;
      if (stdFilterInst.length > 0 && !stdFilterInst.includes(normalize(i.institucion))) return false;
      if (stdFilterITBP.length > 0 && !stdFilterITBP.includes(normalize(i.it_bp))) return false;
      if (stdFilterSox.length > 0) {
        const soxVal = i.impacto_sox === 'SI' ? 'SI' : 'NO';
        if (!stdFilterSox.includes(soxVal)) return false;
      }
      if (q) {
        const idStr = String(i.id).padStart(4, '0');
        const hit =
          idStr.includes(q) ||
          String(i.id).includes(q) ||
          (i.titulo || '').toLowerCase().includes(q) ||
          (i.vp_solicitante || '').toLowerCase().includes(q) ||
          (i.it_bp || '').toLowerCase().includes(q) ||
          (i.usuario_negocio || '').toLowerCase().includes(q) ||
          (i.institucion || '').toLowerCase().includes(q) ||
          (i.lider_dominio || '').toLowerCase().includes(q) ||
          (i.pilar_estrategico || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [stdPopupBaseItems, stdSearchQuery, stdFilterVP, stdFilterEtapa, stdFilterInst, stdFilterITBP, stdFilterSox]);

  const stdPopupSortedItems = useMemo(() => {
    const isPlan = mode === 'planificadas';
    return [...stdPopupFilteredItems].sort((a, b) => {
      let cmp = 0;
      switch (stdSortField) {
        case 'id':
          cmp = a.id - b.id;
          break;
        case 'titulo':
          cmp = (a.titulo || '').localeCompare(b.titulo || '', 'es');
          break;
        case 'institucion':
          cmp = (a.institucion || '').localeCompare(b.institucion || '', 'es');
          break;
        case 'vp_solicitante':
          cmp = (a.vp_solicitante || '').localeCompare(b.vp_solicitante || '', 'es');
          break;
        case 'it_bp':
          cmp = (a.it_bp || '').localeCompare(b.it_bp || '', 'es');
          break;
        case 'usuario_negocio':
          cmp = (a.usuario_negocio || '').localeCompare(b.usuario_negocio || '', 'es');
          break;
        case 'etapa_actual':
          cmp = (a.etapa_actual || '').localeCompare(b.etapa_actual || '', 'es');
          break;
        case 'costo_soles':
          cmp = (a.costo_soles ?? 0) - (b.costo_soles ?? 0);
          break;
        case 'fecha_1': {
          const da = isPlan ? (a.fecha_inicio_planificada || '') : (a.fecha_entrega_requerida || '');
          const db = isPlan ? (b.fecha_inicio_planificada || '') : (b.fecha_entrega_requerida || '');
          cmp = da.localeCompare(db);
          break;
        }
        case 'fecha_2': {
          const da = isPlan ? (a.fecha_fin_planificada || '') : (a.fecha_registro || '');
          const db = isPlan ? (b.fecha_fin_planificada || '') : (b.fecha_registro || '');
          cmp = da.localeCompare(db);
          break;
        }
      }
      return stdSortDir === 'asc' ? cmp : -cmp;
    });
  }, [stdPopupFilteredItems, stdSortField, stdSortDir, mode]);

  const handleStdSort = (field: typeof stdSortField) => {
    if (stdSortField === field) {
      setStdSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setStdSortField(field);
      setStdSortDir(field === 'id' || field === 'costo_soles' ? 'desc' : 'asc');
    }
  };

  const stdPopupGroupedByEstado = useMemo(() => {
    const orderList = (mode === 'planificadas' ? ETAPAS_PLANIFICADAS_CONFIG : ETAPAS_CONFIG).map(e => e.id);
    const map = new Map<string, Iniciativa[]>();
    stdPopupSortedItems.forEach(item => {
      const key = item.etapa_actual || 'sin_estado';
      const arr = map.get(key) || [];
      arr.push(item);
      map.set(key, arr);
    });
    return Array.from(map.entries()).sort((a, b) => {
      const idxA = orderList.indexOf(a[0] as EtapaPipeline);
      const idxB = orderList.indexOf(b[0] as EtapaPipeline);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a[0].localeCompare(b[0], 'es');
    });
  }, [stdPopupSortedItems, mode]);

  const macro: MacroFilters = {
    instituciones:   macroInstituciones,
    proyecto_spo:    macroSPO,
    it_bps:          macroITBPs,
    vp_solicitantes: macroVPs,
    direcciones_solicitantes: macroDirecciones,
    etapas:          macroEtapas,
    lideres_dominio: macroLideres,
  };

  const activeDateFiltersCount = dateFilters.filter(df => df.desde || df.hasta).length;
  const totalActive =
    macroInstituciones.length + macroSPO.length +
    macroITBPs.length + macroVPs.length + macroDirecciones.length +
    macroEtapas.length + macroLideres.length +
    macroMotivos.length +
    ((selectedReport === 'vp' || selectedReport === 'ejecutivo_vp') ? activeDateFiltersCount : 0);

  const clearAll = () => {
    setMacroInstituciones([]);
    setMacroSPO([]);
    setMacroITBPs([]);
    setMacroVPs([]);
    setMacroDirecciones([]);
    setMacroEtapas([]);
    setMacroLideres([]);
    setMacroMotivos([]);
    setDateFilters([]);
  };

  const exportDataset = useMemo(() => {
    if (selectedReport !== 'vp') return filtered;
    return iniciativas.filter(i => {
      if (macroInstituciones.length && !macroInstituciones.includes(normalize(i.institucion))) return false;
      if (macroSPO.length           && !macroSPO.includes(normalize(i.proyecto_spo)))          return false;
      if (macroITBPs.length         && !macroITBPs.includes(normalize(i.it_bp)))               return false;
      if (macroVPs.length           && !macroVPs.includes(normalize(i.vp_solicitante)))         return false;
      if (macroDirecciones.length   && !macroDirecciones.includes(normalize(i.direccion_solicitante))) return false;
      if (macroEtapas.length        && !macroEtapas.includes(i.etapa_actual))                  return false;
      if (macroLideres.length       && !macroLideres.includes(normalize(i.lider_dominio)))      return false;
      return true;
    });
  }, [iniciativas, selectedReport, filtered, macroInstituciones, macroSPO, macroITBPs, macroVPs, macroDirecciones, macroEtapas, macroLideres]);

  const isExportDisabled = selectedReport === 'vp'
    ? macroVPs.length === 0
    : filtered.length === 0;

  const handleExportCurrentReport = () => {
    const filterParts: string[] = [];
    if (macroInstituciones.length) filterParts.push(`Institución: ${macroInstituciones.map(optLabel).join(', ')}`);
    if (macroITBPs.length) filterParts.push(`IT BP: ${macroITBPs.map(optLabel).join(', ')}`);
    if (macroVPs.length) filterParts.push(`VP: ${macroVPs.map(optLabel).join(', ')}`);
    if (macroDirecciones.length) filterParts.push(`Dirección Solicitante: ${macroDirecciones.map(optLabel).join(', ')}`);
    if (macroEtapas.length) filterParts.push(`Estado: ${macroEtapas.join(', ')}`);
    if (macroLideres.length) filterParts.push(`Líder: ${macroLideres.map(optLabel).join(', ')}`);
    if (macroMotivos.length) filterParts.push(`Motivo: ${macroMotivos.join(', ')}`);
    if (macroSPO.length) filterParts.push(`Proyecto SPO: ${macroSPO.map(optLabel).join(', ')}`);
    const filterSummary = filterParts.join(' · ');

    switch (selectedReport) {
      case 'fuera_fecha':
        exportFueraFechaToHTML({
          iniciativas: filtered,
          checkEstimacion: checkFueraFechaEstimacion,
          checkReestimacion: checkFueraFechaReestimacion,
          checkPlanificacion: checkFueraFechaPlanificacion,
          filterSummary,
        });
        break;
      case 'pendientes_bp':
        exportPendientesBPToHTML({
          iniciativas: filtered,
          isAffirmative,
          getMoverEtapaAction,
          filterSummary,
        });
        break;
      case 'estados':
        exportEstadosToHTML({ iniciativas: filtered, filterSummary });
        break;
      case 'it_bp':
        exportITBPToHTML({ iniciativas: filtered, filterSummary });
        break;
      case 'ejecutivo_vp':
        exportEjecutivoVPToHTML({ iniciativas: filtered, filterSummary });
        break;
      case 'vp':
      default:
        exportReportToHTML(
          exportDataset,
          macroVPs,
          macro,
          `Reporte_Demanda_TI_${selectedReport || 'General'}`,
          opts.vps,
          dateFilters
        );
        break;
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

      {/* ================================================================
          BARRA DE NAVEGACIÓN Y SELECCIÓN DE REPORTE (SOLO CON REPORTE ACTIVO)
      ================================================================ */}
      {selectedReport !== null ? (
        <>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              padding: '12px 18px',
              backgroundColor: '#ffffff',
              borderRadius: 14,
              border: '1px solid #DCE6EE',
              boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)',
            }}
          >
            {/* Botón Volver al catálogo */}
            <button
              type="button"
              onClick={() => startTransition(() => setSelectedReport(null))}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 16px',
                borderRadius: 8,
                border: '1px solid #C2D4E2',
                backgroundColor: '#F3F7FA',
                color: '#334155',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
                transition: 'all 0.15s ease',
              }}
              onMouseOver={e => {
                e.currentTarget.style.backgroundColor = '#F3F7FA';
                e.currentTarget.style.borderColor = '#7893A8';
              }}
              onMouseOut={e => {
                e.currentTarget.style.backgroundColor = '#F3F7FA';
                e.currentTarget.style.borderColor = '#C2D4E2';
              }}
            >
              <ArrowLeft size={15} style={{ color: '#7893A8' }} />
              <span>Volver a opciones de reportes</span>
            </button>

            {/* Selector rápido entre reportes */}
            <div
              style={{
                display: 'inline-flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 6,
                background: '#F3F7FA',
                padding: 4,
                borderRadius: 10,
              }}
            >
              {reportCatalog.map(opt => {
                const isSelected = selectedReport === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      if (opt.id === 'vp') {
                        setMacroVPs([]);
                      }
                      startTransition(() => setSelectedReport(opt.id));
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '6px 12px',
                      borderRadius: 7,
                      border: 'none',
                      fontSize: 11,
                      fontWeight: isSelected ? 700 : 500,
                      cursor: 'pointer',
                      backgroundColor: isSelected ? '#ffffff' : 'transparent',
                      color: isSelected ? '#0B4670' : '#7893A8',
                      boxShadow: isSelected ? '0 2px 4px rgba(0,0,0,0.06)' : 'none',
                      transition: 'all 0.15s',
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center' }}>
                      {React.cloneElement(opt.icon as React.ReactElement<{ size?: number }>, { size: 14 })}
                    </span>
                    <span>{opt.badgeLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ================================================================
              PANEL FIJO (STICKY TOP 0) DE FILTROS DEL REPORTE
          ================================================================ */}
          <div
            style={{
              position: 'sticky',
              top: 0,
              zIndex: 45,
              borderRadius: isFilterPanelOpen ? 12 : 10,
              background: '#ffffff',
              boxShadow: '0 6px 22px rgba(0, 0, 0, 0.10)',
              border: '1px solid #C2D4E2',
              overflow: 'visible',
              marginBottom: 12,
            }}
          >
                {/* Cabecera del panel */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '9px 18px',
                    borderBottom: isFilterPanelOpen ? '1px solid #F3F7FA' : 'none',
                    background: 'linear-gradient(to right, #F3F7FA, #ffffff)',
                    borderRadius: isFilterPanelOpen ? '12px 12px 0 0' : '10px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Filter size={14} style={{ color: '#FC6246' }} />
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#0B4670' }}>Filtros del Reporte</span>
                    {totalActive > 0 && (
                      <span style={{
                        background: '#E6F3F7', color: '#0B4670',
                        fontSize: 9, fontWeight: 700, padding: '2px 8px', borderRadius: 20,
                        border: '1px solid #C2D4E2',
                      }}>
                        {totalActive} activo{totalActive !== 1 ? 's' : ''}
                      </span>
                    )}

                    {/* Botón Plegar / Desplegar panel de filtros */}
                    <button
                      type="button"
                      onClick={() => setIsFilterPanelOpen(prev => !prev)}
                      title={isFilterPanelOpen ? 'Plegar filtros para ganar espacio vertical' : 'Desplegar filtros'}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        padding: '2px 8px',
                        borderRadius: 6,
                        border: '1px solid #C2D4E2',
                        background: '#F3F7FA',
                        fontSize: 10,
                        fontWeight: 600,
                        color: '#3B5B75',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                      onMouseOver={e => (e.currentTarget.style.backgroundColor = '#F3F7FA')}
                      onMouseOut={e => (e.currentTarget.style.backgroundColor = '#F3F7FA')}
                    >
                      <span>{isFilterPanelOpen ? 'Plegar' : 'Desplegar'}</span>
                      <ChevronDown
                        size={11}
                        style={{
                          transform: isFilterPanelOpen ? 'rotate(180deg)' : 'none',
                          transition: 'transform 0.15s ease',
                        }}
                      />
                    </button>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    {/* Resumen de iniciativas */}
                    <span style={{ fontSize: 11, color: '#7893A8' }}>
                      <strong style={{ color: '#0B4670' }}>{filtered.length}</strong>
                      <span style={{ opacity: 0.8 }}> / {iniciativas.length}</span>
                      <span style={{ marginLeft: 4 }}>iniciativas</span>
                    </span>

                    {/* BOTÓN ÚNICO DE EXPORTACIÓN HTML */}
                    <button
                      type="button"
                      onClick={handleExportCurrentReport}
                      disabled={isExportDisabled}
                      title={
                        isExportDisabled
                          ? selectedReport === 'vp'
                            ? 'Selecciona al menos una vicepresidencia para exportar'
                            : 'No hay iniciativas filtradas para exportar'
                          : 'Exportar resultado filtrado actual en un archivo HTML independiente'
                      }
                      style={{
                        fontSize: 11,
                        color: isExportDisabled ? '#7893A8' : '#ffffff',
                        fontWeight: 700,
                        background: isExportDisabled ? '#F3F7FA' : '#07698E',
                        border: isExportDisabled ? '1px solid #C2D4E2' : 'none',
                        borderRadius: 7,
                        padding: '5px 12px',
                        cursor: isExportDisabled ? 'not-allowed' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        boxShadow: isExportDisabled ? 'none' : '0 1px 3px rgba(2, 132, 199, 0.3)',
                        transition: 'all 0.15s ease',
                      }}
                      onMouseOver={e => {
                        if (!isExportDisabled) e.currentTarget.style.backgroundColor = '#0B4670';
                      }}
                      onMouseOut={e => {
                        if (!isExportDisabled) e.currentTarget.style.backgroundColor = '#07698E';
                      }}
                    >
                      <Download size={13} />
                      <span>Exportar en HTML</span>
                    </button>

                    {totalActive > 0 && (
                      <button
                        onClick={clearAll}
                        style={{
                          fontSize: 10, color: '#FC6246', fontWeight: 700,
                          background: '#fff1f2',
                          border: '1px solid #FCA897',
                          borderRadius: 7, padding: '4px 10px', cursor: 'pointer',
                          display: 'flex', alignItems: 'center', gap: 4, transition: 'all 0.15s',
                        }}
                        onMouseOver={e => (e.currentTarget.style.backgroundColor = '#FFEAE6')}
                        onMouseOut={e => (e.currentTarget.style.backgroundColor = '#fff1f2')}
                      >
                        <X size={10} /> Limpiar filtros
                      </button>
                    )}
                  </div>
                </div>

            {/* Grid de filtros (plegable) */}
            {isFilterPanelOpen && (
              <>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))',
                    gap: '10px 14px',
                    padding: '12px 18px 14px',
                  }}
                >
                {/* Institución */}
                <MacroMultiSelect
                  label="Institución"
                  options={opts.instituciones}
                  selected={macroInstituciones}
                  onChange={setMacroInstituciones}
                  icon={<Building2 size={10} />}
                />

                {/* IT BP */}
                <MacroMultiSelect
                  label="IT BP"
                  options={opts.itBPs}
                  selected={macroITBPs}
                  onChange={setMacroITBPs}
                  icon={<UserCog size={10} />}
                />

                {/* VP Solicitante */}
                <MacroMultiSelect
                  label="VP Solicitante"
                  options={opts.vps}
                  selected={macroVPs}
                  onChange={setMacroVPs}
                  icon={<UserCheck size={10} />}
                  placeholder={selectedReport === 'vp' ? 'Selecciona VP...' : 'Todos'}
                  isOpen={isVpDropdownOpen}
                  onOpenChange={setIsVpDropdownOpen}
                />

                {/* Dirección del Área Solicitante (Col AB) */}
                <MacroMultiSelect
                  label="Dirección Solicitante"
                  options={opts.direcciones}
                  selected={macroDirecciones}
                  onChange={setMacroDirecciones}
                  icon={<Building2 size={10} />}
                />

                {/* Estado (Etapa) */}
                <MacroMultiSelect
                  label="Estado"
                  options={opts.etapas}
                  selected={macroEtapas}
                  onChange={setMacroEtapas}
                  labelFn={etapaLabel}
                  icon={<GitBranch size={10} />}
                />

                {/* Líder de Dominio */}
                <MacroMultiSelect
                  label="Líder de Dominio"
                  options={opts.lideres}
                  selected={macroLideres}
                  onChange={setMacroLideres}
                  icon={<Users size={10} />}
                />

                {/* Motivo / Diagnóstico */}
                {selectedReport === 'fuera_fecha' && (
                  <MacroMultiSelect
                    label="Motivo / Diagnóstico"
                    options={opts.motivos}
                    selected={macroMotivos}
                    onChange={setMacroMotivos}
                    icon={<AlertTriangle size={10} />}
                    isMotivoSelect={true}
                  />
                )}

                {/* Proyecto SPO */}
                <SpoToggle selected={macroSPO} onChange={setMacroSPO} />
              </div>

              {/* Filtros de Fecha para el Reporte de VPs y Ejecutivo VP */}
              {(selectedReport === 'vp' || selectedReport === 'ejecutivo_vp') && (
                <div
                  style={{
                    borderTop: '1px solid #F3F7FA',
                    padding: '12px 18px 14px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                    background: '#fcfdff',
                    borderRadius: '0 0 12px 12px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Calendar size={14} style={{ color: '#FC6246' }} />
                      <span style={{ fontSize: 12, fontWeight: 700, color: '#0B4670' }}>
                        Filtros de Fecha
                      </span>
                      {activeDateFiltersCount > 0 && (
                        <span style={{
                          fontSize: 10.5,
                          fontWeight: 700,
                          color: '#FC6246',
                          background: '#e0f2fe',
                          padding: '1px 8px',
                          borderRadius: 10,
                          border: '1px solid #C2D4E2',
                        }}>
                          {activeDateFiltersCount} activo{activeDateFiltersCount === 1 ? '' : 's'}
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <button
                        type="button"
                        onClick={handleAddDateFilter}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '5px 12px',
                          fontSize: 11.5,
                          fontWeight: 600,
                          color: '#FC6246',
                          background: '#F3F7FA',
                          border: '1px solid #C2D4E2',
                          borderRadius: 7,
                          cursor: 'pointer',
                          transition: 'all 0.15s',
                        }}
                        onMouseOver={e => e.currentTarget.style.background = '#e0f2fe'}
                        onMouseOut={e => e.currentTarget.style.background = '#F3F7FA'}
                      >
                        <Plus size={13} />
                        <span>Agregar filtro de fecha</span>
                      </button>
                      {dateFilters.length > 0 && (
                        <button
                          type="button"
                          onClick={handleClearDateFilters}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            padding: '5px 10px',
                            fontSize: 11.5,
                            fontWeight: 500,
                            color: '#7893A8',
                            background: 'transparent',
                            border: 'none',
                            borderRadius: 6,
                            cursor: 'pointer',
                          }}
                          onMouseOver={e => e.currentTarget.style.color = '#FC6246'}
                          onMouseOut={e => e.currentTarget.style.color = '#7893A8'}
                        >
                          <X size={12} />
                          <span>Limpiar fechas</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Barra de Filtros Rápidos */}
                  {(() => {
                    const todayRef = new Date();
                    const currentStartOfMonth = toIsoDateString(new Date(todayRef.getFullYear(), todayRef.getMonth(), 1));
                    const currentEndOfMonth = toIsoDateString(new Date(todayRef.getFullYear(), todayRef.getMonth() + 1, 0));
                    const currentRegNDesde = toIsoDateString(new Date(todayRef.getFullYear(), todayRef.getMonth() - quickRegMonths, todayRef.getDate()));
                    const currentRegNHasta = toIsoDateString(todayRef);

                    const isQuickRegNActive =
                      dateFilters.length === 1 &&
                      dateFilters[0].field === 'fecha_registro' &&
                      dateFilters[0].desde === currentRegNDesde &&
                      dateFilters[0].hasta === currentRegNHasta;

                    const isQuickYear2026Active =
                      dateFilters.length === 1 &&
                      dateFilters[0].field === 'fecha_registro' &&
                      dateFilters[0].desde === '2026-01-01' &&
                      dateFilters[0].hasta === '2026-12-31';

                    const isQuickPlanFinMonthActive =
                      dateFilters.length === 1 &&
                      dateFilters[0].field === 'fecha_fin_planificada' &&
                      dateFilters[0].desde === currentStartOfMonth &&
                      dateFilters[0].hasta === currentEndOfMonth;

                    const isQuickEstFinMonthActive =
                      dateFilters.length === 1 &&
                      dateFilters[0].field === 'fecha_fin_estimacion' &&
                      dateFilters[0].desde === currentStartOfMonth &&
                      dateFilters[0].hasta === currentEndOfMonth;

                    const isQuickPlanIniMonthActive =
                      dateFilters.length === 1 &&
                      dateFilters[0].field === 'fecha_inicio_planificada' &&
                      dateFilters[0].desde === currentStartOfMonth &&
                      dateFilters[0].hasta === currentEndOfMonth;

                    return (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 8,
                          padding: '8px 12px',
                          backgroundColor: '#F3F7FA',
                          border: '1px solid #DCE6EE',
                          borderRadius: 8,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#334155', fontSize: 11, fontWeight: 700 }}>
                          <Zap size={13} style={{ color: '#f59e0b' }} />
                          <span>Filtros Rápidos:</span>
                        </div>

                        {/* Control 1: Registradas últimos N meses (1 a 6) */}
                        <div
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            padding: '3px 8px',
                            borderRadius: 6,
                            background: isQuickRegNActive ? '#e0f2fe' : '#ffffff',
                            border: isQuickRegNActive ? '1.5px solid #07698E' : '1px solid #C2D4E2',
                            boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          <span style={{ fontSize: 11, fontWeight: 600, color: isQuickRegNActive ? '#0B4670' : '#3B5B75' }}>
                            📥 Registradas últimos
                          </span>
                          <select
                            value={quickRegMonths}
                            onChange={e => {
                              const val = Number(e.target.value);
                              setQuickRegMonths(val);
                              handleApplyQuickRegMonths(val);
                            }}
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              color: '#0B4670',
                              padding: '2px 6px',
                              borderRadius: 4,
                              border: '1px solid #7893A8',
                              background: '#ffffff',
                              cursor: 'pointer',
                              outline: 'none',
                            }}
                          >
                            {[1, 2, 3, 4, 5, 6].map(m => (
                              <option key={m} value={m}>{m} {m === 1 ? 'mes' : 'meses'}</option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => handleApplyQuickRegMonths(quickRegMonths)}
                            style={{
                              background: isQuickRegNActive ? '#07698E' : '#F3F7FA',
                              color: isQuickRegNActive ? '#ffffff' : '#334155',
                              border: '1px solid',
                              borderColor: isQuickRegNActive ? '#07698E' : '#C2D4E2',
                              borderRadius: 4,
                              padding: '2px 8px',
                              fontSize: 10.5,
                              fontWeight: 700,
                              cursor: 'pointer',
                              transition: 'all 0.15s ease',
                            }}
                          >
                            {isQuickRegNActive ? '✓ Activo' : 'Aplicar'}
                          </button>
                        </div>

                        {/* Botón 2: Solicitado en 2026 */}
                        <button
                          type="button"
                          onClick={() => handleApplyQuickYear(2026)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            padding: '4px 10px',
                            fontSize: 11,
                            fontWeight: isQuickYear2026Active ? 700 : 600,
                            color: isQuickYear2026Active ? '#07698E' : '#334155',
                            background: isQuickYear2026Active ? '#e0f2fe' : '#ffffff',
                            border: isQuickYear2026Active ? '1.5px solid #07698E' : '1px solid #C2D4E2',
                            borderRadius: 6,
                            cursor: 'pointer',
                            boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          <span>📅</span>
                          <span>{isQuickYear2026Active ? '✓ Solicitado todo 2026' : 'Todo lo solicitado 2026'}</span>
                        </button>

                        {/* Botón 3: Terminan este mes (Planificadas) */}
                        <button
                          type="button"
                          onClick={handleApplyQuickPlanFinMonth}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            padding: '4px 10px',
                            fontSize: 11,
                            fontWeight: isQuickPlanFinMonthActive ? 700 : 600,
                            color: isQuickPlanFinMonthActive ? '#15803d' : '#334155',
                            background: isQuickPlanFinMonthActive ? '#dcfce7' : '#ffffff',
                            border: isQuickPlanFinMonthActive ? '1.5px solid #00B8B2' : '1px solid #C2D4E2',
                            borderRadius: 6,
                            cursor: 'pointer',
                            boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          <span>🎯</span>
                          <span>{isQuickPlanFinMonthActive ? '✓ Terminan este mes (Planificación)' : 'Terminan este mes (Planificación)'}</span>
                        </button>

                        {/* Botón 4: Vencen este mes (Estimación) */}
                        <button
                          type="button"
                          onClick={handleApplyQuickEstFinMonth}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            padding: '4px 10px',
                            fontSize: 11,
                            fontWeight: isQuickEstFinMonthActive ? 700 : 600,
                            color: isQuickEstFinMonthActive ? '#b45309' : '#334155',
                            background: isQuickEstFinMonthActive ? '#fef3c7' : '#ffffff',
                            border: isQuickEstFinMonthActive ? '1.5px solid #f59e0b' : '1px solid #C2D4E2',
                            borderRadius: 6,
                            cursor: 'pointer',
                            boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          <span>⏱️</span>
                          <span>{isQuickEstFinMonthActive ? '✓ Terminan este mes (Estimación)' : 'Terminan este mes (Estimación)'}</span>
                        </button>

                        {/* Botón 5: Inician este mes (Planificadas) */}
                        <button
                          type="button"
                          onClick={handleApplyQuickPlanIniMonth}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            padding: '4px 10px',
                            fontSize: 11,
                            fontWeight: isQuickPlanIniMonthActive ? 700 : 600,
                            color: isQuickPlanIniMonthActive ? '#07698E' : '#334155',
                            background: isQuickPlanIniMonthActive ? '#e0f2fe' : '#ffffff',
                            border: isQuickPlanIniMonthActive ? '1.5px solid #07698E' : '1px solid #C2D4E2',
                            borderRadius: 6,
                            cursor: 'pointer',
                            boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          <span>🚀</span>
                          <span>{isQuickPlanIniMonthActive ? '✓ Inician este mes (Planificación)' : 'Inician este mes (Planificación)'}</span>
                        </button>
                      </div>
                    );
                  })()}

                  {dateFilters.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {dateFilters.map((df, idx) => (
                        <div
                          key={df.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                            padding: '8px 12px',
                            background: '#ffffff',
                            border: '1px solid #DCE6EE',
                            borderRadius: 8,
                            flexWrap: 'wrap',
                            boxShadow: '0 1px 2px rgba(0,0,0,0.02)',
                          }}
                        >
                          <span style={{ fontSize: 10.5, fontWeight: 700, color: '#7893A8', minWidth: 20 }}>
                            #{idx + 1}
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: '1 1 220px', minWidth: 200 }}>
                            <span style={{ fontSize: 11, fontWeight: 600, color: '#3B5B75' }}>Campo:</span>
                            <select
                              value={df.field}
                              onChange={e => handleUpdateDateFilter(df.id, { field: e.target.value })}
                              style={{
                                width: '100%',
                                fontSize: 11.5,
                                fontWeight: 600,
                                color: '#0B4670',
                                padding: '4px 8px',
                                background: '#ffffff',
                                border: '1px solid #C2D4E2',
                                borderRadius: 6,
                                outline: 'none',
                                cursor: 'pointer',
                              }}
                            >
                              {DATE_FILTER_FIELDS.map(f => (
                                <option key={f.key} value={f.key}>{f.label}</option>
                              ))}
                            </select>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontSize: 11, fontWeight: 600, color: '#3B5B75' }}>Desde:</span>
                            <input
                              type="date"
                              value={df.desde}
                              onChange={e => handleUpdateDateFilter(df.id, { desde: e.target.value })}
                              style={{
                                fontSize: 11.5,
                                color: '#0B4670',
                                padding: '4px 8px',
                                background: '#ffffff',
                                border: '1px solid #C2D4E2',
                                borderRadius: 6,
                                outline: 'none',
                              }}
                            />
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontSize: 11, fontWeight: 600, color: '#3B5B75' }}>Hasta:</span>
                            <input
                              type="date"
                              value={df.hasta}
                              onChange={e => handleUpdateDateFilter(df.id, { hasta: e.target.value })}
                              style={{
                                fontSize: 11.5,
                                color: '#0B4670',
                                padding: '4px 8px',
                                background: '#ffffff',
                                border: '1px solid #C2D4E2',
                                borderRadius: 6,
                                outline: 'none',
                              }}
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveDateFilter(df.id)}
                            title="Eliminar este filtro de fecha"
                            style={{
                              marginLeft: 'auto',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              width: 26,
                              height: 26,
                              color: '#7893A8',
                              background: 'transparent',
                              border: 'none',
                              borderRadius: 4,
                              cursor: 'pointer',
                              transition: 'all 0.15s',
                            }}
                            onMouseOver={e => {
                              e.currentTarget.style.color = '#FC6246';
                              e.currentTarget.style.background = '#FFEAE6';
                            }}
                            onMouseOut={e => {
                              e.currentTarget.style.color = '#7893A8';
                              e.currentTarget.style.background = 'transparent';
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ fontSize: 11, color: '#7893A8', fontStyle: 'italic' }}>
                      No hay filtros de fecha aplicados. Haz clic en "Agregar filtro de fecha" para filtrar por inicio/fin planificado, fecha de registro, pase a producción, etc.
                    </div>
                  )}
                </div>
              )}
            </>
          )}
          </div>
        </>
      ) : (
        /* ================================================================
            CATÁLOGO INICIAL DE OPCIONES DE REPORTES
        ================================================================ */
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 800, color: '#0B4670', margin: 0 }}>
                Catálogo de Reportes y Analítica
              </h3>
              <p style={{ fontSize: 12, color: '#7893A8', margin: '4px 0 0 0' }}>
                Selecciona una de las opciones a continuación para abrir el reporte completo e interactivo con gráficos, tablas y auditorías.
              </p>
            </div>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#FC6246', background: '#E6F3F7', border: '1px solid #C2D4E2', padding: '4px 10px', borderRadius: 20 }}>
              {reportCatalog.length} reportes disponibles
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: 16,
            }}
          >
            {reportCatalog.map(opt => (
              <div
                key={opt.id}
                onClick={() => {
                  if (opt.id === 'vp') {
                    setMacroVPs([]);
                  }
                  startTransition(() => setSelectedReport(opt.id));
                }}
                style={{
                  backgroundColor: '#ffffff',
                  border: `1px solid ${opt.borderColor}`,
                  borderRadius: 16,
                  padding: '20px 22px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 16,
                  cursor: 'pointer',
                  boxShadow: '0 4px 12px rgba(0, 0, 0, 0.03)',
                  transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                  position: 'relative',
                  overflow: 'hidden',
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.transform = 'translateY(-3px)';
                  e.currentTarget.style.boxShadow = '0 12px 24px -4px rgba(0, 0, 0, 0.08)';
                  e.currentTarget.style.borderColor = opt.hoverBorder;
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.transform = 'translateY(0)';
                  e.currentTarget.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.03)';
                  e.currentTarget.style.borderColor = opt.borderColor;
                }}
              >
                <div>
                  {/* Top Category & Icon */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                    <div
                      style={{
                        width: 46,
                        height: 46,
                        borderRadius: 12,
                        background: opt.iconBg,
                        border: `1px solid ${opt.borderColor}`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {opt.icon}
                    </div>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: '3px 10px',
                        borderRadius: 20,
                        backgroundColor: opt.badgeBg,
                        color: opt.badgeText,
                        border: `1px solid ${opt.badgeBorder}`,
                      }}
                    >
                      {opt.badgeLabel}
                    </span>
                  </div>

                  {/* Title & Subtitle */}
                  <h4 style={{ fontSize: 15, fontWeight: 800, color: '#0B4670', margin: '0 0 6px 0' }}>
                    {opt.title}
                  </h4>
                  <p style={{ fontSize: 12, color: '#7893A8', margin: 0, lineHeight: 1.45 }}>
                    {opt.description}
                  </p>
                </div>

                {/* Bottom Metric & Action Button */}
                <div
                  style={{
                    paddingTop: 14,
                    borderTop: '1px solid #F3F7FA',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 16, fontWeight: 800, color: opt.accentColor }}>
                      {opt.metricValue}
                    </div>
                    <div style={{ fontSize: 10, color: '#7893A8', fontWeight: 600 }}>
                      {opt.metricLabel}
                    </div>
                  </div>

                  <button
                    type="button"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 11,
                      fontWeight: 700,
                      color: '#ffffff',
                      backgroundColor: opt.accentColor,
                      border: 'none',
                      borderRadius: 8,
                      padding: '7px 14px',
                      cursor: 'pointer',
                      boxShadow: '0 2px 6px rgba(0,0,0,0.1)',
                      transition: 'opacity 0.15s',
                    }}
                    onMouseOver={e => (e.currentTarget.style.opacity = '0.9')}
                    onMouseOut={e => (e.currentTarget.style.opacity = '1')}
                  >
                    Abrir Reporte →
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ================================================================
          RENDERIZADO CONDICIONAL DEL REPORTE SELECCIONADO
      ================================================================ */}

      {/* REPORTE EJECUTIVO KPI POR VP (CEO Y DIRECTORIO) */}
      {selectedReport === 'ejecutivo_vp' && (
        <ReporteEjecutivoVP
          iniciativas={filtered}
          mode={mode}
          onOpenDrilldown={setPopupDrilldown}
          onOpenDetailModal={setDetailModalIniciativa}
        />
      )}

      {/* REPORTE 1: CONTROL DE FECHAS POR LÍDER DE DOMINIO */}
      {selectedReport === 'fuera_fecha' && mode === 'demanda' && (
        <ReportCard
          title="Líderes de Dominio Fuera de Fechas (Planificación, Estimación y Re-estimación)"
          icon={<AlertTriangle size={18} style={{ color: '#FC6246' }} />}
          badge={
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: 20,
                background: '#FFF1EE',
                color: '#FC6246',
                border: '1px solid #FCA897',
              }}
            >
              Auditoría de Fechas
            </span>
          }
        >
          <ReporteLideresFueraFecha
            iniciativas={filtered}
            onOpenCustomPopup={setPopupCustomData}
          />
        </ReportCard>
      )}

      {/* REPORTE: CONTROL DE PENDIENTES POR IT BP */}
      {selectedReport === 'pendientes_bp' && mode === 'demanda' && (
        <ReportCard
          title="Control de Pendientes por IT BP (Aprobaciones y Habilitación de Presupuesto)"
          icon={<UserCheck size={18} style={{ color: '#0B4670' }} />}
          badge={
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: 20,
                background: '#E8F0F6',
                color: '#0B4670',
                border: '1px solid #C2D4E2',
              }}
            >
              Aprobaciones Pendientes
            </span>
          }
        >
          <ReportePendientesBP
            iniciativas={filtered}
            onNavigate={setPopupFilters}
            macro={macro}
            onOpenDetailModal={setDetailModalIniciativa}
          />
        </ReportCard>
      )}

      {/* REPORTE 2: POR VP DEL ÁREA SOLICITANTE */}
      {selectedReport === 'vp' && (
        <ReportCard title="Reporte por VP del Área Solicitante" icon={<Users size={18} />}>
          <ReporteVP
            iniciativas={filtered}
            iniciativasTotalVP={filteredSinEtapas}
            onNavigate={setPopupFilters}
            macro={macro}
            onOpenDetailModal={setDetailModalIniciativa}
            selectedEtapas={macroEtapas}
            onSelectEtapas={setMacroEtapas}
            onOpenVPSelector={() => {
              setIsFilterPanelOpen(true);
              setIsVpDropdownOpen(true);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        </ReportCard>
      )}

      {/* REPORTE 3: POR ESTADO (ETAPA DEL PIPELINE) */}
      {selectedReport === 'estados' && (
        <ReportCard title="Reporte por Estado (Etapa del Pipeline)" icon={<Layers size={18} />}>
          <ReporteEstados iniciativas={filtered} onNavigate={setPopupFilters} macro={macro} />
        </ReportCard>
      )}

      {/* REPORTE 4: POR IT BP */}
      {selectedReport === 'it_bp' && (
        <ReportCard title="Reporte por IT BP" icon={<BarChart2 size={18} />}>
          <ReporteITBP iniciativas={filtered} onNavigate={setPopupFilters} macro={macro} />
        </ReportCard>
      )}

      {/* ================================================================
          MODAL POPUP: DETALLE DE INICIATIVAS FUERA DE FECHAS (CUSTOM)
      ================================================================ */}
      {popupCustomData && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.45)',
            backdropFilter: 'blur(8px)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={() => setPopupCustomData(null)}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 16,
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.15), 0 10px 10px -5px rgba(0, 0, 0, 0.05)',
              width: '96vw',
              maxWidth: 1650,
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              border: '1px solid #DCE6EE',
            }}
            onClick={e => e.stopPropagation()}
          >
            {/* Header */}
            <div
              style={{
                padding: '16px 24px',
                borderBottom: '1px solid #F3F7FA',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'linear-gradient(to right, #F3F7FA, #ffffff)',
                flexWrap: 'wrap',
                gap: 12,
                flexShrink: 0,
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <AlertTriangle size={18} style={{ color: '#FC6246' }} />
                  <h3 style={{ fontSize: 16, fontWeight: 700, color: '#0B4670', margin: 0 }}>
                    {popupCustomData.title}
                  </h3>
                </div>
                <p style={{ fontSize: 12, color: '#7893A8', margin: '4px 0 0 0' }}>
                  {popupCustomData.subtitle} ({sortedModalCustomItems.length === popupCustomData.items.length ? `${popupCustomData.items.length} iniciativas` : `mostrando ${sortedModalCustomItems.length} de ${popupCustomData.items.length} iniciativas`})
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {/* Search box */}
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <Search size={12} style={{ position: 'absolute', left: 8, color: '#7893A8', pointerEvents: 'none' }} />
                  <input
                    type="text"
                    placeholder="Buscar en resultados..."
                    value={modalSearchQuery}
                    onChange={e => setModalSearchQuery(e.target.value)}
                    style={{
                      padding: '5px 24px 5px 26px',
                      fontSize: 11,
                      borderRadius: 6,
                      border: '1px solid #C2D4E2',
                      outline: 'none',
                      width: 160,
                      color: '#0B4670',
                      background: '#fff',
                    }}
                  />
                  {modalSearchQuery && (
                    <button
                      onClick={() => setModalSearchQuery('')}
                      style={{
                        position: 'absolute',
                        right: 6,
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        padding: 0,
                        color: '#7893A8',
                        display: 'flex',
                        alignItems: 'center',
                      }}
                      title="Limpiar búsqueda"
                    >
                      <X size={11} />
                    </button>
                  )}
                </div>

                {/* Reset filters button */}
                {(Boolean(modalSearchQuery.trim()) || modalFilterAsigMonth !== 'all' || modalFilterInicioMonth !== 'all' || modalFilterFinMonth !== 'all' || modalFilterMotivo !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setModalSearchQuery('');
                      setModalFilterAsigMonth('all');
                      setModalFilterInicioMonth('all');
                      setModalFilterFinMonth('all');
                      setModalFilterMotivo('all');
                    }}
                    style={{
                      fontSize: 10,
                      color: '#FC6246',
                      fontWeight: 700,
                      background: '#FFF1EE',
                      border: '1px solid #FCA897',
                      borderRadius: 6,
                      padding: '4px 8px',
                      cursor: 'pointer',
                    }}
                    title="Restablecer todos los filtros del modal"
                  >
                    Limpiar filtros
                  </button>
                )}

                {/* Sort selector toolbar */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#F3F7FA', padding: '3px 8px', borderRadius: 8, border: '1px solid #DCE6EE' }}>
                  <span style={{ fontSize: 11, color: '#7893A8', fontWeight: 600 }}>Ordenar por:</span>
                  <select
                    value={modalSortField}
                    onChange={e => setModalSortField(e.target.value as ModalSortField)}
                    style={{
                      fontSize: 11,
                      padding: '3px 8px',
                      borderRadius: 6,
                      border: '1px solid #C2D4E2',
                      background: '#fff',
                      color: '#0B4670',
                      cursor: 'pointer',
                    }}
                  >
                    <option value="desfase">Desfase (días)</option>
                    <option value="id">ID</option>
                    <option value="titulo">Título de la Iniciativa</option>
                    <option value="it_bp">IT BP</option>
                    <option value="vp_solicitante">VP Área Solicitante</option>
                    <option value="solicitante">Solicitante</option>
                    <option value="lider_dominio">Líder de Dominio</option>
                    <option value="etapa_actual">Etapa Pipeline</option>
                    <option value="fecha_asignacion">F. Asignación LD</option>
                    <option value="complejidad">Complejidad</option>
                    <option value="fecha_inicio">Fecha de Inicio</option>
                    <option value="fecha_fin">Fecha de Fin</option>
                    <option value="tiempo_estimado">Tiempo Estimado</option>
                    <option value="motivo">Diagnóstico / Motivo</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setModalSortDir(d => (d === 'asc' ? 'desc' : 'asc'))}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3,
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '3px 8px',
                      borderRadius: 6,
                      border: '1px solid #C2D4E2',
                      background: '#fff',
                      color: '#FC6246',
                      cursor: 'pointer',
                    }}
                    title={modalSortDir === 'asc' ? 'Orden Ascendente (clic para cambiar a Descendente)' : 'Orden Descendente (clic para cambiar a Ascendente)'}
                  >
                    {modalSortDir === 'asc' ? '↑ Asc' : '↓ Desc'}
                  </button>
                </div>

                {/* Columnas selector */}
                <div style={{ position: 'relative' }}>
                  <button
                    type="button"
                    onClick={() => setShowModalColPicker(prev => !prev)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 11,
                      fontWeight: 600,
                      color: hiddenModalCols.size > 0 ? '#07698E' : '#3B5B75',
                      background: hiddenModalCols.size > 0 ? '#E6F3F7' : '#fff',
                      border: hiddenModalCols.size > 0 ? '1px solid #C2D4E2' : '1px solid #C2D4E2',
                      borderRadius: 6,
                      padding: '4px 10px',
                      cursor: 'pointer',
                      boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
                    }}
                    title="Ocultar / Mostrar y reordenar columnas del modal"
                  >
                    <Columns3 size={13} style={{ color: hiddenModalCols.size > 0 ? '#07698E' : '#7893A8' }} />
                    <span>Columnas ({DEFAULT_MODAL_COLS.length - hiddenModalCols.size}/{DEFAULT_MODAL_COLS.length})</span>
                    <ChevronDown size={11} />
                  </button>

                  {showModalColPicker && (
                    <>
                      <div
                        style={{ position: 'fixed', inset: 0, zIndex: 10000 }}
                        onClick={() => setShowModalColPicker(false)}
                      />
                      <div
                        style={{
                          position: 'absolute',
                          right: 0,
                          marginTop: 4,
                          width: 260,
                          background: '#fff',
                          border: '1px solid #DCE6EE',
                          borderRadius: 10,
                          boxShadow: '0 10px 25px -5px rgba(0,0,0,0.15), 0 8px 10px -6px rgba(0,0,0,0.1)',
                          zIndex: 10001,
                          padding: 10,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 6, marginBottom: 6, borderBottom: '1px solid #F3F7FA' }}>
                          <span style={{ fontSize: 11, fontWeight: 700, color: '#0B4670' }}>Columnas & Orden</span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <button
                              type="button"
                              onClick={resetModalColOrder}
                              style={{ fontSize: 10, color: '#7893A8', fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}
                              title="Restablecer orden predeterminado"
                            >
                              Restablecer
                            </button>
                            {hiddenModalCols.size > 0 && (
                              <button
                                type="button"
                                onClick={showAllModalCols}
                                style={{ fontSize: 10, color: '#FC6246', fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}
                              >
                                Ver todas
                              </button>
                            )}
                          </div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, maxHeight: 250, overflowY: 'auto' }}>
                          {modalColOrder.map((colId, idx) => {
                            const col = DEFAULT_MODAL_COLS.find(c => c.id === colId);
                            if (!col) return null;
                            const isVis = !hiddenModalCols.has(col.id);
                            return (
                              <div
                                key={col.id}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  padding: '4px 6px',
                                  borderRadius: 6,
                                  fontSize: 11,
                                  background: isVis ? '#ffffff' : '#F3F7FA',
                                  border: '1px solid #F3F7FA',
                                }}
                              >
                                <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', flex: 1, minWidth: 0 }}>
                                  <input
                                    type="checkbox"
                                    checked={isVis}
                                    onChange={() => toggleModalCol(col.id)}
                                    style={{ cursor: 'pointer', accentColor: '#07698E' }}
                                  />
                                  <span style={{ color: isVis ? '#0B4670' : '#7893A8', textDecoration: isVis ? 'none' : 'line-through', fontWeight: isVis ? 500 : 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    {col.label}
                                  </span>
                                </label>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => moveModalCol(col.id, 'up')}
                                    style={{
                                      border: '1px solid #DCE6EE',
                                      background: idx === 0 ? '#F3F7FA' : '#ffffff',
                                      borderRadius: 4,
                                      cursor: idx === 0 ? 'not-allowed' : 'pointer',
                                      opacity: idx === 0 ? 0.3 : 0.85,
                                      padding: '1px 5px',
                                      fontSize: 9,
                                      color: '#3B5B75',
                                    }}
                                    title="Mover columna a la izquierda"
                                  >
                                    ▲
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === modalColOrder.length - 1}
                                    onClick={() => moveModalCol(col.id, 'down')}
                                    style={{
                                      border: '1px solid #DCE6EE',
                                      background: idx === modalColOrder.length - 1 ? '#F3F7FA' : '#ffffff',
                                      borderRadius: 4,
                                      cursor: idx === modalColOrder.length - 1 ? 'not-allowed' : 'pointer',
                                      opacity: idx === modalColOrder.length - 1 ? 0.3 : 0.85,
                                      padding: '1px 5px',
                                      fontSize: 9,
                                      color: '#3B5B75',
                                    }}
                                    title="Mover columna a la derecha"
                                  >
                                    ▼
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        <div style={{ paddingTop: 6, marginTop: 6, borderTop: '1px solid #F3F7FA', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10, color: '#7893A8' }}>
                          <span>Tip: También puedes arrastrar encabezados</span>
                          <button
                            type="button"
                            onClick={() => setShowModalColPicker(false)}
                            style={{ fontSize: 10, background: '#F3F7FA', border: 'none', borderRadius: 4, padding: '2px 8px', cursor: 'pointer', color: '#3B5B75', fontWeight: 600 }}
                          >
                            Cerrar
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                <button
                  onClick={() => setPopupCustomData(null)}
                  style={{
                    background: '#F3F7FA',
                    border: 'none',
                    borderRadius: '50%',
                    width: 32,
                    height: 32,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    color: '#7893A8',
                    transition: 'background-color 0.15s',
                  }}
                  onMouseOver={e => (e.currentTarget.style.backgroundColor = '#DCE6EE')}
                  onMouseOut={e => (e.currentTarget.style.backgroundColor = '#F3F7FA')}
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Content List */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 16 }}>
              {sortedModalCustomItems.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 20px', color: '#7893A8' }}>
                  No se encontraron iniciativas con los filtros aplicados en esta selección.
                </div>
              ) : (() => {
                const getReasonGroupMeta = (it: OutOfDateItem): {
                  key: string;
                  category: OutOfDateCategory;
                  title: string;
                  color: string;
                  bg: string;
                  border: string;
                } => {
                  const r = it.reason || '';
                  if (it.category === 'estimacion') {
                    if (r.includes('vencida')) {
                      return {
                        key: 'est-vencida',
                        category: 'estimacion',
                        title: 'Por Estimar — Fecha Fin de Estimación vencida respecto a hoy',
                        color: '#991b1b',
                        bg: '#FFF1EE',
                        border: '#FCA897',
                      };
                    }
                    if (r.includes('Fuera de SLA')) {
                      return {
                        key: 'est-fuera-sla',
                        category: 'estimacion',
                        title: 'Por Estimar — Fuera de SLA (> 5 días de asignado al LD, sin fecha fin)',
                        color: '#9a3412',
                        bg: '#FFF1EE',
                        border: '#fed7aa',
                      };
                    }
                    if (r.includes('En plazo SLA')) {
                      return {
                        key: 'est-en-sla',
                        category: 'estimacion',
                        title: 'Por Estimar — En plazo SLA (≤ 5 días desde asignación al LD)',
                        color: '#065f46',
                        bg: '#E5F8F7',
                        border: '#80DDD9',
                      };
                    }
                    return {
                      key: `est-${r}`,
                      category: 'estimacion',
                      title: r || 'Por Estimar — Pendiente',
                      color: '#92400e',
                      bg: '#fffbeb',
                      border: '#fde68a',
                    };
                  }
                  if (it.category === 'reestimacion') {
                    if (r.includes('vencida')) {
                      return {
                        key: 'reest-vencida',
                        category: 'reestimacion',
                        title: 'Por Reestimar — Fecha Fin de Re-estimación vencida respecto a hoy',
                        color: '#991b1b',
                        bg: '#FFF1EE',
                        border: '#FCA897',
                      };
                    }
                    return {
                      key: `reest-${r}`,
                      category: 'reestimacion',
                      title: r || 'Por Reestimar — Sin fecha fin programada',
                      color: '#9a3412',
                      bg: '#ffedd5',
                      border: '#fdba74',
                    };
                  }
                  if (it.category === 'planificacion') {
                    return {
                      key: `plan-${r}`,
                      category: 'planificacion',
                      title: r || 'Por Planificar — Sin fechas de planificación',
                      color: '#065f46',
                      bg: '#E5F8F7',
                      border: '#80DDD9',
                    };
                  }
                  return {
                    key: `otro-${r}`,
                    category: 'otro',
                    title: r || 'Otros Pendientes',
                    color: '#334155',
                    bg: '#F3F7FA',
                    border: '#C2D4E2',
                  };
                };

                const groupMap = new Map<
                  string,
                  {
                    key: string;
                    category: OutOfDateCategory;
                    title: string;
                    color: string;
                    bg: string;
                    border: string;
                    items: OutOfDateItem[];
                  }
                >();

                for (const it of sortedModalCustomItems) {
                  const meta = getReasonGroupMeta(it);
                  const existing = groupMap.get(meta.key);
                  if (existing) {
                    existing.items.push(it);
                  } else {
                    groupMap.set(meta.key, { ...meta, items: [it] });
                  }
                }

                const reasonGroups = Array.from(groupMap.values());

                return reasonGroups.map(grp => (
                  <div key={grp.key} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div
                      style={{
                        padding: '7px 12px',
                        borderRadius: 8,
                        backgroundColor: grp.bg,
                        border: `1px solid ${grp.border}`,
                        color: grp.color,
                        fontSize: 12,
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <AlertTriangle size={14} />
                      <span>{grp.title} ({grp.items.length} {grp.items.length === 1 ? 'iniciativa' : 'iniciativas'})</span>
                    </div>
                    <div style={{ overflowX: 'auto', border: '1px solid #DCE6EE', borderRadius: 8 }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10.5 }}>
                        <thead>
                          <tr style={{ textAlign: 'left', color: '#3B5B75', background: '#F3F7FA', borderBottom: '2px solid #DCE6EE' }}>
                            <th style={{ padding: '6px 4px', width: 28, textAlign: 'center', verticalAlign: 'middle', borderRight: '1px solid #DCE6EE' }} title="Ver detalle">
                              <Eye size={12} style={{ color: '#7893A8', margin: '0 auto' }} />
                            </th>
                            {modalColOrder.map(colId => {
                              if (hiddenModalCols.has(colId)) return null;
                              if (grp.category === 'planificacion' && (colId === 'complejidad' || colId === 'tiempo_estimado' || colId === 'desfase')) return null;
                          const isDragging = draggingColId === colId;
                          const isDragOver = dragOverColId === colId;

                          const baseThStyle: React.CSSProperties = {
                            padding: '5px 5px',
                            whiteSpace: 'nowrap',
                            userSelect: 'none',
                            verticalAlign: 'top',
                            fontSize: 10,
                            fontWeight: 600,
                            color: '#3B5B75',
                            backgroundColor: isDragOver ? '#E6F3F7' : isDragging ? '#F3F7FA' : '#F3F7FA',
                            borderRight: isDragOver ? '2px solid #07698E' : '1px solid #DCE6EE',
                            cursor: 'grab',
                            transition: 'background-color 0.15s',
                            opacity: isDragging ? 0.4 : 1,
                          };

                          const dragHandlers = {
                            draggable: true,
                            onDragStart: (e: React.DragEvent) => {
                              e.dataTransfer.setData('text/plain', colId);
                              e.dataTransfer.effectAllowed = 'move';
                              setDraggingColId(colId);
                            },
                            onDragOver: (e: React.DragEvent) => {
                              e.preventDefault();
                              e.dataTransfer.dropEffect = 'move';
                              if (dragOverColId !== colId) setDragOverColId(colId);
                            },
                            onDragLeave: () => {
                              if (dragOverColId === colId) setDragOverColId(null);
                            },
                            onDrop: (e: React.DragEvent) => {
                              e.preventDefault();
                              const srcId = e.dataTransfer.getData('text/plain') || draggingColId;
                              if (srcId && srcId !== colId) {
                                reorderModalCols(srcId, colId);
                              }
                              setDraggingColId(null);
                              setDragOverColId(null);
                            },
                            onDragEnd: () => {
                              setDraggingColId(null);
                              setDragOverColId(null);
                            },
                          };

                          const dragHandle = (
                            <span style={{ display: 'inline-flex', alignItems: 'center', opacity: 0.35, cursor: 'grab', marginRight: 2 }} title="Arrastrar para mover columna">
                              <GripVertical size={11} />
                            </span>
                          );

                          switch (colId) {
                            case 'id':
                              return (
                                <th key="id" {...dragHandlers} style={{ ...baseThStyle, width: 46, textAlign: 'center' }} title="Arrastra para mover / Clic para ordenar">
                                  <div onClick={() => toggleModalSort('id')} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 2, cursor: 'pointer', color: modalSortField === 'id' ? '#07698E' : '#3B5B75' }}>
                                    {dragHandle}
                                    <span>ID</span>
                                    {modalSortField === 'id' ? (
                                      modalSortDir === 'asc' ? <ChevronUp size={11} style={{ color: '#FC6246' }} /> : <ChevronDown size={11} style={{ color: '#FC6246' }} />
                                    ) : (
                                      <ChevronRight size={10} style={{ opacity: 0.3, transform: 'rotate(90deg)' }} />
                                    )}
                                  </div>
                                </th>
                              );
                            case 'titulo':
                              return (
                                <th key="titulo" {...dragHandlers} style={{ ...baseThStyle, minWidth: 150, maxWidth: 230, textAlign: 'left' }} title="Arrastra para mover / Clic para ordenar">
                                  <div onClick={() => toggleModalSort('titulo')} style={{ display: 'inline-flex', alignItems: 'center', gap: 2, cursor: 'pointer', color: modalSortField === 'titulo' ? '#07698E' : '#3B5B75' }}>
                                    {dragHandle}
                                    <span>Título de la Iniciativa</span>
                                    {modalSortField === 'titulo' ? (
                                      modalSortDir === 'asc' ? <ChevronUp size={11} style={{ color: '#FC6246' }} /> : <ChevronDown size={11} style={{ color: '#FC6246' }} />
                                    ) : (
                                      <ChevronRight size={10} style={{ opacity: 0.3, transform: 'rotate(90deg)' }} />
                                    )}
                                  </div>
                                </th>
                              );
                            case 'it_bp':
                              return (
                                <th key="it_bp" {...dragHandlers} style={{ ...baseThStyle, minWidth: 72, maxWidth: 95, textAlign: 'left' }} title="Arrastra para mover / Clic para ordenar">
                                  <div onClick={() => toggleModalSort('it_bp')} style={{ display: 'inline-flex', alignItems: 'center', gap: 2, cursor: 'pointer', color: modalSortField === 'it_bp' ? '#07698E' : '#3B5B75' }}>
                                    {dragHandle}
                                    <span>IT BP</span>
                                    {modalSortField === 'it_bp' ? (
                                      modalSortDir === 'asc' ? <ChevronUp size={11} style={{ color: '#FC6246' }} /> : <ChevronDown size={11} style={{ color: '#FC6246' }} />
                                    ) : (
                                      <ChevronRight size={10} style={{ opacity: 0.3, transform: 'rotate(90deg)' }} />
                                    )}
                                  </div>
                                </th>
                              );
                            case 'vp_solicitante':
                              return (
                                <th key="vp_solicitante" {...dragHandlers} style={{ ...baseThStyle, minWidth: 95, maxWidth: 135, textAlign: 'left' }} title="Arrastra para mover / Clic para ordenar">
                                  <div onClick={() => toggleModalSort('vp_solicitante')} style={{ display: 'inline-flex', alignItems: 'center', gap: 2, cursor: 'pointer', color: modalSortField === 'vp_solicitante' ? '#07698E' : '#3B5B75' }}>
                                    {dragHandle}
                                    <span>VP Solicitante</span>
                                    {modalSortField === 'vp_solicitante' ? (
                                      modalSortDir === 'asc' ? <ChevronUp size={11} style={{ color: '#FC6246' }} /> : <ChevronDown size={11} style={{ color: '#FC6246' }} />
                                    ) : (
                                      <ChevronRight size={10} style={{ opacity: 0.3, transform: 'rotate(90deg)' }} />
                                    )}
                                  </div>
                                </th>
                              );
                            case 'solicitante':
                              return (
                                <th key="solicitante" {...dragHandlers} style={{ ...baseThStyle, minWidth: 75, maxWidth: 105, textAlign: 'left' }} title="Arrastra para mover / Clic para ordenar">
                                  <div onClick={() => toggleModalSort('solicitante')} style={{ display: 'inline-flex', alignItems: 'center', gap: 2, cursor: 'pointer', color: modalSortField === 'solicitante' ? '#07698E' : '#3B5B75' }}>
                                    {dragHandle}
                                    <span>Solicitante</span>
                                    {modalSortField === 'solicitante' ? (
                                      modalSortDir === 'asc' ? <ChevronUp size={11} style={{ color: '#FC6246' }} /> : <ChevronDown size={11} style={{ color: '#FC6246' }} />
                                    ) : (
                                      <ChevronRight size={10} style={{ opacity: 0.3, transform: 'rotate(90deg)' }} />
                                    )}
                                  </div>
                                </th>
                              );
                            case 'lider_dominio':
                              return (
                                <th key="lider_dominio" {...dragHandlers} style={{ ...baseThStyle, minWidth: 75, maxWidth: 100, textAlign: 'left' }} title="Arrastra para mover / Clic para ordenar">
                                  <div onClick={() => toggleModalSort('lider_dominio')} style={{ display: 'inline-flex', alignItems: 'center', gap: 2, cursor: 'pointer', color: modalSortField === 'lider_dominio' ? '#07698E' : '#3B5B75' }}>
                                    {dragHandle}
                                    <span>Líder Dominio</span>
                                    {modalSortField === 'lider_dominio' ? (
                                      modalSortDir === 'asc' ? <ChevronUp size={11} style={{ color: '#FC6246' }} /> : <ChevronDown size={11} style={{ color: '#FC6246' }} />
                                    ) : (
                                      <ChevronRight size={10} style={{ opacity: 0.3, transform: 'rotate(90deg)' }} />
                                    )}
                                  </div>
                                </th>
                              );
                            case 'etapa_actual':
                              return (
                                <th key="etapa_actual" {...dragHandlers} style={{ ...baseThStyle, minWidth: 72, textAlign: 'center' }} title="Arrastra para mover / Clic para ordenar">
                                  <div onClick={() => toggleModalSort('etapa_actual')} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 2, cursor: 'pointer', color: modalSortField === 'etapa_actual' ? '#07698E' : '#3B5B75' }}>
                                    {dragHandle}
                                    <span>Etapa</span>
                                    {modalSortField === 'etapa_actual' ? (
                                      modalSortDir === 'asc' ? <ChevronUp size={11} style={{ color: '#FC6246' }} /> : <ChevronDown size={11} style={{ color: '#FC6246' }} />
                                    ) : (
                                      <ChevronRight size={10} style={{ opacity: 0.3, transform: 'rotate(90deg)' }} />
                                    )}
                                  </div>
                                </th>
                              );
                            case 'fecha_asignacion':
                              return (
                                <th key="fecha_asignacion" {...dragHandlers} style={{ ...baseThStyle, minWidth: 74, textAlign: 'center' }} title="Arrastra para mover / Clic para ordenar">
                                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                                    <div onClick={() => toggleModalSort('fecha_asignacion')} style={{ display: 'inline-flex', alignItems: 'center', gap: 2, cursor: 'pointer', color: modalSortField === 'fecha_asignacion' ? '#07698E' : '#3B5B75' }}>
                                      {dragHandle}
                                      <span>F. Asig. LD</span>
                                      {modalSortField === 'fecha_asignacion' ? (
                                        modalSortDir === 'asc' ? <ChevronUp size={11} style={{ color: '#FC6246' }} /> : <ChevronDown size={11} style={{ color: '#FC6246' }} />
                                      ) : (
                                        <ChevronRight size={10} style={{ opacity: 0.3, transform: 'rotate(90deg)' }} />
                                      )}
                                    </div>
                                    {modalFilterOptions.asigMonths.length > 0 && (
                                      <select
                                        value={modalFilterAsigMonth}
                                        onChange={e => setModalFilterAsigMonth(e.target.value)}
                                        onClick={e => e.stopPropagation()}
                                        style={{
                                          fontSize: 9,
                                          padding: '1px 2px',
                                          borderRadius: 4,
                                          border: modalFilterAsigMonth !== 'all' ? '1px solid #FC6246' : '1px solid #C2D4E2',
                                          background: modalFilterAsigMonth !== 'all' ? '#E6F3F7' : '#fff',
                                          color: modalFilterAsigMonth !== 'all' ? '#0B4670' : '#7893A8',
                                          fontWeight: modalFilterAsigMonth !== 'all' ? 700 : 400,
                                          cursor: 'pointer',
                                          maxWidth: 72,
                                        }}
                                      >
                                        <option value="all">Mes: Todos</option>
                                        {modalFilterOptions.hasEmptyAsig && <option value="empty">(Sin fecha)</option>}
                                        {modalFilterOptions.asigMonths.map(m => (
                                          <option key={m} value={m}>{fmtMonthLabel(m)}</option>
                                        ))}
                                      </select>
                                    )}
                                  </div>
                                </th>
                              );
                            case 'fecha_inicio':
                              return (
                                <th key="fecha_inicio" {...dragHandlers} style={{ ...baseThStyle, minWidth: 74, textAlign: 'center' }} title="Arrastra para mover / Clic para ordenar">
                                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                                    <div onClick={() => toggleModalSort('fecha_inicio')} style={{ display: 'inline-flex', alignItems: 'center', gap: 2, cursor: 'pointer', color: modalSortField === 'fecha_inicio' ? '#07698E' : '#3B5B75' }}>
                                      {dragHandle}
                                      <span>
                                        {grp.category === 'estimacion'
                                          ? 'F. Ini. Est.'
                                          : grp.category === 'reestimacion'
                                          ? 'F. Ini. Reest.'
                                          : grp.category === 'planificacion'
                                          ? 'F. Ini. Plan.'
                                          : 'F. Inicio'}
                                      </span>
                                      {modalSortField === 'fecha_inicio' ? (
                                        modalSortDir === 'asc' ? <ChevronUp size={11} style={{ color: '#FC6246' }} /> : <ChevronDown size={11} style={{ color: '#FC6246' }} />
                                      ) : (
                                        <ChevronRight size={10} style={{ opacity: 0.3, transform: 'rotate(90deg)' }} />
                                      )}
                                    </div>
                                    {modalFilterOptions.inicioMonths.length > 0 && (
                                      <select
                                        value={modalFilterInicioMonth}
                                        onChange={e => setModalFilterInicioMonth(e.target.value)}
                                        onClick={e => e.stopPropagation()}
                                        style={{
                                          fontSize: 9,
                                          padding: '1px 2px',
                                          borderRadius: 4,
                                          border: modalFilterInicioMonth !== 'all' ? '1px solid #FC6246' : '1px solid #C2D4E2',
                                          background: modalFilterInicioMonth !== 'all' ? '#E6F3F7' : '#fff',
                                          color: modalFilterInicioMonth !== 'all' ? '#0B4670' : '#7893A8',
                                          fontWeight: modalFilterInicioMonth !== 'all' ? 700 : 400,
                                          cursor: 'pointer',
                                          maxWidth: 72,
                                        }}
                                      >
                                        <option value="all">Mes: Todos</option>
                                        {modalFilterOptions.hasEmptyIni && <option value="empty">(Sin fecha)</option>}
                                        {modalFilterOptions.inicioMonths.map(m => (
                                          <option key={m} value={m}>{fmtMonthLabel(m)}</option>
                                        ))}
                                      </select>
                                    )}
                                  </div>
                                </th>
                              );
                            case 'fecha_fin':
                              return (
                                <th key="fecha_fin" {...dragHandlers} style={{ ...baseThStyle, minWidth: 74, textAlign: 'center' }} title="Arrastra para mover / Clic para ordenar">
                                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                                    <div onClick={() => toggleModalSort('fecha_fin')} style={{ display: 'inline-flex', alignItems: 'center', gap: 2, cursor: 'pointer', color: modalSortField === 'fecha_fin' ? '#07698E' : '#3B5B75' }}>
                                      {dragHandle}
                                      <span>
                                        {grp.category === 'estimacion'
                                          ? 'F. Fin Est.'
                                          : grp.category === 'reestimacion'
                                          ? 'F. Fin Reest.'
                                          : grp.category === 'planificacion'
                                          ? 'F. Fin Plan.'
                                          : 'F. Fin'}
                                      </span>
                                      {modalSortField === 'fecha_fin' ? (
                                        modalSortDir === 'asc' ? <ChevronUp size={11} style={{ color: '#FC6246' }} /> : <ChevronDown size={11} style={{ color: '#FC6246' }} />
                                      ) : (
                                        <ChevronRight size={10} style={{ opacity: 0.3, transform: 'rotate(90deg)' }} />
                                      )}
                                    </div>
                                    {modalFilterOptions.finMonths.length > 0 && (
                                      <select
                                        value={modalFilterFinMonth}
                                        onChange={e => setModalFilterFinMonth(e.target.value)}
                                        onClick={e => e.stopPropagation()}
                                        style={{
                                          fontSize: 9,
                                          padding: '1px 2px',
                                          borderRadius: 4,
                                          border: modalFilterFinMonth !== 'all' ? '1px solid #FC6246' : '1px solid #C2D4E2',
                                          background: modalFilterFinMonth !== 'all' ? '#E6F3F7' : '#fff',
                                          color: modalFilterFinMonth !== 'all' ? '#0B4670' : '#7893A8',
                                          fontWeight: modalFilterFinMonth !== 'all' ? 700 : 400,
                                          cursor: 'pointer',
                                          maxWidth: 72,
                                        }}
                                      >
                                        <option value="all">Mes: Todos</option>
                                        {modalFilterOptions.hasEmptyFin && <option value="empty">(Sin fecha)</option>}
                                        {modalFilterOptions.finMonths.map(m => (
                                          <option key={m} value={m}>{fmtMonthLabel(m)}</option>
                                        ))}
                                      </select>
                                    )}
                                  </div>
                                </th>
                              );
                            case 'complejidad':
                              return (
                                <th key="complejidad" {...dragHandlers} style={{ ...baseThStyle, minWidth: 68, textAlign: 'center' }} title="Arrastra para mover / Clic para ordenar">
                                  <div onClick={() => toggleModalSort('complejidad')} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 2, cursor: 'pointer', color: modalSortField === 'complejidad' ? '#07698E' : '#3B5B75' }}>
                                    {dragHandle}
                                    <span>Complejidad</span>
                                    {modalSortField === 'complejidad' ? (
                                      modalSortDir === 'asc' ? <ChevronUp size={11} style={{ color: '#FC6246' }} /> : <ChevronDown size={11} style={{ color: '#FC6246' }} />
                                    ) : (
                                      <ChevronRight size={10} style={{ opacity: 0.3, transform: 'rotate(90deg)' }} />
                                    )}
                                  </div>
                                </th>
                              );
                            case 'tiempo_estimado':
                              return (
                                <th key="tiempo_estimado" {...dragHandlers} style={{ ...baseThStyle, minWidth: 68, textAlign: 'center' }} title="Arrastra para mover / Clic para ordenar">
                                  <div onClick={() => toggleModalSort('tiempo_estimado')} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 2, cursor: 'pointer', color: modalSortField === 'tiempo_estimado' ? '#07698E' : '#3B5B75' }}>
                                    {dragHandle}
                                    <span>Tiempo Est.</span>
                                    {modalSortField === 'tiempo_estimado' ? (
                                      modalSortDir === 'asc' ? <ChevronUp size={11} style={{ color: '#FC6246' }} /> : <ChevronDown size={11} style={{ color: '#FC6246' }} />
                                    ) : (
                                      <ChevronRight size={10} style={{ opacity: 0.3, transform: 'rotate(90deg)' }} />
                                    )}
                                  </div>
                                </th>
                              );
                            case 'motivo':
                              return (
                                <th key="motivo" {...dragHandlers} style={{ ...baseThStyle, minWidth: 130, maxWidth: 175, textAlign: 'left' }} title="Arrastra para mover / Clic para ordenar">
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                    <div onClick={() => toggleModalSort('motivo')} style={{ display: 'inline-flex', alignItems: 'center', gap: 2, cursor: 'pointer', color: modalSortField === 'motivo' ? '#07698E' : '#3B5B75' }}>
                                      {dragHandle}
                                      <span>Diagnóstico / Motivo</span>
                                      {modalSortField === 'motivo' ? (
                                        modalSortDir === 'asc' ? <ChevronUp size={11} style={{ color: '#FC6246' }} /> : <ChevronDown size={11} style={{ color: '#FC6246' }} />
                                      ) : (
                                        <ChevronRight size={10} style={{ opacity: 0.3, transform: 'rotate(90deg)' }} />
                                      )}
                                    </div>
                                    {modalFilterOptions.motivos.length > 1 && (
                                      <select
                                        value={modalFilterMotivo}
                                        onChange={e => setModalFilterMotivo(e.target.value)}
                                        onClick={e => e.stopPropagation()}
                                        style={{
                                          fontSize: 9,
                                          padding: '1px 2px',
                                          borderRadius: 4,
                                          border: modalFilterMotivo !== 'all' ? '1px solid #FC6246' : '1px solid #C2D4E2',
                                          background: modalFilterMotivo !== 'all' ? '#E6F3F7' : '#fff',
                                          color: modalFilterMotivo !== 'all' ? '#0B4670' : '#7893A8',
                                          fontWeight: modalFilterMotivo !== 'all' ? 700 : 400,
                                          cursor: 'pointer',
                                          maxWidth: 115,
                                        }}
                                      >
                                        <option value="all">Motivo: Todos</option>
                                        {modalFilterOptions.motivos.map(mot => (
                                          <option key={mot} value={mot}>{mot.slice(0, 30)}...</option>
                                        ))}
                                      </select>
                                    )}
                                  </div>
                                </th>
                              );
                            case 'desfase':
                              return (
                                <th key="desfase" {...dragHandlers} style={{ ...baseThStyle, minWidth: 62, textAlign: 'center' }} title="Arrastra para mover / Clic para ordenar">
                                  <div onClick={() => toggleModalSort('desfase')} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 2, cursor: 'pointer', color: modalSortField === 'desfase' ? '#07698E' : '#3B5B75' }}>
                                    {dragHandle}
                                    <span>Desfase</span>
                                    {modalSortField === 'desfase' ? (
                                      modalSortDir === 'asc' ? <ChevronUp size={11} style={{ color: '#FC6246' }} /> : <ChevronDown size={11} style={{ color: '#FC6246' }} />
                                    ) : (
                                      <ChevronRight size={10} style={{ opacity: 0.3, transform: 'rotate(90deg)' }} />
                                    )}
                                  </div>
                                </th>
                              );
                            default:
                              return null;
                          }
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {grp.items.map((item, idx) => {
                        const t = item.iniciativa;
                        const idStr = String(t.id).padStart(4, '0');
                        const cfg = ETAPAS_MAP.get(t.etapa_actual);
                        const { asig, inicio, fin } = getModalItemDates(item);
                        const isSLA = item.reason.includes('En plazo SLA');

                        const cellBaseStyle: React.CSSProperties = {
                          padding: '5px 5px',
                          fontSize: 10.5,
                          verticalAlign: 'middle',
                          borderRight: '1px solid #F3F7FA',
                        };

                        return (
                          <tr
                            key={`${t.id}-${item.category}-${idx}`}
                            style={{
                              borderBottom: '1px solid #F3F7FA',
                              backgroundColor: idx % 2 === 0 ? '#ffffff' : '#F3F7FA',
                              transition: 'background-color 0.15s',
                            }}
                            onMouseOver={e => (e.currentTarget.style.backgroundColor = '#F3F7FA')}
                            onMouseOut={e => (e.currentTarget.style.backgroundColor = idx % 2 === 0 ? '#ffffff' : '#F3F7FA')}
                          >
                            <td style={{ padding: '6px', textAlign: 'center', verticalAlign: 'middle', borderRight: '1px solid #F3F7FA' }}>
                              <button
                                type="button"
                                onClick={() => setDetailModalIniciativa(t)}
                                style={{
                                  background: '#E6F3F7',
                                  border: '1px solid #C2D4E2',
                                  borderRadius: 6,
                                  width: 26,
                                  height: 26,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  cursor: 'pointer',
                                  color: '#FC6246',
                                  transition: 'all 0.15s',
                                }}
                                onMouseOver={e => {
                                  e.currentTarget.style.backgroundColor = '#E6F3F7';
                                  e.currentTarget.style.borderColor = '#07698E';
                                }}
                                onMouseOut={e => {
                                  e.currentTarget.style.backgroundColor = '#E6F3F7';
                                  e.currentTarget.style.borderColor = '#C2D4E2';
                                }}
                                title="Abrir detalle completo de la iniciativa"
                              >
                                <Eye size={13} />
                              </button>
                            </td>

                            {modalColOrder.map(colId => {
                              if (hiddenModalCols.has(colId)) return null;
                              if (grp.category === 'planificacion' && (colId === 'complejidad' || colId === 'tiempo_estimado' || colId === 'desfase')) return null;
                              switch (colId) {
                                case 'id':
                                  return (
                                    <td key="id" style={{ ...cellBaseStyle, fontWeight: 700, color: '#FC6246', textAlign: 'center', whiteSpace: 'nowrap' }}>
                                      {idStr}
                                    </td>
                                  );
                                case 'titulo':
                                  return (
                                    <td key="titulo" style={{ ...cellBaseStyle, fontWeight: 600, color: '#0B4670', minWidth: 150, maxWidth: 230, lineHeight: 1.3, wordBreak: 'break-word' }}>
                                      {t.titulo}
                                    </td>
                                  );
                                case 'it_bp':
                                  return (
                                    <td key="it_bp" style={{ ...cellBaseStyle, color: '#3B5B75', lineHeight: 1.25 }}>
                                      {t.it_bp || '—'}
                                    </td>
                                  );
                                case 'vp_solicitante':
                                  return (
                                    <td key="vp_solicitante" style={{ ...cellBaseStyle, color: '#3B5B75', minWidth: 95, maxWidth: 135, lineHeight: 1.25 }}>
                                      {t.vp_solicitante || '—'}
                                    </td>
                                  );
                                case 'solicitante':
                                  return (
                                    <td key="solicitante" style={{ ...cellBaseStyle, color: '#3B5B75', lineHeight: 1.25 }}>
                                      {t.usuario_negocio || '—'}
                                    </td>
                                  );
                                case 'lider_dominio':
                                  return (
                                    <td key="lider_dominio" style={{ ...cellBaseStyle, color: '#0B4670', fontWeight: 600, lineHeight: 1.25 }}>
                                      {t.lider_dominio || '(Sin asignar)'}
                                    </td>
                                  );
                                case 'etapa_actual':
                                  return (
                                    <td key="etapa_actual" style={{ ...cellBaseStyle, textAlign: 'center' }}>
                                      {cfg ? (
                                        <span
                                          style={{
                                            fontSize: 9.5,
                                            padding: '2px 7px',
                                            borderRadius: 20,
                                            backgroundColor: cfg.bgColor,
                                            color: cfg.textColor,
                                            fontWeight: 600,
                                            whiteSpace: 'nowrap',
                                          }}
                                        >
                                          {cfg.label}
                                        </span>
                                      ) : (
                                        <span style={{ fontSize: 9.5, color: '#7893A8' }}>{t.etapa_actual}</span>
                                      )}
                                    </td>
                                  );
                                case 'fecha_asignacion':
                                  return (
                                    <td key="fecha_asignacion" style={{ ...cellBaseStyle, color: asig ? '#334155' : '#7893A8', fontSize: 11, whiteSpace: 'nowrap', fontWeight: asig ? 500 : 400, textAlign: 'center' }}>
                                      {asig ? fmtDateShort(asig) : '—'}
                                    </td>
                                  );
                                case 'complejidad':
                                  return (
                                    <td key="complejidad" style={{ ...cellBaseStyle, color: t.complejidad ? '#334155' : '#7893A8', fontSize: 11, whiteSpace: 'nowrap', fontWeight: t.complejidad ? 600 : 400, textAlign: 'center' }}>
                                      {t.complejidad || '—'}
                                    </td>
                                  );
                                case 'tiempo_estimado': {
                                  const estText = getTiempoEstimadoMover(t);
                                  return (
                                    <td key="tiempo_estimado" style={{ ...cellBaseStyle, color: estText !== '—' ? '#0B4670' : '#7893A8', fontSize: 11, whiteSpace: 'nowrap', fontWeight: estText !== '—' ? 600 : 400, textAlign: 'center' }}>
                                      {estText}
                                    </td>
                                  );
                                }
                                case 'fecha_inicio':
                                  return (
                                    <td key="fecha_inicio" style={{ ...cellBaseStyle, color: inicio ? '#334155' : '#7893A8', fontSize: 11, whiteSpace: 'nowrap', fontWeight: inicio ? 500 : 400, textAlign: 'center' }}>
                                      {inicio ? fmtDateShort(inicio) : '—'}
                                    </td>
                                  );
                                case 'fecha_fin':
                                  return (
                                    <td key="fecha_fin" style={{ ...cellBaseStyle, color: fin ? '#0B4670' : '#7893A8', fontSize: 11, whiteSpace: 'nowrap', fontWeight: fin ? 600 : 400, textAlign: 'center' }}>
                                      {fin ? fmtDateShort(fin) : '—'}
                                    </td>
                                  );
                            case 'motivo':
                                  return (
                                    <td key="motivo" style={{ ...cellBaseStyle }}>
                                      <MotivoBadgeChip reason={item.reason} category={item.category} fullText={true} />
                                    </td>
                                  );
                                case 'desfase':
                                  return (
                                    <td key="desfase" style={{ ...cellBaseStyle, textAlign: 'center' }}>
                                      {item.delayDays > 0 ? (
                                        <span
                                          style={{
                                            display: 'inline-block',
                                            fontSize: 9.5,
                                            fontWeight: 700,
                                            padding: '2px 7px',
                                            borderRadius: 20,
                                            background: '#FFF1EE',
                                            color: '#FC6246',
                                            border: '1px solid #FCA897',
                                            whiteSpace: 'nowrap',
                                          }}
                                        >
                                          +{item.delayDays} días
                                        </span>
                                      ) : isSLA ? (
                                        <span
                                          style={{
                                            display: 'inline-block',
                                            fontSize: 9.5,
                                            fontWeight: 700,
                                            padding: '2px 7px',
                                            borderRadius: 20,
                                            background: '#E5F8F7',
                                            color: '#009994',
                                            border: '1px solid #80DDD9',
                                            whiteSpace: 'nowrap',
                                          }}
                                        >
                                          En SLA
                                        </span>
                                      ) : (
                                        <span style={{ color: '#7893A8', fontSize: 11 }}>—</span>
                                      )}
                                    </td>
                                  );
                                default:
                                  return null;
                              }
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                  </div>
                ));
              })()}
            </div>

            {/* Footer */}
            <div
              style={{
                padding: '14px 24px',
                borderTop: '1px solid #F3F7FA',
                display: 'flex',
                justifyContent: 'flex-end',
                backgroundColor: '#F3F7FA',
              }}
            >
              <button
                onClick={() => setPopupCustomData(null)}
                style={{
                  backgroundColor: '#07698E',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 8,
                  padding: '8px 18px',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  boxShadow: '0 2px 4px rgba(59, 130, 246, 0.2)',
                  transition: 'background-color 0.15s',
                }}
                onMouseOver={e => (e.currentTarget.style.backgroundColor = '#07698E')}
                onMouseOut={e => (e.currentTarget.style.backgroundColor = '#07698E')}
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================
          MODAL POPUP ESTÁNDAR Y EJECUTIVO (FILTRABLE Y ORDENABLE)
      ================================================================ */}
      {(popupFilters || popupDrilldown) && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.45)',
            backdropFilter: 'blur(8px)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={() => {
            setPopupFilters(null);
            setPopupDrilldown(null);
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 16,
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.14), 0 10px 10px -5px rgba(0, 0, 0, 0.05)',
              width: '96vw',
              maxWidth: 1650,
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              border: '1px solid #DCE6EE',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              style={{
                padding: '16px 24px',
                borderBottom: '1px solid #F3F7FA',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'linear-gradient(to right, #F3F7FA, #ffffff)',
                flexWrap: 'wrap',
                gap: 12,
                flexShrink: 0,
              }}
            >
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 700, color: '#0B4670', margin: 0 }}>
                  {popupDrilldown ? popupDrilldown.title : 'Detalle de Iniciativas'}
                </h3>
                <p style={{ fontSize: 12, color: '#7893A8', margin: '4px 0 0 0' }}>
                  {popupDrilldown ? `${popupDrilldown.subtitle} · ` : ''}
                  Mostrando <strong>{stdPopupSortedItems.length}</strong> de <strong>{stdPopupBaseItems.length}</strong> iniciativas
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => {
                    setPopupFilters(null);
                    setPopupDrilldown(null);
                  }}
                  style={{
                    background: '#F3F7FA',
                    border: 'none',
                    borderRadius: '50%',
                    width: 32,
                    height: 32,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    color: '#7893A8',
                    transition: 'background-color 0.15s',
                  }}
                  onMouseOver={(e) => (e.currentTarget.style.backgroundColor = '#DCE6EE')}
                  onMouseOut={(e) => (e.currentTarget.style.backgroundColor = '#F3F7FA')}
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Toolbar de Filtros dentro del Pop-up */}
            <div
              style={{
                padding: '12px 24px',
                background: '#F3F7FA',
                borderBottom: '1px solid #DCE6EE',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 8,
                flexShrink: 0,
              }}
            >
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <Search size={13} style={{ position: 'absolute', left: 9, color: '#7893A8', pointerEvents: 'none' }} />
                <input
                  type="text"
                  placeholder="Buscar ID, título, VP, BP..."
                  value={stdSearchQuery}
                  onChange={e => setStdSearchQuery(e.target.value)}
                  style={{
                    padding: '6px 26px 6px 28px',
                    fontSize: 11.5,
                    borderRadius: 7,
                    border: '1px solid #C2D4E2',
                    outline: 'none',
                    width: 210,
                    color: '#0B4670',
                    background: '#ffffff',
                  }}
                />
                {stdSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setStdSearchQuery('')}
                    style={{ position: 'absolute', right: 6, background: 'none', border: 'none', cursor: 'pointer', color: '#7893A8', display: 'flex' }}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              <MultiSelectFilter
                label="VP"
                options={stdPopupOptions.vps}
                selected={stdFilterVP}
                onChange={setStdFilterVP}
                labelFn={v => optLabel(v)}
              />

              <MultiSelectFilter
                label="Institución"
                options={stdPopupOptions.insts}
                selected={stdFilterInst}
                onChange={setStdFilterInst}
                labelFn={v => optLabel(v)}
              />

              <MultiSelectFilter
                label="Estado"
                options={stdPopupOptions.etapas}
                selected={stdFilterEtapa}
                onChange={setStdFilterEtapa}
                labelFn={etapaLabel}
              />

              <MultiSelectFilter
                label="IT BP"
                options={stdPopupOptions.itbps}
                selected={stdFilterITBP}
                onChange={setStdFilterITBP}
                labelFn={v => optLabel(v)}
              />

              <MultiSelectFilter
                label="SOX"
                options={stdPopupOptions.sox}
                selected={stdFilterSox}
                onChange={setStdFilterSox}
                labelFn={v => (v === 'SI' ? 'Sí' : 'No')}
              />

              {(stdSearchQuery || stdFilterVP.length > 0 || stdFilterInst.length > 0 || stdFilterEtapa.length > 0 || stdFilterITBP.length > 0 || stdFilterSox.length > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    setStdSearchQuery('');
                    setStdFilterVP([]);
                    setStdFilterInst([]);
                    setStdFilterEtapa([]);
                    setStdFilterITBP([]);
                    setStdFilterSox([]);
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '5px 10px',
                    fontSize: 11,
                    fontWeight: 700,
                    color: '#FC6246',
                    background: '#fff1f2',
                    border: '1px solid #FCA897',
                    borderRadius: 7,
                    cursor: 'pointer',
                  }}
                >
                  <X size={11} /> Limpiar filtros
                </button>
              )}
            </div>

            {/* Content list: separado en bloques por Estado */}
            <div style={{ flex: '1 1 0%', minHeight: 0, overflowY: 'auto', padding: '16px 24px' }}>
              {stdPopupSortedItems.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 20px', color: '#7893A8' }}>
                  No se encontraron iniciativas con los filtros aplicados.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {stdPopupGroupedByEstado.map(([etapaKey, blockItems]) => {
                    const isPlan = mode === 'planificadas';
                    const config = isPlan
                      ? ETAPAS_PLANIFICADAS_MAP.get(etapaKey as EtapaPipeline)
                      : ETAPAS_MAP.get(etapaKey as EtapaPipeline);
                    const isCollapsed = collapsedPopupEstados.has(etapaKey);
                    const blockSoles = blockItems.reduce((sum, item) => sum + (item.costo_soles ?? 0), 0);

                    return (
                      <div
                        key={etapaKey}
                        style={{
                          border: `1px solid ${config ? `${config.color}44` : '#DCE6EE'}`,
                          borderRadius: 12,
                          overflow: 'hidden',
                          backgroundColor: '#ffffff',
                          boxShadow: '0 1px 4px rgba(15, 23, 42, 0.04)',
                          flexShrink: 0,
                        }}
                      >
                      {/* Cabecera del Bloque por Estado */}
                      <div
                        onClick={() => {
                          setCollapsedPopupEstados(prev => {
                            const next = new Set(prev);
                            if (next.has(etapaKey)) next.delete(etapaKey);
                            else next.add(etapaKey);
                            return next;
                          });
                        }}
                        style={{
                          padding: '10px 16px',
                          backgroundColor: config ? config.bgColor : '#F3F7FA',
                          borderBottom: isCollapsed ? 'none' : `1px solid ${config ? `${config.color}33` : '#DCE6EE'}`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          cursor: 'pointer',
                          userSelect: 'none',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          {isCollapsed ? (
                            <ChevronRight size={15} style={{ color: config?.textColor || '#3B5B75' }} />
                          ) : (
                            <ChevronDown size={15} style={{ color: config?.textColor || '#3B5B75' }} />
                          )}
                          <span
                            style={{
                              fontSize: 12.5,
                              fontWeight: 800,
                              color: config?.textColor || '#0B4670',
                            }}
                          >
                            {config ? config.label : etapaKey.replace(/_/g, ' ')}
                          </span>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              padding: '2px 9px',
                              borderRadius: 20,
                              backgroundColor: '#ffffff',
                              color: config?.textColor || '#334155',
                              border: `1px solid ${config ? `${config.color}44` : '#C2D4E2'}`,
                            }}
                          >
                            {blockItems.length} iniciativa{blockItems.length === 1 ? '' : 's'}
                          </span>
                        </div>
                        {blockSoles > 0 && (
                          <span style={{ fontSize: 11.5, fontWeight: 700, color: config?.textColor || '#334155' }}>
                            Inversión: S/ {Math.round(blockSoles).toLocaleString('es-PE')}
                          </span>
                        )}
                      </div>

                      {/* Tabla del Bloque */}
                      {!isCollapsed && (
                        <div style={{ overflowX: 'auto' }}>
                          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                            <thead>
                              <tr style={{ borderBottom: '2px solid #DCE6EE', textAlign: 'left', color: '#3B5B75', background: '#F3F7FA' }}>
                                <th style={{ padding: '9px 8px', width: 36, textAlign: 'center' }} title="Ver detalle completo en modal">
                                  <Eye size={13} style={{ color: '#7893A8', margin: '0 auto' }} />
                                </th>
                                {[
                                  { key: 'id' as const, label: 'ID' },
                                  { key: 'titulo' as const, label: 'Título', minWidth: 240 },
                                  { key: 'institucion' as const, label: 'Institución' },
                                  { key: 'vp_solicitante' as const, label: 'VP Área Solicitante' },
                                  { key: 'it_bp' as const, label: 'IT BP' },
                                  { key: 'usuario_negocio' as const, label: 'Solicitante' },
                                  { key: 'costo_soles' as const, label: 'Costo (S/)', align: 'right' as const },
                                  { key: 'fecha_1' as const, label: isPlan ? 'F. Inicio Planif.' : 'F. Entrega Req.' },
                                  { key: 'fecha_2' as const, label: isPlan ? 'F. Fin Planif.' : 'F. Registro' },
                                ].map(col => {
                                  const isActive = stdSortField === col.key;
                                  return (
                                    <th
                                      key={col.key}
                                      onClick={() => handleStdSort(col.key)}
                                      style={{
                                        padding: '9px 10px',
                                        fontWeight: 700,
                                        whiteSpace: 'nowrap',
                                        minWidth: col.minWidth,
                                        textAlign: col.align || 'left',
                                        cursor: 'pointer',
                                        userSelect: 'none',
                                        color: isActive ? '#0B4670' : '#3B5B75',
                                      }}
                                      title={`Ordenar por ${col.label}`}
                                    >
                                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                        {col.label}
                                        {isActive ? (
                                          stdSortDir === 'asc' ? <ChevronUp size={12} /> : <ChevronDown size={12} />
                                        ) : (
                                          <ArrowUpDown size={11} style={{ opacity: 0.4 }} />
                                        )}
                                      </span>
                                    </th>
                                  );
                                })}
                              </tr>
                            </thead>
                            <tbody>
                              {blockItems.map((t, idx) => {
                                const idStr = String(t.id).padStart(4, '0');
                                return (
                                  <tr
                                    key={t.id}
                                    style={{
                                      borderBottom: '1px solid #F3F7FA',
                                      backgroundColor: idx % 2 === 0 ? '#ffffff' : '#F3F7FA',
                                      transition: 'background-color 0.15s',
                                    }}
                                    onMouseOver={(e) => (e.currentTarget.style.backgroundColor = '#E6F3F7')}
                                    onMouseOut={(e) => (e.currentTarget.style.backgroundColor = idx % 2 === 0 ? '#ffffff' : '#F3F7FA')}
                                  >
                                    <td style={{ padding: '9px 8px', textAlign: 'center' }}>
                                      <button
                                        type="button"
                                        onClick={() => setDetailModalIniciativa(t)}
                                        style={{
                                          background: '#E6F3F7',
                                          border: '1px solid #C2D4E2',
                                          borderRadius: 6,
                                          width: 28,
                                          height: 28,
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          justifyContent: 'center',
                                          cursor: 'pointer',
                                          color: '#FC6246',
                                          transition: 'all 0.15s',
                                        }}
                                        onMouseOver={e => {
                                          e.currentTarget.style.backgroundColor = '#E6F3F7';
                                          e.currentTarget.style.borderColor = '#07698E';
                                        }}
                                        onMouseOut={e => {
                                          e.currentTarget.style.backgroundColor = '#E6F3F7';
                                          e.currentTarget.style.borderColor = '#C2D4E2';
                                        }}
                                        title="Abrir detalle completo de la iniciativa"
                                      >
                                        <Eye size={14} />
                                      </button>
                                    </td>
                                    <td style={{ padding: '9px 10px', fontWeight: 700, color: '#FC6246', whiteSpace: 'nowrap' }}>
                                      {idStr}
                                    </td>
                                    <td style={{ padding: '9px 10px', fontWeight: 600, color: '#0B4670', minWidth: 240, lineHeight: 1.4, wordBreak: 'break-word' }}>
                                      {t.titulo}
                                    </td>
                                    <td style={{ padding: '9px 10px', color: '#3B5B75' }}>
                                      {t.institucion || '—'}
                                    </td>
                                    <td style={{ padding: '9px 10px', color: '#3B5B75', fontWeight: 600 }}>
                                      {t.vp_solicitante || '—'}
                                    </td>
                                    <td style={{ padding: '9px 10px', color: '#3B5B75' }}>
                                      {t.it_bp || '—'}
                                    </td>
                                    <td style={{ padding: '9px 10px', color: '#3B5B75' }}>
                                      {t.usuario_negocio || '—'}
                                    </td>
                                    <td style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600, color: '#0B4670', whiteSpace: 'nowrap' }}>
                                      {t.costo_soles != null ? `S/ ${Math.round(t.costo_soles).toLocaleString('es-PE')}` : '—'}
                                    </td>
                                    <td style={{ padding: '9px 10px', color: '#7893A8', whiteSpace: 'nowrap' }}>
                                      {isPlan ? fmtDatePopup(t.fecha_inicio_planificada) : fmtDatePopup(t.fecha_entrega_requerida)}
                                    </td>
                                    <td style={{ padding: '9px 10px', color: '#7893A8', whiteSpace: 'nowrap' }}>
                                      {isPlan ? fmtDatePopup(t.fecha_fin_planificada) : fmtDatePopup(t.fecha_registro)}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
                </div>
              )}
            </div>

            {/* Footer */}
            <div
              style={{
                padding: '14px 24px',
                borderTop: '1px solid #F3F7FA',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                backgroundColor: '#F3F7FA',
                flexShrink: 0,
              }}
            >
              <span style={{ fontSize: 11.5, color: '#7893A8' }}>
                Haz clic en los encabezados de columna para ordenar ascendente/descendente.
              </span>
              <button
                onClick={() => {
                  setPopupFilters(null);
                  setPopupDrilldown(null);
                }}
                style={{
                  backgroundColor: '#07698E',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 8,
                  padding: '8px 18px',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  boxShadow: '0 2px 4px rgba(59, 130, 246, 0.2)',
                  transition: 'background-color 0.15s',
                }}
                onMouseOver={(e) => (e.currentTarget.style.backgroundColor = '#07698E')}
                onMouseOut={(e) => (e.currentTarget.style.backgroundColor = '#07698E')}
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================
          MODAL DE DETALLE COMPLETO DE LA INICIATIVA
      ================================================================ */}
      <IniciativaDetailModal
        iniciativa={detailModalIniciativa}
        onClose={() => setDetailModalIniciativa(null)}
        mode={mode}
      />
    </div>
  );
}
