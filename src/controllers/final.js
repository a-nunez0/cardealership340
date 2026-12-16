import { query } from "../models/final.js";
import { HttpError, requireUser, requireRole, formToken, verifyFormToken } from "../middleware/security.js";
export function finalRoutes(app, db) {
 const staff = requireRole("owner","employee"), owner = requireRole("owner");
 const id = value => { const numericId = Number(value);
  if (!Number.isInteger(numericId)||numericId<1||numericId>2147483647) throw new HttpError(422,"Invalid ID.");
  return numericId;
 };
 const field = (value,max) => { if(typeof value!=="string"||!value.trim()||value.trim().length>max) throw new HttpError(422,"Check the form fields.");
  return value.trim();
 };
 const done = (req, res,url) => { req.session.flash="Changes saved."; res.redirect(303,url);
 };
 app.get("/vehicles/:id/reviews",formToken,
  async (req, res)=> {
 const vehicle=(await query(db,"SELECT * FROM vehicles WHERE id=$1 AND availability='available'",
  [id(req.params.id)]))[0];
 if(!vehicle) throw new HttpError(404,"Vehicle not found.");
 const reviews=await query(db,
   `SELECT r.*,reviewer.name
    FROM reviews r
    JOIN users reviewer ON reviewer.id=r.user_id
    WHERE vehicle_id=$1
    ORDER BY r.id DESC`,[vehicle.id]);
 res.render("final/reviews",{title:"Vehicle reviews",vehicle,reviews});
 });
 app.post("/vehicles/:id/reviews",requireUser,verifyFormToken,
  async (req, res)=> {
 const vehicleId=id(req.params.id), rating=id(req.body.rating);
  if(rating>5) throw new HttpError(422,"Choose a rating from 1 to 5.");
 if(!(await query(db,"SELECT id FROM vehicles WHERE id=$1 AND availability='available'",
  [vehicleId])).length) throw new HttpError(404,"Vehicle not found.");
 await query(db,
   `INSERT INTO reviews(user_id,vehicle_id,rating,body) VALUES($1,$2,$3,$4) ON CONFLICT(user_id,vehicle_id)
    DO UPDATE SET rating=EXCLUDED.rating,body=EXCLUDED.body`,
  [res.locals.user.id,vehicleId,rating,field(req.body.body,2000)]);
 done(req, res,"/vehicles/"+vehicleId+"/reviews");
 });
 app.post("/reviews/:id/delete",requireUser,verifyFormToken,
  async (req, res)=> {
 const currentUser=res.locals.user;
 const rows=await query(db,"DELETE FROM reviews WHERE id=$1 AND (user_id=$2 OR $3::boolean) RETURNING vehicle_id",
  [id(req.params.id),currentUser.id,currentUser.role!=="customer"]);
 if(!rows.length) throw new HttpError(404,"Review not found.");
 done(req, res,currentUser.role==="customer"?"/vehicles/"+rows[0].vehicle_id+"/reviews":"/staff/reviews");
 });
 app.get("/requests",requireUser,formToken,
  async (req, res)=>res.render("final/requests",{title:"Service history",requests:await query(db,"SELECT * FROM service_requests WHERE user_id=$1 ORDER BY id DESC",
  [res.locals.user.id])}));
 app.post("/requests",requireUser,verifyFormToken,
  async (req, res)=> {
 await query(db,"INSERT INTO service_requests(user_id,vehicle,message) VALUES($1,$2,$3)",
  [res.locals.user.id,field(req.body.vehicle,120),field(req.body.message,2000)]);
  done(req, res,"/requests");
 });
 app.get("/staff/reviews",requireUser,staff,formToken,
  async (_req,res)=> {
    const reviews=await query(db,`SELECT r.*, u.name, concat(v.year, ' ', v.make, ' ', v.model) AS vehicle
      FROM reviews r JOIN users u ON u.id=r.user_id JOIN vehicles v ON v.id=r.vehicle_id
      ORDER BY r.id DESC`);
    res.render("final/staff-reviews",{title:"Manage reviews",reviews});
  });
 app.get("/staff/categories",requireUser,owner,formToken,
  async (_req,res)=>res.render("final/categories",{title:"Categories",categories:await query(db,"SELECT * FROM categories ORDER BY name")}));
 app.get("/staff/work",requireUser,staff,formToken,
  async (req, res)=> {
 const [requests, users, totals] = await Promise.all([
   query(db, `SELECT service_requests.*, users.name FROM service_requests
     JOIN users ON users.id=service_requests.user_id ORDER BY service_requests.id DESC`),
   res.locals.user.role === "owner"
     ? query(db, "SELECT id,name,email,role,created_at FROM users ORDER BY id") : [],
   query(db, `SELECT (SELECT count(*) FROM vehicles) AS vehicles,
     (SELECT count(*) FROM inquiries) AS inquiries,
     (SELECT count(*) FROM service_requests WHERE status <> 'completed') AS open_requests`)
 ]);
 
 res.render("final/staff",{title:"Staff dashboard",requests,users,totals:totals[0]});
 });
 app.post("/staff/requests/:id",requireUser,staff,verifyFormToken,
  async (req, res)=> {
 const rows=await query(db,
   `UPDATE service_requests
    SET status=CASE WHEN status='submitted' THEN 'in_progress'
    ELSE 'completed' END, updated_at=now()
    WHERE id=$1 AND status IN ('submitted','in_progress')
    RETURNING id`,
  [id(req.params.id)]);
 if(!rows.length) throw new HttpError(409,"Request cannot advance.");
  done(req, res,"/staff/work");
 });
 app.post("/staff/requests/:id/notes", requireUser, staff, verifyFormToken,
  async (req, res) => {
    const notes = field(req.body.notes, 2000);
    const updatedRequests = await query(db,
      "UPDATE service_requests SET staff_notes=$1, updated_at=now() WHERE id=$2 RETURNING id",
      [notes, id(req.params.id)]);
    if (!updatedRequests.length) throw new HttpError(404, "Request not found.");
    done(req, res, "/staff/work");
  });
 app.post("/staff/categories/:id/edit",requireUser,owner,verifyFormToken,
  async (req, res)=> {
 const name=field(req.body.name,50),slug=name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
  if(!slug || slug==="others") throw new HttpError(422,"Invalid category.");
 try { await query(db,"UPDATE categories SET name=$1,slug=$2 WHERE id=$3 AND slug<> 'others'",
  [name,slug,id(req.params.id)]);
 } catch(e){if(e.code==="23505") throw new HttpError(409,"Category already exists.");
  throw e;} done(req, res,"/staff/categories");
 });
 app.post("/staff/categories/:id/delete",requireUser,owner,verifyFormToken,
  async (req, res)=> {
 const client=await db.connect();
 try {
  await client.query("BEGIN");
  const target=await client.query("SELECT id FROM categories WHERE id=$1 AND slug<>'others' FOR UPDATE",[id(req.params.id)]);
  if(!target.rowCount) throw new HttpError(409,"Category cannot be deleted.");
  await client.query("UPDATE vehicles SET category_id=(SELECT id FROM categories WHERE slug='others') WHERE category_id=$1",[id(req.params.id)]);
  await client.query("DELETE FROM categories WHERE id=$1",[id(req.params.id)]);
  await client.query("COMMIT");
 } catch(e) {await client.query("ROLLBACK");throw e;} finally {client.release();}
 done(req, res,"/staff/categories");
 });
 app.post("/staff/users/:id/role",requireUser,owner,verifyFormToken,
  async (req, res)=> {
 const target=id(req.params.id),role=req.body.role;
  if(target===res.locals.user.id||!["customer","employee"].includes(role)) throw new HttpError(422,"Invalid role change.");
 await query(db,"UPDATE users SET role=$1 WHERE id=$2 AND role<>'owner'",
  [role,target]);
  done(req, res,"/staff/work");
 });
}
