"use client";
import { useUsage } from '@/components/analytics/AdminAnalytics'
import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import {useMatchOpening} from "../../MatchOpening";
import UltraImport, { ProtectedReportActions } from "./UltraImport";
import SequenceComparison from "./SequenceComparison";
import ShareReport from "./ShareReport";
import MethodologyGuide from "@/components/scouting/MethodologyGuide";
import { scoutVersion } from "@/lib/scouting/scout-version";
import ReportQuality from "./view/ReportQuality";
import ReportTrail from "./view/ReportTrail";
import { useRouter } from "next/navigation";
import type {InitialReport} from "@/lib/scouting/report-session";
import { savedReport, type SavedSession } from "@/lib/scouting/saved-report";
import {fullMatchVisionData, fullExportDefinitions, completeMatchCsvParts} from "@/lib/scouting/full-match-data";
import { completeMatchExport } from "@/lib/scouting/complete-match-export";
import { completeMatchJsonBlob } from "@/lib/scouting/json-export";
import { performanceCsv } from "@/lib/scouting/performance-export";
import { pointsCsv, sessionExport } from "@/lib/scouting/export";
import {
  DEFAULT_METHODOLOGY,
  methodologies,
  type MethodologyId,
} from "@/lib/scouting/methodology";
import { pbpAnalysis, pbpCsv, officialPoints } from "@/lib/scouting/pbp-report";
import BrandedSelect from "../../players/BrandedSelect";
import ScoutLaunchMenu from "../../ScoutLaunchMenu";
import { MatchInsightsView } from "./view/MatchInsightsView";
import PbpInsightsView from "./view/PbpInsightsView";
import { ReportActions } from "./view/ReportActions";
import { reportView, type ReportContext } from "@/lib/scouting/report-view";
import styles from "../scout.module.css";
import layout from "./report.module.css";
import type { ProvisionalDetails } from "@/lib/scouting/provisional-report";
type Report = ReturnType<typeof savedReport>;
const emptyContext: ReportContext = {
  meta: {
    duration: null,
    round: null,
    category: null,
    tournament: null,
    scheduled_at: null,
  },
  avatars: {},
  pbp: [],
};
export default function SavedScoutingReport({
  matchId,
  userId = "",
  canShare = false,
  canViewCoverage = false,
  comparisonAvailable = false,
  manual = false,
  liveReview = false,
  context = emptyContext,
  trackingFacts,
  initialReport,
  manualBackup = false,
  provisional,
  initialMethodology = DEFAULT_METHODOLOGY,
}: {
  initialMethodology?: MethodologyId;
  matchId: string;
  userId?: string;
  canShare?: boolean;
  canViewCoverage?: boolean;
  comparisonAvailable?: boolean;
  manual?: boolean;
  liveReview?: boolean;
  context?: ReportContext;
  trackingFacts?: import("@/lib/scouting/intelligence/guide-facts").Facts[];
  initialReport?: InitialReport;
  manualBackup?: boolean;
  provisional?: ProvisionalDetails;
}) {
  const router = useRouter();
  const usage = useUsage()
  const [canResume,setCanResume]=useState(false)
  const [resumeInExtension,setResumeInExtension]=useState(false);
  const [privateMatch, setPrivateMatch] = useState<{
    match_date?: string;
    tournament_label?: string;
  } | null>(null);
  const [methodology, setMethodology] =
      useState<MethodologyId>(initialMethodology),
    [scope, setScope] = useState("all");
  const [report, setReport] = useState<Report | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0);
  const opening = useMatchOpening();
  useEffect(() => {
    if (loading) opening?.preparing(matchId);
    else opening?.ready(matchId);
  }, [loading, matchId, opening]);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setReport(null);
    setCanResume(false);
    setPrivateMatch(null);
    setError("");
    setScope("all");
    async function load() {
      if (!manual && !liveReview && initialReport !== undefined) {
        if (initialReport) {
          const {source, session, canResume} = initialReport;
          setReport(savedReport(session, source));
          setCanResume(canResume);
          setResumeInExtension((session.document as {captureMode?: string}).captureMode !== "standalone");
        }
        return;
      }
      for (const source of (manual || liveReview ? ["video"] : ["video", "admin"]) as (
        | "video"
        | "admin"
      )[]) {
        const path =
          source === "video"
            ? manual
              ? "manual-video-scouting"
              : "video-scouting"
            : "scouting";
        const response = await fetch(
          liveReview ? `/api/internal/scouting/${encodeURIComponent(matchId)}/live-session${manual?"?kind=manual":""}` : `/api/internal/${path}/${encodeURIComponent(matchId)}`,
          { cache: "no-store", signal: controller.signal }
        );
        const data = await response.json();
        if (!response.ok)
          throw Error(data.error || "Could not load saved scouting.");
        if (active && manual) setPrivateMatch(data.match ?? null);
        if (data.session) {
          if (active){
            setReport(savedReport(data.session as SavedSession, source));
            setCanResume(!liveReview&&(!manual||!!data.session.document?.setup?.processedVideoId)&&data.canResume===true);
            setResumeInExtension(data.session.document?.captureMode!=='standalone');
          }
          return;
        }
      }
    }
    load()
      .catch((e) => {
        if (active)
          setError(
            e instanceof Error ? e.message : "Could not load saved scouting."
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [matchId, manual, liveReview, attempt, initialReport]);
  const data = useMemo(() => report ? reportView(report, context, methodology) : null, [report, context, methodology]);
  const [coverageOpen, setCoverageOpen] = useState(false);
  const ultraVersion = provisional || initialReport?.edition ? "1.4" : report && data?.finished && !manual && !liveReview ? scoutVersion(report) : undefined;
  const showCorrection = canViewCoverage && !loading && !error && !manual && !manualBackup &&
    !liveReview && !provisional && !initialReport?.edition && report?.source === "video";
  const showQuality = canViewCoverage && !manual && !liveReview && data?.finished === true;
  const closeCoverage = canViewCoverage && coverageOpen ? () => setCoverageOpen(false) : undefined;
  const pbp = officialPoints(context),
    hasMatch = (context.players?.length ?? 0) > 0,
    canExport = !loading && !error && (!!report || hasMatch);
  function download(
    content: string | string[] | Blob,
    extension: "json" | "csv",
    source: string,
    scoped = false
  ) {
    const url = URL.createObjectURL(
      content instanceof Blob ? content : new Blob(Array.isArray(content) ? content : [content], {
        type:
          extension === "json" ? "application/json" : "text/csv;charset=utf-8",
      })
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `${source}-${matchId}${
      scoped && scope !== "all" ? "-set-" + scope : ""
    }.${extension}`;
    a.click();
    usage?.('export', extension);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [exportProgress, setExportProgress] = useState("");
  async function exportAll(format: "json" | "csv" = "json") {
    if (exporting) return;
    setExporting(true);
    setExportError("");
    setExportProgress("Preparing all saved match data…");
    try {
      const response = await fetch(`/api/internal/lab-vision/results/${matchId}?kind=${manual ? "manual" : "canonical"}`, {cache: "no-store"});
      if (!response.ok) throw new Error("Could not load movement results. Please retry the full export.");
      const analysis = await response.json();
      const payload = report
        ? {
            ...sessionExport(
              matchId,
              report.players,
              report.revision,
              report.doc,
              methodology,
              data?.scopes.all.points
            ),
            source: report.source,
            ...(manual ? { privateMatch, visibility: "private-scouting" } : {}),
            timestampBasis:
              report.source === "video"
                ? "Video position encoded as UTC from the Unix epoch; not wall-clock match time."
                : "Recorded wall-clock time.",
            originalDocument: report.original,
            videoReport: report.videoReport,
            officialContext: context,
          }
        : {
            schemaVersion: 1,
            matchId,
            source: "official-pbp",
            officialContext: context,
            summary: pbpAnalysis(context),
            scouting: null,
            availability: {
              playerScore: false,
              strokes: false,
              assists: false,
              courtDirections: false,
            },
          };
      const complete = completeMatchExport(payload, data, analysis);
      const computerVision = await fullMatchVisionData(matchId, manual, analysis.result, setExportProgress);
      const exported = {...complete, exportSchemaVersion: 3, exportedAt: new Date().toISOString(), exportDefinitions: fullExportDefinitions, computerVision};
      download(format === "csv" ? completeMatchCsvParts(exported) : await completeMatchJsonBlob(exported, setExportProgress), format, "match");
    } catch (e) {
      setExportError(e instanceof Error ? e.message : "Could not export all match data.");
    } finally {
      setExporting(false);
    }
  }
  return (
    <main className={layout.page} data-navigation-loading={loading}>
      <header className={layout.header}>
        <ReportTrail
          manual={manual}
          tournament={manual ? privateMatch?.tournament_label : context.meta.tournament}
          finished={data?.finished}
          ultraVersion={ultraVersion}
          onQuality={showQuality ? () => setCoverageOpen(true) : undefined}
          status={loading || error ? "" : manual ? ["Private scouting", privateMatch?.match_date].filter(Boolean).join(" · ")
            : data ? data.finished ? (provisional ? "Published" : "Scouted") : "Scouting in progress"
            : hasMatch ? pbp.length ? "PBP available · Not scouted" : "Official match · Not scouted" : ""}
        />
          {comparisonAvailable && report && !manual && <>
            {initialReport?.edition && <Link className="ui-btn" data-variant="secondary" href={`/scouting/${matchId}/report?tab=manual`}>Manual backup</Link>}
            {manualBackup && <Link className="ui-btn" data-variant="secondary" href={`/scouting/${matchId}/report`}>Back to Match Detail</Link>}
            <Link className="ui-btn" data-variant="secondary" href={`/scouting/${matchId}/report?tab=ultra14`}>{initialReport?.edition ? 'Compare versions' : 'Compare with Ultra 1.4'}</Link>
            {!!initialReport?.edition?.unseen.length && <small>Serve contact times are estimated on points {initialReport.edition.unseen.join(', ')}. Placements are excluded for these serves.</small>}
          </>}
        <ReportActions
          onCoverage={canViewCoverage && canExport ? () => setCoverageOpen(true) : undefined}
          settings={report && (
            <div className={layout.methodBar}>
              <BrandedSelect
                label="Report methodology"
                value={methodology}
                options={methodologies.map(({ id, label }) => ({ value: id, label }))}
                onChange={(value) => setMethodology(value as MethodologyId)}
              />
              <MethodologyGuide label="How scoring works" methodology={methodology}/>
            </div>
          )}
          shareAction={canShare&&!loading&&!error&&!manual&&!liveReview&&hasMatch&&!report ? <UltraImport matchId={matchId}/> : report && <>
            {showCorrection && hasMatch && <ProtectedReportActions matchId={matchId} revision={report.revision} videoId={data?.processedVideoId}/>}
            {canShare && <ShareReport manual={manual} matchId={matchId} firstPointId={data?.scopes.all.points[0]?.id}/>}
          </>}
          resumeAction={!loading&&!error&&canResume&&report?.model.score.phase!=='finished'?data?.processedVideoId?<Link className="ui-btn" data-variant="secondary" href={`/scouting/${manual?'manual/':''}${matchId}/report?tab=live`}>Resume video scouting</Link>:<ScoutLaunchMenu matchId={matchId} continuing extension={resumeInExtension} label="Scouting options" placement="below"/>:undefined}
          loading={loading}
          scope={scope}
          canExport={!provisional && canExport && !exporting}
          hasScout={!!report}
          hasPbp={!!pbp.length}
          onRefresh={() => {
            setCoverageOpen(false);
            router.refresh();
            if (initialReport === undefined) setAttempt((n) => n + 1);
          }}
          onJson={() => void exportAll("json")}
          onAllCsv={() => void exportAll("csv")}
          onPerformanceCsv={canExport && data?.scopes[scope]?.points.length
            ? () => download(performanceCsv(matchId, data, scope), "csv", "player-performance", true)
            : undefined}
          onScoutCsv={() =>
            report &&
            download(
              pointsCsv(
                report.players,
                report.doc,
                data?.scopes[scope]?.points,
                data?.scopes[scope]
              ),
              "csv",
              "scouting",
              true
            )
          }
          onPbpCsv={() =>
            download(pbpCsv(context, scope), "csv", "official-pbp", true)
          }
        />
      </header>
      {methodology === "v2.0" && data && !loading && !error && (
        <SequenceComparison data={data} scope={scope} />
      )}
      {exporting && <p role="status">{exportProgress}</p>}
      {exportError && <p role="alert">{exportError}</p>}
      {loading ? (
        <p role="status">Loading saved match data…</p>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : report && data ? (
        <MatchInsightsView
          data={data}
          trackingFacts={report.revision === initialReport?.session.revision ? trackingFacts : undefined}
          pregameMatchId={manual ? undefined : matchId}
          matchFinished={context.status === "finished" || data.finished}
          reviewContext={{matchId,manual,userId,reportRevision:!provisional&&report.source==="video"?report.revision:undefined, provisional}}
          onScopeChange={setScope}
          onCloseCoverage={closeCoverage}
          quality={showQuality && closeCoverage ? (
            <ReportQuality provisional={provisional?.evidence} ultraVersion={ultraVersion} key={matchId + ':' + report.revision} data={data} matchId={matchId} revision={report.revision} />
          ) : undefined}
        />
      ) : hasMatch ? (
        <PbpInsightsView onCloseCoverage={closeCoverage} reviewContext={{matchId,manual,userId}} matchId={manual ? undefined : matchId} context={context} onScopeChange={setScope} />
      ) : (
        <section className={`ui-panel ${styles.chartPanel}`}>
          <h2>No saved scouting for this match</h2>
          <p>No official match data could be loaded. Refresh to retry.</p>
          {manual ? (
            <p>
              Open this match from Saved scouting sessions in the extension to
              begin.
            </p>
          ) : (
            <Link className="ui-btn" href={`/scouting/${matchId}`}>
              Open admin scouting
            </Link>
          )}
        </section>
      )}
    </main>
  );
}
