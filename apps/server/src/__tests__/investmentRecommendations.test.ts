/**
 * HTTP-level test for POST /investment-recommendations/analyze.
 *
 * This used to cut the projection down to its first 10 entries before sending
 * it to the browser, which meant a goal more than 10 years out could never be
 * seen past its early years — the chart and table both stopped at year 10 no
 * matter how far the goal actually was. The client now pages through the full
 * span itself in 10-year windows, so the server must send all of it.
 */
import express from "express";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
import investmentRoutes from "../routes/investmentRecommendations";

let mongod: MongoMemoryServer;
let app: express.Express;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());

  app = express();
  app.use(express.json());
  // Stand-in for express-session + passport.session(), same as apiRoutes.test.ts.
  app.use((req: any, _res, next) => {
    const id = req.header("x-test-user");
    req.isAuthenticated = () => !!id;
    if (id) req.user = { _id: new mongoose.Types.ObjectId(id) };
    next();
  });
  app.use("/api/investment-recommendations", investmentRoutes);
  jest.spyOn(console, "error").mockImplementation(() => undefined);
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

const userId = new mongoose.Types.ObjectId().toString();
const as = (user: string) => ({ "x-test-user": user });

describe("POST /investment-recommendations/analyze", () => {
  it("returns one projection entry per year of the full time horizon, not just the first 10", async () => {
    const currentYear = new Date().getFullYear();
    const goalYear = currentYear + 27; // deliberately more than 10 years out
    const res = await request(app)
      .post("/api/investment-recommendations/analyze")
      .set(as(userId))
      .send({ currentNetWorth: 20000, goalAmount: 500000, goalYear, currentAge: 35 });

    expect(res.status).toBe(200);
    const { projections } = res.body.recommendation;
    // year 0 (now) through year 27 (the goal), inclusive
    expect(projections.length).toBe(28);
    expect(projections[0].year).toBe(0);
    expect(projections[projections.length - 1].year).toBe(27);
  });

  it("still works for a short horizon (fewer than 10 years)", async () => {
    const currentYear = new Date().getFullYear();
    const res = await request(app)
      .post("/api/investment-recommendations/analyze")
      .set(as(userId))
      .send({ currentNetWorth: 20000, goalAmount: 60000, goalYear: currentYear + 4, currentAge: 40 });

    expect(res.status).toBe(200);
    const { projections } = res.body.recommendation;
    expect(projections.length).toBe(5);
    expect(projections[projections.length - 1].year).toBe(4);
  });

  it("requires authentication", async () => {
    const res = await request(app)
      .post("/api/investment-recommendations/analyze")
      .send({ currentNetWorth: 20000, goalAmount: 60000, goalYear: new Date().getFullYear() + 4, currentAge: 40 });
    expect(res.status).toBe(401);
  });
});
