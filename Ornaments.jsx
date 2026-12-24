import React from "react";
export const names = [
  "鎏金红球",
  "金色星星",
  "翡翠铃铛",
  "冰晶雪花",
  "玫瑰爱心",
];
export function Ball({ c }) {
  return (
    <svg aria-hidden className="jewel" viewBox="0 0 40 44">
      <use href={"#jewel" + c} />
    </svg>
  );
}
export function Jewels() {
  return (
    <svg aria-hidden width="0" height="0" style={{ position: "absolute" }}>
      <defs>
        <linearGradient id="metal" x1="0" y1="0" x2="1" y2=".32">
          {[
            [0, "#7c3f18"],
            [0.18, "#d4913f"],
            [0.34, "#ffe7a8"],
            [0.44, "#fffbe6"],
            [0.62, "#cc7a2b"],
            [0.82, "#ffd57a"],
            [1, "#7b3916"],
          ].map(([offset, color]) => (
            <stop key={offset} offset={offset} stopColor={color} />
          ))}
        </linearGradient>
        {[
          { core: "#fff7dc", mid: "#e82745", deep: "#4d021b", rim: "#ff6b80" },
          { core: "#e8fff9", mid: "#14b897", deep: "#012b38", rim: "#5be6cb" },
          { core: "#fff1f7", mid: "#f576a8", deep: "#5d113c", rim: "#ffb3d0" },
        ].map(({ core, mid, deep, rim }, i) => (
          <radialGradient
            key={mid}
            id={"glass" + i}
            cx=".32"
            cy=".24"
            r=".8"
          >
            <stop offset="0" stopColor={core} />
            <stop offset=".13" stopColor={rim} />
            <stop offset=".28" stopColor={mid} />
            <stop offset=".58" stopColor={mid} />
            <stop offset=".84" stopColor={deep} />
            <stop offset="1" stopColor={rim} stopOpacity=".9" />
          </radialGradient>
        ))}
        <g id="hook" stroke="url(#metal)" fill="none" strokeWidth="1.6">
          <circle cx="20" cy="5" r="3" />
          <path d="M15 9h10v4H15z" fill="url(#metal)" />
        </g>
        <g id="jewel0">
          <use href="#hook" />
          <circle
            cx="20"
            cy="26"
            r="15.6"
            fill="url(#glass0)"
            stroke="#ffc49a"
            strokeWidth=".7"
          />
          <path
            d="M5 23Q20 31 35 23M5 27Q20 35 35 27"
            fill="none"
            stroke="url(#metal)"
            strokeWidth="1.6"
          />
          <path d="M20 20.5l2.2 7.5-2.2 7.5-2.2-7.5Z" fill="#fff6c7" />
          <path
            d="M10.2 19.8Q12.2 14.8 18 13.8"
            fill="none"
            stroke="#fff"
            strokeOpacity=".92"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <circle cx="14.5" cy="17.8" r="1" fill="#fff" opacity=".88" />
        </g>
        <g id="jewel1">
          {Array.from({ length: 5 }, (_, i) => (
            <g key={i} transform={"rotate(" + i * 72 + " 20 24)"}>
              <path d="M20 4L25.88 15.91L20 24Z" fill="#b46e26" />
              <path d="M20 4L14.12 15.91L20 24Z" fill="#fff6c0" />
              <path
                d="M20 24L25.88 15.91L20 4L14.12 15.91Z"
                stroke="#ffe3a0"
                strokeWidth=".75"
                fill="url(#metal)"
                opacity=".48"
              />
              <path
                d="M20 5.5L15.4 15.3L20 22Z"
                fill="#fffdf0"
                opacity=".35"
              />
            </g>
          ))}
          <circle cx="20" cy="24" r="2.1" fill="#fffbe2" opacity=".9" />
        </g>
        <g id="jewel2">
          <use href="#hook" />
          <circle cx="20" cy="36" r="5" fill="url(#metal)" />
          <path
            d="M4 35C13 29 4 11 20 10C36 11 27 29 36 35Q20 39 4 35Z"
            fill="url(#glass1)"
            stroke="#f0ca7d"
            strokeWidth=".85"
          />
          <path
            d="M8 28Q20 32 32 28M4 34Q20 38 36 34"
            fill="none"
            stroke="url(#metal)"
            strokeWidth="3"
          />
          <path
            d="M12.5 22Q13.5 15.5 18 14.2"
            fill="none"
            stroke="#e8fff9"
            strokeOpacity=".78"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          <path
            d="M9 4Q7 14 20 10Q33 14 31 4Q25 2 20 10Q15 2 9 4"
            fill="url(#metal)"
          />
        </g>
        <g id="jewel3">
          {Array.from({ length: 6 }, (_, i) => (
            <g key={i} transform={"rotate(" + i * 60 + " 20 23)"}>
              <path
                d="M20 23V4M14 9L20 15L26 9"
                stroke="#c9eeff"
                strokeWidth="2.4"
                fill="none"
                strokeLinecap="round"
              />
              <path d="M20 23L17 15L20 11L23 15Z" fill="#5c94d4" />
              <path d="M20 23V11L23 15Z" fill="#f7fcff" />
              <path d="M20 23V4" stroke="#fff" strokeWidth=".65" opacity=".7" />
            </g>
          ))}
          <circle cx="20" cy="23" r="2.2" fill="#fff" opacity=".92" />
        </g>
        <g id="jewel4">
          <use href="#hook" />
          <path
            d="M20 41C12 34 0 26 4 16Q9 5 20 14Q31 5 36 16C40 26 28 34 20 41Z"
            stroke="url(#metal)"
            strokeWidth="1.6"
            fill="url(#glass2)"
          />
          <path
            d="M8.2 19.8Q8.4 14.2 14.2 13.8"
            stroke="#fff"
            strokeOpacity=".92"
            strokeWidth="2.1"
            strokeLinecap="round"
            fill="none"
          />
          <circle cx="11.2" cy="18.2" r=".95" fill="#fff" opacity=".82" />
        </g>
      </defs>
    </svg>
  );
}
