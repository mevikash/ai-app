import {
  BlackHoleMetrics,
  BlackHoleParams,
  BoostMetrics,
  BoostParams,
  DiamondMetrics,
  DiamondParams,
  ExperimentMode,
  UVMetrics,
} from '../physics/nullConePhysics';

interface PhysicsChartsProps {
  mode: ExperimentMode;
  diamondParams: DiamondParams;
  diamondMetrics: DiamondMetrics;
  boostParams: BoostParams;
  boostMetrics: BoostMetrics;
  uvMetrics: UVMetrics;
  bhParams: BlackHoleParams;
  bhMetrics: BlackHoleMetrics;
}

export function PhysicsCharts({
  mode,
  diamondParams,
  diamondMetrics,
  boostParams,
  boostMetrics,
  uvMetrics,
  bhParams,
  bhMetrics,
}: PhysicsChartsProps) {
  if (mode === 'diamond') {
    const pts = diamondMetrics.profile;
    const w = 320;
    const h = 104;
    const padL = 34;
    const padR = 12;
    const padT = 12;
    const padB = 20;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;

    const maxU = Math.max(diamondMetrics.uStarMean, diamondParams.maxClockL, 1.0) * 1.12;
    const xMap = (v: number) =>
      padL + ((v - diamondParams.epsilon) / Math.max(1e-4, 1 - diamondParams.epsilon)) * innerW;
    const yMap = (u: number) => padT + innerH - (u / maxU) * innerH;

    const shearedPath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xMap(p.v).toFixed(1)} ${yMap(p.uAffine).toFixed(1)}`)
      .join(' ');
    const freePath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xMap(p.v).toFixed(1)} ${yMap(p.uShearFree).toFixed(1)}`)
      .join(' ');
    const boundY = yMap(diamondParams.maxClockL);

    return (
      <div className="w-full" data-testid="chart-diamond">
        <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
          <span>Affine Clock u(v) vs. Shear-Free Reference (Eq. 3.27)</span>
          <span className="font-mono-tabular text-amber-400">
            Delay +{diamondMetrics.timeDelay.toFixed(3)}
          </span>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-24 overflow-visible">
          {/* Grid lines */}
          <line x1={padL} y1={padT} x2={padL} y2={padT + innerH} stroke="rgba(148,163,184,0.22)" />
          <line
            x1={padL}
            y1={padT + innerH}
            x2={w - padR}
            y2={padT + innerH}
            stroke="rgba(148,163,184,0.22)"
          />
          {/* Causal diamond clock ceiling l(D) */}
          <line
            x1={padL}
            y1={boundY}
            x2={w - padR}
            y2={boundY}
            stroke={diamondMetrics.inHilbertSpace ? '#38bdf8' : '#f87171'}
            strokeDasharray="4 3"
            strokeWidth="1.2"
          />
          <text
            x={w - padR - 2}
            y={Math.max(10, boundY - 3)}
            textAnchor="end"
            fill={diamondMetrics.inHilbertSpace ? '#7dd3fc' : '#fca5a5'}
            fontSize="9"
            fontFamily="JetBrains Mono, monospace"
          >
            ℓ(D) = {diamondParams.maxClockL.toFixed(2)}
          </text>
          {/* Shear-free curve */}
          <path d={freePath} fill="none" stroke="#38bdf8" strokeWidth="1.5" strokeDasharray="3 3" />
          {/* Focused/sheared curve */}
          <path d={shearedPath} fill="none" stroke="#f5a623" strokeWidth="2.2" />
          {/* Axis labels */}
          <text x={padL} y={h - 4} fill="#94a3b8" fontSize="9" fontFamily="JetBrains Mono, monospace">
            v = ε
          </text>
          <text
            x={w - padR}
            y={h - 4}
            textAnchor="end"
            fill="#94a3b8"
            fontSize="9"
            fontFamily="JetBrains Mono, monospace"
          >
            v = 1 (Corner S)
          </text>
        </svg>
      </div>
    );
  }

  if (mode === 'boost') {
    const w = 320;
    const h = 104;
    const padL = 30;
    const padR = 12;
    const padT = 12;
    const padB = 20;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;

    // Plot sech^2(eta / 2) curve for eta in [-3, 3]
    const samples = 40;
    const curvePts: string[] = [];
    for (let i = 0; i <= samples; i++) {
      const eta = -3 + (i / samples) * 6;
      const e = Math.exp(eta);
      const val = (4 * e) / ((1 + e) * (1 + e));
      const x = padL + ((eta + 3) / 6) * innerW;
      const y = padT + innerH - val * innerH;
      curvePts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
    }
    const curX = padL + ((boostParams.rapidity + 3) / 6) * innerW;
    const curY = padT + innerH - boostMetrics.correlatorRatio * innerH;

    return (
      <div className="w-full" data-testid="chart-boost">
        <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
          <span>Two-Sided Correlator Ratio 4e^η / (1 + e^η)² (Eq. 5.29)</span>
          <span className="font-mono-tabular text-sky-400">
            {(boostMetrics.correlatorRatio * 100).toFixed(1)}%
          </span>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-24 overflow-visible">
          <line x1={padL} y1={padT} x2={padL} y2={padT + innerH} stroke="rgba(148,163,184,0.22)" />
          <line
            x1={padL}
            y1={padT + innerH}
            x2={w - padR}
            y2={padT + innerH}
            stroke="rgba(148,163,184,0.22)"
          />
          <line
            x1={padL + innerW / 2}
            y1={padT}
            x2={padL + innerW / 2}
            y2={padT + innerH}
            stroke="rgba(148,163,184,0.16)"
            strokeDasharray="2 2"
          />
          <path d={curvePts.join(' ')} fill="none" stroke="#38bdf8" strokeWidth="2" />
          <line
            x1={curX}
            y1={padT + innerH}
            x2={curX}
            y2={curY}
            stroke="#f5a623"
            strokeDasharray="2 2"
            strokeWidth="1.2"
          />
          <circle cx={curX} cy={curY} r="4" fill="#f5a623" stroke="#060911" strokeWidth="1.5" />
          <text x={padL} y={h - 4} fill="#94a3b8" fontSize="9" fontFamily="JetBrains Mono, monospace">
            η = -3
          </text>
          <text
            x={padL + innerW / 2}
            y={h - 4}
            textAnchor="middle"
            fill="#94a3b8"
            fontSize="9"
            fontFamily="JetBrains Mono, monospace"
          >
            η = 0
          </text>
          <text
            x={w - padR}
            y={h - 4}
            textAnchor="end"
            fill="#94a3b8"
            fontSize="9"
            fontFamily="JetBrains Mono, monospace"
          >
            η = +3
          </text>
        </svg>
      </div>
    );
  }

  if (mode === 'uv') {
    const w = 320;
    const h = 104;
    const padL = 32;
    const padR = 12;
    const padT = 12;
    const padB = 20;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;

    const traj = uvMetrics.trajectory;
    const maxN = Math.max(2, uvMetrics.cutoffN);
    const maxMag = Math.max(
      uvMetrics.exactLimitMag * 1.4,
      Math.abs(uvMetrics.perturbativeIm) * 1.05,
      0.01
    );

    const xMap = (n: number) => padL + ((n - 1) / Math.max(1, maxN - 1)) * innerW;
    const yMap = (val: number) => padT + innerH - Math.min(1, val / maxMag) * innerH;

    const exactPath = traj
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xMap(pt.n).toFixed(1)} ${yMap(pt.mag).toFixed(1)}`)
      .join(' ');
    const pertPath = traj
      .map(
        (pt, i) =>
          `${i === 0 ? 'M' : 'L'} ${xMap(pt.n).toFixed(1)} ${yMap(Math.abs(pt.pertIm)).toFixed(1)}`
      )
      .join(' ');
    const limitY = yMap(uvMetrics.exactLimitMag);

    return (
      <div className="w-full" data-testid="chart-uv">
        <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
          <span>Finite |Li₂(e⁻²ⁱ/ˢ)/(2s²)| vs. Divergent O(G_N³) ln N (Eq. 4.33–34)</span>
          <span className="font-mono-tabular text-sky-400">
            Err {uvMetrics.convergenceError.toExponential(1)}
          </span>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-24 overflow-visible">
          <line x1={padL} y1={padT} x2={padL} y2={padT + innerH} stroke="rgba(148,163,184,0.22)" />
          <line
            x1={padL}
            y1={padT + innerH}
            x2={w - padR}
            y2={padT + innerH}
            stroke="rgba(148,163,184,0.22)"
          />
          <line
            x1={padL}
            y1={limitY}
            x2={w - padR}
            y2={limitY}
            stroke="#38bdf8"
            strokeDasharray="3 3"
            strokeWidth="1"
          />
          <path d={pertPath} fill="none" stroke="#f97316" strokeWidth="1.8" strokeDasharray="4 2" />
          <path d={exactPath} fill="none" stroke="#38bdf8" strokeWidth="2.2" />
          <text x={padL} y={h - 4} fill="#94a3b8" fontSize="9" fontFamily="JetBrains Mono, monospace">
            k = 1
          </text>
          <text
            x={w - padR}
            y={h - 4}
            textAnchor="end"
            fill="#94a3b8"
            fontSize="9"
            fontFamily="JetBrains Mono, monospace"
          >
            Cutoff N = {uvMetrics.cutoffN}
          </text>
        </svg>
      </div>
    );
  }

  // Mode 4: Black Hole Entropy & Sen's 106/45 Log Correction
  const w = 320;
  const h = 104;
  const padL = 34;
  const padR = 12;
  const padT = 12;
  const padB = 20;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;

  const curve = bhMetrics.entropyCurve;
  const maxLog = Math.max(1, curve[curve.length - 1]?.logCorrection || 20);
  const xMap = (m: number) => padL + ((m - 2) / 38) * innerW;
  const yMap = (val: number) => padT + innerH - (val / maxLog) * innerH;

  const logPath = curve
    .map(
      (pt, i) =>
        `${i === 0 ? 'M' : 'L'} ${xMap(pt.mass).toFixed(1)} ${yMap(pt.logCorrection).toFixed(1)}`
    )
    .join(' ');
  const curX = xMap(bhParams.massPlanck);
  const curY = yMap(bhMetrics.logCorrectionFixedMass);

  return (
    <div className="w-full" data-testid="chart-blackhole">
      <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
        <span>One-Loop Log Entropy Correction (106/45) ln s_b (Eq. 5.69)</span>
        <span className="font-mono-tabular text-amber-400">
          +{bhMetrics.logCorrectionFixedMass.toFixed(2)}
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-24 overflow-visible">
        <line x1={padL} y1={padT} x2={padL} y2={padT + innerH} stroke="rgba(148,163,184,0.22)" />
        <line
          x1={padL}
          y1={padT + innerH}
          x2={w - padR}
          y2={padT + innerH}
          stroke="rgba(148,163,184,0.22)"
        />
        <path d={logPath} fill="none" stroke="#c084fc" strokeWidth="2.2" />
        <circle cx={curX} cy={curY} r="4" fill="#f5a623" stroke="#060911" strokeWidth="1.5" />
        <text x={padL} y={h - 4} fill="#94a3b8" fontSize="9" fontFamily="JetBrains Mono, monospace">
          M = 2 M_P
        </text>
        <text
          x={w - padR}
          y={h - 4}
          textAnchor="end"
          fill="#94a3b8"
          fontSize="9"
          fontFamily="JetBrains Mono, monospace"
        >
          M = 40 M_P
        </text>
      </svg>
    </div>
  );
}
