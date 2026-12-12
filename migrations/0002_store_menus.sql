CREATE TABLE store_menus (
    id TEXT PRIMARY KEY,
    menu TEXT NOT NULL CHECK(json_valid(menu))
);
