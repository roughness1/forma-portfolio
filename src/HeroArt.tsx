// Orthographic weight plates, with polished violet edges.
export function HeroArt() {
  return (
    <svg className="art" viewBox="0 0 310 235" aria-hidden="true">
      <defs>
        <pattern
          id="rib"
          width="4"
          height="4"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-32)"
        >
          <path d="M1 0v4" stroke="#686088" strokeWidth="1.5" />
        </pattern>
        <linearGradient id="metal" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#38355b" />
          <stop offset=".2" stopColor="#c3c6e7" />
          <stop offset=".38" stopColor="#fbfbff" />
          <stop offset=".7" stopColor="#807ca6" />
          <stop offset="1" stopColor="#33304e" />
        </linearGradient>
        <linearGradient id="edge" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#ebe7ff" />
          <stop offset=".1" stopColor="#a693ff" />
          <stop offset=".32" stopColor="#7255e6" />
          <stop offset=".68" stopColor="#392790" />
          <stop offset=".88" stopColor="#6344d4" />
          <stop offset="1" stopColor="#a086fb" />
        </linearGradient>
        <linearGradient id="plate" x1="0" y1="0" x2=".95" y2=".8">
          <stop stopColor="#e9e9ff" />
          <stop offset=".37" stopColor="#b5a3ff" />
          <stop offset=".72" stopColor="#7352e9" />
          <stop offset="1" stopColor="#a78bff" />
        </linearGradient>
        <radialGradient id="shadow">
          <stop stopColor="#4421b7" stopOpacity=".4" />
          <stop offset="1" stopColor="#3821aa" stopOpacity="0" />
        </radialGradient>
        <g id="disc" stroke="#5c4ead" strokeWidth=".7">
          <path d="M0 -63h19a33 63 0 0 1 0 126H0Z" fill="url(#edge)" />
          <ellipse rx="33" ry="63" fill="url(#plate)" />
          <ellipse rx="30" ry="59" stroke="#e1d7ff" fill="none" strokeWidth="1.3" />
          <ellipse rx="24" ry="49" fill="url(#plate)" />
          <path d="M0 -49A24 49 0 0 0 0 49A20 49 0 0 1 0 -49" fill="#654fc3" />
          <ellipse cy="1" rx="14" ry="29" fill="url(#metal)" />
          <path
            d="M6 -57Q23 -50 28 -12"
            stroke="#f6f5ff"
            strokeWidth="2.5"
            strokeLinecap="round"
            fill="none"
          />
        </g>
      </defs>
      <ellipse cx="153" cy="183" rx="146" ry="30" fill="url(#shadow)" transform="rotate(-9 153 183)" />
      <g transform="translate(152 118) rotate(-23) skewX(9)">
        <use href="#disc" transform="translate(105 0) scale(.67)" />
        <use href="#disc" transform="translate(83 0) scale(.88)" />
        <use href="#disc" transform="translate(59 0)" />
        <path
          d="M-91 -12H60a6 12 0 0 1 0 24H-91Z"
          stroke="#5c4ead"
          strokeWidth=".7"
          fill="url(#metal)"
        />
        <rect x="-47" y="-11" width="87" height="22" fill="url(#rib)" />
        <path d="M-41 -8h81" stroke="#eeeeff" strokeWidth="2" />
        <use href="#disc" transform="translate(-74 0)" />
        <use href="#disc" transform="translate(-94 0) scale(.88)" />
        <use href="#disc" transform="translate(-111 0) scale(.67)" />
        <path
          d="M-129 -13h19a7 13 0 0 1 0 26h-19Z"
          stroke="#654fc3"
          strokeWidth="2"
          fill="url(#metal)"
        />
        <ellipse cx="-129" rx="7" ry="13" stroke="#5c4ead" strokeWidth=".7" fill="#a596e2" />
        <ellipse cx="-129" rx="3.5" ry="7" fill="#34287d" />
      </g>
    </svg>
  )
}
