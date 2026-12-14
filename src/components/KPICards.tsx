import React, { useMemo } from 'react';
import { Iniciativa } from '../types';
import { Activity, AlertCircle, Banknote, Briefcase, ShieldAlert } from 'lucide-react';
import { formatSoles } from '../lib/utils';

interface KPICardsProps {
  iniciativas: Iniciativa[];
  mode?: 'demanda' | 'planificadas';
}

export function KPICards({ iniciativas: all, mode = 'demanda' }: KPICardsProps) {
  const isPlanificadas = mode === 'planificadas';

  const kpis = useMemo(() => {
    if (isPlanificadas) {
      const total = all.length;
      const porIniciar = all.filter(i => i.etapa_actual === 'por_iniciar').length;
      const enEjecucion = all.filter(i => i.etapa_actual === 'en_ejecucion').length;
      const terminado = all.filter(i => i.etapa_actual === 'terminado').length;
      const detenido = all.filter(i => i.etapa_actual === 'detenido').length;
      const costoTotalSoles = all.reduce((sum, i) => sum + (i.costo_soles ?? 0), 0);

      return {
        total,
        porIniciar,
        enEjecucion,
        terminado,
        detenido,
        costoTotalSoles,
      };
    }

    // Excluir eliminadas de todos los cálculos de KPI para el modo Demanda
    const activas = all.filter(i => i.etapa_actual !== 'eliminadas');
    const eliminadas = all.filter(i => i.etapa_actual === 'eliminadas');

    const sinEstimar = activas.filter(i =>
      ['registro_incompleto', 'por_estimar'].includes(i.etapa_actual)
    ).length;

    const etapasConPresupuestoComprometido = ['por_planificar', 'aprobar_planificacion', 'planificadas', 'implementadas'];
    const etapasEnEvaluacion = ['por_aprobar_estimacion', 'por_habilitar_presupuesto'];

    const presComprometido = activas
      .filter(i => etapasConPresupuestoComprometido.includes(i.etapa_actual) && i.costo_soles)
      .reduce((sum, i) => sum + (i.costo_soles ?? 0), 0);

    const presEvaluacion = activas
      .filter(i => etapasEnEvaluacion.includes(i.etapa_actual) && i.costo_soles)
      .reduce((sum, i) => sum + (i.costo_soles ?? 0), 0);

    const soxCount = activas.filter(i => i.impacto_sox === 'SI').length;

    return {
      totalActivas: activas.length,
      sinEstimar,
      presComprometido,
      presEvaluacion,
      soxCount,
      eliminadas: eliminadas.length,
    };
  }, [all, isPlanificadas]);

  const formatPresupuesto = (val: number) => {
    if (val === 0) return 'S/ 0';
    if (val >= 1_000_000) return `S/ ${(val / 1_000_000).toFixed(1)}M`;
    if (val >= 1_000) return `S/ ${Math.round(val / 1_000)}k`;
    return formatSoles(val);
  };

  if (isPlanificadas) {
    const pkpis = kpis as {
      total: number;
      porIniciar: number;
      enEjecucion: number;
      terminado: number;
      detenido: number;
      costoTotalSoles: number;
    };
    return (
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
        <Card
          title="Total Requerimientos"
          value={pkpis.total}
          subtitle="En el archivo de planificadas"
          icon={<Briefcase size={18} className="text-[#0B4670]" />}
          accentColor="#0B4670"
        />
        <Card
          title="Por Iniciar"
          value={pkpis.porIniciar}
          subtitle="Pendientes de comenzar"
          icon={<AlertCircle size={18} className="text-[#07698E]" />}
          accentColor="#07698E"
        />
        <Card
          title="En Ejecución"
          value={pkpis.enEjecucion}
          subtitle="Trabajo en progreso"
          icon={<Activity size={18} className="text-[#07698E]" />}
          accentColor="#07698E"
        />
        <Card
          title="Terminados"
          value={pkpis.terminado}
          subtitle="Entregas completadas"
          icon={<Banknote size={18} className="text-[#00B8B2]" />}
          accentColor="#00B8B2"
        />
        <Card
          title="Detenidos"
          value={pkpis.detenido}
          subtitle="Requerimientos pausados"
          icon={<ShieldAlert size={18} className="text-[#FC6246]" />}
          accentColor="#FC6246"
          highlight={pkpis.detenido > 0}
        />
      </div>
    );
  }

  const dKpis = kpis as {
    totalActivas: number;
    sinEstimar: number;
    presComprometido: number;
    presEvaluacion: number;
    soxCount: number;
    eliminadas: number;
  };

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
      <Card
        title="Iniciativas Activas"
        value={dKpis.totalActivas}
        subtitle="Excluye eliminadas"
        icon={<Activity size={18} className="text-[#0B4670]" />}
        accentColor="#0B4670"
      />
      <Card
        title="Sin Estimar"
        value={dKpis.sinEstimar}
        subtitle="Fases iniciales del pipeline"
        icon={<AlertCircle size={18} className="text-[#FC6246]" />}
        accentColor="#FC6246"
        highlight={dKpis.sinEstimar > 20}
      />
      <Card
        title="Presup. Comprometido"
        value={formatPresupuesto(dKpis.presComprometido)}
        subtitle="En planificación activa"
        icon={<Banknote size={18} className="text-[#00B8B2]" />}
        accentColor="#00B8B2"
      />
      <Card
        title="Presup. en Evaluación"
        value={formatPresupuesto(dKpis.presEvaluacion)}
        subtitle="Pendiente de aprobación"
        icon={<Briefcase size={18} className="text-[#07698E]" />}
        accentColor="#07698E"
      />
      <Card
        title="Impacto SOX"
        value={dKpis.soxCount}
        subtitle="Requieren control regulatorio"
        icon={<ShieldAlert size={18} className="text-[#FC6246]" />}
        accentColor="#FC6246"
        highlight={dKpis.soxCount > 0}
      />
    </div>
  );
}

interface CardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: React.ReactNode;
  accentColor?: string;
  highlight?: boolean;
}

function Card({ title, value, subtitle, icon, accentColor, highlight }: CardProps) {
  return (
    <div
      className={`bg-white rounded-xl border p-5 flex flex-col hover:shadow-md transition-shadow ${
        highlight ? 'border-[#FC6246]/40 shadow-sm' : 'border-[#DCE6EE] shadow-sm'
      }`}
    >
      <div className="flex justify-between items-start">
        <span className="text-[11px] font-semibold text-[#7893A8] uppercase tracking-wider leading-tight">
          {title}
        </span>
        <div
          className="p-2 rounded-lg flex-shrink-0"
          style={{ backgroundColor: accentColor ? `${accentColor}18` : '#F3F7FA' }}
        >
          {icon}
        </div>
      </div>
      <div className="mt-3 text-2xl font-bold text-[#0B4670] leading-none">{value}</div>
      {subtitle && (
        <div className="mt-1.5 text-[11px] text-[#7893A8] font-medium">{subtitle}</div>
      )}
    </div>
  );
}
