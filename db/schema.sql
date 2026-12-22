-- Ship DevOps – MySQL schema (utf8mb4). Executed at start-up; every statement is idempotent.

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(50) NOT NULL UNIQUE,
  full_name VARCHAR(100),
  pass_hash VARCHAR(200) NOT NULL,
  is_admin TINYINT(1) NOT NULL DEFAULT 0,
  active TINYINT(1) NOT NULL DEFAULT 1,
  note VARCHAR(255),
  photo VARCHAR(255),
  avatar ENUM('male','female') DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS privileges (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  module VARCHAR(30) NOT NULL,
  can_view TINYINT(1) NOT NULL DEFAULT 1,
  can_edit TINYINT(1) NOT NULL DEFAULT 0,
  UNIQUE KEY uq_priv (user_id, module),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS app_settings (
  user_id INT NOT NULL DEFAULT 0,
  k VARCHAR(50) NOT NULL,
  v TEXT,
  PRIMARY KEY (user_id, k)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------- master data
CREATE TABLE IF NOT EXISTS ships (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  imo VARCHAR(20), call_sign VARCHAR(20), mmsi VARCHAR(20), flag VARCHAR(50), port_of_registry VARCHAR(100),
  specs TEXT NULL,                                -- technical specification: JSON keyed by spec_items.abbrev
  map_color CHAR(7) NULL,
  sort_order INT DEFAULT 0, note VARCHAR(500)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS spec_items (          -- items of the ship technical specification (Settings)
  id INT AUTO_INCREMENT PRIMARY KEY,
  abbrev VARCHAR(30) NOT NULL, name VARCHAR(150) NOT NULL, unit VARCHAR(20),
  kind ENUM('text','number','date') NOT NULL DEFAULT 'text', grp VARCHAR(60),
  sort_order INT DEFAULT 0, note VARCHAR(255),
  UNIQUE KEY uq_spec_abbrev (abbrev)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS locations (            -- stores and ships, for material movements
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  kind ENUM('store','ship') NOT NULL DEFAULT 'store',
  ship_id INT NULL UNIQUE,
  note VARCHAR(255),
  FOREIGN KEY (ship_id) REFERENCES ships(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS settlement_modes (id INT AUTO_INCREMENT PRIMARY KEY, code VARCHAR(30), name VARCHAR(100) NOT NULL, sort_order INT DEFAULT 0, note VARCHAR(255)) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS business_modes   (id INT AUTO_INCREMENT PRIMARY KEY, code VARCHAR(30), name VARCHAR(100) NOT NULL, sort_order INT DEFAULT 0, note VARCHAR(255)) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS subject_modes    (id INT AUTO_INCREMENT PRIMARY KEY, code VARCHAR(30), name VARCHAR(100) NOT NULL, sort_order INT DEFAULT 0, note VARCHAR(255)) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS fee_types (
  id INT AUTO_INCREMENT PRIMARY KEY, code VARCHAR(30), name VARCHAR(100) NOT NULL,
  opening_balance DECIMAL(18,2) DEFAULT 0, balance_date DATE, sort_order INT DEFAULT 0, note VARCHAR(255)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS cert_types (
  id INT AUTO_INCREMENT PRIMARY KEY, kind ENUM('ship','marine') NOT NULL, name VARCHAR(150) NOT NULL,
  sort_order INT DEFAULT 0, note VARCHAR(255)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS marine_roles (       -- normal salary table by role
  id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL, monthly_salary DECIMAL(14,2) DEFAULT 0,
  sort_order INT DEFAULT 0, note VARCHAR(255)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------- employees
CREATE TABLE IF NOT EXISTS departments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(30), name VARCHAR(100) NOT NULL, sort_order INT DEFAULT 0, note VARCHAR(255),
  UNIQUE KEY (name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS employees (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL, birthday DATE, gender ENUM('M','F'), department VARCHAR(100), department_id INT NULL,
  home_phone VARCHAR(50), mobile VARCHAR(50), address VARCHAR(255), region VARCHAR(100),
  prev_job VARCHAR(255), job_role VARCHAR(100), role_id INT NULL, ship_id INT NULL,
  nationality VARCHAR(50), birthplace VARCHAR(100), passport_no VARCHAR(50), seaman_book_no VARCHAR(50),
  photo VARCHAR(255), visible TINYINT(1) NOT NULL DEFAULT 1, note VARCHAR(500),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (role_id) REFERENCES marine_roles(id) ON DELETE SET NULL,
  FOREIGN KEY (ship_id) REFERENCES ships(id) ON DELETE SET NULL,
  CONSTRAINT fk_emp_dept FOREIGN KEY (department_id) REFERENCES departments(id),
  KEY k_emp_name (name), KEY k_emp_dept (department)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------- sailing
CREATE TABLE IF NOT EXISTS transactions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ship_id INT NOT NULL, year INT NOT NULL, sailing_no VARCHAR(50) NOT NULL,
  status ENUM('planned','sailing','finished') NOT NULL DEFAULT 'planned',
  begin_date DATE, end_date DATE, origin VARCHAR(100), destination VARCHAR(100), cargo VARCHAR(100), note VARCHAR(500),
  metadata1 TEXT, metadata2 TEXT, metadata3 TEXT,
  metadata4 TEXT, metadata5 TEXT,
  metadata6 TEXT, metadata7 TEXT, metadata8 TEXT,
  UNIQUE KEY uq_sailing (ship_id, sailing_no),
  FOREIGN KEY (ship_id) REFERENCES ships(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS transaction_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  transaction_id INT NOT NULL, seq INT DEFAULT 0,
  good_name VARCHAR(150), item_date DATE, unit VARCHAR(20), standard VARCHAR(100),
  quantity DECIMAL(18,3), price DECIMAL(18,4), cash DECIMAL(18,2),
  direction ENUM('in','out') NOT NULL DEFAULT 'in',
  settlement_id INT NULL, business_id INT NULL, subject_id INT NULL, note VARCHAR(255),
  FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE,
  FOREIGN KEY (settlement_id) REFERENCES settlement_modes(id) ON DELETE SET NULL,
  FOREIGN KEY (business_id) REFERENCES business_modes(id) ON DELETE SET NULL,
  FOREIGN KEY (subject_id) REFERENCES subject_modes(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS transaction_crew (     -- crew organisation + salary during the sailing
  id INT AUTO_INCREMENT PRIMARY KEY,
  transaction_id INT NOT NULL, employee_id INT NOT NULL, role_id INT NULL,
  begin_date DATE, end_date DATE, monthly_salary DECIMAL(14,2), days INT,
  bonus DECIMAL(14,2), deduction DECIMAL(14,2), amount DECIMAL(16,2), sort_order INT DEFAULT 0, note VARCHAR(255),
  UNIQUE KEY uq_crew (transaction_id, employee_id),
  FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE,
  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
  FOREIGN KEY (role_id) REFERENCES marine_roles(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS transaction_budget (
  id INT AUTO_INCREMENT PRIMARY KEY,
  transaction_id INT NOT NULL, direction ENUM('in','out') NOT NULL DEFAULT 'out',
  subject_id INT NULL, item VARCHAR(150), planned_amount DECIMAL(18,2), note VARCHAR(255), sort_order INT DEFAULT 0,
  FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE,
  FOREIGN KEY (subject_id) REFERENCES subject_modes(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------- certificates
CREATE TABLE IF NOT EXISTS ship_certs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ship_id INT NOT NULL, type_id INT NULL, name VARCHAR(150), number VARCHAR(80), issuer VARCHAR(150),
  issue_date DATE, expire_date DATE, photo VARCHAR(255), sort_order INT DEFAULT 0, note VARCHAR(255),
  FOREIGN KEY (ship_id) REFERENCES ships(id) ON DELETE CASCADE,
  FOREIGN KEY (type_id) REFERENCES cert_types(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS marine_certs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  employee_id INT NOT NULL, type_id INT NULL, name VARCHAR(150), number VARCHAR(80), issuer VARCHAR(150),
  issue_date DATE, expire_date DATE, photo VARCHAR(255), sort_order INT DEFAULT 0, note VARCHAR(255),
  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
  FOREIGN KEY (type_id) REFERENCES cert_types(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- several images per certificate; certs.photo always holds the first one (cover)
CREATE TABLE IF NOT EXISTS cert_images (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ship_cert_id INT NULL, marine_cert_id INT NULL,
  file VARCHAR(255) NOT NULL, orig_name VARCHAR(255), sort_order INT DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  KEY (ship_cert_id), KEY (marine_cert_id),
  FOREIGN KEY (ship_cert_id) REFERENCES ship_certs(id) ON DELETE CASCADE,
  FOREIGN KEY (marine_cert_id) REFERENCES marine_certs(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------- fees, tax
CREATE TABLE IF NOT EXISTS fees (
  id INT AUTO_INCREMENT PRIMARY KEY,
  fee_date DATE, fee_type_id INT NULL, ship_id INT NULL, transaction_id INT NULL,
  direction ENUM('in','out') NOT NULL DEFAULT 'out', cash DECIMAL(18,2), note VARCHAR(255),
  FOREIGN KEY (fee_type_id) REFERENCES fee_types(id) ON DELETE SET NULL,
  FOREIGN KEY (ship_id) REFERENCES ships(id) ON DELETE SET NULL,
  FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tax_payments (
  id INT AUTO_INCREMENT PRIMARY KEY, pay_date DATE, tax_kind VARCHAR(100), cash DECIMAL(18,2), note VARCHAR(255)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tax_plans (
  id INT AUTO_INCREMENT PRIMARY KEY, plan_year INT NOT NULL, tax_kind VARCHAR(100), planned_cash DECIMAL(18,2), note VARCHAR(255)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------- materials, oil
CREATE TABLE IF NOT EXISTS material_moves (
  id INT AUTO_INCREMENT PRIMARY KEY,
  kind ENUM('buy','move','out','consume') NOT NULL, move_date DATE,
  material VARCHAR(150), standard VARCHAR(100), unit VARCHAR(20),
  quantity DECIMAL(18,3), price DECIMAL(18,4), cash DECIMAL(18,2), seller VARCHAR(150),
  currency CHAR(3) NOT NULL DEFAULT 'USD', exchange_rate DECIMAL(18,8) NOT NULL DEFAULT 1,
  from_loc_id INT NULL, to_loc_id INT NULL, note VARCHAR(255),
  FOREIGN KEY (from_loc_id) REFERENCES locations(id) ON DELETE SET NULL,
  FOREIGN KEY (to_loc_id) REFERENCES locations(id) ON DELETE SET NULL,
  KEY k_mm (kind, move_date)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS material_exchange_rates (
  id INT AUTO_INCREMENT PRIMARY KEY,
  rate_date DATE NOT NULL, currency CHAR(3) NOT NULL, usd_rate DECIMAL(18,8) NOT NULL,
  UNIQUE KEY uq_material_rate (rate_date, currency)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS material_clients (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL UNIQUE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS material_wallet (
  id INT AUTO_INCREMENT PRIMARY KEY,
  move_id INT NOT NULL UNIQUE, client_id INT NOT NULL, paid_on DATE NOT NULL,
  paid_usd DECIMAL(18,2) NOT NULL, note VARCHAR(255),
  FOREIGN KEY (move_id) REFERENCES material_moves(id),
  FOREIGN KEY (client_id) REFERENCES material_clients(id),
  KEY k_wallet_date (paid_on, id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS oil_consumption (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ship_id INT NOT NULL, transaction_id INT NULL, log_date DATE, oil_type VARCHAR(50),
  rob_start DECIMAL(14,3), received DECIMAL(14,3), consumed DECIMAL(14,3), rob_end DECIMAL(14,3),
  running_hours DECIMAL(10,2), distance_nm DECIMAL(10,2), note VARCHAR(255),
  FOREIGN KEY (ship_id) REFERENCES ships(id) ON DELETE CASCADE,
  FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------- ship states
CREATE TABLE IF NOT EXISTS ship_states (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ship_id INT NOT NULL, state_time DATETIME NOT NULL,
  state ENUM('landing','sail_to_target','sail_to_origin','arrived_target','loading') NOT NULL,
  lat DECIMAL(9,6), lon DECIMAL(9,6), speed_kn DECIMAL(6,2), course DECIMAL(6,2), port VARCHAR(100), note VARCHAR(255),
  FOREIGN KEY (ship_id) REFERENCES ships(id) ON DELETE CASCADE,
  KEY k_state (ship_id, state_time)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------- internal mail between site users
CREATE TABLE IF NOT EXISTS mail_messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  sender_id INT NULL, subject VARCHAR(255), body MEDIUMTEXT, reply_to_id INT NULL,
  sender_state TINYINT NOT NULL DEFAULT 0, sender_starred TINYINT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  KEY (sender_id, created_at),
  FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS mail_recipients (
  id INT AUTO_INCREMENT PRIMARY KEY,
  message_id INT NOT NULL, user_id INT NOT NULL, kind ENUM('to','cc') NOT NULL DEFAULT 'to',
  read_at DATETIME NULL, state TINYINT NOT NULL DEFAULT 0, starred TINYINT NOT NULL DEFAULT 0,
  UNIQUE KEY (message_id, user_id), KEY (user_id, state),
  FOREIGN KEY (message_id) REFERENCES mail_messages(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS mail_attachments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  message_id INT NOT NULL, file VARCHAR(255) NOT NULL, orig_name VARCHAR(255), size INT, mime VARCHAR(120),
  KEY (file(191)),
  FOREIGN KEY (message_id) REFERENCES mail_messages(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------- calendar: schedule of meetings, inspections, crew changes ...
CREATE TABLE IF NOT EXISTS calendar_events (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  kind ENUM('meeting', 'sailing', 'maintenance', 'inspection', 'crew', 'holiday', 'other') NOT NULL DEFAULT 'other',
  start_time DATETIME NOT NULL,
  end_time DATETIME NULL,
  all_day TINYINT(1) NOT NULL DEFAULT 0,
  visibility ENUM('public','private') NOT NULL DEFAULT 'public',
  recurrence ENUM('once','daily','weekly','monthly','yearly') NOT NULL DEFAULT 'once',
  reminder_minutes INT NULL,
  created_by INT NULL,
  ship_id INT NULL,
  location VARCHAR(200),
  note VARCHAR(1000),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  KEY (start_time),
  CONSTRAINT fk_calendar_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (ship_id) REFERENCES ships(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------- goods catalogue and its categories
-- goods typed on the Materials and Sailing pages are added here automatically (uncategorised);
-- the catalogue feeds the name suggestions of those pages
CREATE TABLE IF NOT EXISTS goods_categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  sort_order INT DEFAULT 0,
  note VARCHAR(255)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS goods (
  id INT AUTO_INCREMENT PRIMARY KEY,
  category_id INT NULL,
  name VARCHAR(150) NOT NULL,
  standard VARCHAR(100),
  unit VARCHAR(20),
  price DECIMAL(18,4),
  note VARCHAR(255),
  KEY k_goods_name (name),
  FOREIGN KEY (category_id) REFERENCES goods_categories(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ports (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  longitude DECIMAL(9,6) NOT NULL,
  latitude DECIMAL(8,6) NOT NULL
) ENGINE=InnoDB;

-- Each ticket is a single document, independent of posted stock movements.
CREATE TABLE IF NOT EXISTS material_tickets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ticket_month CHAR(7) NOT NULL,
  ticket_no INT NOT NULL,
  ticket_date DATE NOT NULL,
  inner_unit VARCHAR(200) NOT NULL DEFAULT '',
  outer_unit VARCHAR(200) NOT NULL DEFAULT '',
  business_type VARCHAR(200) NOT NULL DEFAULT '',
  note VARCHAR(500) NOT NULL DEFAULT '',
  items LONGTEXT NOT NULL,
  UNIQUE KEY monthly_number (ticket_month, ticket_no)
) ENGINE=InnoDB;
