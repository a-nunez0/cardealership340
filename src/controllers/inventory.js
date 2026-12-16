import * as inventory from "../models/inventory.js";
import { HttpError } from "../middleware/security.js";
import { availabilityOptions, field, vehicleId } from "../middleware/validation.js";

export function inventoryRoutes(db) {
  async function getVehicle(rawId) {
    const vehicle = await inventory.findVehicle(db, vehicleId(rawId));
    if (!vehicle) throw new HttpError(404, "Vehicle not found.");
    return vehicle;
  }

  async function editPage(res, vehicle, values = vehicle, error = null, status = 200) {
    return res.status(status).render("staff/edit", {
      title: "Edit vehicle", vehicle, values, error, availabilityOptions,
      categories: res.locals?.user?.role === 'owner' ? await inventory.staffCategories(db) : [],
    });
  }

  function validImage(url) {
    if (!url) return true;
    try { const p = new URL(url); return url.length <= 2000 && p.protocol === "https:" && !p.username && !p.password; } catch { return false; }
  }
  return {
    async home(_req, res) {
      const [vehicles, categories] = await Promise.all([inventory.featured(db), inventory.categories(db)]);
      res.render("inventory/home", { title: "Home", vehicles, categories });
    },
    async browse(req, res) {
      const categories = await inventory.categories(db);
      const selected = req.params.category ?? null;
      if (selected && !categories.some(({ slug }) => slug === selected)) {
        throw new HttpError(404, "Category not found.");
      }
      const raw = req.query.page;
      const requested = typeof raw === "string" && /^[1-9]\d*$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : 1;
      const { vehicles, page, totalPages } = await inventory.browsePage(db, selected, requested);
      const title = categories.find(({ slug }) => slug === selected)?.name ?? "Inventory";
      res.render("inventory/browse", { title, vehicles, categories, selected, page, totalPages });
    },
    async detail(req, res) {
      const vehicle = await getVehicle(req.params.id);
      if (vehicle.availability !== "available") throw new HttpError(404, "Vehicle not found.");
      const images = await inventory.vehicleImages(db, vehicle.id);
      res.render("inventory/detail", { title: `${vehicle.year} ${vehicle.make} ${vehicle.model}`, vehicle, images });
    },
    async newPage(_req, res) {
      const categories = await inventory.staffCategories(db);
      res.render("staff/new", { title: "Add vehicle", categories, values: {}, error: null });
    },
    async create(req, res) {
      const keys = ["category_id", "stock_number", "year", "make", "model", "mileage", "transmission", "drivetrain", "price", "description"];
      const vehicleData = Object.fromEntries(keys.map(key => [key, field(req.body, key)]));
      vehicleData.image_url = field(req.body, 'image_url');
      vehicleData.featured = req.body.featured === "on";
      const categories = await inventory.staffCategories(db);
      const valid = validImage(vehicleData.image_url) && categories.some(c => String(c.id) === vehicleData.category_id)
        && /^[A-Za-z0-9-]{1,20}$/.test(vehicleData.stock_number)
        && /^\d{4}$/.test(vehicleData.year) && Number(vehicleData.year) >= 1886 && Number(vehicleData.year) <= 2100
        && vehicleData.make.length > 0 && vehicleData.make.length <= 60 && vehicleData.model.length > 0 && vehicleData.model.length <= 60
        && /^\d{1,9}$/.test(vehicleData.mileage) && Number(vehicleData.mileage) <= 2147483647
        && vehicleData.transmission.length > 0 && vehicleData.transmission.length <= 30
        && vehicleData.drivetrain.length > 0 && vehicleData.drivetrain.length <= 20
        && /^\d{1,8}(\.\d{1,2})?$/.test(vehicleData.price) && Number(vehicleData.price) > 0
        && vehicleData.description.length > 0 && vehicleData.description.length <= 2000;
      if (!valid) return res.status(422).render("staff/new", { title: "Add vehicle", categories, values: vehicleData, error: "Please check all fields and try again." });
      try {
        await inventory.createVehicle(db, vehicleData);
      } catch (error) {
        if (error.code === "23505") return res.status(422).render("staff/new", { title: "Add vehicle", categories, values: vehicleData, error: "That stock number is already in use." });
        throw error;
      }
      req.session.flash = "Vehicle added.";
      res.redirect(303, "/staff/inventory");
    },
    async addCategory(req, res) {
      const name = field(req.body, "name");
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      if (!name || name.length > 50 || !slug || slug.length > 50) throw new HttpError(422, "Enter a valid category name (up to 50 characters).");
      const result = await inventory.createCategory(db, name, slug);
      if (!result) throw new HttpError(409, "That category already exists.");
      req.session.flash = "Category added.";
      res.redirect(303, "/staff/categories");
    },
    async staff(_req, res) {
      const vehicles = await inventory.browse(db, null, true);
      res.render("staff/index", { title: "Manage inventory", vehicles });
    },
    async edit(req, res) {
      return editPage(res, await getVehicle(req.params.id));
    },
    async update(req, res) {
      const vehicle = await getVehicle(req.params.id);
      const price = field(req.body, "price");
      const description = field(req.body, "description");
      const availability = field(req.body, "availability");
      const values = { price, description, availability };
      if (res.locals?.user?.role === "owner") {
        values.category_id = field(req.body, "category_id");
        values.image_url = field(req.body, "image_url");
        const categories = await inventory.staffCategories(db);
        if (!categories.some(c => String(c.id) === values.category_id) || !validImage(values.image_url)) return editPage(res, vehicle, values, "Choose a valid category and HTTPS image URL.", 422);
      }
      if (!/^\d{1,8}(\.\d{1,2})?$/.test(price) || Number(price) <= 0
        || !description || description.length > 2000 || !availabilityOptions.includes(availability)) {
        return editPage(res, vehicle, values, "Enter a positive price, a description, and a valid availability.", 422);
      }
      if (!(await inventory.updateVehicle(db, vehicle.id, values))) {
        throw new HttpError(404, "Vehicle not found.");
      }
      req.session.flash = "Vehicle updated.";
      res.redirect(303, "/staff/inventory");
    },
    async remove(req, res) {
      if (!(await inventory.deleteVehicle(db, vehicleId(req.params.id)))) {
        throw new HttpError(404, "Vehicle not found.");
      }
      req.session.flash = "Vehicle deleted.";
      res.redirect(303, "/staff/inventory");
    },
  };
}
