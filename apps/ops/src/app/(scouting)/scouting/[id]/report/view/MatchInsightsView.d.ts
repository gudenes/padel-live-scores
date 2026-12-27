import type { ReactNode } from "react";
import type { ReportView } from "@/lib/scouting/report-view";
export function MatchInsightsView(props: {
  data: ReportView;
  shared?: boolean;
  matchFinished?: boolean;
  pregameMatchId?: string;
  reviewContext?: {matchId:string;manual:boolean;userId:string;reportRevision?:number;shareToken?:string};
  onScopeChange: (scope:string) => void;
  onCloseCoverage?: () => void;
  quality?: ReactNode;
}): ReactNode;
