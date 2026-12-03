import { requireLogin, requireAdmin } from "../middleware/requireLogin";

function mockRes() {
  const res: any = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
}

describe("requireLogin", () => {
  it("calls next() when the session is authenticated", () => {
    const req: any = { isAuthenticated: () => true };
    const res = mockRes();
    const next = jest.fn();
    requireLogin(req, res, next);
    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it("responds 401 when there is no session", () => {
    const req: any = { isAuthenticated: () => false };
    const res = mockRes();
    const next = jest.fn();
    requireLogin(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
  });

  it("responds 401 when isAuthenticated is missing entirely", () => {
    const req: any = {};
    const res = mockRes();
    const next = jest.fn();
    requireLogin(req, res, next);
    expect(res.status).toHaveBeenCalledWith(401);
  });
});

describe("requireAdmin", () => {
  it("calls next() for an admin user", () => {
    const req: any = { user: { role: "admin" } };
    const res = mockRes();
    const next = jest.fn();
    requireAdmin(req, res, next);
    expect(next).toHaveBeenCalled();
  });

  it("responds 403 for a regular user", () => {
    const req: any = { user: { role: "user" } };
    const res = mockRes();
    const next = jest.fn();
    requireAdmin(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it("responds 403 when there is no user on the request at all", () => {
    const req: any = {};
    const res = mockRes();
    const next = jest.fn();
    requireAdmin(req, res, next);
    expect(res.status).toHaveBeenCalledWith(403);
  });
});
