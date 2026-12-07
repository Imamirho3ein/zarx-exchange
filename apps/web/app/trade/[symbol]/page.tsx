import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { TradeTerminal } from "@/components/trade-terminal";
import { normalizeSymbol } from "@/lib/symbols";

export const metadata: Metadata = {
  title: "ترمینال معاملات",
};

export const dynamic = "force-dynamic";

interface TradePageProps {
  params: Promise<{ symbol: string }>;
}

export default async function TradePage({ params }: TradePageProps) {
  const { symbol } = await params;
  const normalized = normalizeSymbol(symbol);

  if (!normalized) {
    notFound();
  }

  return <TradeTerminal symbol={normalized} />;
}
