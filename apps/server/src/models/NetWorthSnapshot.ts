// Mongoose schema for point-in-time net worth snapshots: assets, liabilities, and breakdown
import mongoose from 'mongoose';

export interface INetWorthSnapshot extends mongoose.Document {
  userId: string;
  totalAssets: number;
  totalLiabilities: number;
  netWorth: number;
  snapshotDate: Date;
  breakdown: {
    assets: {
      cash: number;
      investments: number;
      realEstate: number;
      otherAssets: number;
    };
    liabilities: {
      mortgages: number;
      creditCard: number;
      loans: number;
      otherLiabilities: number;
    };
  };
  createdAt: Date;
}

const netWorthSnapshotSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    // No `min: 0` here — a cash account can legitimately go negative
    // (overdraft), and totalAssets is a straight sum of every asset account's
    // balance, so it can come out negative too when there's no real estate or
    // investment balance to offset it (e.g. the "Overwhelmed Graduate" and
    // "Over-Leveraged" demo profiles). A `min: 0` here used to make
    // `NetWorthSnapshot.create()` throw a ValidationError for exactly that
    // case, which surfaced to the user as an opaque "Something went wrong on
    // our side" on the Dashboard's "Run Smart Analysis" step — the snapshot
    // should record what's actually true, not reject it.
    totalAssets: {
      type: Number,
      required: true,
    },
    totalLiabilities: {
      type: Number,
      default: 0,
    },
    netWorth: {
      type: Number,
      required: true,
    },
    snapshotDate: {
      type: Date,
      default: Date.now,
    },
    breakdown: {
      assets: {
        cash: { type: Number, default: 0 },
        investments: { type: Number, default: 0 },
        realEstate: { type: Number, default: 0 },
        otherAssets: { type: Number, default: 0 },
      },
      liabilities: {
        mortgages: { type: Number, default: 0 },
        creditCard: { type: Number, default: 0 },
        loans: { type: Number, default: 0 },
        otherLiabilities: { type: Number, default: 0 },
      },
    },
  },
  { timestamps: true }
);

export const NetWorthSnapshot = mongoose.model<INetWorthSnapshot>('NetWorthSnapshot', netWorthSnapshotSchema);
