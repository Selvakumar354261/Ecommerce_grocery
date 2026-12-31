import { memo, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import ArrowForward from "@mui/icons-material/ArrowForward";
import { Picture, Scooter, ShopFront } from "../../festive/pictures";
import { greeting } from "../../lib/orderFlow";
import "../motion.css";

const paddy = (from: number, to: number, y: number) => Array.from({ length: Math.floor((to - from) / 13) }, (_, i) => `M${from + i * 13} ${y + (i % 2) * 7}q-2 -9 -6 -13m6 13v-17m0 17q2 -9 6 -13`).join("");

/** Fields, the shop and a scooter passing by, with the sky of the hour. Decoration only. */
const Scene = memo(function Scene({ night }: { night: boolean }) {
  return (
    <svg viewBox="0 0 760 210" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
      {night
        ? <><circle cx="640" cy="50" r="24" fill="#fff6d8" /><circle cx="631" cy="44" r="22" fill="#14463a" />{[[330, 40], [410, 74], [470, 28], [540, 66], [585, 24], [700, 90], [725, 34]].map(([x, y], i) => <circle key={x} className="sky-star" style={{ animationDelay: `${-i * 0.6}s` }} cx={x} cy={y} r="2.200" fill="#fff" />)}</>
        : <g transform="translate(640 54)"><g className="sky-rays"><circle r="48" fill="none" />{Array.from({ length: 12 }, (_, i) => <path key={i} d="M-3 -33L0 -47L3 -33Z" fill="#fde047" transform={`rotate(${i * 30})`} />)}</g><circle r="25" fill="#fde047" /></g>}
      {[[0, 50, 1], [1, 84, 0.7]].map(([i, y, size]) => <g key={i} transform={`translate(0 ${y})`}><path className={"sky-cloud" + (i ? " slow" : "")} opacity={night ? 0.2 : 0.75} transform={`scale(${size})`} d="M22 40a18 18 0 0 1 4 -36a30 30 0 0 1 56 -6a23 23 0 0 1 38 18a14 14 0 0 1 4 24z" fill="#fff" /></g>)}
      <path d="M0 140Q150 92 320 130T640 122Q710 112 760 128V210H0Z" fill={night ? "#1c6440" : "#4aa866"} />
      <g transform="translate(330 150) scale(.5)"><Picture name="palm" /></g><g transform="translate(700 152) scale(.62)"><Picture name="palm" /></g><g transform="translate(420 152) scale(.5)"><Picture name="hut" /></g>
      <g transform="translate(560 168) scale(.72)"><ShopFront name="CHINNU" /></g>
      <path d="M0 162Q200 142 400 160T760 158V210H0Z" fill={night ? "#155239" : "#2f8f4e"} />
      <path className="field-wind" d={paddy(240, 480, 172)} fill="none" stroke="#fde68a" strokeWidth="2" strokeLinecap="round" /><path className="field-wind late" d={paddy(640, 755, 172)} fill="none" stroke="#fde68a" strokeWidth="2" strokeLinecap="round" />
      <path d="M0 186H760V210H0Z" fill="#2b2a2e" /><path d="M0 198H760" stroke="#e7e5e4" strokeWidth="2" strokeDasharray="26 18" />
      <g className="field-ride"><g transform="translate(0 200) scale(.5)"><Scooter /></g></g>
    </svg>
  );
});

export function WelcomeBanner({ name, text, news }: { name: string; text: string; news: { to: string; text: string }[] }) {
  const [hour, setHour] = useState(() => new Date().getHours());
  useEffect(() => { const timer = setInterval(() => setHour(new Date().getHours()), 60000); return () => clearInterval(timer); }, []);
  const night = hour < 5 || hour >= 19;
  return (
    <header className={"welcome" + (night ? " night" : hour >= 16 ? " evening" : "")}>
      <Scene night={night} />
      <div>
        <h1><span>{greeting(hour)},</span> <span>{name}</span></h1>
        <p>{text}</p>
        {news.length > 0 && <nav aria-label="Needs you now">{news.map((n) => <Link key={n.to} to={n.to}>{n.text}<ArrowForward /></Link>)}</nav>}
      </div>
    </header>
  );
}
