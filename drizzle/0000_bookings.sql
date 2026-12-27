CREATE TABLE bookings (
  id TEXT PRIMARY KEY, car_id TEXT NOT NULL, location TEXT NOT NULL,
  pickup TEXT NOT NULL, return_date TEXT NOT NULL,
  name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL,
  amount INTEGER NOT NULL, status TEXT NOT NULL CHECK(status IN ('Pending','Confirmed','Cancelled')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE INDEX bookings_availability ON bookings(car_id,pickup,return_date,status);
--> statement-breakpoint
CREATE TABLE fleet_settings (car_id TEXT PRIMARY KEY, active INTEGER NOT NULL DEFAULT 1, rate INTEGER);
