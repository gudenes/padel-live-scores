import type { ReactNode } from "react";
import type { ReportView } from "@/lib/scouting/report-view";
export function MatchInsightsView(props: {
  data: ReportView;
  shared?: boolean;
  matchFinished?: boolean;
  pregameMatchId?: string;
  reviewContext?: import("@/lib/scouting/review-context").MatchReviewContext & {userId:string};
  onScopeChange: (scope:string) => void;
  onCloseCoverage?: () => void;
  quality?: ReactNode;
}): ReactNode;
