import React, { useMemo, useState } from 'react';
import { Iniciativa, EtapaPipeline } from '../types';
import {
  ETAPAS_CONFIG,
  ETAPAS_MAP,
  ETAPAS_PLANIFICADAS_CONFIG,
  ETAPAS_PLANIFICADAS_MAP,
  EMPTY_SENTINEL,
  EMPTY_LABEL,
} from '../constants';
import { formatSoles } from '../lib/utils';
import { MultiSelectFilter } from './MultiSelectFilter';
import { format, parseISO, startOfMonth } from 'date-fns';
import { es } from 'date-fns/locale';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LabelList,
  PieChart,
  Pie,
  Cell,
  Legend,
  AreaChart,
  Area,
  ComposedChart,
  Line,
} from 'recharts';
import {
  Award,
  Building2,
  Banknote,
  ShieldAlert,
  TrendingUp,
  Layers,
  Target,
  Activity,
  BarChart3,
  PieChart as PieChartIcon,
  Filter,
  CheckCircle2,
  Eye,
  X,
  Briefcase,
  Trash2,
  ArrowUpDown,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';

export interface EjecutivoDrilldownRequest {
  title: string;
  subtitle: string;
  items: Iniciativa[];
}

interface ReporteEjecutivoVPProps {
  iniciativas: Iniciativa[];
  mode?: 'demanda' | 'planificadas';
  onOpenDrilldown: (req: EjecutivoDrilldownRequest) => void;
  onOpenDetailModal?: (iniciativa: Iniciativa) => void;
}

const CHART_COLORS = [
  '#FC6246',
  '#07698E',
  '#0B4670',
  '#00B8B2',
  '#E04D33',
  '#155E8A',
  '#009994',
  '#3B7EA1',
  '#FF8A75',
  '#4DD4CE',
];

type MacroPhaseKey =
  | 'definicion'
  | 'aprobacion'
  | 'ejecucion'
  | 'completado'
  | 'detenido';

const MACRO_PHASES: {
  key: MacroPhaseKey;
  label: string;
  color: string;
}[] = [
  { key: 'definicion', label: 'Definición / Estimación', color: '#FC6246' },
  { key: 'aprobacion', label: 'Aprobación / Presupuesto', color: '#0B4670' },
  { key: 'ejecucion', label: 'Planificación / Ejecución', color: '#009994' },
  { key: 'completado', label: 'Implementadas / Terminadas', color: '#00B8B2' },
  { key: 'detenido', label: 'Eliminadas / Detenidas', color: '#FC6246' },
];

function getMacroPhase(etapa: EtapaPipeline | string): MacroPhaseKey {
  switch (etapa) {
    case 'registro_incompleto':
    case 'por_estimar':
    case 'por_reestimar':
    case 'por_iniciar':
      return 'definicion';
    case 'por_aprobar_estimacion':
    case 'por_habilitar_presupuesto':
    case 'aprobar_planificacion':
      return 'aprobacion';
    case 'por_planificar':
    case 'planificadas':
    case 'en_ejecucion':
      return 'ejecucion';
    case 'implementadas':
    case 'terminado':
      return 'completado';
    case 'eliminadas':
    case 'detenido':
    default:
      return 'detenido';
  }
}

function cleanLabel(v: string | null | undefined, fallback = 'Sin asignar'): string {
  if (!v) return fallback;
  const s = String(v).trim();
  if (!s || s === EMPTY_SENTINEL || s === '0' || s === '-' || s === '—' || s.toLowerCase() === 'null') {
    return fallback;
  }
  return s;
}

function formatCompactSoles(val: number): string {
  if (val === 0) return 'S/ 0';
  if (val >= 1_000_000) return `S/ ${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `S/ ${Math.round(val / 1_000)}k`;
  return formatSoles(val);
}

function ExecTooltip({
  active,
  payload,
  label,
  valueSuffix = '',
  isCurrency = false,
}: {
  active?: boolean;
  payload?: { name: string; value: number; color?: string }[];
  label?: string;
  valueSuffix?: string;
  isCurrency?: boolean;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const total = payload.reduce((s, p) => s + (Number(p.value) || 0), 0);
  return (
    <div
      style={{
        background: 'rgba(15, 23, 42, 0.96)',
        color: '#F3F7FA',
        padding: '10px 14px',
        borderRadius: 10,
        boxShadow: '0 10px 25px rgba(0,0,0,0.25)',
        fontSize: 11.5,
        border: '1px solid rgba(148, 163, 184, 0.25)',
        minWidth: 180,
      }}
    >
      {label && (
        <div style={{ fontWeight: 700, marginBottom: 6, color: '#ffffff', borderBottom: '1px solid rgba(255,255,255,0.12)', paddingBottom: 4 }}>
          {label}
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {payload.map((entry, idx) => (
          <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#C2D4E2' }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: entry.color || '#38bdf8' }} />
              {entry.name}
            </span>
            <span style={{ fontWeight: 700, color: '#ffffff' }}>
              {isCurrency ? formatCompactSoles(entry.value) : `${entry.value.toLocaleString('es-PE')}${valueSuffix}`}
            </span>
          </div>
        ))}
      </div>
      {payload.length > 1 && (
        <div
          style={{
            marginTop: 6,
            paddingTop: 5,
            borderTop: '1px solid rgba(255,255,255,0.15)',
            display: 'flex',
            justifyContent: 'space-between',
            fontWeight: 700,
            color: '#FC6246',
          }}
        >
          <span>Total</span>
          <span>{isCurrency ? formatCompactSoles(total) : `${total.toLocaleString('es-PE')}${valueSuffix}`}</span>
        </div>
      )}
      <div style={{ marginTop: 6, fontSize: 10, color: '#7893A8', fontStyle: 'italic' }}>
        Clic para ver detalle filtrable
      </div>
    </div>
  );
}

export function ReporteEjecutivoVP({
  iniciativas,
  mode = 'demanda',
  onOpenDrilldown,
  onOpenDetailModal,
}: ReporteEjecutivoVPProps) {
  // Filtros locales específicos para la vista ejecutiva (multiselector, se ocultan si no tienen opciones)
  const [selectedPilares, setSelectedPilares] = useState<string[]>([]);
  const [selectedComplejidades, setSelectedComplejidades] = useState<string[]>([]);
  const [selectedSox, setSelectedSox] = useState<string[]>([]);
  const [excludeEliminadas, setExcludeEliminadas] = useState<boolean>(false);
  const [vpChartMetric, setVpChartMetric] = useState<'cantidad' | 'inversion'>('cantidad');
  const [vpTableSortField, setVpTableSortField] = useState<
    'vp' | 'total' | 'share' | 'definicion' | 'aprobacion' | 'ejecucion' | 'completado' | 'inversionSoles'
  >('total');
  const [vpTableSortDir, setVpTableSortDir] = useState<'asc' | 'desc'>('desc');

  // Opciones únicas para los filtros ejecutivos locales
  const filterOptions = useMemo(() => {
    const pilaresMap = new Map<string, string>();
    const complejidades = new Set<string>();
    const soxSet = new Set<string>();
    iniciativas.forEach(i => {
      const pRaw = cleanLabel(i.pilar_estrategico, '');
      if (pRaw) {
        pRaw.split(/[;|]+/).map(s => s.trim()).filter(Boolean).forEach(part => {
          const k = part.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
          if (!pilaresMap.has(k) || (part !== part.toLowerCase() && pilaresMap.get(k) === pilaresMap.get(k)!.toLowerCase())) {
            pilaresMap.set(k, part.charAt(0).toUpperCase() + part.slice(1));
          }
        });
      }
      const c = cleanLabel(i.complejidad, '');
      if (c) complejidades.add(c);
      soxSet.add(i.impacto_sox === 'SI' ? 'SI' : 'NO');
    });
    return {
      pilares: Array.from(pilaresMap.values()).sort((a, b) => a.localeCompare(b, 'es')),
      complejidades: Array.from(complejidades).sort((a, b) => a.localeCompare(b, 'es')),
      sox: Array.from(soxSet).sort(),
    };
  }, [iniciativas]);

  // Dataset filtrado con los filtros ejecutivos locales
  const data = useMemo(() => {
    const selectedPilaresNorm = new Set(
      selectedPilares.map(p => p.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim())
    );
    return iniciativas.filter(i => {
      if (excludeEliminadas && (i.etapa_actual === 'eliminadas' || i.etapa_actual === 'detenido')) {
        return false;
      }
      if (selectedPilaresNorm.size > 0) {
        const pRaw = cleanLabel(i.pilar_estrategico, '');
        const parts = pRaw.split(/[;|]+/).map(s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()).filter(Boolean);
        if (!parts.some(p => selectedPilaresNorm.has(p))) return false;
      }
      if (selectedComplejidades.length > 0 && !selectedComplejidades.includes(cleanLabel(i.complejidad, ''))) {
        return false;
      }
      if (selectedSox.length > 0) {
        const sox = i.impacto_sox === 'SI' ? 'SI' : 'NO';
        if (!selectedSox.includes(sox)) return false;
      }
      return true;
    });
  }, [iniciativas, excludeEliminadas, selectedPilares, selectedComplejidades, selectedSox]);

  const hasLocalFilters =
    selectedPilares.length > 0 ||
    selectedComplejidades.length > 0 ||
    selectedSox.length > 0 ||
    excludeEliminadas;

  const clearLocalFilters = () => {
    setSelectedPilares([]);
    setSelectedComplejidades([]);
    setSelectedSox([]);
    setExcludeEliminadas(false);
  };

  // ---------------------------------------------------------------------------
  // KPIs Ejecutivos para CEO y Directorio
  // ---------------------------------------------------------------------------
  const kpis = useMemo(() => {
    const total = data.length;
    const activas = data.filter(i => i.etapa_actual !== 'eliminadas' && i.etapa_actual !== 'detenido');
    const completadas = data.filter(i => i.etapa_actual === 'implementadas' || i.etapa_actual === 'terminado');
    const enCurso = data.filter(i =>
      ['planificadas', 'en_ejecucion', 'por_planificar', 'aprobar_planificacion'].includes(i.etapa_actual)
    );
    const vpsSet = new Set(data.map(i => cleanLabel(i.vp_solicitante)));
    const instSet = new Set(data.map(i => cleanLabel(i.institucion)));
    const inversionTotalSoles = data.reduce((s, i) => s + (i.costo_soles ?? 0), 0);
    const inversionTotalUsd = data.reduce((s, i) => s + (i.costo_usd ?? 0), 0);
    const soxItems = data.filter(i => i.impacto_sox === 'SI');
    const spoItems = data.filter(i => String(i.proyecto_spo || '').trim().toUpperCase() === 'SI');
    const tasaAvance = total > 0 ? Math.round(((completadas.length + enCurso.length) / total) * 100) : 0;
    const tasaEntrega = total > 0 ? Math.round((completadas.length / total) * 100) : 0;

    return {
      total,
      activas: activas.length,
      completadas,
      enCurso,
      vpsCount: vpsSet.size,
      instCount: instSet.size,
      inversionTotalSoles,
      inversionTotalUsd,
      soxItems,
      spoItems,
      tasaAvance,
      tasaEntrega,
    };
  }, [data]);

  // ---------------------------------------------------------------------------
  // GRÁFICO 1: Cantidad / Inversión de Iniciativas por VP (Apilado por Macro-Fase)
  // ---------------------------------------------------------------------------
  const vpChartData = useMemo(() => {
    const map = new Map<
      string,
      {
        vp: string;
        total: number;
        inversionSoles: number;
        definicion: number;
        aprobacion: number;
        ejecucion: number;
        completado: number;
        detenido: number;
        definicionSoles: number;
        aprobacionSoles: number;
        ejecucionSoles: number;
        completadoSoles: number;
        detenidoSoles: number;
        items: Iniciativa[];
      }
    >();

    data.forEach(i => {
      const vp = cleanLabel(i.vp_solicitante);
      if (!map.has(vp)) {
        map.set(vp, {
          vp,
          total: 0,
          inversionSoles: 0,
          definicion: 0,
          aprobacion: 0,
          ejecucion: 0,
          completado: 0,
          detenido: 0,
          definicionSoles: 0,
          aprobacionSoles: 0,
          ejecucionSoles: 0,
          completadoSoles: 0,
          detenidoSoles: 0,
          items: [],
        });
      }
      const entry = map.get(vp)!;
      const phase = getMacroPhase(i.etapa_actual);
      const soles = i.costo_soles ?? 0;
      entry.total += 1;
      entry.inversionSoles += soles;
      entry[phase] += 1;
      entry[`${phase}Soles` as keyof typeof entry] = (entry[`${phase}Soles` as keyof typeof entry] as number) + soles as never;
      entry.items.push(i);
    });

    return Array.from(map.values()).sort((a, b) =>
      vpChartMetric === 'cantidad' ? b.total - a.total : b.inversionSoles - a.inversionSoles
    );
  }, [data, vpChartMetric]);

  // ---------------------------------------------------------------------------
  // GRÁFICO 2: Distribución por Institución (Donut)
  // ---------------------------------------------------------------------------
  const institucionData = useMemo(() => {
    const map = new Map<string, { name: string; value: number; soles: number; items: Iniciativa[] }>();
    data.forEach(i => {
      const inst = cleanLabel(i.institucion);
      if (!map.has(inst)) map.set(inst, { name: inst, value: 0, soles: 0, items: [] });
      const row = map.get(inst)!;
      row.value += 1;
      row.soles += i.costo_soles ?? 0;
      row.items.push(i);
    });
    return Array.from(map.values()).sort((a, b) => b.value - a.value);
  }, [data]);

  // ---------------------------------------------------------------------------
  // GRÁFICO 3: Alineamiento a Pilares Estratégicos (Barras Horizontales)
  // ---------------------------------------------------------------------------
  const pilarData = useMemo(() => {
    const map = new Map<string, { name: string; count: number; soles: number; itemsMap: Map<number, Iniciativa> }>();
    const toTitleLabel = (s: string) => {
      const trimmed = s.trim();
      if (!trimmed) return 'Sin Pilar Asignado';
      // Capitalizar primera letra de palabras principales si viene todo en minúsculas o inconsistente
      return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
    };

    data.forEach(i => {
      const raw = cleanLabel(i.pilar_estrategico, 'Sin Pilar Asignado');
      const parts = raw === 'Sin Pilar Asignado'
        ? ['Sin Pilar Asignado']
        : raw.split(/[;|]+/).map(p => p.trim()).filter(Boolean);

      const seenKeysForInit = new Set<string>();
      (parts.length > 0 ? parts : ['Sin Pilar Asignado']).forEach(part => {
        const normKey = part.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
        if (seenKeysForInit.has(normKey)) return;
        seenKeysForInit.add(normKey);

        if (!map.has(normKey)) {
          map.set(normKey, { name: toTitleLabel(part), count: 0, soles: 0, itemsMap: new Map() });
        } else {
          // Preferir versión con mayúsculas iniciales si existe
          const existing = map.get(normKey)!;
          if (part !== part.toLowerCase() && existing.name === existing.name.toLowerCase()) {
            existing.name = toTitleLabel(part);
          }
        }
        const row = map.get(normKey)!;
        row.count += 1;
        row.soles += i.costo_soles ?? 0;
        row.itemsMap.set(i.id, i);
      });
    });

    return Array.from(map.values())
      .map(r => ({
        name: r.name,
        count: r.count,
        soles: r.soles,
        items: Array.from(r.itemsMap.values()),
      }))
      .sort((a, b) => b.count - a.count);
  }, [data]);

  // ---------------------------------------------------------------------------
  // GRÁFICO 4: Salud del Pipeline por Etapa (Barras con Porcentaje)
  // ---------------------------------------------------------------------------
  const etapaData = useMemo(() => {
    const configList = mode === 'planificadas' ? ETAPAS_PLANIFICADAS_CONFIG : ETAPAS_CONFIG;
    const map = new Map<EtapaPipeline, Iniciativa[]>();
    data.forEach(i => {
      const list = map.get(i.etapa_actual) || [];
      list.push(i);
      map.set(i.etapa_actual, list);
    });

    const total = data.length || 1;
    return configList
      .map(cfg => {
        const items = map.get(cfg.id) || [];
        return {
          id: cfg.id,
          name: cfg.label,
          count: items.length,
          pct: Math.round((items.length / total) * 1000) / 10,
          color: cfg.color,
          items,
        };
      })
      .filter(d => d.count > 0);
  }, [data, mode]);

  // ---------------------------------------------------------------------------
  // GRÁFICO 5: Tendencia Mensual de Demanda vs Entregas/Planificadas
  // ---------------------------------------------------------------------------
  const tendenciaData = useMemo(() => {
    const map = new Map<
      string,
      {
        monthKey: string;
        label: string;
        registradas: number;
        avanzadas: number;
        items: Iniciativa[];
      }
    >();

    data.forEach(i => {
      const rawDate = mode === 'planificadas' ? (i.fecha_inicio_planificada || i.fecha_registro) : i.fecha_registro;
      if (!rawDate) return;
      try {
        const parsed = parseISO(String(rawDate).slice(0, 10));
        if (isNaN(parsed.getTime())) return;
        const mStart = startOfMonth(parsed);
        const monthKey = format(mStart, 'yyyy-MM');
        const label = format(mStart, 'MMM yy', { locale: es });
        if (!map.has(monthKey)) {
          map.set(monthKey, { monthKey, label, registradas: 0, avanzadas: 0, items: [] });
        }
        const entry = map.get(monthKey)!;
        entry.registradas += 1;
        if (
          ['planificadas', 'implementadas', 'en_ejecucion', 'terminado'].includes(i.etapa_actual)
        ) {
          entry.avanzadas += 1;
        }
        entry.items.push(i);
      } catch {
        // ignorar fechas inválidas
      }
    });

    return Array.from(map.values()).sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  }, [data, mode]);

  // ---------------------------------------------------------------------------
  // GRÁFICO 6: Complejidad e Impacto SOX / Riesgo por VP (Top 8 VPs)
  // ---------------------------------------------------------------------------
  const complejidadSoxData = useMemo(() => {
    const map = new Map<
      string,
      {
        vp: string;
        soxSi: number;
        soxNo: number;
        altaComplejidad: number;
        total: number;
        items: Iniciativa[];
      }
    >();
    data.forEach(i => {
      const vp = cleanLabel(i.vp_solicitante);
      if (!map.has(vp)) {
        map.set(vp, { vp, soxSi: 0, soxNo: 0, altaComplejidad: 0, total: 0, items: [] });
      }
      const row = map.get(vp)!;
      row.total += 1;
      if (i.impacto_sox === 'SI') row.soxSi += 1;
      else row.soxNo += 1;
      if (String(i.complejidad || '').toLowerCase().includes('alt')) row.altaComplejidad += 1;
      row.items.push(i);
    });
    return Array.from(map.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 10);
  }, [data]);

  // ---------------------------------------------------------------------------
  // GRÁFICO 7: Evolución Temporal de Eliminadas (Depuración Temprana)
  // ---------------------------------------------------------------------------
  const eliminadasTimelineData = useMemo(() => {
    const map = new Map<
      string,
      {
        monthKey: string;
        label: string;
        eliminadas: number;
        activas: number;
        eliminadasItems: Iniciativa[];
      }
    >();

    data.forEach(i => {
      const isElim = i.etapa_actual === 'eliminadas' || i.etapa_actual === 'detenido';
      const rawDate = isElim ? (i.fecha_eliminacion || i.fecha_registro) : i.fecha_registro;
      if (!rawDate) return;
      try {
        const parsed = parseISO(String(rawDate).slice(0, 10));
        if (isNaN(parsed.getTime())) return;
        const mStart = startOfMonth(parsed);
        const monthKey = format(mStart, 'yyyy-MM');
        const label = format(mStart, 'MMM yy', { locale: es });
        if (!map.has(monthKey)) {
          map.set(monthKey, { monthKey, label, eliminadas: 0, activas: 0, eliminadasItems: [] });
        }
        const entry = map.get(monthKey)!;
        if (isElim) {
          entry.eliminadas += 1;
          entry.eliminadasItems.push(i);
        } else {
          entry.activas += 1;
        }
      } catch {
        // ignorar fechas inválidas
      }
    });

    const sorted = Array.from(map.values()).sort((a, b) => a.monthKey.localeCompare(b.monthKey));
    const totalElim = sorted.reduce((s, r) => s + r.eliminadas, 0);
    const halfIdx = Math.max(1, Math.ceil(sorted.length / 2));
    const firstHalfElim = sorted.slice(0, halfIdx).reduce((s, r) => s + r.eliminadas, 0);
    const firstHalfPct = totalElim > 0 ? Math.round((firstHalfElim / totalElim) * 100) : 0;

    return { rows: sorted, totalElim, firstHalfPct };
  }, [data]);

  const handleVpTableSort = (field: typeof vpTableSortField) => {
    if (vpTableSortField === field) {
      setVpTableSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setVpTableSortField(field);
      setVpTableSortDir(field === 'vp' ? 'asc' : 'desc');
    }
  };

  const sortedVpTableData = useMemo(() => {
    return [...vpChartData].sort((a, b) => {
      let cmp = 0;
      if (vpTableSortField === 'vp') {
        cmp = a.vp.localeCompare(b.vp, 'es');
      } else if (vpTableSortField === 'share') {
        cmp = a.total - b.total;
      } else {
        cmp = (a[vpTableSortField] as number) - (b[vpTableSortField] as number);
      }
      return vpTableSortDir === 'asc' ? cmp : -cmp;
    });
  }, [vpChartData, vpTableSortField, vpTableSortDir]);

  const cardStyle: React.CSSProperties = {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    border: '1px solid #DCE6EE',
    padding: '18px 20px',
    boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)',
    display: 'flex',
    flexDirection: 'column',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* =================================================================== */}
      {/* CABECERA EJECUTIVA + FILTROS PROPIOS DEL REPORTE                    */}
      {/* =================================================================== */}
      <div
        style={{
          background: 'linear-gradient(135deg, #0B4670 0%, #0B4670 60%, #0B4670 100%)',
          borderRadius: 16,
          padding: '20px 24px',
          color: '#ffffff',
          boxShadow: '0 8px 24px rgba(30, 58, 138, 0.22)',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  background: 'rgba(251, 191, 36, 0.2)',
                  color: '#fde68a',
                  border: '1px solid rgba(251, 191, 36, 0.4)',
                  padding: '2px 9px',
                  borderRadius: 20,
                }}
              >
                Presentación CEO & Directorio
              </span>
              <span style={{ fontSize: 11, color: '#C2D4E2', fontWeight: 600 }}>
                7 Gráficos Estadísticos KPI · Clic en cualquier barra/segmento para ver detalle
              </span>
            </div>
            <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800, letterSpacing: '-0.01em' }}>
              Tablero Ejecutivo de Iniciativas y KPIs por Vicepresidencia
            </h2>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() =>
                onOpenDrilldown({
                  title: 'Portafolio Completo Filtrado',
                  subtitle: 'Listado ejecutivo de todas las iniciativas activas según filtros aplicados',
                  items: data,
                })
              }
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 14px',
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.28)',
                background: 'rgba(255,255,255,0.12)',
                color: '#ffffff',
                fontSize: 11.5,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Eye size={13} />
              Ver tabla completa ({data.length})
            </button>
          </div>
        </div>

        {/* Barra de Filtros Ejecutivos */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 10,
            background: 'rgba(15, 23, 42, 0.35)',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            borderRadius: 10,
            padding: '10px 14px',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 700, color: '#FC6246' }}>
            <Filter size={12} /> Filtros KPI:
          </span>

          {/* Pilar Estratégico (Multiselector) */}
          <MultiSelectFilter
            label="Pilar"
            options={filterOptions.pilares}
            selected={selectedPilares}
            onChange={setSelectedPilares}
            compact
          />

          {/* Complejidad (Multiselector) */}
          <MultiSelectFilter
            label="Complejidad"
            options={filterOptions.complejidades}
            selected={selectedComplejidades}
            onChange={setSelectedComplejidades}
            compact
          />

          {/* Impacto SOX (Multiselector) */}
          <MultiSelectFilter
            label="SOX"
            options={filterOptions.sox}
            selected={selectedSox}
            onChange={setSelectedSox}
            labelFn={v => (v === 'SI' ? 'Sí' : 'No')}
            compact
          />

          {/* Toggle excluir eliminadas/detenidas */}
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 11,
              fontWeight: 600,
              color: '#DCE6EE',
              cursor: 'pointer',
              padding: '4px 10px',
              borderRadius: 6,
              background: excludeEliminadas ? 'rgba(16, 185, 129, 0.25)' : 'rgba(255,255,255,0.08)',
              border: excludeEliminadas ? '1px solid rgba(16, 185, 129, 0.5)' : '1px solid transparent',
            }}
          >
            <input
              type="checkbox"
              checked={excludeEliminadas}
              onChange={e => setExcludeEliminadas(e.target.checked)}
              style={{ accentColor: '#00B8B2' }}
            />
            Solo Portafolio Activo (sin Eliminadas/Detenidas)
          </label>

          {hasLocalFilters && (
            <button
              type="button"
              onClick={clearLocalFilters}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '4px 10px',
                borderRadius: 6,
                border: '1px solid rgba(248, 113, 113, 0.5)',
                background: 'rgba(239, 68, 68, 0.2)',
                color: '#FCA897',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <X size={11} /> Limpiar KPI
            </button>
          )}
        </div>
      </div>

      {/* =================================================================== */}
      {/* FILA DE 5 TARJETAS KPI EJECUTIVAS (CLICKEABLES)                     */}
      {/* =================================================================== */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: 14,
        }}
      >
        {/* KPI 1 */}
        <div
          onClick={() =>
            onOpenDrilldown({
              title: 'Total de Iniciativas en Portafolio',
              subtitle: `${kpis.activas} activas de ${kpis.total} totales`,
              items: data,
            })
          }
          style={{
            ...cardStyle,
            cursor: 'pointer',
            borderLeft: '4px solid #07698E',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#7893A8', textTransform: 'uppercase' }}>
              Total Iniciativas
            </span>
            <Briefcase size={16} style={{ color: '#FC6246' }} />
          </div>
          <div style={{ fontSize: 26, fontWeight: 800, color: '#0B4670' }}>{kpis.total}</div>
          <div style={{ fontSize: 11, color: '#3B5B75', marginTop: 4 }}>
            <strong style={{ color: '#00B8B2' }}>{kpis.activas}</strong> activas en curso ·{' '}
            <strong>{kpis.spoItems.length}</strong> proyectos SPO
          </div>
        </div>

        {/* KPI 2 */}
        <div
          onClick={() =>
            onOpenDrilldown({
              title: 'Cobertura Organizacional (VPs e Instituciones)',
              subtitle: `${kpis.vpsCount} Vicepresidencias en ${kpis.instCount} instituciones`,
              items: data,
            })
          }
          style={{
            ...cardStyle,
            cursor: 'pointer',
            borderLeft: '4px solid #07698E',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#7893A8', textTransform: 'uppercase' }}>
              Cobertura VPs
            </span>
            <Building2 size={16} style={{ color: '#FC6246' }} />
          </div>
          <div style={{ fontSize: 26, fontWeight: 800, color: '#0B4670' }}>{kpis.vpsCount} VPs</div>
          <div style={{ fontSize: 11, color: '#3B5B75', marginTop: 4 }}>
            Distribuidas en <strong>{kpis.instCount}</strong> instituciones
          </div>
        </div>

        {/* KPI 3 */}
        <div
          onClick={() =>
            onOpenDrilldown({
              title: 'Iniciativas con Presupuesto / Costo Asignado',
              subtitle: `Inversión total: ${formatSoles(kpis.inversionTotalSoles)}`,
              items: data.filter(i => (i.costo_soles ?? 0) > 0),
            })
          }
          style={{
            ...cardStyle,
            cursor: 'pointer',
            borderLeft: '4px solid #00B8B2',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#7893A8', textTransform: 'uppercase' }}>
              Inversión Portafolio
            </span>
            <Banknote size={16} style={{ color: '#00B8B2' }} />
          </div>
          <div style={{ fontSize: 26, fontWeight: 800, color: '#0B4670' }}>
            {formatCompactSoles(kpis.inversionTotalSoles)}
          </div>
          <div style={{ fontSize: 11, color: '#3B5B75', marginTop: 4 }}>
            Equivalente USD ${Math.round(kpis.inversionTotalUsd).toLocaleString('es-PE')}
          </div>
        </div>

        {/* KPI 4 */}
        <div
          onClick={() =>
            onOpenDrilldown({
              title: 'Iniciativas Implementadas / Terminadas',
              subtitle: `Tasa de entrega completada: ${kpis.tasaEntrega}%`,
              items: kpis.completadas,
            })
          }
          style={{
            ...cardStyle,
            cursor: 'pointer',
            borderLeft: '4px solid #0B4670',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#7893A8', textTransform: 'uppercase' }}>
              Avance / Entrega KPI
            </span>
            <Award size={16} style={{ color: '#0B4670' }} />
          </div>
          <div style={{ fontSize: 26, fontWeight: 800, color: '#0B4670' }}>{kpis.tasaAvance}%</div>
          <div style={{ fontSize: 11, color: '#3B5B75', marginTop: 4 }}>
            <strong>{kpis.completadas.length}</strong> entregadas ({kpis.tasaEntrega}%) ·{' '}
            <strong>{kpis.enCurso.length}</strong> en ejecución/plan
          </div>
        </div>

        {/* KPI 5 */}
        <div
          onClick={() =>
            onOpenDrilldown({
              title: 'Iniciativas con Impacto Regulatorio SOX',
              subtitle: 'Iniciativas críticas con cumplimiento SOX requerido',
              items: kpis.soxItems,
            })
          }
          style={{
            ...cardStyle,
            cursor: 'pointer',
            borderLeft: '4px solid #f59e0b',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#7893A8', textTransform: 'uppercase' }}>
              Impacto SOX
            </span>
            <ShieldAlert size={16} style={{ color: '#f59e0b' }} />
          </div>
          <div style={{ fontSize: 26, fontWeight: 800, color: '#0B4670' }}>{kpis.soxItems.length}</div>
          <div style={{ fontSize: 11, color: '#3B5B75', marginTop: 4 }}>
            {kpis.total > 0 ? Math.round((kpis.soxItems.length / kpis.total) * 100) : 0}% del portafolio filtrado
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* GRÁFICO 1 (PRINCIPAL): CANTIDAD / INVERSIÓN DE INICIATIVAS POR VP   */}
      {/* =================================================================== */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <BarChart3 size={18} style={{ color: '#0B4670' }} />
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: '#0B4670' }}>
                1. Cantidad e Inversión de Iniciativas por VP (Desglosado por Macro-Fase)
              </h3>
            </div>
            <p style={{ margin: '3px 0 0 0', fontSize: 11.5, color: '#7893A8' }}>
              Haz clic sobre cualquier barra o segmento de color para abrir el detalle filtrable y ordenable de esa Vicepresidencia.
            </p>
          </div>

          <div style={{ display: 'inline-flex', background: '#F3F7FA', padding: 3, borderRadius: 8, gap: 4 }}>
            <button
              type="button"
              onClick={() => setVpChartMetric('cantidad')}
              style={{
                padding: '5px 12px',
                borderRadius: 6,
                border: 'none',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
                background: vpChartMetric === 'cantidad' ? '#ffffff' : 'transparent',
                color: vpChartMetric === 'cantidad' ? '#0B4670' : '#7893A8',
                boxShadow: vpChartMetric === 'cantidad' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
              }}
            >
              Por Cantidad
            </button>
            <button
              type="button"
              onClick={() => setVpChartMetric('inversion')}
              style={{
                padding: '5px 12px',
                borderRadius: 6,
                border: 'none',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
                background: vpChartMetric === 'inversion' ? '#ffffff' : 'transparent',
                color: vpChartMetric === 'inversion' ? '#0B4670' : '#7893A8',
                boxShadow: vpChartMetric === 'inversion' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
              }}
            >
              Por Inversión (S/)
            </button>
          </div>
        </div>

        <div style={{ width: '100%', height: Math.max(340, vpChartData.length * 34 + 60) }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={vpChartData}
              layout="vertical"
              margin={{ top: 10, right: 55, left: 20, bottom: 10 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#F3F7FA" horizontal={false} />
              <XAxis
                type="number"
                tick={{ fontSize: 11, fill: '#7893A8' }}
                tickFormatter={v => (vpChartMetric === 'inversion' ? formatCompactSoles(v) : String(v))}
              />
              <YAxis
                type="category"
                dataKey="vp"
                width={200}
                tick={{ fontSize: 11, fill: '#0B4670', fontWeight: 600 }}
              />
              <Tooltip
                content={
                  <ExecTooltip
                    isCurrency={vpChartMetric === 'inversion'}
                    valueSuffix=" inic."
                  />
                }
              />
              <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
              {MACRO_PHASES.map((phase, idx) => {
                const dataKey = vpChartMetric === 'cantidad' ? phase.key : `${phase.key}Soles`;
                const isLast = idx === MACRO_PHASES.length - 1;
                return (
                  <Bar
                    key={phase.key}
                    dataKey={dataKey}
                    name={phase.label}
                    stackId="a"
                    fill={phase.color}
                    radius={isLast ? [0, 4, 4, 0] : [0, 0, 0, 0]}
                    cursor="pointer"
                    onClick={(barData: any) => {
                      const row = barData?.payload || barData;
                      if (!row?.items) return;
                      const phaseItems = (row.items as Iniciativa[]).filter(
                        i => getMacroPhase(i.etapa_actual) === phase.key
                      );
                      onOpenDrilldown({
                        title: `VP: ${row.vp} — ${phase.label}`,
                        subtitle: `Detalle de iniciativas en fase "${phase.label}" para la Vicepresidencia ${row.vp}`,
                        items: phaseItems.length > 0 ? phaseItems : row.items,
                      });
                    }}
                  >
                    {isLast && (
                      <LabelList
                        dataKey={vpChartMetric === 'cantidad' ? 'total' : 'inversionSoles'}
                        position="right"
                        formatter={(val: any) =>
                          vpChartMetric === 'inversion' ? formatCompactSoles(Number(val) || 0) : val
                        }
                        style={{ fontSize: 11, fontWeight: 800, fill: '#0B4670' }}
                      />
                    )}
                  </Bar>
                );
              })}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* =================================================================== */}
      {/* FILA DE GRÁFICOS 2 Y 3: INSTITUCIÓN (DONUT) + PILARES ESTRATÉGICOS  */}
      {/* =================================================================== */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))',
          gap: 16,
        }}
      >
        {/* GRÁFICO 2: Distribución por Institución */}
        <div style={cardStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <PieChartIcon size={17} style={{ color: '#FC6246' }} />
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#0B4670' }}>
              2. Participación por Institución (KPI Institucional)
            </h3>
          </div>
          <p style={{ margin: '0 0 12px 0', fontSize: 11.5, color: '#7893A8' }}>
            Distribución porcentual de la demanda por institución. Clic en un segmento para auditar.
          </p>
          <div style={{ width: '100%', height: 300 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={institucionData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={62}
                  outerRadius={105}
                  paddingAngle={3}
                  cursor="pointer"
                  label={({ name, percent }) => `${name} (${((percent ?? 0) * 100).toFixed(0)}%)`}
                  onClick={(slice: any) => {
                    const row = slice?.payload || slice;
                    if (!row?.items) return;
                    const activeItems = (row.items as Iniciativa[]).filter(
                      i => i.etapa_actual !== 'eliminadas' && i.etapa_actual !== 'detenido'
                    );
                    if (activeItems.length === 0) return;
                    onOpenDrilldown({
                      title: `Institución: ${row.name}`,
                      subtitle: `Iniciativas activas pertenecientes a la institución ${row.name}`,
                      items: activeItems,
                    });
                  }}
                >
                  {institucionData.map((_, idx) => (
                    <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip content={<ExecTooltip valueSuffix=" inic." />} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* GRÁFICO 3: Alineamiento a Pilares Estratégicos */}
        <div style={cardStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <Target size={17} style={{ color: '#0B4670' }} />
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#0B4670' }}>
              3. Alineamiento a Pilares Estratégicos
            </h3>
          </div>
          <p style={{ margin: '0 0 12px 0', fontSize: 11.5, color: '#7893A8' }}>
            Mide dónde se concentra el esfuerzo TI respecto a los objetivos estratégicos del Directorio.
          </p>
          <div style={{ width: '100%', height: Math.max(320, pilarData.length * 38 + 40) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={pilarData}
                layout="vertical"
                margin={{ top: 8, right: 48, left: 10, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#F3F7FA" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#7893A8' }} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={215}
                  interval={0}
                  tick={{ fontSize: 11, fill: '#0B4670', fontWeight: 600 }}
                />
                <Tooltip content={<ExecTooltip valueSuffix=" inic." />} />
                <Bar
                  dataKey="count"
                  name="Iniciativas"
                  radius={[0, 6, 6, 0]}
                  cursor="pointer"
                  onClick={(barData: any) => {
                    const row = barData?.payload || barData;
                    if (!row?.items) return;
                    const activeItems = (row.items as Iniciativa[]).filter(
                      i => i.etapa_actual !== 'eliminadas' && i.etapa_actual !== 'detenido'
                    );
                    if (activeItems.length === 0) return;
                    onOpenDrilldown({
                      title: `Pilar Estratégico: ${row.name}`,
                      subtitle: `Iniciativas activas alineadas al pilar "${row.name}"`,
                      items: activeItems,
                    });
                  }}
                >
                  {pilarData.map((_, idx) => (
                    <Cell key={idx} fill={CHART_COLORS[(idx + 2) % CHART_COLORS.length]} />
                  ))}
                  <LabelList dataKey="count" position="right" style={{ fontSize: 11, fontWeight: 700, fill: '#0B4670' }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* FILA DE GRÁFICOS 4 Y 5: PIPELINE POR ETAPA + TENDENCIA MENSUAL      */}
      {/* =================================================================== */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))',
          gap: 16,
        }}
      >
        {/* GRÁFICO 4: Salud del Pipeline por Etapa */}
        <div style={cardStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <Layers size={17} style={{ color: '#00B8B2' }} />
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#0B4670' }}>
              4. Embudo y Salud del Pipeline por Etapa
            </h3>
          </div>
          <p style={{ margin: '0 0 12px 0', fontSize: 11.5, color: '#7893A8' }}>
            Concentración de iniciativas en cada etapa del flujo para detectar cuellos de botella.
          </p>
          <div style={{ width: '100%', height: 310 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={etapaData} margin={{ top: 18, right: 16, left: 0, bottom: 55 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F3F7FA" vertical={false} />
                <XAxis
                  dataKey="name"
                  interval={0}
                  angle={-30}
                  textAnchor="end"
                  height={65}
                  tick={{ fontSize: 10.5, fill: '#334155', fontWeight: 600 }}
                />
                <YAxis tick={{ fontSize: 11, fill: '#7893A8' }} />
                <Tooltip content={<ExecTooltip valueSuffix=" inic." />} />
                <Bar
                  dataKey="count"
                  name="Iniciativas"
                  radius={[6, 6, 0, 0]}
                  cursor="pointer"
                  onClick={(barData: any) => {
                    const row = barData?.payload || barData;
                    if (!row?.items) return;
                    if (row.id === 'eliminadas' || row.id === 'detenido') return;
                    const activeItems = (row.items as Iniciativa[]).filter(
                      i => i.etapa_actual !== 'eliminadas' && i.etapa_actual !== 'detenido'
                    );
                    if (activeItems.length === 0) return;
                    onOpenDrilldown({
                      title: `Etapa: ${row.name}`,
                      subtitle: `Iniciativas actualmente en la etapa "${row.name}" (${row.pct}% del total)`,
                      items: activeItems,
                    });
                  }}
                >
                  {etapaData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                  <LabelList dataKey="count" position="top" style={{ fontSize: 11, fontWeight: 700, fill: '#0B4670' }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* GRÁFICO 5: Tendencia Mensual de Demanda vs Avance */}
        <div style={cardStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <TrendingUp size={17} style={{ color: '#FC6246' }} />
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#0B4670' }}>
              5. Evolución Mensual: Ingreso de Demanda vs Avanzadas
            </h3>
          </div>
          <p style={{ margin: '0 0 12px 0', fontSize: 11.5, color: '#7893A8' }}>
            Comportamiento mensual del portafolio (iniciativas registradas vs planificadas/implementadas).
          </p>
          <div style={{ width: '100%', height: 310 }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={tendenciaData}
                margin={{ top: 16, right: 16, left: 0, bottom: 16 }}
                onClick={(state: any) => {
                  const row = state?.activePayload?.[0]?.payload;
                  if (!row?.items) return;
                  const activeItems = (row.items as Iniciativa[]).filter(
                    i => i.etapa_actual !== 'eliminadas' && i.etapa_actual !== 'detenido'
                  );
                  if (activeItems.length === 0) return;
                  onOpenDrilldown({
                    title: `Mes: ${row.label} (${row.monthKey})`,
                    subtitle: `Iniciativas activas registradas o planificadas en ${row.label}`,
                    items: activeItems,
                  });
                }}
              >
                <defs>
                  <linearGradient id="execAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#07698E" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#07698E" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#F3F7FA" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#3B5B75' }} />
                <YAxis tick={{ fontSize: 11, fill: '#7893A8' }} />
                <Tooltip content={<ExecTooltip valueSuffix=" inic." />} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Area
                  type="monotone"
                  dataKey="registradas"
                  name="Total Registradas"
                  stroke="#07698E"
                  strokeWidth={2.5}
                  fill="url(#execAreaGrad)"
                  cursor="pointer"
                />
                <Line
                  type="monotone"
                  dataKey="avanzadas"
                  name="Planificadas / Implementadas"
                  stroke="#00B8B2"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#00B8B2' }}
                  cursor="pointer"
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* GRÁFICO 6: MATRIZ DE COMPLEJIDAD Y CUMPLIMIENTO SOX POR VP (TOP 10) */}
      {/* =================================================================== */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <Activity size={17} style={{ color: '#f59e0b' }} />
          <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#0B4670' }}>
            6. Riesgo y Gobernanza por VP: Impacto SOX y Alta Complejidad (Top 10 VPs)
          </h3>
        </div>
        <p style={{ margin: '0 0 12px 0', fontSize: 11.5, color: '#7893A8' }}>
          Visibilidad de cumplimiento regulatorio (SOX) y carga técnica de alta complejidad por Vicepresidencia.
        </p>
        <div style={{ width: '100%', height: Math.max(360, complejidadSoxData.length * 42 + 60) }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={complejidadSoxData}
              layout="vertical"
              margin={{ top: 8, right: 40, left: 16, bottom: 12 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#F3F7FA" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 11, fill: '#7893A8' }} />
              <YAxis
                type="category"
                dataKey="vp"
                width={230}
                interval={0}
                tick={{ fontSize: 11, fill: '#0B4670', fontWeight: 600 }}
              />
              <Tooltip content={<ExecTooltip valueSuffix=" inic." />} />
              <Legend verticalAlign="top" height={36} wrapperStyle={{ fontSize: 11, paddingBottom: 8 }} />
              <Bar
                dataKey="soxSi"
                name="Impacto SOX: SÍ"
                fill="#f59e0b"
                radius={[0, 4, 4, 0]}
                cursor="pointer"
                onClick={(barData: any) => {
                  const row = barData?.payload || barData;
                  if (!row?.items) return;
                  onOpenDrilldown({
                    title: `VP: ${row.vp} — Impacto SOX`,
                    subtitle: `Iniciativas con impacto regulatorio SOX en ${row.vp}`,
                    items: (row.items as Iniciativa[]).filter(i => i.impacto_sox === 'SI'),
                  });
                }}
              />
              <Bar
                dataKey="altaComplejidad"
                name="Complejidad Alta"
                fill="#FC6246"
                radius={[0, 4, 4, 0]}
                cursor="pointer"
                onClick={(barData: any) => {
                  const row = barData?.payload || barData;
                  if (!row?.items) return;
                  onOpenDrilldown({
                    title: `VP: ${row.vp} — Alta Complejidad`,
                    subtitle: `Iniciativas de complejidad alta en ${row.vp}`,
                    items: (row.items as Iniciativa[]).filter(i =>
                      String(i.complejidad || '').toLowerCase().includes('alt')
                    ),
                  });
                }}
              />
              <Bar
                dataKey="soxNo"
                name="Estándar (No SOX)"
                fill="#07698E"
                radius={[0, 4, 4, 0]}
                cursor="pointer"
                onClick={(barData: any) => {
                  const row = barData?.payload || barData;
                  if (!row?.items) return;
                  onOpenDrilldown({
                    title: `VP: ${row.vp} — Estándar (No SOX)`,
                    subtitle: `Iniciativas sin impacto SOX en ${row.vp}`,
                    items: (row.items as Iniciativa[]).filter(i => i.impacto_sox !== 'SI'),
                  });
                }}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* =================================================================== */}
      {/* GRÁFICO 7: EVOLUCIÓN DE INICIATIVAS ELIMINADAS (DEPURACIÓN INICIAL) */}
      {/* =================================================================== */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 10 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Trash2 size={17} style={{ color: '#FC6246' }} />
              <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#0B4670' }}>
                7. Evolución de Iniciativas Eliminadas en el Tiempo (Depuración Temprana)
              </h3>
            </div>
            <p style={{ margin: '3px 0 0 0', fontSize: 11.5, color: '#7893A8' }}>
              Muestra cronológicamente cuándo ocurrieron las eliminaciones (según fecha de eliminación o registro) frente a las activas, evidenciando su concentración al inicio.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#C93B22', background: '#FFF1EE', border: '1px solid #FCA897', padding: '4px 10px', borderRadius: 20 }}>
              {eliminadasTimelineData.totalElim} eliminadas en total
            </span>
            {eliminadasTimelineData.totalElim > 0 && (
              <span style={{ fontSize: 11, fontWeight: 700, color: '#92400e', background: '#fffbeb', border: '1px solid #fde68a', padding: '4px 10px', borderRadius: 20 }}>
                {eliminadasTimelineData.firstHalfPct}% en la primera mitad del periodo
              </span>
            )}
          </div>
        </div>

        {eliminadasTimelineData.totalElim === 0 ? (
          <div style={{ textAlign: 'center', padding: '28px 16px', color: '#7893A8', fontSize: 12 }}>
            No hay iniciativas eliminadas en el filtro actual (desmarca "Solo Portafolio Activo" si deseas visualizarlas).
          </div>
        ) : (
          <div style={{ width: '100%', height: 290 }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={eliminadasTimelineData.rows}
                margin={{ top: 18, right: 20, left: 0, bottom: 12 }}
                onClick={(state: any) => {
                  const row = state?.activePayload?.[0]?.payload;
                  if (!row?.eliminadasItems?.length) return;
                  onOpenDrilldown({
                    title: `Eliminadas en ${row.label} (${row.monthKey})`,
                    subtitle: `${row.eliminadasItems.length} iniciativas eliminadas en este periodo`,
                    items: row.eliminadasItems,
                  });
                }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#F3F7FA" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#3B5B75', fontWeight: 600 }} />
                <YAxis tick={{ fontSize: 11, fill: '#7893A8' }} />
                <Tooltip content={<ExecTooltip valueSuffix=" inic." />} />
                <Legend verticalAlign="top" height={32} wrapperStyle={{ fontSize: 11 }} />
                <Bar
                  dataKey="eliminadas"
                  name="Iniciativas Eliminadas"
                  fill="#FC6246"
                  radius={[5, 5, 0, 0]}
                  cursor="pointer"
                  onClick={(barData: any) => {
                    const row = barData?.payload || barData;
                    if (!row?.eliminadasItems?.length) return;
                    onOpenDrilldown({
                      title: `Eliminadas en ${row.label} (${row.monthKey})`,
                      subtitle: `${row.eliminadasItems.length} iniciativas eliminadas en este periodo`,
                      items: row.eliminadasItems,
                    });
                  }}
                >
                  <LabelList
                    dataKey="eliminadas"
                    position="top"
                    formatter={(v: any) => (Number(v) > 0 ? v : '')}
                    style={{ fontSize: 11, fontWeight: 800, fill: '#C93B22' }}
                  />
                </Bar>
                <Line
                  type="monotone"
                  dataKey="activas"
                  name="Iniciativas Activas Registradas"
                  stroke="#07698E"
                  strokeWidth={2}
                  dot={{ r: 3, fill: '#07698E' }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* TABLA RESUMEN EJECUTIVA POR VP (PARA DIRECTORIO)                    */}
      {/* =================================================================== */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#0B4670' }}>
              Resumen Ejecutivo Consolidado por Vicepresidencia
            </h3>
            <p style={{ margin: '2px 0 0 0', fontSize: 11.5, color: '#7893A8' }}>
              Haz clic en los encabezados para ordenar o en cualquier fila para abrir el pop-up interactivo.
            </p>
          </div>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#0B4670', background: '#E6F3F7', padding: '4px 10px', borderRadius: 20 }}>
            {vpChartData.length} Vicepresidencias
          </span>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ background: '#F3F7FA', borderBottom: '2px solid #DCE6EE', textAlign: 'left', color: '#3B5B75' }}>
                {[
                  { key: 'vp' as const, label: 'Vicepresidencia Solicitante', align: 'left' as const },
                  { key: 'total' as const, label: 'Total', align: 'right' as const },
                  { key: 'share' as const, label: '% Part.', align: 'right' as const },
                  { key: 'definicion' as const, label: 'Definición', align: 'right' as const },
                  { key: 'aprobacion' as const, label: 'Aprobación', align: 'right' as const },
                  { key: 'ejecucion' as const, label: 'Ejecución', align: 'right' as const },
                  { key: 'completado' as const, label: 'Entregadas', align: 'right' as const },
                  { key: 'inversionSoles' as const, label: 'Inversión (S/)', align: 'right' as const },
                ].map(col => {
                  const isActive = vpTableSortField === col.key;
                  return (
                    <th
                      key={col.key}
                      onClick={() => handleVpTableSort(col.key)}
                      style={{
                        padding: '10px 12px',
                        fontWeight: 700,
                        textAlign: col.align,
                        cursor: 'pointer',
                        userSelect: 'none',
                        whiteSpace: 'nowrap',
                        color: isActive ? '#0B4670' : '#3B5B75',
                      }}
                      title={`Ordenar por ${col.label}`}
                    >
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: col.align === 'right' ? 'flex-end' : 'flex-start',
                          gap: 4,
                        }}
                      >
                        {col.label}
                        {isActive ? (
                          vpTableSortDir === 'asc' ? <ChevronUp size={13} /> : <ChevronDown size={13} />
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
              {sortedVpTableData.map((row, idx) => {
                const share = data.length > 0 ? ((row.total / data.length) * 100).toFixed(1) : '0.0';
                return (
                  <tr
                    key={row.vp}
                    onClick={() =>
                      onOpenDrilldown({
                        title: `Detalle VP: ${row.vp}`,
                        subtitle: `${row.total} iniciativas registradas para ${row.vp}`,
                        items: row.items,
                      })
                    }
                    style={{
                      borderBottom: '1px solid #F3F7FA',
                      backgroundColor: idx % 2 === 0 ? '#ffffff' : '#F3F7FA',
                      cursor: 'pointer',
                    }}
                    onMouseOver={e => (e.currentTarget.style.backgroundColor = '#E6F3F7')}
                    onMouseOut={e => (e.currentTarget.style.backgroundColor = idx % 2 === 0 ? '#ffffff' : '#F3F7FA')}
                  >
                    <td style={{ padding: '10px 12px', fontWeight: 700, color: '#0B4670' }}>{row.vp}</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 800, color: '#0B4670' }}>{row.total}</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', color: '#3B5B75' }}>{share}%</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', color: '#b45309' }}>{row.definicion}</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', color: '#0B4670' }}>{row.aprobacion}</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', color: '#0B4670' }}>{row.ejecucion}</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', color: '#007E7A', fontWeight: 700 }}>{row.completado}</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600, color: '#0B4670' }}>
                      {formatSoles(row.inversionSoles)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
