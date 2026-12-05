import { ExternalLink, X } from 'lucide-react';
import { ExperimentMode } from '../physics/nullConePhysics';

interface PaperGuideModalProps {
  open: boolean;
  activeMode: ExperimentMode;
  onClose: () => void;
  onSelectMode: (mode: ExperimentMode) => void;
}

const SECTIONS: Array<{
  mode: ExperimentMode;
  chapter: string;
  title: string;
  equations: string[];
  summary: string;
}> = [
  {
    mode: 'diamond',
    chapter: 'Sections 3 & 4.3 · Figs. 7, 9, 17',
    title: 'Causal Diamond, Shear Focusing & Gravitational Clock',
    equations: [
      'Ξ_y(v) = (1/4) ∫_ε^v s [ (∂_s z¹)² + e^{2z¹}(∂_s z²)² ] ds ≥ 0',
      'u_*(y) = ρ_S(y) ∫_ε¹ e^{Ξ_y(v)} dv,   ū_* ≥ (1 − ε) √(A / 4π)',
      'P_D = 1_{[0, ℓ(D)]}(ū_*),   0 ≤ A ≤ 4π ℓ(D)² / (1 − ε)²',
    ],
    summary:
      'A 4D causal diamond bounded by truncated incoming and outgoing null cones meeting at corner S defines an intrinsic gravitational clock ū_*. Nonzero radiative shear polarizations (z¹, z²) focus null generators inward, lowering the affine slope exp(−Ξ) and delaying the corner arrival time relative to the shear-free reference cone. Clicking or tapping directly on the 3D cone injects a localized shear ripple.',
  },
  {
    mode: 'boost',
    chapter: 'Sections 3.6 & 5.2 · Figs. 16, 26, 27',
    title: 'Corner Boosts, Edge Modes & Discrete Area Spectrum',
    equations: [
      'K̂ = Â / (8π G_N),   ŝ = Â / (4 G_N ħ) ≤ s_* = π ℓ(D)² / [G_N ħ (1 − ε)²]',
      'e^η G_{σ,0}(−d, e^η d) / G_{σ,0}(−d, d) = 4 e^η / (1 + e^η)² = sech²(η / 2)',
      'H_D = ⊕_{j=1}^m H_{D, A_j},   Tr_{H_D}(1) = Σ e^{−s_i} dim(H_{D, A_i})',
    ],
    summary:
      'The corner area operator Â generates relative boosts of rapidity η = Γ_R − Γ_L across S. Boosting the right-sided null normal frame shifts the graviton insertion from +d to e^η d along the null generator, suppressing the two-sided graviton correlator by sech²(η/2) and enforcing a bounded, discrete spectrum of corner areas.',
  },
  {
    mode: 'uv',
    chapter: 'Section 4.4 · Figs. 20–22',
    title: 'Nonperturbative Graviton Pairs & UV Finiteness',
    equations: [
      'A_exact(s) = lim_{N→∞} (1 / 2s²) Σ_{k=1}^N e^{−2ik/s} / k² = Li₂(e^{−2i/s}) / (2s²)',
      'A_pert^{(3)}(N, s) = −(i / s³) Σ_{k=1}^N (1/k) = −(i / s³) [ ln N + γ_E + O(1/N) ]',
    ],
    summary:
      'Summing virtual graviton pair creation and annihilation on an incoming null cone at finite G_N (finite dimensionless area s = A / 4 G_N ħ) yields the exact dilogarithm Li₂(e^{−2i/s}) / (2s²), which converges absolutely as the UV cutoff N → ∞. Expanding in G_N before summing destroys this phase oscillation and produces the artificial logarithmic divergence ln N.',
  },
  {
    mode: 'blackhole',
    chapter: 'Sections 5.3 & 5.4 · Figs. 31–34',
    title: 'Black Hole Entropy (106/45) & ER = EPR Factorization',
    equations: [
      'S(ρ_D) = ⟨Â⟩/(4 G_N ħ) + [q / 2(1−q)] ln(⟨Â⟩ / 4 G_N ħ),   q = 257/302',
      'c_Sen = q / 2(1−q) − 1/2 = 257/90 − 1/2 = 106/45 ≈ 2.3556',
      'G_σ(−u_L, u_R) = −c_⊥ / (u_L + u_R)²,   ⟨∂²Â_L ∂²Â_R⟩_c = 2 c_⊥² / (u_L + u_R)⁴',
    ],
    summary:
      'Evaluating the Lorentzian clock trace for a marginally trapped horizon (Θ_(ℓ) = 0, Θ_(n) < 0) reproduces Bekenstein–Hawking entropy plus Ashoke Sen’s exact one-loop logarithmic coefficient 106/45 at fixed mass. The algebraic equivalence in Section 5.4 identifies the connected two-sided Schwarzschild wormhole with two disconnected capped spacetimes linked by entangled graviton pairs.',
  },
];

export function PaperGuideModal({
  open,
  activeMode,
  onClose,
  onSelectMode,
}: PaperGuideModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70"
      role="dialog"
      aria-modal="true"
      aria-labelledby="paper-guide-title"
      onClick={onClose}
    >
      <div
        className="relative flex h-full w-full max-w-xl flex-col border-l border-slate-800 bg-[#0a101e] text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 px-6 py-5">
          <div>
            <p className="text-xs text-slate-400">
              Venkatesa Chandrasekaran · Stanford University · arXiv:2611.34924v1
            </p>
            <h2
              id="paper-guide-title"
              className="mt-1 font-display text-xl font-semibold tracking-tight text-slate-50"
            >
              An algebraic quantization of gravity from the null cone
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close paper guide"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-[#10182a] text-slate-300 transition-colors hover:border-slate-700 hover:text-white focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="thin-scroll flex-1 overflow-y-auto px-6 py-5 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
            <p className="text-sm leading-relaxed text-slate-300">
              Explore the four nonperturbative pillars of the paper directly in the 3D WebGL
              laboratory. Select any section below to jump straight to its live simulation.
            </p>
            <a
              href={`${import.meta.env.BASE_URL}assets/aistudio/2611.34924_4fb9c108.pdf`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-sky-500/40 bg-sky-500/15 px-4 py-2 text-xs font-medium text-sky-200 transition-colors hover:bg-sky-500/25 whitespace-nowrap shrink-0"
            >
              <span>Open Original PDF</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>

          <div className="space-y-5">
            {SECTIONS.map((sec) => {
              const isCurrent = sec.mode === activeMode;
              return (
                <section
                  key={sec.mode}
                  className={`rounded-xl border p-4 transition-colors ${
                    isCurrent
                      ? 'border-sky-500/45 bg-[#0f1a2f]'
                      : 'border-slate-800/90 bg-[#0c1323]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-400">{sec.chapter}</p>
                      <h3 className="mt-0.5 font-display text-base font-semibold text-slate-100">
                        {sec.title}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectMode(sec.mode);
                        onClose();
                      }}
                      className={`min-h-[34px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        isCurrent
                          ? 'bg-sky-500 text-slate-950'
                          : 'border border-slate-700 bg-slate-900 text-slate-200 hover:border-sky-500/60 hover:text-white'
                      }`}
                    >
                      {isCurrent ? 'Active' : 'Launch View'}
                    </button>
                  </div>

                  <p className="mt-2.5 text-xs leading-relaxed text-slate-300">{sec.summary}</p>

                  <div className="mt-3 space-y-1.5 rounded-lg border border-slate-800/80 bg-[#070b15] px-3 py-2.5">
                    {sec.equations.map((eq, idx) => (
                      <div
                        key={idx}
                        className="font-mono-tabular text-[11px] leading-snug text-sky-200/95 overflow-x-auto"
                      >
                        {eq}
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-800 px-6 py-3.5 text-xs text-slate-400">
          <span>Controls: Drag to orbit · Pinch/Scroll to zoom · Tap cone for shear pulse</span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] rounded-lg border border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
