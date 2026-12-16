import test from "node:test";
import assert from "node:assert/strict";
import { inquiryRoutes } from "../src/controllers/inquiries.js";
import { browse } from "../src/models/inventory.js";
import { requireRole, verifyFormToken } from "../src/middleware/security.js";
import { inventoryRoutes } from "../src/controllers/inventory.js";

test("valid inquiry redirects and success is consumed once", async () => {
  let inserts = 0;
  const routes = inquiryRoutes({query: async () => { inserts++; }});
  const req = {path:"/contact", session:{}, body:{name:"Test", email:"test@example.com", message:"Hello"}};
  await routes.submit(req, {redirect: (status,path) => {assert.equal(status,303); assert.equal(path,"/contact");}});
  const seen = [];
  const res = {status(){return this;}, render(_view,data){seen.push(data.success);}};
  routes.contact(req,res); routes.contact(req,res);
  assert.deepEqual(seen,[true,false]); assert.equal(inserts,1);
});
test("invalid inquiry is rejected before insertion", async () => {
  const routes = inquiryRoutes({query: async () => assert.fail("unexpected insert")});
  await routes.submit({path:"/contact",body:{name:"Test",email:"bad",message:"Hi"}},{status(code){assert.equal(code,422);return this;},render(){}});
});
test("public inventory requests available vehicles; staff can see all", async () => {
  const calls = [];
  const db = {query: async (sql,args) => {calls.push([sql,args]);return {rows:[]};}};
  await browse(db); await browse(db,null,true);
  assert.match(calls[0][0], /availability = 'available'/);
  assert.deepEqual(calls[0][1],[null,false]);
  assert.deepEqual(calls[1][1],[null,true]);
});
test("customer cannot access staff role", () => {
  assert.throws(() => requireRole("owner","employee")({}, {locals:{user:{role:"customer"}}},()=>assert.fail()), {status:403});
  requireRole("owner","employee")({}, {locals:{user:{role:"employee"}}},()=>{});
});
test("invalid form token rejected", () => {
  assert.throws(()=>verifyFormToken({session:{csrfToken:"a".repeat(64)},body:{_csrf:"b".repeat(64)}},{},()=>assert.fail()),{status:403});
  verifyFormToken({session:{csrfToken:"a".repeat(64)},body:{_csrf:"a".repeat(64)}},{},()=>{});
});
test("invalid inventory price rejected", async () => {
  const routes = inventoryRoutes({query:async()=>({rows:[{id:1}]})});
  await routes.update({params:{id:"1"},body:{price:"-1",description:"Test",availability:"available"}},{status(code){assert.equal(code,422);return this;},render(){}});
});

test("login rejects wrong password and establishes session for valid credentials", async () => {
  const { accountRoutes } = await import("../src/controllers/accounts.js");
  const bcrypt = (await import("bcryptjs")).default;
  const password = "example-password";
  const hash = await bcrypt.hash(password, 4);
  let role = "customer";
  const routes = accountRoutes({query:async()=>({rows:[{id:7,password_hash:hash,role}]})},"sid");
  const req = {body:{email:"test@example.com",password:"wrong-password"},session:{regenerate(cb){cb();},save(cb){cb();}}};
  await routes.login(req,{status(code){assert.equal(code,401);return this;},render(){}});
  assert.equal(req.session.userId,undefined);
  req.body.password=password;
  await routes.login(req,{redirect(code,path){assert.equal(code,303);assert.equal(path,"/vehicles");}});
  assert.equal(req.session.userId,7);
  for (role of ["employee", "owner"]) {
    await routes.login(req,{redirect(code,path){assert.equal(code,303);assert.equal(path,"/staff/work");}});
    assert.equal(req.session.userId,7);
  }
});
