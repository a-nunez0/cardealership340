import { HttpError } from "../middleware/security.js";

const forms = {
  contact: { title: "Contact us", heading: "Contact CSE Motors", description: "Questions about a vehicle? Send us a message.", button: "Send message" },
  service: { title: "Service request", heading: "Request vehicle service", description: "Tell us what your vehicle needs and we will review your request.", button: "Submit request" },
};

export function inquiryRoutes(db) {
  function page(res, kind, values = {}, error = null, success = false, status = 200) {
    return res.status(status).render("inquiries/form", { ...forms[kind], kind, values, error, success });
  }
  return {
    contact(req, res) { const success = req.session.inquirySuccess === "contact"; if (success) delete req.session.inquirySuccess; return page(res, "contact", {}, null, success); },
    service(req, res) { if (res.locals.user) return res.redirect(303, "/requests"); const success = req.session.inquirySuccess === "service"; if (success) delete req.session.inquirySuccess; return page(res, "service", {}, null, success); },
    async inbox(_req, res) {
      const { rows } = await db.query("SELECT * FROM inquiries ORDER BY created_at DESC, id DESC");
      res.render("staff/inquiries", { title: "Manage inquiries", inquiries: rows });
    },
    async updateStatus(req, res) {
      const id = Number(req.params.id);
      const status = req.body.status;
      if (!Number.isInteger(id) || id < 1 || id > 2147483647 || !["new", "in_progress", "closed"].includes(status)) throw new HttpError(422, "Invalid inquiry or status.");
      const { rowCount } = await db.query("UPDATE inquiries SET status = $1 WHERE id = $2", [status, id]);
      if (!rowCount) throw new HttpError(404, "Inquiry not found.");
      req.session.flash = "Inquiry status updated.";
      res.redirect(303, "/staff/inquiries");
    },
    async submit(req, res) {
      const kind = req.path === "/contact" ? "contact" : "service";
      if (kind === "service" && res.locals.user) return res.redirect(303, "/requests");
      const value = (name, max) => typeof req.body[name] === "string" ? req.body[name].trim().slice(0, max + 1) : "";
      const values = { name: value("name", 80), email: value("email", 254), phone: value("phone", 30), vehicle: value("vehicle", 120), message: value("message", 2000) };
      if (!values.name || values.name.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email) || values.email.length > 254 ||
        values.phone.length > 30 || values.vehicle.length > 120 || !values.message || values.message.length > 2000 ||
        (kind === "service" && !values.vehicle)) {
        return page(res, kind, values, "Please enter your name, a valid email, and a message. Service requests also need vehicle details.", false, 422);
      }
      await db.query(
        "INSERT INTO inquiries (kind, name, email, phone, vehicle, message) VALUES ($1, $2, $3, $4, $5, $6)",
        [kind, values.name, values.email.toLowerCase(), values.phone || null, kind === "service" ? values.vehicle : null, values.message]
      );
      req.session.inquirySuccess = kind;
      return res.redirect(303, `/${kind}`);
    },
  };
}
