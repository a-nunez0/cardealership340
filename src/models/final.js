export const query = async (db, sql, params = []) => (await db.query(sql, params)).rows;
