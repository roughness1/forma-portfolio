CREATE TABLE regional_menu(city TEXT PRIMARY KEY, updated TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)));
