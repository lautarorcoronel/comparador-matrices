-- Esquema B (PostgreSQL) - con diferencias respecto a A
CREATE TABLE "users" (
  "id" SERIAL PRIMARY KEY,
  "email" VARCHAR(320) NOT NULL,
  "name" VARCHAR(100) NOT NULL,
  "phone" VARCHAR(30),
  "created_at" TIMESTAMP DEFAULT now()
);

CREATE TABLE orders (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL,
  total NUMERIC(12,2),
  status VARCHAR(20)
);

ALTER TABLE orders ADD CONSTRAINT fk_user FOREIGN KEY (user_id) REFERENCES users(id);

CREATE TABLE audit (
  id SERIAL PRIMARY KEY,
  action TEXT
);

INSERT INTO users (id, email, name) VALUES (1, 'a@x.com', 'Ana'), (2, 'b@x.com', 'Roberto');
