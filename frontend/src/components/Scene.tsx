/** The highway at dusk: ghats, haze, and headlights drawn out into trails. */
const VX = 760, VY = 548; // where the road disappears
const lane = (u: number) => {
  const mix = (a: number, b: number) => a + (b - a) * u;
  return `M${mix(120, 1180)} 920 C${mix(330, 1010)} ${mix(740, 760)} ${mix(960, 1000)} ${mix(668, 676)} ${mix(VX - 6, VX + 8)} ${VY}`;
};
const RED = [0.12, 0.17, 0.24, 0.29, 0.36, 0.41], WHITE = [0.6, 0.66, 0.71, 0.79, 0.84, 0.89];

export const Scene = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 1200 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true" className={className}>
    <defs>
      <linearGradient id="sky" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#0d2537" /><stop offset=".45" stopColor="#1f4560" /><stop offset=".72" stopColor="#a8644f" /><stop offset=".9" stopColor="#f0a04b" /><stop offset="1" stopColor="#ffd08a" />
      </linearGradient>
      <radialGradient id="sun"><stop offset="0" stopColor="#fff0c9" /><stop offset=".12" stopColor="#ffd58c" stopOpacity=".9" /><stop offset="1" stopColor="#f0a04b" stopOpacity="0" /></radialGradient>
      <linearGradient id="fade" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={VY} y2="900"><stop offset="0" stopColor="#fff" stopOpacity=".95" /><stop offset="1" stopColor="#fff" stopOpacity=".25" /></linearGradient>
      <mask id="trail"><rect width="1200" height="920" fill="url(#fade)" /></mask>
      <filter id="glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="7" /></filter>
    </defs>
    <rect width="1200" height="600" fill="url(#sky)" />
    <circle cx={VX} cy="535" r="330" fill="url(#sun)" />
    <path d="M0 470 C90 420 150 440 230 395 S360 430 440 455 S590 500 680 505 S850 470 930 430 S1080 400 1200 440 V620 H0Z" fill="#8d5a57" opacity=".75" />
    <path d="M0 520 C120 455 200 500 300 480 S470 530 600 535 S760 545 850 525 S1010 455 1200 500 V640 H0Z" fill="#4b4456" />
    <path d="M0 560 C160 520 300 555 460 552 S700 556 800 550 S1000 525 1200 560 V900 H0Z" fill="#16303f" />
    <path d={`${lane(0)} L${VX + 8} ${VY} C1000 676 1010 760 1180 920Z`} fill="#1b2a35" />
    <g fill="none" strokeLinecap="round" mask="url(#trail)">
      {[0.02, 0.98].map((u) => <path key={u} d={lane(u)} stroke="#dfe7ea" strokeWidth="3" opacity=".55" />)}
      <path d={lane(0.5)} stroke="#f7b23b" strokeWidth="4" opacity=".8" />
      <g filter="url(#glow)" opacity=".9">
        {RED.map((u) => <path key={u} d={lane(u)} stroke="#ff4a36" strokeWidth="9" />)}
        {WHITE.map((u) => <path key={u} d={lane(u)} stroke="#ffd99a" strokeWidth="9" />)}
      </g>
      {RED.map((u) => <path key={u} d={lane(u)} stroke="#ff8a70" strokeWidth="2.5" />)}
      {WHITE.map((u) => <path key={u} d={lane(u)} stroke="#fff6e0" strokeWidth="2.5" />)}
    </g>
  </svg>
);

/** The same hills in morning haze, behind the top of every page. */
export const Horizon = () => (
  <svg viewBox="0 0 1200 260" preserveAspectRatio="none" aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-64 w-full">
    <defs>
      <linearGradient id="dawn" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#dce8f0" /><stop offset=".6" stopColor="#f3e6d8" /><stop offset="1" stopColor="#ffdcae" /></linearGradient>
      <linearGradient id="clear" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#f2f4f6" stopOpacity="0" /><stop offset="1" stopColor="#f2f4f6" /></linearGradient>
    </defs>
    <rect width="1200" height="260" fill="url(#dawn)" />
    <path d="M0 120 C120 60 220 110 330 90 S560 140 700 110 S900 30 1010 60 S1140 90 1200 50 V260 H0Z" fill="#8fa9b8" opacity=".28" />
    <path d="M0 170 C160 110 300 165 460 150 S760 175 880 130 S1090 100 1200 130 V260 H0Z" fill="#5f8296" opacity=".25" />
    <rect width="1200" height="261" fill="url(#clear)" />
  </svg>
);
