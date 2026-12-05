import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen } from 'lucide-react';
import {
  BlackHoleParams,
  BoostParams,
  DiamondParams,
  ExperimentMode,
  ShearPulse,
  UVParams,
  computeBlackHolePhysics,
  computeBoostPhysics,
  computeDiamondPhysics,
  computeUVPhysics,
} from './physics/nullConePhysics';
import { NullConeViewport, ViewportSceneState } from './scene/NullConeViewport';
import { ControlDock } from './components/ControlDock';
import { PaperGuideModal } from './components/PaperGuideModal';

const DEFAULT_DIAMOND: DiamondParams = {
  epsilon: 0.16,
  rhoS: 1.9,
  z1Amp: 0.36,
  z2Amp: 0.22,
  radialMode: 1,
  maxClockL: 2.35,
  areaAnisotropy: 0.12,
};

const DEFAULT_BOOST: BoostParams = {
  rapidity: 0.85,
  maxClockL: 2.6,
  epsilon: 0.15,
  insertionDist: 0.42,
  gaussianCenterS: 14.0,
};

const DEFAULT_UV: UVParams = {
  sArea: 2.4,
  cutoffN: 120,
};

const DEFAULT_BH: BlackHoleParams = {
  massPlanck: 12.0,
  topologyMorph: 0.65,
  uLeft: 0.75,
  uRight: 0.85,
  wallBeta: 0.95,
};

const MODE_NAV: Array<{ id: ExperimentMode; label: string; shortLabel: string }> = [
  { id: 'diamond', label: 'Causal Diamond', shortLabel: 'Diamond' },
  { id: 'boost', label: 'Corner Boosts', shortLabel: 'Boosts' },
  { id: 'uv', label: 'UV Finiteness', shortLabel: 'UV Finite' },
  { id: 'blackhole', label: 'Black Hole & ER=EPR', shortLabel: 'ER=EPR' },
];

export default function App() {
  const [mode, setMode] = useState<ExperimentMode>('diamond');
  const [paused, setPaused] = useState(false);
  const [autoOrbit, setAutoOrbit] = useState(true);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [showChart, setShowChart] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [cameraResetSignal, setCameraResetSignal] = useState(0);

  const [diamondParams, setDiamondParams] = useState<DiamondParams>(DEFAULT_DIAMOND);
  const [boostParams, setBoostParams] = useState<BoostParams>(DEFAULT_BOOST);
  const [uvParams, setUvParams] = useState<UVParams>(DEFAULT_UV);
  const [bhParams, setBhParams] = useState<BlackHoleParams>(DEFAULT_BH);
  const [pulses, setPulses] = useState<ShearPulse[]>([]);
  const pulseCounterRef = useRef(1);

  // Decay injected gravitational shear wavepackets cleanly at ~15Hz only while active
  useEffect(() => {
    if (pulses.length === 0 || paused) return;
    const timer = window.setInterval(() => {
      setPulses((prev) =>
        prev
          .map((p) => ({
            ...p,
            age: p.age + 0.065,
            vCenter: Math.min(0.95, p.vCenter + 0.016),
            amplitude: p.amplitude * 0.94,
          }))
          .filter((p) => p.amplitude > 0.03)
      );
    }, 65);
    return () => window.clearInterval(timer);
  }, [pulses.length, paused]);

  // Exact physics computations (pure, deterministic, unit-tested)
  const diamondMetrics = useMemo(
    () => computeDiamondPhysics(diamondParams, pulses, 0, 36, 12),
    [diamondParams, pulses]
  );
  const boostMetrics = useMemo(() => computeBoostPhysics(boostParams), [boostParams]);
  const uvMetrics = useMemo(() => computeUVPhysics(uvParams), [uvParams]);
  const bhMetrics = useMemo(() => computeBlackHolePhysics(bhParams), [bhParams]);

  // Mutable scene state ref so React HUD updates never tear down the WebGL renderer
  const sceneStateRef = useRef<ViewportSceneState>({
    mode,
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
    pulses,
  });

  sceneStateRef.current.mode = mode;
  sceneStateRef.current.paused = paused;
  sceneStateRef.current.autoOrbit = autoOrbit;
  sceneStateRef.current.diamondParams = diamondParams;
  sceneStateRef.current.diamondMetrics = diamondMetrics;
  sceneStateRef.current.boostParams = boostParams;
  sceneStateRef.current.boostMetrics = boostMetrics;
  sceneStateRef.current.uvParams = uvParams;
  sceneStateRef.current.uvMetrics = uvMetrics;
  sceneStateRef.current.bhParams = bhParams;
  sceneStateRef.current.bhMetrics = bhMetrics;
  sceneStateRef.current.pulses = pulses;

  const handleInjectPulseAt = useCallback((vCenter: number, phiCenter: number) => {
    const id = pulseCounterRef.current++;
    setPulses((prev) => [
      ...prev.slice(-3),
      {
        id,
        vCenter,
        phiCenter,
        amplitude: 0.72,
        polarization: id % 2 === 0 ? 'cross' : 'plus',
        age: 0,
      },
    ]);
  }, []);

  const handleInjectRandomPulse = useCallback(() => {
    const id = pulseCounterRef.current++;
    const vCenter = diamondParams.epsilon + 0.18 + ((id * 0.23) % 0.45);
    const phiCenter = (id * 1.6180339) % (Math.PI * 2);
    handleInjectPulseAt(vCenter, phiCenter);
  }, [diamondParams.epsilon, handleInjectPulseAt]);

  const handleResetCurrent = useCallback(() => {
    if (mode === 'diamond') {
      setDiamondParams(DEFAULT_DIAMOND);
      setPulses([]);
    } else if (mode === 'boost') {
      setBoostParams(DEFAULT_BOOST);
    } else if (mode === 'uv') {
      setUvParams(DEFAULT_UV);
    } else {
      setBhParams(DEFAULT_BH);
    }
    setCameraResetSignal((c) => c + 1);
  }, [mode]);

  // Keyboard shortcuts: H hides/shows controls, Space pauses, 1-4 switch experiment mode, Escape closes guide
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape' && guideOpen) {
        setGuideOpen(false);
      } else if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      } else if (e.key === ' ') {
        e.preventDefault();
        setPaused((prev) => !prev);
      } else if (e.key === '1') {
        setMode('diamond');
      } else if (e.key === '2') {
        setMode('boost');
      } else if (e.key === '3') {
        setMode('uv');
      } else if (e.key === '4') {
        setMode('blackhole');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [guideOpen]);

  // Quiet top-left live physical readouts (unboxed typographic telemetry)
  const telemetryItems = useMemo(() => {
    if (mode === 'diamond') {
      return [
        {
          label: 'Clock ū*',
          value: diamondMetrics.uStarMean.toFixed(3),
          tone: diamondMetrics.inHilbertSpace ? 'text-sky-300' : 'text-rose-400',
        },
        {
          label: 'Focusing Ξ(S)',
          value: diamondMetrics.xiCornerMean.toFixed(3),
          tone: 'text-amber-300',
        },
        {
          label: 'Area A',
          value: diamondMetrics.cornerArea.toFixed(1),
          tone: 'text-slate-100',
        },
        {
          label: 'Projection P_D',
          value: diamondMetrics.inHilbertSpace ? 'Inside H_D' : 'Exceeds ℓ(D)',
          tone: diamondMetrics.inHilbertSpace ? 'text-emerald-400' : 'text-rose-400',
        },
      ];
    }
    if (mode === 'boost') {
      return [
        {
          label: 'Correlator sech²(η/2)',
          value: `${(boostMetrics.correlatorRatio * 100).toFixed(1)}%`,
          tone: 'text-sky-300',
        },
        {
          label: 'Right Shift e^η d',
          value: boostMetrics.rightInsertionPos.toFixed(2),
          tone: 'text-amber-300',
        },
        {
          label: 'Max Area s*',
          value: boostMetrics.sStarMax.toFixed(1),
          tone: 'text-slate-100',
        },
        {
          label: 'Boost Charge K',
          value: boostMetrics.boostChargeK.toFixed(2),
          tone: 'text-slate-200',
        },
      ];
    }
    if (mode === 'uv') {
      return [
        {
          label: 'Exact |Li₂ / 2s²|',
          value: uvMetrics.exactLimitMag.toFixed(4),
          tone: 'text-sky-300',
        },
        {
          label: 'Partial |A_N|',
          value: uvMetrics.exactPartialMag.toFixed(4),
          tone: 'text-emerald-400',
        },
        {
          label: 'Perturbative |A^(3)|',
          value: Math.abs(uvMetrics.perturbativeIm).toFixed(4),
          tone: 'text-amber-400',
        },
        {
          label: 'Harmonic H_N',
          value: uvMetrics.harmonicHN.toFixed(2),
          tone: 'text-slate-200',
        },
      ];
    }
    return [
      {
        label: 'S_BH = A/4G_Nħ',
        value: bhMetrics.sBekensteinHawking.toFixed(0),
        tone: 'text-sky-300',
      },
      {
        label: 'Sen Coeff c',
        value: `106/45 (${bhMetrics.senFixedMassCoeff.toFixed(3)})`,
        tone: 'text-amber-300',
      },
      {
        label: 'Shear G_σ',
        value: bhMetrics.shearCorrelator.toFixed(3),
        tone: 'text-purple-300',
      },
      {
        label: 'Area Corr.',
        value: bhMetrics.areaFluctCorrelator.toFixed(3),
        tone: 'text-slate-100',
      },
    ];
  }, [mode, diamondMetrics, boostMetrics, uvMetrics, bhMetrics]);

  return (
    <div
      className="relative h-screen w-screen overflow-hidden bg-[#060911] text-slate-100 select-none"
      data-active-mode={mode}
    >
      {/* Full-Viewport Interactive 3D WebGL Stage */}
      <main className="absolute inset-0">
        <NullConeViewport
          sceneStateRef={sceneStateRef}
          activeMode={mode}
          onInjectPulseAt={handleInjectPulseAt}
          onResetCameraSignal={cameraResetSignal}
        />
      </main>

      {/* Top Navigation Bar — Strict 3-Zone Contract, single row, compact for mobile <=15% sticky cap */}
      <header className="pointer-events-auto fixed inset-x-0 top-0 z-30 flex h-13 items-center justify-between gap-4 border-b border-slate-800/90 bg-[#070b15e6] px-4 sm:h-14 sm:gap-8 sm:px-6">
        {/* Zone 1: Brand Wordmark (single text element) */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setMode('diamond');
          }}
          className="font-display text-base font-semibold tracking-tight text-slate-50 whitespace-nowrap shrink-0 sm:text-lg"
        >
          Null Cone Gravity
        </a>

        {/* Zone 2: 4 Single-Line Mode Navigation Links (Desktop / Tablet) */}
        <nav
          aria-label="Physics experiments"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {MODE_NAV.map((item) => {
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setMode(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative py-1 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-400 ${
                  active ? 'text-sky-300' : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[15px] h-[2px] bg-sky-400"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 focus-visible:outline-2 focus-visible:outline-sky-300 whitespace-nowrap shrink-0"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>Paper Guide</span>
          </button>
        </div>
      </header>

      {/* Mobile Mode Switcher Strip (below header, compact single scrollable row on <md) */}
      <nav
        aria-label="Mobile physics experiments"
        className="md:hidden pointer-events-auto fixed inset-x-0 top-13 z-20 flex items-center gap-1 overflow-x-auto border-b border-slate-800/80 bg-[#080d19e6] px-2.5 py-1.5"
      >
        {MODE_NAV.map((item) => {
          const active = mode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setMode(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`min-h-[36px] flex-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.shortLabel}
            </button>
          );
        })}
      </nav>

      {/* Quiet Top-Left Live Physics Telemetry Strip (unboxed, clean typographic separators, zero viewport occlusion) */}
      <section
        aria-label="Live physics readouts"
        data-testid="live-telemetry"
        className="pointer-events-none fixed left-4 top-[106px] z-10 max-w-[calc(100vw-2rem)] sm:left-6 md:top-[72px]"
      >
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1.5 text-xs">
          {telemetryItems.map((item, idx) => (
            <div key={item.label} className="flex items-baseline gap-1.5">
              {idx > 0 && (
                <span aria-hidden="true" className="hidden sm:inline text-slate-600 mr-2">
                  ·
                </span>
              )}
              <span className="text-[11px] text-slate-400">{item.label}</span>
              <span className={`font-mono-tabular text-xs font-semibold ${item.tone}`}>
                {item.value}
              </span>
            </div>
          ))}
        </div>
        {mode === 'diamond' && (
          <p className="mt-1 hidden sm:block text-[11px] text-slate-500">
            Tap or click directly on the null cone to inject a localized gravitational shear wavepacket
          </p>
        )}
      </section>

      {/* Unified Collapsible Bottom Control Dock */}
      <ControlDock
        mode={mode}
        collapsed={dockCollapsed}
        showChart={showChart}
        paused={paused}
        autoOrbit={autoOrbit}
        diamondParams={diamondParams}
        diamondMetrics={diamondMetrics}
        boostParams={boostParams}
        boostMetrics={boostMetrics}
        uvParams={uvParams}
        uvMetrics={uvMetrics}
        bhParams={bhParams}
        bhMetrics={bhMetrics}
        onToggleCollapsed={() => setDockCollapsed((c) => !c)}
        onToggleChart={() => setShowChart((s) => !s)}
        onTogglePaused={() => setPaused((p) => !p)}
        onToggleAutoOrbit={() => setAutoOrbit((o) => !o)}
        onResetCurrent={handleResetCurrent}
        onInjectRandomPulse={handleInjectRandomPulse}
        onChangeDiamond={(patch) => setDiamondParams((prev) => ({ ...prev, ...patch }))}
        onChangeBoost={(patch) => setBoostParams((prev) => ({ ...prev, ...patch }))}
        onChangeUV={(patch) => setUvParams((prev) => ({ ...prev, ...patch }))}
        onChangeBH={(patch) => setBhParams((prev) => ({ ...prev, ...patch }))}
      />

      {/* Slide-over Paper Reference Guide & Original PDF Link */}
      <PaperGuideModal
        open={guideOpen}
        activeMode={mode}
        onClose={() => setGuideOpen(false)}
        onSelectMode={(m) => setMode(m)}
      />
    </div>
  );
}
