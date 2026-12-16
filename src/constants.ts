import { EtapaPipeline, FilterState } from './types';

/** Mapeo de nombres de hoja Excel → etapa del pipeline. */
export const HOJAS_OPERATIVAS: Record<string, EtapaPipeline> = {
  'Registro incompleto':      'registro_incompleto',
  'Por estimar':              'por_estimar',
  'Por aprobar estimacion':   'por_aprobar_estimacion',
  'Por Reestimar ':           'por_reestimar',
  'Por habilitar presup.':    'por_habilitar_presupuesto',
  'Por planificar':           'por_planificar',
  'Aprobar Planificación':    'aprobar_planificacion',
  'Planificadas':             'planificadas',
  'Implementadas':            'implementadas',
  'Eliminados':               'eliminadas',
};


export interface EtapaConfig {
  id: EtapaPipeline;
  /** Etiqueta corta para el pipeline y badges. */
  label: string;
  /** Color primario hex para gráficos y estilos inline. */
  color: string;
  /** Color de fondo suave (hex) para badges. */
  bgColor: string;
  /** Color de texto (hex) para badges. */
  textColor: string;
  /** Si es true, la etapa es terminal y no forma parte del flujo normal. */
  isTerminal?: boolean;
}

/**
 * Configuración visual y de negocio de cada etapa.
 * El orden de este array refleja el flujo de progresión del pipeline.
 */
export const ETAPAS_CONFIG: EtapaConfig[] = [
  { id: 'registro_incompleto',       label: 'Registro Incompleto', color: '#FC6246', bgColor: '#FFF1EE', textColor: '#C93B22' },
  { id: 'por_estimar',               label: 'Por Estimar',         color: '#FC6246', bgColor: '#FFF1EE', textColor: '#C93B22' },
  { id: 'por_aprobar_estimacion',    label: 'Por Aprobar Est.',    color: '#FC6246', bgColor: '#FFF1EE', textColor: '#C93B22' },
  { id: 'por_reestimar',             label: 'Por Reestimar',       color: '#FC6246', bgColor: '#FFF1EE', textColor: '#C93B22' },
  { id: 'por_habilitar_presupuesto', label: 'Hab. Presup.',        color: '#FC6246', bgColor: '#FFF1EE', textColor: '#C93B22' },
  { id: 'por_planificar',            label: 'Por Planificar',      color: '#FC6246', bgColor: '#FFF1EE', textColor: '#C93B22' },
  { id: 'aprobar_planificacion',     label: 'Aprobar Plan.',       color: '#FC6246', bgColor: '#FFF1EE', textColor: '#C93B22' },
  { id: 'planificadas',              label: 'Planificadas',        color: '#FC6246', bgColor: '#FFF1EE', textColor: '#C93B22' },
  { id: 'implementadas',             label: 'Implementadas',       color: '#FC6246', bgColor: '#FFF1EE', textColor: '#C93B22' },
  { id: 'eliminadas',                label: 'Eliminadas',          color: '#FC6246', bgColor: '#FFF1EE', textColor: '#C93B22', isTerminal: true },
];


/** Mapa id → EtapaConfig para acceso en O(1). */
export const ETAPAS_MAP = new Map<EtapaPipeline, EtapaConfig>(
  ETAPAS_CONFIG.map(e => [e.id, e])
);

/**
 * Configuración visual y de negocio de cada etapa para el modo Planificadas.
 */
export const ETAPAS_PLANIFICADAS_CONFIG: EtapaConfig[] = [
  { id: 'por_iniciar',  label: 'Por Iniciar',  color: '#FC6246', bgColor: '#FFF1EE', textColor: '#C93B22' },
  { id: 'en_ejecucion', label: 'En Ejecución', color: '#FC6246', bgColor: '#FFF1EE', textColor: '#C93B22' },
  { id: 'terminado',   label: 'Terminado',   color: '#FC6246', bgColor: '#FFF1EE', textColor: '#C93B22' },
  { id: 'detenido',    label: 'Detenido',    color: '#FC6246', bgColor: '#FFF1EE', textColor: '#C93B22' },
];

/** Mapa id → EtapaConfig para el modo Planificadas. */
export const ETAPAS_PLANIFICADAS_MAP = new Map<EtapaPipeline, EtapaConfig>(
  ETAPAS_PLANIFICADAS_CONFIG.map(e => [e.id, e])
);

/**
 * Valor centinela que representa campos vacíos, nulos o en blanco en los filtros.
 * Permite al usuario filtrar explícitamente por iniciativas sin ese campo asignado.
 */
export const EMPTY_SENTINEL = '__SIN_ASIGNAR__';

/** Etiqueta visible para el centinela vacío. */
export const EMPTY_LABEL = '(Sin asignar)';

/** Estado inicial de filtros: todos los arrays vacíos (sin filtro). */
export const INITIAL_FILTERS: FilterState = {
  etapas:           [],
  instituciones:    [],
  pilares:          [],
  complejidades:    [],
  it_bps:           [],
  vp_solicitantes:  [],
  direcciones_solicitantes: [],
  lideres_dominio:  [],
  tipos_recurso:    [],
  prioridades_brm:  [],
  impacto_sox: [],
  proyecto_spo: [],
  estabilizacion_sis: [],
  aprobar_estimacion: [],
  presupuesto_habilitado: [],
  planificacion_aprobada: [],
  busqueda: '',
  fecha_inicio_estimacion_meses: [],
  fecha_inicio_estimacion_desde: '',
  fecha_inicio_estimacion_hasta: '',
  fecha_fin_estimacion_meses: [],
  fecha_fin_estimacion_desde: '',
  fecha_fin_estimacion_hasta: '',
  fecha_inicio_reestimacion_meses: [],
  fecha_inicio_reestimacion_desde: '',
  fecha_inicio_reestimacion_hasta: '',
  fecha_fin_reestimacion_meses: [],
  fecha_fin_reestimacion_desde: '',
  fecha_fin_reestimacion_hasta: '',
  fecha_inicio_planificada_meses: [],
  fecha_inicio_planificada_desde: '',
  fecha_inicio_planificada_hasta: '',
  fecha_fin_planificada_meses: [],
  fecha_fin_planificada_desde: '',
  fecha_fin_planificada_hasta: '',
};
