import {
  Activity,
  ChevronDown,
  ChevronUp,
  Orbit,
  Pause,
  Play,
  RotateCcw,
  Zap,
} from 'lucide-react';
import {
  BlackHoleMetrics,
  BlackHoleParams,
  BoostMetrics,
  BoostParams,
  DiamondMetrics,
  DiamondParams,
  ExperimentMode,
  UVMetrics,
  UVParams,
} from '../physics/nullConePhysics';
import { PhysicsCharts } from './PhysicsCharts';

interface ControlDockProps {
  mode: ExperimentMode;
  collapsed: boolean;
  showChart: boolean;
  paused: boolean;
  autoOrbit: boolean;
  diamondParams: DiamondParams;
  diamondMetrics: DiamondMetrics;
  boostParams: BoostParams;
  boostMetrics: BoostMetrics;
  uvParams: UVParams;
  uvMetrics: UVMetrics;
  bhParams: BlackHoleParams;
  bhMetrics: BlackHoleMetrics;
  onToggleCollapsed: () => void;
  onToggleChart: () => void;
  onTogglePaused: () => void;
  onToggleAutoOrbit: () => void;
  onResetCurrent: () => void;
  onInjectRandomPulse: () => void;
  onChangeDiamond: (patch: Partial<DiamondParams>) => void;
  onChangeBoost: (patch: Partial<BoostParams>) => void;
  onChangeUV: (patch: Partial<UVParams>) => void;
  onChangeBH: (patch: Partial<BlackHoleParams>) => void;
}

interface SliderFieldProps {
  id: string;
  label: string;
  valueDisplay: string;
  min: number;
  max: number;
  step: number;
  value: number;
  accent?: 'sky' | 'amber';
  onChange: (val: number) => void;
}

function SliderField({
  id,
  label,
  valueDisplay,
  min,
  max,
  step,
  value,
  accent = 'sky',
  onChange,
}: SliderFieldProps) {
  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-baseline justify-between gap-2 mb-0.5">
        <label htmlFor={id} className="text-[11px] font-medium text-slate-300 truncate">
          {label}
        </label>
        <span
          className={`font-mono-tabular text-[11px] font-medium shrink-0 ${
            accent === 'amber' ? 'text-amber-300' : 'text-sky-300'
          }`}
        >
          {valueDisplay}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className={`physics-slider ${accent === 'amber' ? 'amber' : ''}`}
      />
    </div>
  );
}

export function ControlDock({
  mode,
  collapsed,
  showChart,
  paused,
  autoOrbit,
  diamondParams,
  diamondMetrics,
  boostParams,
  boostMetrics,
  uvParams,
  uvMetrics,
  bhParams,
  bhMetrics,
  onToggleCollapsed,
  onToggleChart,
  onTogglePaused,
  onToggleAutoOrbit,
  onResetCurrent,
  onInjectRandomPulse,
  onChangeDiamond,
  onChangeBoost,
  onChangeUV,
  onChangeBH,
}: ControlDockProps) {
  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center px-3 pb-3 sm:px-5 sm:pb-4"
      data-testid="control-dock-wrapper"
    >
      {/* Collapse / Expand Pill Tab pinned cleanly to top of dock */}
      <button
        type="button"
        onClick={onToggleCollapsed}
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Show controls' : 'Hide controls'}
        className="pointer-events-auto mb-1.5 inline-flex min-h-[34px] items-center gap-1.5 rounded-t-lg border border-slate-700/80 bg-[#0b1220] px-3.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 hover:text-white focus-visible:outline-2 focus-visible:outline-sky-400 whitespace-nowrap"
      >
        {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        <span>{collapsed ? 'Show Controls' : 'Hide Controls'}</span>
      </button>

      {/* Main Dock Container — uses solid/rgba surface (no backdrop-blur over WebGL) */}
      <div
        className={`pointer-events-auto w-full max-w-[940px] rounded-2xl border border-slate-800/95 bg-[#0a101ee6] shadow-2xl transition-all duration-200 ease-out ${
          collapsed
            ? 'max-h-0 overflow-hidden border-transparent opacity-0 pointer-events-none py-0'
            : 'max-h-[46vh] sm:max-h-[420px] opacity-100'
        }`}
      >
        <div className="thin-scroll max-h-[46vh] sm:max-h-[420px] overflow-y-auto px-4 py-3.5 sm:px-5 sm:py-4">
          {/* Expandable Live Physics Chart */}
          {showChart && (
            <div className="mb-3.5 border-b border-slate-800/90 pb-3">
              <PhysicsCharts
                mode={mode}
                diamondParams={diamondParams}
                diamondMetrics={diamondMetrics}
                boostParams={boostParams}
                boostMetrics={boostMetrics}
                uvMetrics={uvMetrics}
                bhParams={bhParams}
                bhMetrics={bhMetrics}
              />
            </div>
          )}

          {/* Mode-Specific Interactive Physics Sliders */}
          {mode === 'diamond' && (
            <div className="grid grid-cols-2 gap-x-3.5 gap-y-2 sm:gap-x-5 sm:gap-y-2.5 lg:grid-cols-4">
              <SliderField
                id="slider-z1"
                label="Shear (+ z¹)"
                valueDisplay={diamondParams.z1Amp.toFixed(2)}
                min={0}
                max={1.25}
                step={0.02}
                value={diamondParams.z1Amp}
                accent="amber"
                onChange={(v) => onChangeDiamond({ z1Amp: v })}
              />
              <SliderField
                id="slider-z2"
                label="Shear (× z²)"
                valueDisplay={diamondParams.z2Amp.toFixed(2)}
                min={0}
                max={1.25}
                step={0.02}
                value={diamondParams.z2Amp}
                accent="amber"
                onChange={(v) => onChangeDiamond({ z2Amp: v })}
              />
              <SliderField
                id="slider-rho"
                label="Radius ρ_S"
                valueDisplay={`${diamondParams.rhoS.toFixed(2)} ℓ`}
                min={1.0}
                max={3.2}
                step={0.05}
                value={diamondParams.rhoS}
                onChange={(v) => onChangeDiamond({ rhoS: v })}
              />
              <SliderField
                id="slider-eps"
                label="Cap Cutoff ε"
                valueDisplay={diamondParams.epsilon.toFixed(2)}
                min={0.08}
                max={0.42}
                step={0.02}
                value={diamondParams.epsilon}
                onChange={(v) => onChangeDiamond({ epsilon: v })}
              />
            </div>
          )}

          {mode === 'boost' && (
            <div className="grid grid-cols-2 gap-x-3.5 gap-y-2 sm:gap-x-5 sm:gap-y-2.5 lg:grid-cols-4">
              <SliderField
                id="slider-rapidity"
                label="Rapidity η"
                valueDisplay={boostParams.rapidity >= 0 ? `+${boostParams.rapidity.toFixed(2)}` : boostParams.rapidity.toFixed(2)}
                min={-2.8}
                max={2.8}
                step={0.05}
                value={boostParams.rapidity}
                accent="amber"
                onChange={(v) => onChangeBoost({ rapidity: v })}
              />
              <SliderField
                id="slider-clock-bound"
                label="Clock Bound ℓ(D)"
                valueDisplay={`${boostParams.maxClockL.toFixed(2)}`}
                min={1.4}
                max={5.0}
                step={0.1}
                value={boostParams.maxClockL}
                onChange={(v) => onChangeBoost({ maxClockL: v })}
              />
              <SliderField
                id="slider-dist"
                label="Insertion Dist. d"
                valueDisplay={boostParams.insertionDist.toFixed(2)}
                min={0.15}
                max={0.75}
                step={0.02}
                value={boostParams.insertionDist}
                onChange={(v) => onChangeBoost({ insertionDist: v })}
              />
              <SliderField
                id="slider-sb"
                label="Area Peak s_b"
                valueDisplay={boostParams.gaussianCenterS.toFixed(1)}
                min={4}
                max={36}
                step={0.5}
                value={boostParams.gaussianCenterS}
                accent="amber"
                onChange={(v) => onChangeBoost({ gaussianCenterS: v })}
              />
            </div>
          )}

          {mode === 'uv' && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:gap-x-6 sm:gap-y-2.5">
              <SliderField
                id="slider-uv-s"
                label="Area s = A/4G_Nħ"
                valueDisplay={uvParams.sArea.toFixed(2)}
                min={0.6}
                max={10.0}
                step={0.1}
                value={uvParams.sArea}
                onChange={(v) => onChangeUV({ sArea: v })}
              />
              <SliderField
                id="slider-uv-n"
                label="UV Mode Cutoff N"
                valueDisplay={`${uvParams.cutoffN}`}
                min={8}
                max={400}
                step={4}
                value={uvParams.cutoffN}
                accent="amber"
                onChange={(v) => onChangeUV({ cutoffN: Math.round(v) })}
              />
            </div>
          )}

          {mode === 'blackhole' && (
            <div className="grid grid-cols-2 gap-x-3.5 gap-y-2 sm:gap-x-5 sm:gap-y-2.5 lg:grid-cols-4">
              <SliderField
                id="slider-morph"
                label="ER=EPR Morph"
                valueDisplay={
                  bhParams.topologyMorph < 0.25
                    ? 'Caps'
                    : bhParams.topologyMorph > 0.75
                    ? 'Wormhole'
                    : `${Math.round(bhParams.topologyMorph * 100)}%`
                }
                min={0}
                max={1}
                step={0.02}
                value={bhParams.topologyMorph}
                accent="amber"
                onChange={(v) => onChangeBH({ topologyMorph: v })}
              />
              <SliderField
                id="slider-mass"
                label="Mass M"
                valueDisplay={`${bhParams.massPlanck.toFixed(1)} M_P`}
                min={2}
                max={40}
                step={0.5}
                value={bhParams.massPlanck}
                onChange={(v) => onChangeBH({ massPlanck: v })}
              />
              <SliderField
                id="slider-ul"
                label="Left Affine u_L"
                valueDisplay={bhParams.uLeft.toFixed(2)}
                min={0.25}
                max={2.2}
                step={0.05}
                value={bhParams.uLeft}
                onChange={(v) => onChangeBH({ uLeft: v })}
              />
              <SliderField
                id="slider-beta"
                label="Scale b = ħβ_R/2"
                valueDisplay={bhParams.wallBeta.toFixed(2)}
                min={0.45}
                max={2.2}
                step={0.05}
                value={bhParams.wallBeta}
                accent="amber"
                onChange={(v) => onChangeBH({ wallBeta: v })}
              />
            </div>
          )}

          {/* Action Toolbar Row */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/90 pt-3">
            <div className="flex flex-wrap items-center gap-2">
              {mode === 'diamond' && (
                <button
                  type="button"
                  onClick={onInjectRandomPulse}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-400 focus-visible:outline-2 focus-visible:outline-amber-300 whitespace-nowrap shrink-0"
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>Inject Shear Pulse</span>
                </button>
              )}

              {mode === 'blackhole' && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeBH({ topologyMorph: bhParams.topologyMorph > 0.5 ? 0 : 1 })
                  }
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-400 focus-visible:outline-2 focus-visible:outline-amber-300 whitespace-nowrap shrink-0"
                >
                  <span>
                    {bhParams.topologyMorph > 0.5
                      ? 'Factorize Into Disconnected Caps'
                      : 'Stitch Two-Sided Wormhole'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={onToggleChart}
                aria-pressed={showChart}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  showChart
                    ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                    : 'border-slate-700/90 bg-slate-900/70 text-slate-300 hover:border-slate-600 hover:text-white'
                }`}
              >
                <Activity className="h-3.5 w-3.5" />
                <span>{showChart ? 'Hide Plot' : 'Live Plot'}</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onTogglePaused}
                aria-label={paused ? 'Resume simulation' : 'Pause simulation'}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700/90 bg-slate-900/70 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 hover:text-white whitespace-nowrap shrink-0"
              >
                {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                <span>{paused ? 'Play' : 'Pause'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleAutoOrbit}
                aria-pressed={autoOrbit}
                aria-label="Toggle automatic camera orbit"
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  autoOrbit
                    ? 'border-sky-500/50 bg-sky-500/15 text-sky-200'
                    : 'border-slate-700/90 bg-slate-900/70 text-slate-300 hover:border-slate-600 hover:text-white'
                }`}
              >
                <Orbit className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Orbit</span>
              </button>

              <button
                type="button"
                onClick={onResetCurrent}
                aria-label="Reset parameters and camera"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700/90 bg-slate-900/70 px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-slate-600 hover:text-white whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
