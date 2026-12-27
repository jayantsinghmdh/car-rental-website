CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY, car_id TEXT NOT NULL, location TEXT NOT NULL,
  pickup TEXT NOT NULL, return_date TEXT NOT NULL,
  name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL,
  amount INTEGER NOT NULL, status TEXT NOT NULL CHECK(status IN ('Pending','Confirmed','Cancelled')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS bookings_availability ON bookings(car_id,pickup,return_date,status);

CREATE TABLE IF NOT EXISTS fleet_settings (car_id TEXT PRIMARY KEY, active INTEGER NOT NULL DEFAULT 1, rate INTEGER);
