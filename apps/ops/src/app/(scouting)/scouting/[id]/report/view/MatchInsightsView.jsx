"use client";
import {annotationText} from "@/lib/scouting/review-annotations";
import {formatImpact,scoringAssist,isClutchPoint} from '@/lib/scouting/methodology';
import {openingLabels,openingName} from '@/lib/scouting/opening';
import {shots,returnTypes,returnFailures} from '@/lib/scouting/shots';
import {useSharedVideo} from "@/lib/scouting/use-shared-video";
import PreGameComparison from "./PreGameComparison";
import { createPregameStore } from "./pregame-store";
import CoverageDialog from "./CoverageDialog";
import { useFeatureView } from '@/components/analytics/AdminAnalytics'
import {sharedReportEvent} from "@/lib/posthog/shared-report";
import Link from "next/link";
import {playerProfileHref} from "@/lib/scouting/navigation";
import React, { useState, useEffect, useRef } from "react";
import {
  Clock,
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  Info,
} from "./Icons";
import "./report-view.css";
import ReportControls, { ReportSubtabs } from "./ReportControls";
import {videoSource,replayRange} from '@/lib/scouting/video-review';
import VideoReview from "./VideoReview";
import MatchSnapshot, { destinations } from "./MatchSnapshot";
import OverviewMomentum from "./OverviewMomentum";
import ShotDistribution from "./ShotDistribution";
import MatchShotMap from "./MatchShotMap";
import ServeDirections from "./ServeDirections";
import { RallyShots, RallyPlayerPicker } from "./RallyShots";
import PlayerWorkspace from "./PlayerWorkspace";
import TrackingMetrics from "../../../players/TrackingMetrics";
import MovementPerformance from "./MovementPerformance";
import {replayPoints} from "@/lib/scouting/video-review";
import { DirectionCourt } from "./DirectionCourt.jsx";
import { GameFlow, TeamComparison, tieBreaks } from "./MatchFlow.jsx";
const performanceSections = {
  statistics: "Performance", shots: "Shot mix", direction: "Shot direction",
  serve: "Serve & return", smashes: "Smash map", pace: "Rally pace",
};
const movementSections = { movement: "Load & density", tracking: "Tracking metrics" };
const colors = ["#a3cf0a", "#a3cf0a", "#ed7669", "#ed7669"];
const name = (p) => p.name.split(" ").slice(-1)[0];
const pct = (a, b) => (b ? Math.round((a / b) * 100) + "%" : "—");
function Chart({ series, labels, mode = "momentum", names = [], points = [], chartColors = colors, highlightedPlayer = null, markedPoints = [], markerLabel = "", markerTypes = {}, onReview, canReview }) {
  const ref = useRef();
  const [hover, setHover] = useState(null);
  const [pinned,setPinned] = useState(false);
  const [cardPosition,setCardPosition] = useState(null);
  useEffect(()=>{setPinned(false);setHover(null);setCardPosition(null)},[highlightedPlayer]);

  const isImpact = mode === "impact";
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const draw = () => {
      const ctx = el.getContext("2d");
      if (!ctx || !labels.length) return;
      const w = el.clientWidth,
        h = isImpact ? 360 : 230;
      el.width = w * 2;
      el.height = h * 2;
      ctx.scale(2, 2);
      const left = 38,
        right = w - (isImpact ? 62 : 24),
        top = 22,
        bottom = h - 38;
      const nums = series.flat();
      const min = isImpact ? Math.min(0, ...nums) : -10,
        max = isImpact ? Math.max(1, ...nums) : 10;
      const xFor = (i) =>
          left + ((right - left) * i) / Math.max(1, labels.length - 1),
        yFor = (n) => bottom - ((n - min) / (max - min)) * (bottom - top);
      ctx.font = "11px Arial";
      ctx.fillStyle = "#879086";
      for (let j = 0; j < 5; j++) {
        const y = top + ((bottom - top) * j) / 4;
        ctx.strokeStyle = "#dce3d8";
        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(right, y);
        ctx.stroke();
        ctx.fillText((max - ((max - min) * j) / 4).toFixed(0), 2, y + 4);
      }
      if (isImpact) {
        points.forEach((p, i) => {
          if (
            i === points.length - 1 ||
            p.before.sets.length === points[i + 1].before.sets.length
          )
            return;
          const index = labels.indexOf(p.number);
          if (index < 0) return;
          const x = xFor(index);
          ctx.strokeStyle = "#a8b1a4";
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(x, top);
          ctx.lineTo(x, bottom);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = "#74806f";
          ctx.font = "10px Arial";
          ctx.textAlign = "center";
          ctx.fillText("End set " + p.before.sets.length, x, 12);
          ctx.textAlign = "left";
        });
      }
      series.map((line,k)=>({line,k})).sort((a,b)=>Number(a.k===highlightedPlayer)-Number(b.k===highlightedPlayer)).forEach(({line,k}) => {
        ctx.globalAlpha = highlightedPlayer == null || k === highlightedPlayer ? 1 : 0.25;
        ctx.strokeStyle = isImpact ? chartColors[k] : "#95ba13";
        ctx.lineWidth = k === highlightedPlayer ? 3.5 : 2.3;
        ctx.setLineDash(isImpact && k % 2 ? [3, 5] : []);
        ctx.beginPath();
        line.forEach((n, i) => {
          const x = xFor(i),
            y = yFor(n);
          if (i) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        });
        ctx.stroke();
      });
      ctx.globalAlpha = 1;
      ctx.setLineDash([]);
      if (isImpact) {
        const ends = series
          .map((line, k) => ({
            k,
            value: line.at(-1),
            y: yFor(line.at(-1) ?? 0),
          }))
          .filter((e) => Number.isFinite(e.value))
          .sort((a, b) => a.y - b.y);
        ends.forEach((e, i) => {
          e.labelY = Math.max(
            top + 4,
            e.y,
            i ? ends[i - 1].labelY + 17 : top + 4
          );
        });
        if (ends.length && ends.at(-1).labelY > bottom) {
          const shift = ends.at(-1).labelY - bottom;
          ends.forEach((e) => (e.labelY -= shift));
        }
        ends.forEach((e) => {
          ctx.globalAlpha = highlightedPlayer == null || e.k === highlightedPlayer ? 1 : 0.45;
          ctx.strokeStyle = chartColors[e.k];
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(right, e.y);
          ctx.lineTo(right + 7, e.labelY);
          ctx.stroke();
          ctx.fillStyle = chartColors[e.k];
          ctx.font = "bold 11px Arial";
          ctx.fillText(
            (e.value >= 0 ? "+" : "") + formatImpact(e.value),
            right + 10,
            e.labelY + 4
          );
        });
        ctx.globalAlpha = 1;
        if (hover !== null && labels.length) {
          const x = xFor(hover);
          ctx.strokeStyle = "#97a28e";
          ctx.setLineDash([3, 4]);
          ctx.beginPath();
          ctx.moveTo(x, top);
          ctx.lineTo(x, bottom);
          ctx.stroke();
          ctx.setLineDash([]);
          series.forEach((line, k) => {
            if (highlightedPlayer != null && k !== highlightedPlayer) return;
            if (!Number.isFinite(line[hover])) return;
            ctx.fillStyle = chartColors[k];
            ctx.beginPath();
            ctx.arc(x, yFor(line[hover]), 4, 0, Math.PI * 2);
            ctx.fill();
          });
        }
      }
      if (isImpact && highlightedPlayer != null) {
        const selectedSeries = series[highlightedPlayer] ?? [];
        const marked = new Set(markedPoints);
        ctx.globalAlpha = 1;
        ctx.setLineDash([]);
        labels.forEach((number,i) => {
          if (!marked.has(number) || !Number.isFinite(selectedSeries[i])) return;
          const x = xFor(i), y = yFor(selectedSeries[i]);
          const kind=markerTypes[number]??'unclassified';
          const radius=hover===i?8:5.5;
          const mistake=kind==='unforced'||kind==='double_fault';
          const forced=kind==='forced';
          const markerColor=mistake?'#dc625b':forced?'#b77a20':'#84a91b';
          ctx.beginPath();
          if(mistake){
            const r=radius*.8;
            ctx.moveTo(x-r,y-r);ctx.lineTo(x+r,y+r);ctx.moveTo(x+r,y-r);ctx.lineTo(x-r,y+r);
            ctx.lineCap='round';ctx.strokeStyle='#fff';ctx.lineWidth=5;ctx.stroke();
            ctx.strokeStyle=markerColor;ctx.lineWidth=2.8;ctx.stroke();ctx.lineCap='butt';
          }else{
            if(forced)ctx.rect(x-radius,y-radius,radius*2,radius*2);
            else ctx.arc(x,y,radius,0,Math.PI*2);
            ctx.fillStyle=markerColor;ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke();
          }
        });
      }
      ctx.font = "11px Arial";
      ctx.fillStyle = "#879086";
      ctx.fillText("Point " + labels[0], left, h - 10);
      ctx.fillText("Point " + labels.at(-1), right - 48, h - 10);
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(el);
    return () => observer.disconnect();
  }, [series, labels, mode, hover, points, isImpact, chartColors, highlightedPlayer, markedPoints, markerTypes]);
  if (!labels.length)
    return <p className="muted">No observed points in this selection.</p>;
  const selectAt = (e, pin = false) => {
    if(onReview && pinned && !pin)return;
    if (!isImpact || !labels.length) return;
    const r = ref.current.getBoundingClientRect();
    const x = e.clientX - r.left;
    if(onReview){
      const width=Math.min(280,window.innerWidth-24);
      const left=e.clientX+16+width<=window.innerWidth-12?e.clientX+16:Math.max(12,e.clientX-width-16);
      setCardPosition({left,top:Math.max(12,Math.min(e.clientY+12,window.innerHeight-320)),width});
      if(pin)setPinned(true);
    }
    setHover(
      Math.max(
        0,
        Math.min(
          labels.length - 1,
          Math.round(((x - 38) / (r.width - 100)) * (labels.length - 1))
        )
      )
    );
  };
  const inspected = points.find((p) => p.number === labels[hover]);
  const score = inspected?.after;
  const scoreTies = inspected
    ? tieBreaks(points.filter((p) => p.number <= inspected.number))
    : {};
  const setEnded =
    inspected && inspected.before.sets.length !== score.sets.length;
  return (
    <div className="chartWrap" onPointerLeave={()=>{if(!pinned)setHover(null)}}>
      <canvas
        className={isImpact ? "impactCanvas" : ""}
        ref={ref}
        onPointerMove={selectAt}
        onPointerLeave={() => {if(!onReview)setHover(null)}}
        onPointerDown={e=>selectAt(e,true)}
        tabIndex={isImpact ? 0 : undefined}
        onFocus={e => {if(isImpact && e.currentTarget.matches(":focus-visible"))setHover(labels.length - 1)}}
        onBlur={() => {if(!onReview)setHover(null)}}
        onKeyDown={(e) => {
          if(e.key==="Escape"){setPinned(false);setHover(null)}
          if(onReview&&(e.key==="Enter"||e.key===" ")){e.preventDefault();setPinned(true)}

          if (isImpact && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
            e.preventDefault();
            setHover(
              Math.max(
                0,
                Math.min(
                  labels.length - 1,
                  (hover ?? labels.length - 1) +
                    (e.key === "ArrowRight" ? 1 : -1)
                )
              )
            );
          }
        }}
        aria-label={
          isImpact
            ? "Cumulative player impact. Use left and right arrows to inspect each point."
            : "Rolling ten-point team balance"
        }
        role="img"
      />
      {isImpact && hover !== null && (
        <div className={onReview?"impactTooltip impactTooltip-action":"impactTooltip"} style={onReview&&cardPosition?{position:"fixed",...cardPosition,maxWidth:"calc(100vw - 24px)",maxHeight:300,overflowY:"auto",transform:"none",zIndex:80}:undefined} role="status">
          {onReview&&<button type="button" className="ui-btn impact-close" data-variant="ghost" aria-label="Close point details" onClick={()=>{setPinned(false);setHover(null)}}>✕</button>}
          {markedPoints.includes(labels[hover]) && <strong>{({winner:'Winner',unforced:'Unforced error',forced:'Forced error committed',created:'Forced error created',assist:'Assist',double_fault:'Double fault'})[markerTypes[labels[hover]]]??markerLabel} · {names[highlightedPlayer]}</strong>}
          <strong>Point {labels[hover]} · impact</strong>
          {onReview&&inspected&&<button type="button" className="ui-btn" data-variant="primary" disabled={!canReview?.(inspected)} onClick={()=>onReview(inspected)}>{canReview?.(inspected)?'▷ Review point':'No video timestamp'}</button>}
          {score && (
            <div className="tooltipScore">
              <span>Score after point</span>
              <b>
                {score.sets.map((s, i) => (
                  <React.Fragment key={i}>
                    {i > 0 ? " · " : ""}
                    {s.a}
                    {scoreTies[i + 1] && s.a < s.b && (
                      <sup>{scoreTies[i + 1].a}</sup>
                    )}
                    –{s.b}
                    {scoreTies[i + 1] && s.b < s.a && (
                      <sup>{scoreTies[i + 1].b}</sup>
                    )}
                  </React.Fragment>
                ))}
              </b>
              <small>
                {score.phase === "finished"
                  ? "Match finished"
                  : setEnded
                  ? "Set " + inspected.before.sets.length + " finished"
                  : (score.phase === "tiebreak" ? "Tie-break " : "Game ") +
                    score.currentGame.a +
                    "–" +
                    score.currentGame.b}
              </small>
            </div>
          )}
          {series.map((line, k) => (
            <div key={k} style={{opacity: highlightedPlayer == null || k === highlightedPlayer ? 1 : 0.55, fontWeight: k === highlightedPlayer ? 700 : undefined}}>
              <span style={{ color: chartColors[k] }}>
                {names[k] ?? "Player " + (k + 1)}
              </span>
              <b>
                {line[hover] >= 0 ? "+" : ""}
                {line[hover] == null ? "—" : formatImpact(line[hover])}
              </b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
function Panel({ title, sub, children, className = "" }) {
  return (
    <section className={"panel " + className}>
      <h2>{title}</h2>
      {sub && <p className="muted">{sub}</p>}
      {children}
    </section>
  );
}
export function MatchInsightsView({ data, trackingFacts, onScopeChange, onCloseCoverage, quality, shared = false, pregameMatchId, reviewContext, matchFinished = data.finished }) {
  const [pregameStore]=useState(createPregameStore);
  const sharedVideo=useSharedVideo(shared?reviewContext?.shareToken:undefined,data.processedVideoId);
  const [focusedPlayer,setFocusedPlayer]=useState(null);
  const [movementTab,setMovementTab]=useState("movement");
  const hasTracking = !shared && trackingFacts?.length === data.players.length;
  const movementView = hasTracking ? movementTab : "movement";
  const [performanceTab,setPerformanceTab]=useState("statistics");
  const [snapshotMetric, setSnapshotMetric] = useState(null);
  const panel = useRef(null);
  const returnTarget = useRef(null);
  const [replayPoint,setReplayPoint]=useState(null);
  const [movementTime,setMovementTime]=useState(null);
  const [movementPlayer,setMovementPlayer]=useState(null);
  const openPlayer=(index)=>{setSnapshotMetric(null);setFocusedPlayer(index);setPerformanceTab("statistics");setTab("Players")};
  const [scope, setScope] = useState("all"),
    [tab, setTab] = useState("Overview"),
    [gameSelection, setGameSelection] = useState(null),
    [kind, setKind] = useState("all"),
    [player, setPlayer] = useState("all"),
    [current, setCurrent] = useState(0),
    [source, setSource] = useState("scout");
  const [navigationReady,setNavigationReady]=useState(false);
  useFeatureView('report', shared || !navigationReady ? null :
    tab === 'Players' ? performanceTab : tab === 'Movement load' ? movementView : tab);
  useEffect(()=>{
    const q=new URLSearchParams(window.location.search);
    if (!shared) {
      try {
        const saved = JSON.parse(sessionStorage.getItem('pn-report-view:' + location.pathname) || 'null');
        if (saved) {
          if (data.scopes[saved.scope]) { setScope(saved.scope); onScopeChange?.(saved.scope); }
          if (hasTracking && saved.movementTab === 'tracking') setMovementTab('tracking');
          if (saved.tab === 'Players' && saved.performanceTab === 'movement') setTab('Movement load');
          else if (saved.tab === 'Points & shots') { setTab('Players'); setPerformanceTab('shots'); }
          else if (['Pre-game','Overview','Players','Movement load','Point review','Video review'].includes(saved.tab) &&
              (saved.tab !== 'Pre-game' || pregameMatchId)) {
            setTab(saved.tab);
            if (Object.hasOwn(performanceSections, saved.performanceTab)) setPerformanceTab(saved.performanceTab);
          }
          if (Number.isInteger(saved.focusedPlayer) && saved.focusedPlayer >= 0 && saved.focusedPlayer < 4) setFocusedPlayer(saved.focusedPlayer);
          if (['all','winner','unforced','forced','double_fault','net_post'].includes(saved.kind)) setKind(saved.kind);
          if (['all','0','1','2','3'].includes(saved.player)) setPlayer(saved.player);
        }
      } catch { /* Storage is optional. */ }
    }
    const section = q.get('section');
    if (section === 'overview') setTab('Overview');
    if (section === 'points') setTab('Point review');
    const movementLink = Object.hasOwn(movementSections, section);
    if (movementLink || Object.hasOwn(performanceSections, section)) {
      setTab(movementLink ? 'Movement load' : 'Players');
      if (movementLink) setMovementTab(section === 'tracking' && hasTracking ? 'tracking' : 'movement');
      else setPerformanceTab(section);
      setFocusedPlayer(null);
      setScope('all');
      onScopeChange?.('all');
    }
    if(q.get('analysis')==='1')setTab('Video review');
    const slot=q.get('playerSlot');
    if(slot!==null && /^[0-3]$/.test(slot)){
      setFocusedPlayer(Number(slot));
      if(!movementLink && !Object.hasOwn(performanceSections, section)){
        setPerformanceTab('statistics');
        setTab('Players');
      }
    }
    const point=q.get('point');if(point&&data.scopes.all.points.some(p=>p.id===point)){setReplayPoint(point);setTab('Video review')}
    setNavigationReady(true);
  },[]);
  useEffect(()=>{if(shared||!navigationReady)return;try{sessionStorage.setItem('pn-report-view:'+location.pathname,JSON.stringify({scope,tab,performanceTab,movementTab:movementView,focusedPlayer,kind,player}))}catch{}},[shared,navigationReady,scope,tab,performanceTab,movementView,focusedPlayer,kind,player]);
  const d = data.scopes[scope],
    points = d.points,
    teams = d.teams;
  const pair = (t) =>
    data.players
      .slice(t * 2, t * 2 + 2)
      .map(name)
      .join(" / ");
  const target = snapshotMetric?.target;
  const reviewing = target === "breaks" || target === "clutch";
  const outcomeFilter = reviewing ? "all" : kind;
  const playerFilter = reviewing ? "all" : player;
  const openMetric = (metric) => {
    setSnapshotMetric(metric);
    if (metric.target === "points" || metric.target === "service") return;
    setCurrent(0);
    const next = ["breaks", "clutch"].includes(metric.target) ? "Point review" : "Players";
    if (next === "Players") {
      setFocusedPlayer(null);
      setPerformanceTab(metric.target === "shots" ? "shots" : "pace");
    }
    setTab(next);
    if (shared) sharedReportEvent("shared_report_tab_selected", { tab: next });
  };
  const clearMetric = () => {
    setSnapshotMetric(null);
    setCurrent(0);
  };
  const backToSnapshot = () => {
    returnTarget.current = target;
    clearMetric();
    setTab("Overview");
  };
  useEffect(() => {
    const selector = target ? '[data-breakdown="' + target + '"]'
      : returnTarget.current && '[data-metric="' + returnTarget.current + '"]';
    returnTarget.current = null;
    if (!selector) return;
    const element = panel.current?.querySelector(selector);
    if (!element) return;
    element.focus({preventScroll: true});
    element.scrollIntoView?.({
      behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      block: "center",
    });
  }, [snapshotMetric, tab]);
  const filter = points.filter(
    (p) =>
      (target !== "breaks" || p.breakPoint) &&
      (target !== "clutch" || isClutchPoint(p)) &&
      (outcomeFilter === "all" || p.outcome === outcomeFilter) &&
      (playerFilter === "all" || p.player === Number(playerFilter))
  );
  const chosen = filter[Math.min(current, filter.length - 1)];
  const assist = chosen && scoringAssist(chosen, d.analysis.methodology.id);
  const provisional=reviewContext?.provisional;
  const canReplayPoint=point=>{const rally=d.taps.find(r=>r.id===point?.id);return (!!sharedVideo.video||!!videoSource(data.videoUrl??'')||!!(provisional && data.processedVideoId))&&!!replayRange(rally?.start,rally?.end)};
  const reviewPoint=point=>{if(!canReplayPoint(point))return;clearMetric();setReplayPoint(point.id);setTab('Video review');};
  const impact = d.analysis.series.length
    ? [0, 1, 2, 3].map((k) => d.analysis.series.map((p) => p.values[k]))
    : [[], [], [], []];
  const tieScores = tieBreaks(data.scopes.all.points);
  const setScores = data.sets.map((s, i) => (
                <span key={i}>
                  {s.a}
                  {tieScores[i + 1] && s.a < s.b && (
                    <sup>{tieScores[i + 1].a}</sup>
                  )}
                  –{s.b}
                  {tieScores[i + 1] && s.b < s.a && (
                    <sup>{tieScores[i + 1].b}</sup>
                  )}
                </span>
              ));
  const compactPair = (team) => (
    <span className="report-pair" data-team={team} title={pair(team)}>
      {data.players.slice(team*2,team*2+2).map(p=><img key={p.id} src={p.avatar} alt="" />)}
      <span>{pair(team)}</span>
    </span>
  );
  const playerCards = (
    <div className="players" title="Clutch impact uses break points, all tiebreak points, set points and match points. Each point counts once. Player Score uses the full selection.">
      {data.players.map((p, i) => (
        <article className="player" key={p.id}>
          <div className="playerhead" role="button" tabIndex={0} aria-label={`Analyze ${p.name}`} onClick={()=>openPlayer(i)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();openPlayer(i)}}}>
            <img src={p.avatar} alt={p.name} />
            <b>{p.name}</b>
            <strong className={i < 2 ? "rating" : "rating coral"}>
              {d.analysis.players[i].score?.toFixed(1) ?? "—"}
              <small>/10</small>
            </strong>
          </div>
          {[
            ["Winners", d.stats[i].winners],
            ["Unforced errors", d.stats[i].unforced],
            ["Forced errors committed", d.stats[i].forced],
            ["Forced errors created", d.stats[i].forcedErrorsCreated],
            ["Assists", d.stats[i].assists],
            [
              "Smash points / attempts",
              d.stats[i].smashPointsWon + " / " + d.stats[i].smashes,
            ],
            ["Production", d.analysis.players[i].generatedPoints],
            ["Weighted impact", formatImpact(d.analysis.players[i].impact)],
            ["Clutch impact", d.keyPointAnalysis?.observedPoints ? formatImpact(d.keyPointAnalysis.players[i].impact) : "—"],
          ].map(([l, v]) => (
            <div className="stat" key={l} title={l === "Production" ? "Winners + forced errors created. Each finish counts once, regardless of assists or pressure." : undefined}>
              <span>{l}</span>
              <b>{v}</b>
            </div>
          ))}
        </article>
      ))}
    </div>
  );
  return (
    <div className="matchInsights" onKeyDown={event => {
      if (!target || event.key !== "Escape" || event.defaultPrevented ||
          event.target.closest("dialog, [role=dialog], [role=menu], input, select, textarea, [contenteditable], [aria-expanded=true]")) return;
      event.preventDefault();
      backToSnapshot();
    }}>
      <div className="reportBody">
        {shared && <div className="crumb">
          <span>
            Matches / {data.meta.tournament ?? "Private match"} /{" "}
            <b>Match insights</b>
          </span>
          <span className="badge">
            <CheckCircle size={14} />{" "}
            {data.finished ? "Scouted" : "Scouting in progress"}
          </span>
        </div>}
        <section className="hero report-hero">
          <div className="heroTeam" data-team="a">
            {data.players.slice(0, 2).map((p) => (
              <div className="connectedReportPlayer" key={p.id}><button className="ui-btn player-open" data-variant="ghost" onClick={()=>openPlayer(data.players.indexOf(p))} aria-label={`Analyze ${p.name} in this match`}><img src={p.avatar} alt="" /><b>{p.name}</b></button>{!shared&&playerProfileHref([p.profileId!==undefined?p.profileId:p.id])&&<Link className="profileConnection" href={playerProfileHref([p.profileId!==undefined?p.profileId:p.id])} aria-label={`View full profile: ${p.name}`}>Full profile ↗</Link>}</div>
            ))}
            {!shared&&playerProfileHref(data.players.slice(0,2).map(p=>p.profileId!==undefined?p.profileId:p.id))&&<Link className="pairConnection" href={playerProfileHref(data.players.slice(0,2).map(p=>p.profileId!==undefined?p.profileId:p.id))} aria-label={`View pair: ${data.players.slice(0,2).map(p=>p.name).join(" / ")}`}>View pair ↗</Link>}
          </div>
          <div className="result">
            {data.meta.tournament?.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().includes('federacio catalana de padel')&&<img src="/brand/federations/fcp.png" alt="Federació Catalana de Pàdel" width="56" height="56" style={{objectFit:'contain',background:'#fff',borderRadius:8,padding:4,margin:'0 auto 8px',display:'block'}}/>}
            <small>
              {[data.meta.tournament, data.meta.category, data.meta.round]
                .filter(Boolean)
                .join(" · ") || "Private scouting"}
            </small>
            {data.meta.scheduled_at && Number.isFinite(Date.parse(data.meta.scheduled_at)) && (
              <small className="match-date">
                {new Date(data.meta.scheduled_at).toLocaleDateString("en-GB", {
                  day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Madrid",
                })}
              </small>
            )}
            <h1 className="setScores">
              {setScores}
            </h1>
            <span>
              <Clock size={15} /> {data.meta.duration ? "Official match" : "Match time"}:{" "}
              {data.meta.duration ?? (Number.isFinite(data.elapsedMs) && data.elapsedMs > 0
                ? `${Math.floor(data.elapsedMs / 3600000)}h ${Math.floor(data.elapsedMs / 60000) % 60}m`
                : "Not available")}
            </span>
            <strong>
              {data.winner
                ? pair(data.winner === "a" ? 0 : 1) + " won"
                : "Scouting in progress"}
            </strong>
          </div>
          <div className="heroTeam" data-team="b">
            {data.players.slice(2).map((p) => (
              <div className="connectedReportPlayer" key={p.id}><button className="ui-btn player-open" data-variant="ghost" onClick={()=>openPlayer(data.players.indexOf(p))} aria-label={`Analyze ${p.name} in this match`}><img src={p.avatar} alt="" /><b>{p.name}</b></button>{!shared&&playerProfileHref([p.profileId!==undefined?p.profileId:p.id])&&<Link className="profileConnection" href={playerProfileHref([p.profileId!==undefined?p.profileId:p.id])} aria-label={`View full profile: ${p.name}`}>Full profile ↗</Link>}</div>
            ))}
            {!shared&&playerProfileHref(data.players.slice(2,4).map(p=>p.profileId!==undefined?p.profileId:p.id))&&<Link className="pairConnection" href={playerProfileHref(data.players.slice(2,4).map(p=>p.profileId!==undefined?p.profileId:p.id))} aria-label={`View pair: ${data.players.slice(2,4).map(p=>p.name).join(" / ")}`}>View pair ↗</Link>}
          </div>
        </section>
        <ReportControls
          tabs={[
            ...(!shared && pregameMatchId && !matchFinished ? ["Pre-game"] : []),
            "Overview",
            "Video review",
            "Players",
            "Movement load",
            "Point review",
            ...(!shared && pregameMatchId && matchFinished ? ["Pre-game"] : []),
          ].filter(t=>!shared||t!=="Video review"||!!data.videoUrl||!!reviewContext?.shareToken)}
          tab={tab}
          changeTab={next=>{
            setTab(next);
            if(shared)sharedReportEvent("shared_report_tab_selected",{tab:next});
            clearMetric();
          }}
          scopes={Object.keys(data.scopes).sort((a,b)=>a==="all"?-1:b==="all"?1:Number(a)-Number(b))}
          scope={scope}
          changeScope={next=>{
            setScope(next);
            if(shared)sharedReportEvent("shared_report_set_selected",{scope:next});
            onScopeChange?.(next);
            clearMetric();
          }}
          caption={points.length+" observed points"}
          metricContext={snapshotMetric && (
            <div className="metric-context">
              <button type="button" className="ui-btn" data-variant="ghost" data-size="sm"
                aria-keyshortcuts="Escape" onClick={backToSnapshot}>
                <ArrowLeft size={15}/> Back to snapshot
              </button>
              <span role="status" key={target}>
                <strong>{destinations[target]}</strong>
                <span>{snapshotMetric.label} · {snapshotMetric.values.join(" vs ")} {snapshotMetric.unit}</span>
              </span>
              <kbd aria-hidden="true">Esc</kbd>
            </div>
          )}
          detail={tab==="Movement load" ? movementView : tab==="Players" ? (performanceTab==="statistics" ? performanceTab+":"+focusedPlayer : performanceTab) : ""}
          score={data.sets.length>0&&<>{compactPair(0)}<span className="setScores">{setScores}</span>{compactPair(1)}</>}
          action={!shared && !provisional && reviewContext?.matchId && !reviewContext.manual && data.processedVideoId && (
            <Link className="ui-btn" data-size="sm" prefetch={false} href={"/scouting/shot-explorer?match="+reviewContext.matchId}>Shot Explorer</Link>
          )}
        />
        {data.contextUnavailable && (
          <p className="coverageNotice">
            Official metadata is temporarily unavailable. Saved scouting is
            shown below.
          </p>
        )}
        <div ref={panel} className="tabContent report-panel" key={tab}>
          {tab === "Pre-game" && !shared && pregameMatchId && <PreGameComparison store={pregameStore} matchId={pregameMatchId}/>}
          {tab === "Overview" && (
            <>
              <MatchSnapshot onOpen={openMetric} key={scope} data={d} scope={scope} players={data.players} />
              <OverviewMomentum data={data} scope={scope} />
              <div className="split overviewAnalytics">
                <Panel
                  title={
                    "Team summary · " +
                    (scope === "all" ? "Full match" : "Set " + scope)
                  }
                >
                  <TeamComparison
                    service={d.service}
                    players={data.players}
                    teams={teams}
                    scoringRule={data.scoringRule}
                    pairs={[pair(0), pair(1)]}
                    points={points}
                  />
                  <small>
                    Smash effectiveness = winners + explicitly attributed errors
                    generated.
                  </small>
                </Panel>
                <Panel
                  className="impactPanel"
                  title="Player impact"
                  sub="Cumulative contribution · solid and dotted lines distinguish teammates"
                >
                  <Chart
                    mode="impact"
                    names={data.players.map((p) => p.name)}
                    points={points}
                    series={impact}
                    labels={d.analysis.series.map((p) => p.number)}
                  />
                  <div className="impactLegend">
                    {data.players.map((p, i) => (
                      <div
                        className={i < 2 ? "teamLime" : "teamCoral"}
                        key={p.id}
                      >
                        <img src={p.avatar} alt="" />
                        <span
                          className={i % 2 ? "lineSample dotted" : "lineSample"}
                        />
                        <span>{p.name}</span>
                      </div>
                    ))}
                  </div>
                </Panel>
              </div>
              <Panel title="Player performance" sub={`${d.keyPointAnalysis?.observedPoints ?? 0} clutch points · Break, tiebreak, set and match points.`}>{playerCards}</Panel>
            </>
          )}
          {tab === "Match flow" && (
            <>
              <GameFlow
                initialKey={gameSelection}
                points={data.scopes.all.points}
                players={data.players}
                pairs={[pair(0), pair(1)]}
              />
              <Panel title="Pressure points">
                <table>
                  <thead>
                    <tr>
                      <th>Point</th>
                      <th>Set</th>
                      <th>Situation</th>
                      <th>Point winner</th>
                    </tr>
                  </thead>
                  <tbody>
                    {points
                      .filter(
                        (p) =>
                          p.breakPoint ||
                          p.setPoint.a ||
                          p.setPoint.b ||
                          p.matchPoint.a ||
                          p.matchPoint.b ||
                          p.star
                      )
                      .map((p) => (
                        <tr key={p.id}>
                          <td>#{p.number}</td>
                          <td>{p.before.sets.length}</td>
                          <td>
                            {p.matchPoint.a || p.matchPoint.b
                              ? "Match point"
                              : p.setPoint.a || p.setPoint.b
                              ? "Set point"
                              : p.breakPoint
                              ? "Break point"
                              : "Star point"}
                          </td>
                          <td>{pair(p.winner === "a" ? 0 : 1)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </Panel>
            </>
          )}
          {tab === "Movement load" && (
            <>
              {hasTracking && (
                <ReportSubtabs label="Movement load sections" sections={movementSections}
                  value={movementView} select={setMovementTab} />
              )}
              {movementView === "tracking" ? (
                scope === "all" ? (
                  <>
                    <RallyPlayerPicker players={data.players} player={focusedPlayer ?? -1}
                      select={index => setFocusedPlayer(index === -1 ? null : index)}
                      label="Tracking metrics player" />
                    <TrackingMetrics facts={trackingFacts} players={data.players} focused={focusedPlayer} />
                  </>
                ) : <p className="muted" role="status">Select Full match to see the 19 tracking metrics.</p>
              ) : <>
                <MovementPerformance
                  onSelectPlayer={setFocusedPlayer}
                  points={replayPoints(data.scopes.all.points, data.scopes.all.taps)}
                  context={reviewContext}
                  players={data.players}
                  scope={scope}
                  focusedPlayer={focusedPlayer}
                />
                {d.contacts?.players.some(p=>p.speeds||p.positions)&&<details>
                  <summary>Recorded movement · one-second samples</summary>
                  {d.contacts.players.map((s,i)=>focusedPlayer!=null && i!==focusedPlayer ? null : <p key={i}>{data.players[i].name} · {s.positions} positions · {s.speeds} speeds · {s.meanKmh==null?'—':s.meanKmh.toFixed(1)+' km/h average'}</p>)}
                  <small>Scouting samples are separate from Lab Fusion tracking.</small>
                </details>}
              </>}
            </>
          )}
          {tab === "Players" && (
            <>
              <ReportSubtabs
                label="Player performance sections"
                sections={performanceSections}
                value={performanceTab}
                select={next => {
                  if (next !== performanceTab && snapshotMetric) clearMetric();
                  setPerformanceTab(next);
                }}
              />
              {performanceTab === "smashes" && (
                <MatchShotMap data={data} scope={scope} player={focusedPlayer} onPlayer={setFocusedPlayer}
                  context={reviewContext} />
              )}
              {performanceTab === "serve" && (
                <ServeDirections data={data} scope={scope} player={focusedPlayer} onPlayer={setFocusedPlayer} />
              )}
              {performanceTab==="statistics"&&(focusedPlayer!=null?<PlayerWorkspace onSmashMap={()=>{clearMetric();setPerformanceTab("smashes")}} data={data} scope={scope} playerIndex={focusedPlayer} onPlayer={setFocusedPlayer} onClose={()=>setFocusedPlayer(null)} readOnly={shared} onReviewPoint={shared||provisional?reviewPoint:undefined} canReviewPoint={shared||provisional?canReplayPoint:undefined} renderImpact={(index,marked,label,markerTypes,onReview,canReview)=><Chart mode="impact" names={data.players.map(p=>p.name)} points={points} series={impact} labels={d.analysis.series.map(p=>p.number)} highlightedPlayer={index} markedPoints={marked} markerLabel={label} markerTypes={markerTypes} onReview={onReview} canReview={canReview}/>}/>:<ShotDistribution data={data} scope={scope} onPlayerSelect={openPlayer} />)}
              {(performanceTab === "shots" || performanceTab === "pace") && d.rallySummary && (
                <RallyShots summary={d.rallySummary} players={data.players} scope={scope}
                  view={performanceTab === "shots" ? "shots" : "pace"}
                  selectedPlayer={focusedPlayer} onPlayer={setFocusedPlayer} />
              )}
              {performanceTab === "shots" && <>
                {!d.rallySummary && <p className="muted">Shot mix needs complete tracked rallies for this selection.</p>}
                {d.contacts?.log.length>0&&<Panel title="Stroke sides" sub="Recorded contacts by player. Matching taps and finishing strokes count once.">
                  <div style={{overflowX:"auto"}}><table style={{minWidth:590}}>
                    <thead><tr><th>Player</th><th>Forehand</th><th>Backhand</th><th>Unknown side</th><th>Stroke classified</th><th>Side coverage</th></tr></thead>
                    <tbody>{d.contacts.players.map((s,i)=>focusedPlayer!=null && i!==focusedPlayer ? null : <tr key={i}>
                      <td>{data.players[i].name}</td><td>{s.forehand}</td><td>{s.backhand}</td><td>{s.unknown}</td>
                      <td>{s.classified} / {s.contacts}</td><td>{s.contacts?pct(s.forehand+s.backhand,s.contacts):'—'}</td>
                    </tr>)}</tbody>
                  </table></div>
                </Panel>}
              </>}
              {performanceTab === "pace" && <>
                {!d.rallySummary && <p className="muted">Rally pace and timing need complete tracked rallies for this selection.</p>}
                {!d.rallySummary && <Panel
                  title="Rally length · tracked hitters"
                  sub="Counts recorded taps. Serve-inclusive rally length is not guaranteed."
                >
                  <div className="strokes">
                    {[
                      [1, 3],
                      [4, 6],
                      [7, 9],
                      [10, 12],
                      [13, 999],
                    ].map(([lo, hi]) => (
                      <div key={lo}>
                        <span>{hi === 999 ? "13+" : lo + "–" + hi} taps</span>
                        <b>
                          {
                            d.taps.filter(
                              (t) =>
                                t.touches.length >= lo && t.touches.length <= hi
                            ).length
                          }
                        </b>
                      </div>
                    ))}
                  </div>
                </Panel>}
              </>}
              {performanceTab === "direction" && <>
                <DirectionCourt
                  players={data.players}
                  selectedPlayer={focusedPlayer}
                  onPlayer={setFocusedPlayer}
                  rallies={d.taps}
                  points={d.points}
                />
                <Panel
                  title="Shot direction · Inferred"
                  sub="Consecutive hitters + court positions at the time of each tap. Final shots, same-team sequences and unclear positions remain unknown."
                >
                  <table>
                    <thead>
                      <tr>
                        <th>Player</th>
                        <th>Cross-court</th>
                        <th>Down the line</th>
                        <th>Unknown</th>
                        <th>Known direction</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.directions.players.map((t, i) => (
                        <tr key={i}>
                          <td>{data.players[i].name}</td>
                          <td>{t.crossCourt}</td>
                          <td>{t.downTheLine}</td>
                          <td>{t.unknown}</td>
                          <td>{pct(t.crossCourt + t.downTheLine, t.shots)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="muted">
                    {d.directions.shots} shot taps across{" "}
                    {d.directions.trackedRallies} rallies. No exact trajectory or
                    landing zone is claimed.
                  </p>
                </Panel>
              </>}
            </>
          )}
          {tab === "Video review" && <VideoReview movementPlayer={movementPlayer} movementTime={movementTime} data={data} scope={scope} readOnly={shared} initialPointId={replayPoint} reviewContext={reviewContext} sharedVideo={shared?sharedVideo:undefined} />}
          {tab === "Point review" && (
            <>
                <div className="filters" tabIndex={reviewing ? -1 : undefined}
                  data-breakdown={reviewing ? target : undefined}
                  role={reviewing ? "group" : undefined} aria-label={reviewing ? destinations[target] : undefined}>
                  {reviewing && (
                    <button type="button" className="ui-btn" data-size="sm"
                      onClick={() => { clearMetric(); setKind("all"); setPlayer("all"); }}>
                      Show all points
                    </button>
                  )}
                  <select
                    value={outcomeFilter}
                    onChange={(e) => {
                      clearMetric();
                      setPlayer(playerFilter);
                      setKind(e.target.value);
                    }}
                    aria-label="Outcome"
                  >
                    <option value="all">All outcomes</option>
                    <option value="winner">Winner</option>
                    <option value="unforced">Unforced error</option>
                    <option value="forced">Forced error</option>
                    <option value="double_fault">Double fault</option>
                    {data.scopes.all.points.some(p=>p.outcome==="net_post") && <option value="net_post">Net-post violation</option>}
                  </select>
                  <select
                    value={playerFilter}
                    onChange={(e) => {
                      clearMetric();
                      setKind(outcomeFilter);
                      setPlayer(e.target.value);
                    }}
                    aria-label="Player"
                  >
                    <option value="all">All players</option>
                    {data.players.map((p, i) => (
                      <option value={i} key={i}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <span>{filter.length} {filter.length === 1 ? "point" : "points"} found</span>
                </div>
                <div className="split">
                  <Panel
                    title="Point detail"
                    sub="Stored strokes and attribution; no invented landing zones."
                  >
                    {chosen ? (
                      <>
                        <div className="pointnav">
                          <button
                            aria-label="Previous point"
                            disabled={current === 0}
                            onClick={() => setCurrent(current - 1)}
                          >
                            <ArrowLeft />
                          </button>
                          <h3>
                            Point #{chosen.number} · Set{" "}
                            {chosen.before.sets.length}
                          </h3>
                          <button
                            aria-label="Next point"
                            disabled={current >= filter.length - 1}
                            onClick={() => setCurrent(current + 1)}
                          >
                            <ArrowRight />
                          </button>
                        </div>
                        <h2>
                          {chosen.player === null
                            ? "Unclassified"
                            : data.players[chosen.player].name}
                        </h2>
                        <div className="detailbadge">
                          {chosen.outcome==="net_post"?"Net-post violation":chosen.outcome.replace("_", " ")} ·{" "}
                          {chosen.lastContact?"Last shot by "+name(data.players[chosen.lastContact.player])+" · "+shots[chosen.lastContact.shot]:shots[chosen.shot] ?? "Stroke not recorded"}{chosen.side&&` · ${chosen.side}`}{chosen.returnType&&` · ${returnTypes[chosen.returnType]}`}{chosen.returnFailure&&` · ${returnFailures[chosen.returnFailure]}`}
                        </div>
                        {provisional?.notes[chosen.number]?.detail && (
                          <small>{annotationText(provisional.notes[chosen.number])}</small>
                        )}
                        {chosen.opening&&<details>
                          <summary>Serve &amp; return</summary>
                          {Object.entries(chosen.opening).map(([key,value])=><p key={key}><b>{openingLabels[key][0]}</b> · {openingName(String(value))}</p>)}
                        </details>}
                        {d.contacts?.log.filter(r=>r.id===chosen.id).map(r=><details key={r.id}>
                          <summary>Contact log · {r.contacts.length}{r.confidence&&' · '+r.confidence+' confidence'}</summary>
                          {r.contacts.map((c,i)=><p key={i}>
                            <b>{i+1} · {data.players[c.player]?.name}</b> · {shots[c.shot]??'Unknown stroke'} · {c.side??'Side unknown'}
                            {c.returnType&&' · '+c.returnType}{c.smashType&&' · '+c.smashType}{c.confidence&&' · '+c.confidence}{c.t!=null&&' · '+c.t.toFixed(2)+' s'}
                          </p>)}
                          {r.changes?.map((change,i)=><p key={i}>{change.kind} · {change.t.toFixed(2)} s · {change.to.map(id=>data.players[id].shortName).join(' / ')}</p>)}
                          {r.lets?.length>0&&<p>Lets · {r.lets.join(', ')} s</p>}
                        </details>)}
                        {[
                          [
                            "Previous player",
                            chosen.previousPlayer === undefined
                              ? "Not recorded"
                              : data.players[chosen.previousPlayer]?.name ??
                                "Not recorded",
                          ],
                          [
                            "Previous stroke",
                            chosen.previousShot ?? "Not recorded",
                          ],
                          [
                            d.assistCoverage ? (chosen.sequenceAssistBy === undefined ? "Assist · v1.5 fallback" : "Sequence assist") : "Assist",
                            assist === undefined ? (chosen.sequenceAssistBy === null ? "None" : "Not recorded") : data.players[assist]?.name ?? "Not recorded",
                          ],
                          [
                            "Video position",
                            data.source === "video" &&
                            new Date(chosen.at).getTime() / 1000 < 604800
                              ? new Date(chosen.at).toISOString().slice(11, 19)
                              : "Live timestamp · seek not verified",
                          ],
                          [
                            "Rally duration",
                            chosen.durationMs === null
                              ? "Not timed"
                              : (chosen.durationMs / 1000).toFixed(1) + "s",
                          ],
                        ].map(([l, v]) => (
                          <div className="stat" key={l}>
                            <span>{l}</span>
                            <b>{v}</b>
                          </div>
                        ))}
                        <button type="button" className="ui-btn" data-variant="primary" disabled={!canReplayPoint(chosen)} onClick={()=>reviewPoint(chosen)}>Review rally</button>
                        <p className="muted">{canReplayPoint(chosen)?'Opens the video 3 seconds before this rally. Live replay depends on the available YouTube buffer.':'No playable video or rally timestamp is available for this point.'}</p>
                      </>
                    ) : (
                      <p>No matching points.</p>
                    )}
                  </Panel>
                  <Panel title="Point browser">
                    <div className="pointlist">
                      {filter.map((p, i) => (
                        <button
                          className={current === i ? "chosen" : ""}
                          onClick={() => {setCurrent(i);reviewPoint(p)}}
                          title={canReplayPoint(p)?`Review point ${p.number} in the video`:`View point ${p.number} details`}
                          key={p.id}
                        >
                          <b>#{p.number}{provisional?.notes[p.number]?.detail && <span title={annotationText(provisional.notes[p.number])} aria-label={annotationText(provisional.notes[p.number])}> ⓘ</span>}</b>
                          <span>
                            {p.player === null
                              ? "Unclassified"
                              : name(data.players[p.player])}
                          </span>
                          <span>{p.outcome==="net_post"?"Net-post violation":p.outcome}</span>
                          <small>{p.shot ?? "—"}</small>
                        </button>
                      ))}
                    </div>
                  </Panel>
                </div>
                <Panel title="Recorded finishing strokes">
                  <div className="strokes">
                    {[...new Set(filter.map((p) => p.shot).filter(Boolean))].map(
                      (shot) => (
                        <div key={shot}>
                          <span>{shot}</span>
                          <b>{filter.filter((p) => p.shot === shot).length}</b>
                        </div>
                      )
                    )}
                  </div>
                  <p className="muted">
                    Counts finishing strokes only. Expert taps identify hitters,
                    not every stroke type or ball coordinates.
                  </p>
                </Panel>
            </>
          )}
        </div>
        {!shared && onCloseCoverage && (
          <CoverageDialog onClose={onCloseCoverage} title={quality ? "Data quality" : undefined}>
        {data.partial && (
          <p className="coverageNotice">
            {data.finished ? "Scouting completed" : "Scouting in progress"}
            {" · "}
            {data.scoreOnlyPoints > 0 && <>{data.scoreOnlyPoints} {data.scoreOnlyPoints === 1 ? "point has" : "points have"} score only. Player statistics exclude {data.scoreOnlyPoints === 1 ? "that point" : "those points"}.</>}
            {data.hasScoreAdjustments && <>{data.scoreOnlyPoints > 0 ? " " : ""}The score includes a starting score or manual corrections; these do not add recorded points or player statistics.</>}
          </p>
        )}
            {quality || (
              <Panel title="Data sources">
                <div className="seg">
                  <button
                    className="ui-btn" data-size="sm" data-variant={source==="scout"?"primary":"ghost"} aria-pressed={source==="scout"}
                    onClick={() => setSource("scout")}
                  >
                    Scouting
                  </button>
                  <button
                    className="ui-btn" data-size="sm" data-variant={source==="pbp"?"primary":"ghost"} aria-pressed={source==="pbp"}
                    onClick={() => setSource("pbp")}
                  >
                    Point-by-point
                  </button>
                </div>
                <div className="bigstat">
                  {source === "scout"
                    ? data.scopes.all.points.length
                    : data.pbpCount}
                  <span>
                    {source === "scout" ? "Scouted points" : "PBP records"}
                  </span>
                </div>
                <p>
                  {source === "scout"
                    ? "Scouting adds outcomes, recorded strokes, assists, smash attempts and weighted player impact."
                    : "PBP supports score evolution, team point runs and pressure situations where the required fields are present. It does not supply stroke types or Player Score."}
                </p>
                {source === "pbp" && data.pbpCount > 0 && (
                  <>
                    <h3>PBP momentum · recorded sequence</h3>
                    <Chart
                      series={[
                        (data.pbp ?? []).map((_, i) =>
                          (data.pbp ?? [])
                            .slice(Math.max(0, i - 9), i + 1)
                            .reduce(
                              (v, p) => v + (p.winner_pair === 1 ? 1 : -1),
                              0
                            )
                        ),
                      ]}
                      labels={(data.pbp ?? []).map((_, i) => i + 1)}
                    />
                    <p className="muted">
                      Positive: official pair 1 · Negative: official pair 2.
                      This uses the last ten available records; missing points
                      can distort runs.
                    </p>
                  </>
                )}
                <p className="muted">
                  Official duration: {data.meta.duration ?? "not available"}.
                  Scouting elapsed time:{" "}
                  {data.elapsedMs === null
                    ? "not recorded"
                    : Math.round(data.elapsedMs / 60000) + " minutes"}
                  . {data.scopes.all.points.length} scouted points and{" "}
                  {data.pbpCount} official PBP records are separate
                  observations.
                </p>
              </Panel>
            )}
          </CoverageDialog>
        )}
        <footer>
          <Info size={16} /> Statistics cover saved observations.{" "}
          {tab === 'Players' && performanceTab === 'serve'
            ? 'Serve placement uses recorded directions or bounce locations.'
            : 'Rally shot directions are inferred.'} Scores use the selected methodology. Saved{" "}
          {new Date(data.updatedAt).toLocaleString("en-GB", {
            timeZone: "Europe/Madrid",
          })}
          .
        </footer>
      </div>
    </div>
  );
}
