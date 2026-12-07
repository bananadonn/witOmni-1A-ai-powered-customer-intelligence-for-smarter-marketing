import { SegmentList } from "@/components/segments/segment-list";
import { getOverview } from "@/lib/data";
import { SEGMENTS } from "@/lib/segments";

// "All" view of the segment picker: each segment's name, description and share (005).
export default async function SegmentsIndex() {
  const overview = await getOverview();
  const share = new Map(overview.segments.map((s) => [s.slug, s.customer_share]));
  return <SegmentList shares={SEGMENTS.map((s) => share.get(s.slug) ?? 0)} />;
}
