import { useId } from "react";

// Fixed sequence, so the fur looks the same on every render.
function randomizer(seed) {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return value / 2147483647;
  };
}

const point = (x, y) => `${x.toFixed(1)} ${y.toFixed(1)}`;

// A symmetrical ellipse with a tufted edge. The tufts lean downwards.
function furShape(cx, cy, rx, ry, tufts, depth, seed) {
  const random = randomizer(seed);
  const at = (angle, scale) => [Math.cos(angle) * rx * scale, Math.sin(angle) * ry * scale];
  const step = Math.PI / tufts;
  const half = Array.from({ length: tufts }, (_, index) => {
    const start = index * step - Math.PI / 2;
    const tip = 1 + depth * (0.55 + random() * 0.45);
    return [at(start, 1), at(start + step * 0.55, 1 + depth * 0.45), at(start + step * 1.15, tip), at(start + step * 0.95, 1), at(start + step, 1)];
  });
  const right = ([x, y]) => point(cx + x, cy + y);
  const left = ([x, y]) => point(cx - x, cy + y);
  return `M${right(half[0][0])}${half.map(([, out, tip, back, end]) => `Q${right(out)} ${right(tip)}Q${right(back)} ${right(end)}`).join("")}${
    half.toReversed().map(([start, out, tip, back]) => `Q${left(back)} ${left(tip)}Q${left(out)} ${left(start)}`).join("")}Z`;
}

// Short hairs that fan out from the top of an ellipse.
function hairs(cx, cy, rx, ry, count, length, seed) {
  const random = randomizer(seed);
  return Array.from({ length: count }, () => {
    const angle = random() * Math.PI * 2;
    const distance = Math.sqrt(random()) * 0.9;
    const x = Math.cos(angle) * distance;
    const y = Math.sin(angle) * distance;
    const size = length * (0.6 + random() * 0.6);
    return `M${point(cx + x * rx, cy + y * ry)}q${point(x * size * 0.2, size * 0.6)} ${point(x * size * 0.9, size)}`;
  }).join("");
}

const fur = {
  head: furShape(60, 45, 34, 30, 17, 0.1, 11),
  headDark: hairs(60, 45, 33, 29, 90, 5, 23),
  headLight: hairs(60, 42, 31, 26, 90, 5, 37),
  crown: "M52 18c0-6 3-9 6-11 0 3 0 4 1 6 2-3 5-5 8-5-2 2-2 4-2 6 2-1 5-1 7 0-4 1-6 3-8 6Z",
  ear: furShape(0, 18.5, 8, 19.5, 13, 0.14, 41),
  earHairs: hairs(0, 17.5, 6, 17, 32, 5, 53),
  muzzle: furShape(60, 58, 17, 12, 12, 0.12, 61),
  body: furShape(60, 88, 25, 21, 13, 0.12, 71),
  bodyHairs: hairs(60, 88, 24, 20, 60, 6, 83),
  bib: furShape(60, 86, 15, 15, 9, 0.2, 97),
  lying: furShape(68, 88, 43, 20, 19, 0.09, 103),
  lyingHairs: hairs(70, 86, 41, 18, 110, 6, 113),
  tail: furShape(0, -15, 7.5, 17, 11, 0.24, 127),
  tailHairs: hairs(0, -15, 6, 15, 26, 5, 131),
  paw: furShape(0, 0, 9, 6, 8, 0.07, 137),
};

function Tail({ paint, transform }) {
  return (
    <g transform={transform}>
      <g className="mascot-tail">
        <path d={fur.tail} fill={paint("coat")} />
        <path d={fur.tailHairs} stroke="#fff6e2" strokeWidth=".7" opacity=".7" />
      </g>
    </g>
  );
}

function Paw({ paint, x, y }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d={fur.paw} fill={paint("cream")} />
      <path d="M-3 2v3M3 2v3" stroke="#d9ab74" strokeWidth="1.2" />
    </g>
  );
}

function Ear({ paint, side }) {
  return (
    <g transform={side === "left" ? "translate(32 25) rotate(17)" : "translate(88 25) scale(-1 1) rotate(17)"}>
      <g className={`mascot-ear mascot-ear-${side}`}>
        <path d={fur.ear} fill={paint("ear")} />
        <path d={fur.earHairs} stroke="#fff0d6" strokeWidth=".7" opacity=".65" />
      </g>
    </g>
  );
}

function Eye({ paint, x }) {
  return (
    <g>
      <ellipse cx={x} cy="44" rx="5.6" ry="6.1" fill={paint("eye")} />
      <circle cx={x + 1.8} cy="41.6" r="2" fill="#fff" />
      <circle cx={x - 1.9} cy="46.5" r="1" fill="#fff" opacity=".75" />
    </g>
  );
}

const heart = "M0 5.5c-5-3.5-7-6-7-9a3.6 3.6 0 0 1 7-1 3.6 3.6 0 0 1 7 1c0 3-2 5.5-7 9Z";

function Eyes({ paint, mood }) {
  if (mood === "asleep") return <path d="M41 45q5 4.5 10 0M69 45q5 4.5 10 0" stroke="#4b332a" strokeWidth="2.2" />;
  const smile = <path d="M40.5 46.5q5.5-7 11 0M68.5 46.5q5.5-7 11 0" stroke="#4b332a" strokeWidth="2.6" />;
  if (mood === "happy") return smile;
  const eyes = <g className="mascot-eyes"><Eye paint={paint} x={46} /><Eye paint={paint} x={74} /></g>;
  if (mood !== "reading") {
    return (
      <>
        <g className="mascot-calm">{eyes}</g>
        <g className="mascot-joy">{smile}</g>
      </>
    );
  }
  return (
    <>
      <g className="mascot-scan">{eyes}</g>
      <g stroke="#8a68cc" strokeWidth="2.2">
        <circle cx="46" cy="44" r="9.5" />
        <circle cx="74" cy="44" r="9.5" />
        <path d="M55.5 43q4.5-3 9 0M36.5 43l-5-2M83.5 43l5-2" />
      </g>
    </>
  );
}

// Every pose shares this face, so it stays the same puppy.
function Head({ paint, mood, className }) {
  return (
    <g className={className}>
      <path d={fur.crown} fill="#ffe9c4" />
      <path d={fur.head} fill={paint("coat")} />
      <path d={fur.headDark} stroke="#d9a566" strokeWidth=".7" opacity=".45" />
      <path d={fur.headLight} stroke="#fffaf0" strokeWidth=".8" opacity=".75" />
      <ellipse cx="38" cy="56" rx="5.5" ry="3.5" fill="#ff9fc0" opacity=".5" />
      <ellipse cx="82" cy="56" rx="5.5" ry="3.5" fill="#ff9fc0" opacity=".5" />
      <Ear paint={paint} side="left" />
      <Ear paint={paint} side="right" />
      <path d={fur.muzzle} fill={paint("cream")} />
      {mood === "happy" && (
        <>
          <path d="M55 63v6a5 5 0 0 0 10 0v-6Z" fill="#ff8fb4" />
          <path d="M60 65v4" stroke="#e36f98" />
        </>
      )}
      <Eyes paint={paint} mood={mood} />
      <path d={mood === "confused" ? "M43 34q3-2.5 6-1.5M78 30q-3-3.5-7-2" : "M43 34q3-2.5 6-1.5M77 34q-3-2.5-6-1.5"}
        stroke="#c98f52" strokeWidth="1.8" opacity=".7" />
      <path d={mood === "confused" ? "M60 57v4M54.5 63.5q2.7-3 5.5-.6t5.5-.6" : "M60 57v4.5M51.5 61.5q4.5 4 8.5 0 4 4 8.5 0"}
        stroke="#5a3d33" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M53 52c0-3.5 3-4.5 7-4.5s7 1 7 4.5-4 6-7 6-7-2.5-7-6Z" fill="#46302b" />
      <ellipse cx="58" cy="50.2" rx="3" ry="1.2" fill="#fff" opacity=".55" />
    </g>
  );
}

function Sitting({ paint, children }) {
  return (
    <>
      <Tail paint={paint} transform="translate(80 98) rotate(48)" />
      <path d={fur.body} fill={paint("coat")} />
      <path d={fur.bodyHairs} stroke="#fff6e2" strokeWidth=".8" opacity=".6" />
      <path d={fur.bib} fill={paint("cream")} />
      <Paw paint={paint} x={48} y={106} />
      <Paw paint={paint} x={72} y={106} />
      <path d="M43 77q17 11 34 0" stroke="#a98be0" strokeWidth="5.5" />
      <path d={heart} transform="translate(60 89.5)" fill="#ff8fb8" />
      {children}
    </>
  );
}

function AwakePuppy({ paint }) {
  return <Sitting paint={paint}><Head paint={paint} className="mascot-head" /></Sitting>;
}

function SleepingPuppy({ paint }) {
  return (
    <>
      <g className="mascot-breath">
        <path d={fur.lying} fill={paint("coat")} />
        <path d={fur.lyingHairs} stroke="#fff6e2" strokeWidth=".8" opacity=".65" />
      </g>
      <Tail paint={paint} transform="translate(108 101) rotate(-82)" />
      <Paw paint={paint} x={30} y={106} />
      <Paw paint={paint} x={66} y={106} />
      <g transform="translate(-9 27)"><Head paint={paint} mood="asleep" /></g>
      <path className="mascot-snore" d="M88 25h7l-7 8h7M102 9h9l-9 10h9" stroke="#9a78c2" strokeWidth="2.5" strokeLinejoin="round" />
    </>
  );
}

function HappyPuppy({ paint }) {
  return (
    <>
      <g className="mascot-bounce">
        <Sitting paint={paint}>
          <Head paint={paint} mood="happy" />
          <Paw paint={paint} x={34} y={84} />
          <Paw paint={paint} x={86} y={84} />
        </Sitting>
      </g>
      <g className="mascot-hearts">
        <path d={heart} transform="translate(13 19) rotate(-14)" fill="#ff8fb8" />
        <path d={heart} transform="translate(106 14) rotate(14) scale(.85)" fill="#b79aea" />
        <path d={heart} transform="translate(27 7) scale(.5)" fill="#b79aea" />
      </g>
    </>
  );
}

function ReadingPuppy({ paint }) {
  return (
    <Sitting paint={paint}>
      <Head paint={paint} mood="reading" />
      <rect x="33" y="82" width="54" height="29" rx="4" fill="#fffdff" stroke="#c4abee" strokeWidth="1.5" />
      <rect x="39" y="87.5" width="20" height="4" rx="2" fill="#b79aea" />
      <path d="M40 97h24M40 103h18" stroke="#ddcff5" strokeWidth="2.4" />
      <path d="M73 97h7M75 103h5" stroke="#ff9fc4" strokeWidth="2.4" />
      <Paw paint={paint} x={31} y={97} />
      <Paw paint={paint} x={89} y={97} />
    </Sitting>
  );
}

function ConfusedPuppy({ paint }) {
  return (
    <>
      <Sitting paint={paint}>
        <g transform="rotate(-11 60 74)"><Head paint={paint} mood="confused" className="mascot-wonder" /></g>
      </Sitting>
      <g className="mascot-question">
        <path d="M101 11c0-7 12-7 12 0 0 5-6 4.5-6 10" stroke="#8a68cc" strokeWidth="3.4" strokeLinejoin="round" />
        <circle cx="107" cy="27.5" r="2.2" fill="#8a68cc" />
      </g>
    </>
  );
}

function GuardingPuppy({ paint }) {
  return (
    <>
      <g transform="translate(-14 0)"><Sitting paint={paint}><Head paint={paint} className="mascot-head" /></Sitting></g>
      <path d="M73 90V84a9 9 0 0 1 9-9h25a9 9 0 0 1 9 9v6Z" fill="#c9b2f3" />
      <path d="M73 90h43v17a4 4 0 0 1-4 4H77a4 4 0 0 1-4-4Z" fill="#ab8ce3" />
      <path d="M73 90h43" stroke="#8a68cc" strokeWidth="2" />
      <path d="M80 76v34M109 76v34" stroke="#f9d99b" strokeWidth="3.4" strokeLinecap="butt" />
      <path d={heart} transform="translate(94.5 92)" fill="#ff8fb8" stroke="#fff" strokeWidth="1.4" />
      <Paw paint={paint} x={73} y={77} />
    </>
  );
}

function SavingPuppy({ paint }) {
  return (
    <>
      <g transform="translate(-14 0)"><Sitting paint={paint}><Head paint={paint} className="mascot-head" /></Sitting></g>
      <path d="M72 88l3-13a5 5 0 0 1 5-4h29a5 5 0 0 1 5 4l3 13Z" fill="#8a68cc" />
      <g className="mascot-store">
        <rect x="82" y="59" width="25" height="34" rx="3" fill="#fffdff" stroke="#c4abee" strokeWidth="1.5" />
        <path d="M87 66h9M87 72h15M87 78h12" stroke="#ff9fc4" strokeWidth="2.2" />
      </g>
      <path d="M72 88h45v19a4 4 0 0 1-4 4H76a4 4 0 0 1-4-4Z" fill="#ab8ce3" />
      <path d="M72 88h45" stroke="#c9b2f3" strokeWidth="3" />
      <path d="M79 90v21M110 90v21" stroke="#f9d99b" strokeWidth="3.4" strokeLinecap="butt" />
      <path d={heart} transform="translate(94.5 100.5)" fill="#ff8fb8" />
      <Paw paint={paint} x={75} y={82} />
      <path className="mascot-arrow-down" d="M105 27v20M97 39.500l8 8 8-8" stroke="#8a68cc" strokeWidth="4.5" strokeLinejoin="round" />
    </>
  );
}

function RestoringPuppy({ paint }) {
  return (
    <>
      <path d="M22 86 9 74l8-7 15 13ZM98 86l13-12-8-7-15 13Z" fill="#c9b2f3" />
      <g clipPath={paint("chest")}>
        <g className="mascot-peek"><g className="mascot-hop"><Sitting paint={paint}><Head paint={paint} /></Sitting></g></g>
      </g>
      <path d="M22 85h76v22a4 4 0 0 1-4 4H26a4 4 0 0 1-4-4Z" fill="#ab8ce3" />
      <path d="M22 85h76" stroke="#c9b2f3" strokeWidth="3" />
      <path d="M31 87v24M89 87v24" stroke="#f9d99b" strokeWidth="3.4" strokeLinecap="butt" />
      <path d={heart} transform="translate(60 99.5)" fill="#ff8fb8" />
      <Paw paint={paint} x={42} y={84} />
      <Paw paint={paint} x={78} y={84} />
      <g className="mascot-hearts">
        <g transform="rotate(-12 13 18)">
          <rect x="5" y="7" width="16" height="21" rx="2.5" fill="#fffdff" stroke="#c4abee" strokeWidth="1.5" />
          <path d="M9 13h5M9 18h8M9 23h6" stroke="#ff9fc4" strokeWidth="1.8" />
        </g>
      </g>
      <path className="mascot-arrow-up" d="M107 28V8M99 15.500l8-8 8 8" stroke="#8a68cc" strokeWidth="4.5" strokeLinejoin="round" />
    </>
  );
}

// The clock stands for the transaction times that helper files add.
function TimingPuppy({ paint }) {
  return (
    <Sitting paint={paint}>
      <Head paint={paint} className="mascot-head" />
      <path d="M49 84l-4-4M71 84l4-4M52 107l-3 4M68 107l3 4" stroke="#8a68cc" strokeWidth="3" />
      <circle cx="60" cy="95" r="14.5" fill="#fffdff" stroke="#ab8ce3" strokeWidth="3.4" />
      <path d="M60 84.5v1.5M60 104v1.5M49.5 95h1.5M69 95h1.5" stroke="#c4abee" strokeWidth="1.8" />
      <path className="mascot-clock-hand" d="M60 95v-7.5" stroke="#ff8fb8" strokeWidth="2.2" />
      <path d="M60 95l4.5 2.5" stroke="#8a68cc" strokeWidth="2.6" />
      <circle cx="60" cy="95" r="1.8" fill="#8a68cc" />
      <Paw paint={paint} x={43} y={96} />
      <Paw paint={paint} x={77} y={96} />
    </Sitting>
  );
}

const poses = {
  awake: AwakePuppy,
  asleep: SleepingPuppy,
  happy: HappyPuppy,
  reading: ReadingPuppy,
  confused: ConfusedPuppy,
  saving: SavingPuppy,
  guarding: GuardingPuppy,
  restoring: RestoringPuppy,
  timing: TimingPuppy,
};
const wideShadow = new Set(["asleep", "saving", "guarding", "restoring"]);

export default function Mascot({ pose = "awake", className = "" }) {
  const id = useId();
  const paint = (name) => `url(#${id}${name})`;
  const Puppy = poses[pose];
  return (
    <svg className={`mascot ${className}`} viewBox="0 0 120 114" fill="none" strokeLinecap="round" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={`${id}chest`}><path d="M0-30h120v130H0Z" /></clipPath>
        <radialGradient id={`${id}coat`} cx=".45" cy=".25" r=".8">
          <stop stopColor="#fff2d8" /><stop offset=".55" stopColor="#fbdcab" /><stop offset="1" stopColor="#e2ad6c" />
        </radialGradient>
        <radialGradient id={`${id}cream`} cx=".5" cy=".3" r=".75">
          <stop stopColor="#fffdf8" /><stop offset=".65" stopColor="#fff3de" /><stop offset="1" stopColor="#f0d1a1" />
        </radialGradient>
        <radialGradient id={`${id}ear`} cx=".4" cy=".3" r=".85">
          <stop stopColor="#fbdcae" /><stop offset=".6" stopColor="#f3c88f" /><stop offset="1" stopColor="#dca467" />
        </radialGradient>
        <radialGradient id={`${id}eye`} cx=".5" cy=".75" r=".75">
          <stop stopColor="#8a5a3c" /><stop offset=".55" stopColor="#402a25" /><stop offset="1" stopColor="#2a1b1b" />
        </radialGradient>
      </defs>
      <ellipse className="mascot-shadow" cx="60" cy="109" rx={wideShadow.has(pose) ? 50 : 34} ry="4" fill="#8a6bb8" opacity=".18" />
      {/* The restoring puppy hops inside its chest instead. */}
      <g className={pose === "restoring" ? undefined : "mascot-hop"}><Puppy paint={paint} /></g>
    </svg>
  );
}
