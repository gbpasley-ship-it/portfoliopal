import { HoldingDetail } from "@/components/holding/HoldingDetail";

export default async function HoldingPage({
  params,
}: {
  params: Promise<{ symbol: string }>;
}) {
  const { symbol } = await params;
  return <HoldingDetail symbol={decodeURIComponent(symbol)} />;
}
