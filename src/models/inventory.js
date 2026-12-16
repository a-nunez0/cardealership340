const listing = `
  SELECT v.*, c.name AS category, photo.url AS image_url, photo.alt_text AS image_alt
  FROM vehicles v
  JOIN categories c ON c.id = v.category_id
  LEFT JOIN LATERAL (
    SELECT url, alt_text FROM vehicle_images
    WHERE vehicle_id = v.id ORDER BY sort_order LIMIT 1
  ) photo ON true
`;

export async function categories(db) {
  const { rows } = await db.query("SELECT name, slug FROM categories WHERE slug <> 'others' ORDER BY name");
  return rows;
}

export async function featured(db) {
  const { rows } = await db.query(
    listing + " WHERE v.featured AND v.availability = 'available' ORDER BY v.id LIMIT 4",
  );
  return rows;
}

export async function browse(db, category = null, includeUnavailable = false) {
  const { rows } = await db.query(
    listing + " WHERE ($1::text IS NULL OR c.slug = $1) AND ($2::boolean OR v.availability = 'available') ORDER BY v.id",
    [category, includeUnavailable],
  );
  return rows;
}

export async function findVehicle(db, id) {
  const { rows } = await db.query(listing + " WHERE v.id = $1", [id]);
  return rows[0];
}

export async function vehicleImages(db, id) {
  const { rows } = await db.query(
    "SELECT url, alt_text, credit, source_url FROM vehicle_images WHERE vehicle_id = $1 ORDER BY sort_order",
    [id],
  );
  return rows;
}

export async function updateVehicle(db, id, { price, description, availability, category_id, image_url }) {
  if (category_id !== undefined) {
    const { rowCount } = await db.query(`WITH changed AS (
      UPDATE vehicles SET price=$1, description=$2, availability=$3, category_id=$5 WHERE id=$4 RETURNING id, year, make, model
    ), added AS (
      INSERT INTO vehicle_images (vehicle_id,url,alt_text,sort_order)
      SELECT id,$6,concat(year,' ',make,' ',model), COALESCE((SELECT min(sort_order)-1 FROM vehicle_images WHERE vehicle_id=changed.id),0)
      FROM changed WHERE $6 <> '' AND NOT EXISTS (SELECT 1 FROM vehicle_images WHERE vehicle_id=changed.id AND url=$6)
    ) SELECT id FROM changed`, [price,description,availability,id,category_id,image_url || ""]);
    return rowCount === 1;
  }
  const { rowCount } = await db.query(
    "UPDATE vehicles SET price = $1, description = $2, availability = $3 WHERE id = $4",
    [price, description, availability, id],
  );
  return rowCount === 1;
}

export async function deleteVehicle(db, id) {
  const { rowCount } = await db.query("DELETE FROM vehicles WHERE id = $1", [id]);
  return rowCount === 1;
}

export async function staffCategories(db) {
  const { rows } = await db.query("SELECT id, name, slug FROM categories ORDER BY name");
  return rows;
}

export async function createCategory(db, name, slug) {
  const { rows } = await db.query("INSERT INTO categories (name, slug) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id", [name, slug]);
  return rows[0] ?? null;
}

export async function createVehicle(db, v) {
  const { rows } = await db.query(
     `WITH created AS (INSERT INTO vehicles (category_id, stock_number, year, make, model, mileage, transmission, drivetrain, price, description, availability, featured) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'available',$11) RETURNING id,year,make,model), photo AS (INSERT INTO vehicle_images (vehicle_id,url,alt_text) SELECT id,$12,concat(year,' ',make,' ',model) FROM created WHERE $12 <> '') SELECT id FROM created`,
    [v.category_id, v.stock_number, v.year, v.make, v.model, v.mileage, v.transmission, v.drivetrain, v.price, v.description, v.featured, v.image_url || '']
  );
  return rows[0].id;
}

export async function browsePage(db, category, page, size = 8) {
  const filter = " WHERE ($1::text IS NULL OR c.slug = $1) AND v.availability = 'available'";
  const { rows: counts } = await db.query("SELECT count(*) AS total FROM vehicles v JOIN categories c ON c.id = v.category_id" + filter, [category]);
  const totalPages = Math.max(1, Math.ceil(Number(counts[0].total) / size));
  const current = Math.min(page, totalPages);
  const { rows } = await db.query(listing + filter + " ORDER BY v.id LIMIT $2 OFFSET $3", [category, size, (current - 1) * size]);
  return { vehicles: rows, page: current, totalPages };
}
