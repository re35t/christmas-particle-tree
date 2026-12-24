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
        <linearGradient id="metal" x2="1" y2=".3">
          {[
            "#955022",
            "#ffcc6f",
            "#ffffdf",
            "#db8732",
            "#ffda88",
            "#8d431c",
          ].map((color, i) => (
            <stop key={color} offset={i / 5} stopColor={color} />
          ))}
        </linearGradient>
        {["#e92947", "#18bc9c", "#fa80ae"].map((color, i) => (
          <radialGradient
            key={color}
            id={"glass" + i}
            cx=".34"
            cy=".25"
            r=".79"
          >
            <stop stopColor="#fff8da" />
            <stop offset=".14" stopColor={color} />
            <stop offset=".5" stopColor={color} />
            <stop
              offset=".83"
              stopColor={["#590320", "#013341", "#681744"][i]}
            />
            <stop offset="1" stopColor={color} />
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
            stroke="#ffb98a"
            strokeWidth=".6"
          />
          <path
            d="M5 23Q20 31 35 23M5 27Q20 35 35 27"
            fill="none"
            stroke="url(#metal)"
            strokeWidth="1.6"
          />
          <path d="M20 21l2 7-2 7-2-7Z" fill="#fff5b9" />
          <path
            d="M10 20Q12 15 18 14"
            fill="none"
            stroke="#fffd"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </g>
        <g id="jewel1">
          {Array.from({ length: 5 }, (_, i) => (
            <g key={i} transform={"rotate(" + i * 72 + " 20 24)"}>
              <path d="M20 4L25.88 15.91L20 24Z" fill="#c07b32" />
              <path d="M20 4L14.12 15.91L20 24Z" fill="#fff3ae" />
              <path
                d="M20 24L25.88 15.91L20 4L14.12 15.91Z"
                stroke="#ffdc8b"
                strokeWidth=".7"
                fill="url(#metal)"
                opacity=".52"
              />
            </g>
          ))}
        </g>
        <g id="jewel2">
          <use href="#hook" />
          <circle cx="20" cy="36" r="5" fill="url(#metal)" />
          <path
            d="M4 35C13 29 4 11 20 10C36 11 27 29 36 35Q20 39 4 35Z"
            fill="url(#glass1)"
            stroke="#ebc271"
          />
          <path
            d="M8 28Q20 32 32 28M4 34Q20 38 36 34"
            fill="none"
            stroke="url(#metal)"
            strokeWidth="3"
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
                stroke="#bdeaff"
                strokeWidth="2.4"
                fill="none"
                strokeLinecap="round"
              />
              <path d="M20 23L17 15L20 11L23 15Z" fill="#699eda" />
              <path d="M20 23V11L23 15Z" fill="white" />
            </g>
          ))}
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
            d="M8 20Q8 14 14 14"
            stroke="white"
            strokeWidth="2"
            strokeLinecap="round"
            fill="none"
          />
        </g>
      </defs>
    </svg>
  );
}
