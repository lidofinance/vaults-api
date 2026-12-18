export type SeriesReportPoint = { reportCid: string; timestamp: number };

export type AprSma = { aprs: number[]; sma: number };

export type VaultAprSma = {
  outdated: boolean;
  days: number;
  count: number;
  range: { fromTimestamp: number; toTimestamp: number };
  meta: SeriesReportPoint[];
  grossStakingApr: AprSma;
  netStakingApr: AprSma;
  carrySpreadApr: AprSma;
};

export type VaultLastReport = {
  totalValueWei: string | null;
  inOutDelta: string | null;
  fee: string | null;
  liabilityShares: string | null;
  slashingReserve: string | null;
};

export type VaultData = {
  address: string;
  isDisconnected: boolean;
  ens: string | null;
  customName: string | null;
  totalValue: string | null;
  liabilityStETH: string | null;
  liabilityShares: string | null;
  healthFactor: string | null;
  shareLimit: string | null;
  reserveRatioBP: number | null;
  forcedRebalanceThresholdBP: number | null;
  infraFeeBP: number | null;
  liquidityFeeBP: number | null;
  reservationFeeBP: number | null;
  nodeOperatorFeeRate: string | null;
  updatedAt: Date | null;
  blockNumber: number | null;
  isReportFresh: boolean | null;
  isQuarantineActive: boolean | null;
  quarantinePendingTotalValueIncrease: bigint | null;
  quarantineStartTimestamp: number | null;
  quarantineEndTimestamp: number | null;
  rebaseReward: string | null;
  grossStakingRewards: string | null;
  nodeOperatorRewards: string | null;
  dailyLidoFees: string | null;
  netStakingRewards: string | null;
  grossStakingAprPercent: number | null;
  netStakingAprPercent: number | null;
  bottomLine: string | null;
  carrySpreadAprPercent: number | null;
  grossStakingAprSma: number | null;
  netStakingAprSma: number | null;
  carrySpreadAprSma: number | null;
  lastReport: VaultLastReport;
};
